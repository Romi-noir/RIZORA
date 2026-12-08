"use strict";
// Support tickets, feedback and reports are stored in Supabase (Neon keeps a backup copy).
const assert = require("assert");

const calls = [];
let tablesExist = true;
const remote = { rizora_support_tickets: [], rizora_reports: [] };

global.fetch = async (url, options = {}) => {
  const u = new URL(url);
  const table = u.pathname.split("/").pop();
  calls.push({ method: options.method || "GET", table, body: options.body });
  if (!tablesExist) return { ok: false, status: 404, json: async () => ({}) };
  if ((options.method || "GET") === "POST") {
    for (const row of JSON.parse(options.body)) {
      remote[table] = remote[table].filter(r => r.data.id !== row.id).concat([{ data: row.data }]);
    }
    return { ok: true, status: 201, json: async () => ({}) };
  }
  return { ok: true, status: 200, json: async () => remote[table].slice() };
};

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
const store = require("../rizora-supabase-data");

(async () => {
  assert.ok(store.isSupportPath("/api/v2/support/tickets"), "support ticket API goes through Supabase");
  assert.ok(store.isSupportPath("/api/v2/reports"), "content reports go through Supabase");
  assert.ok(store.isSupportPath("/api/v2/admin/support/ticket_1"), "Command Center replies go through Supabase");
  assert.ok(!store.isSupportPath("/api/v2/posts"), "posts stay in Neon");

  // A ticket that so far only exists in Neon is copied to Supabase.
  const db = { rzV2: { supportTickets: [{ id: "ticket_old", userId: "u1", subject: "Old", status: "open", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" }], reports: [] } };
  let persist = await store.hydrate(db);
  db.rzV2.supportTickets.push({ id: "ticket_new", userId: "u1", subject: "Bug", category: "bug", status: "open", createdAt: "2026-11-21T00:00:00Z", updatedAt: "2026-11-21T00:00:00Z" });
  await persist();
  const ids = remote.rizora_support_tickets.map(r => r.data.id).sort();
  assert.deepStrictEqual(ids, ["ticket_new", "ticket_old"], "new and legacy tickets are saved in Supabase");
  const upsertRow = JSON.parse(calls.filter(c => c.method === "POST" && c.table === "rizora_support_tickets").pop().body).find(r => r.id === "ticket_new");
  assert.strictEqual(upsertRow.user_id, "u1");
  assert.strictEqual(upsertRow.category, "bug");

  // A fresh server (empty Neon copy) still sees tickets from Supabase, e.g. in the Command Center.
  const fresh = { rzV2: { supportTickets: [], reports: [] } };
  persist = await store.hydrate(fresh);
  assert.strictEqual(fresh.rzV2.supportTickets.length, 2, "tickets are read back from Supabase");
  const before = calls.length;
  await persist();
  assert.strictEqual(calls.filter((c, i) => i >= before && c.method === "POST" && JSON.parse(c.body).length).length, 0, "unchanged tickets are not re-sent");

  // Without the Supabase tables, RIZORA keeps working from Neon only.
  store.resetForTests();
  tablesExist = false;
  const neonOnly = { rzV2: { supportTickets: [{ id: "t" }], reports: [] } };
  persist = await store.hydrate(neonOnly);
  await persist();
  assert.deepStrictEqual(neonOnly.rzV2.supportTickets, [{ id: "t" }], "Neon copy is untouched when Supabase is unavailable");

  console.log("RIZORA Supabase support store checks: PASS");
})().catch(error => { console.error(error); process.exit(1); });
