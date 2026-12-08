"use strict";

/*
 * Supabase home for RIZORA support tickets, feedback and content reports.
 *
 * Neon stays the main app database. For tickets and reports, Supabase is the source of truth
 * and Neon keeps a backup copy:
 *   1. hydrate(db)  - before a support/report request, merge Supabase rows into db.rzV2.
 *   2. handler runs unchanged and saves to Neon as before (nothing is ever lost).
 *   3. persist()    - after the request, upsert every new or changed item to Supabase.
 * If Supabase is not configured or the tables are missing (run supabase/rizora-support.sql),
 * everything keeps working from Neon only.
 */

const TABLES = {
  supportTickets: {
    table: "rizora_support_tickets",
    toRow: t => ({
      id: String(t.id),
      user_id: t.userId ? String(t.userId) : null,
      status: String(t.status || "open"),
      category: t.category ? String(t.category) : null,
      subject: t.subject ? String(t.subject) : null,
      data: t,
      created_at: t.createdAt || new Date().toISOString(),
      updated_at: t.updatedAt || t.createdAt || new Date().toISOString()
    })
  },
  reports: {
    table: "rizora_reports",
    toRow: r => ({
      id: String(r.id),
      reporter_id: r.reporterId ? String(r.reporterId) : null,
      target_type: r.targetType ? String(r.targetType) : null,
      target_id: r.targetId ? String(r.targetId) : null,
      status: String(r.status || "open"),
      data: r,
      created_at: r.createdAt || new Date().toISOString(),
      updated_at: r.updatedAt || r.createdAt || new Date().toISOString()
    })
  }
};

const SUPPORT_PATH = /^\/api\/v2\/(support\/tickets(\/[^/]+)?|reports|admin\/(overview|support(\/[^/]+)?|reports(\/[^/]+)?))$/;

let readyCache = { value: null, checkedAt: 0 };

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
  return url && key ? { url, key } : null;
}

function headers(key, extra) {
  return Object.assign({ apikey: key, Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json" }, extra || {});
}

async function ready() {
  const cfg = config();
  if (!cfg) return false;
  const now = Date.now();
  if (readyCache.value === true) return true;
  if (readyCache.value === false && now - readyCache.checkedAt < 60000) return false;
  try {
    const checks = await Promise.all(Object.values(TABLES).map(t =>
      fetch(cfg.url + "/rest/v1/" + t.table + "?select=id&limit=1", { headers: headers(cfg.key), signal: AbortSignal.timeout(8000) })
    ));
    readyCache = { value: checks.every(r => r.ok), checkedAt: now };
    if (!readyCache.value) console.warn("[RIZORA] Supabase support tables not found; run rizora/supabase/rizora-support.sql. Using Neon only.");
  } catch (error) {
    readyCache = { value: false, checkedAt: now };
    console.warn("[RIZORA] Supabase support store unreachable; using Neon only.", error && error.message);
  }
  return readyCache.value;
}

async function fetchAll(cfg, table) {
  const response = await fetch(cfg.url + "/rest/v1/" + table + "?select=data&order=created_at.asc&limit=5000", {
    headers: headers(cfg.key), signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Supabase read failed (" + response.status + ")");
  const rows = await response.json();
  return Array.isArray(rows) ? rows.map(r => r && r.data).filter(item => item && item.id) : [];
}

async function upsert(cfg, table, rows) {
  if (!rows.length) return;
  const response = await fetch(cfg.url + "/rest/v1/" + table + "?on_conflict=id", {
    method: "POST",
    headers: headers(cfg.key, { Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify(rows),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Supabase write failed (" + response.status + ")");
}

function newer(a, b) {
  return String(a.updatedAt || a.createdAt || "") >= String(b.updatedAt || b.createdAt || "");
}

/** Merge Supabase rows into db.rzV2 and return a persist() to call after the handler. */
async function hydrate(db) {
  const noop = async () => {};
  if (!(await ready())) return noop;
  const cfg = config();
  db.rzV2 = db.rzV2 || {};
  const remoteSnapshots = {};
  try {
    for (const [key, spec] of Object.entries(TABLES)) {
      const local = Array.isArray(db.rzV2[key]) ? db.rzV2[key] : [];
      const remote = await fetchAll(cfg, spec.table);
      const byId = new Map(local.map(item => [String(item.id), item]));
      for (const item of remote) {
        const existing = byId.get(String(item.id));
        if (!existing || !newer(existing, item)) byId.set(String(item.id), item);
      }
      const merged = Array.from(byId.values()).sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
      db.rzV2[key] = merged;
      remoteSnapshots[key] = new Map(remote.map(item => [String(item.id), JSON.stringify(item)]));
    }
  } catch (error) {
    console.warn("[RIZORA] Supabase support read failed; using Neon copy.", error && error.message);
    return noop;
  }
  return async function persist() {
    try {
      for (const [key, spec] of Object.entries(TABLES)) {
        const snapshot = remoteSnapshots[key] || new Map();
        const changed = (db.rzV2[key] || []).filter(item => item && item.id && snapshot.get(String(item.id)) !== JSON.stringify(item));
        await upsert(cfg, spec.table, changed.map(spec.toRow));
      }
    } catch (error) {
      // Neon already holds the change; it will be re-sent on the next support request.
      console.warn("[RIZORA] Supabase support write failed; kept in Neon for retry.", error && error.message);
    }
  };
}

function isSupportPath(pathname) {
  return SUPPORT_PATH.test(String(pathname || ""));
}

function resetForTests() {
  readyCache = { value: null, checkedAt: 0 };
}

module.exports = { hydrate, isSupportPath, ready, resetForTests, TABLES };
