"use strict";

const PUSH_TABLE = "rizora_push_subscriptions";
let webPush = null;
let vapidFingerprint = "";

function clean(value, max) {
  return String(value == null ? "" : value).replace(/[\\u0000-\\u001f\\u007f]/g, " ").trim().slice(0, max);
}
function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
  return url && key ? { url, key } : null;
}
function supabaseHeaders(config, extra) {
  return Object.assign({ apikey: config.key, Authorization: "Bearer " + config.key, Accept: "application/json", "Content-Type": "application/json" }, extra || {});
}
async function supabaseFetch(path, options) {
  const config = supabaseConfig();
  if (!config) { const e = new Error("Supabase server storage is not configured on RIZORA."); e.status = 503; throw e; }
  const response = await fetch(config.url + "/rest/v1/" + path, Object.assign({
    method: "GET", headers: supabaseHeaders(config), signal: AbortSignal.timeout(12000)
  }, options || {}));
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
  if (!response.ok) { const e = new Error("RIZORA could not access its push subscription store."); e.status = response.status >= 500 ? 502 : 503; throw e; }
  return data;
}
function pushConfig() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(process.env.VAPID_SUBJECT || "mailto:noreply@rizora.com.ng").trim();
  return { publicKey, privateKey, subject, ready: Boolean(publicKey && privateKey && subject) };
}
function getWebPush() {
  if (!webPush) {
    try { webPush = require("web-push"); }
    catch (_) { const e = new Error("Web Push is not installed. Install web-push and redeploy RIZORA."); e.status = 503; throw e; }
  }
  const config = pushConfig();
  if (!config.ready) { const e = new Error("Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on the RIZORA Render service."); e.status = 503; throw e; }
  const fingerprint = config.publicKey + "|" + config.subject;
  if (vapidFingerprint !== fingerprint) {
    webPush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
    vapidFingerprint = fingerprint;
  }
  return webPush;
}
function validSubscription(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const endpoint = clean(value.endpoint, 2000);
  const p256dh = clean(value.keys && value.keys.p256dh, 500);
  const auth = clean(value.keys && value.keys.auth, 500);
  if (!/^https:\/\//i.test(endpoint) || !p256dh || !auth) return null;
  return { endpoint, expirationTime: Number.isFinite(Number(value.expirationTime)) ? Number(value.expirationTime) : null, keys: { p256dh, auth } };
}
function normalizePreferences(value) {
  const allowed = ["growth", "community", "start", "owner", "weekly-plan"];
  const source = value && typeof value === "object" ? value : {};
  const order = [];
  (Array.isArray(source.order) ? source.order : []).forEach(function(id) {
    id = String(id || ""); if (allowed.includes(id) && !order.includes(id)) order.push(id);
  });
  allowed.forEach(function(id) { if (!order.includes(id)) order.push(id); });
  const hidden = Array.from(new Set((Array.isArray(source.hidden) ? source.hidden : []).map(String).filter(function(id) { return allowed.includes(id); })));
  return { order, hidden };
}
function parseModelJSON(value) {
  let raw = String(value || "").trim().replace(/^\u0060\u0060\u0060(?:json)?\\s*/i, "").replace(/\\s*\u0060\u0060\u0060$/, "");
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
  return JSON.parse(raw);
}
function normalizeWeeklyPlan(value, userId, uid) {
  const source = value && typeof value === "object" ? value : {};
  const days = Array.isArray(source.days) ? source.days.slice(0, 7) : [];
  if (days.length !== 7) { const e = new Error("The AI response did not contain seven complete days. Regenerate the plan."); e.status = 502; throw e; }
  const normalized = days.map(function(day, index) {
    day = day && typeof day === "object" ? day : {};
    const result = {
      day: clean(day.day, 40) || "Day " + (index + 1),
      platform: clean(day.platform, 40),
      idea: clean(day.idea, 280),
      hook: clean(day.hook, 280),
      caption: clean(day.caption, 700),
      postingTime: clean(day.postingTime || day.suggestedPostingTime, 80)
    };
    if (!result.platform || !result.idea || !result.hook || !result.caption || !result.postingTime) {
      const e = new Error("The AI response was missing content for one or more days. Regenerate the plan."); e.status = 502; throw e;
    }
    return result;
  });
  return {
    id: uid("weekly_plan_"), userId,
    title: clean(source.title, 120) || "Your 7-day creator plan",
    niche: clean(source.niche, 120), audience: clean(source.audience, 240),
    platforms: Array.isArray(source.platforms) ? source.platforms.map(v => clean(v, 40)).filter(Boolean).slice(0, 5) : [],
    goals: clean(source.goals, 360), days: normalized,
    generatedAt: new Date().toISOString(), status: "generated"
  };
}
async function sendRizoraPushToUser(userId, payload) {
  const config = supabaseConfig();
  if (!config) return { sent: 0, skipped: true };
  let client;
  try { client = getWebPush(); }
  catch (error) { console.warn("[RIZORA] Push delivery skipped:", error.message); return { sent: 0, skipped: true }; }
  let rows;
  try { rows = await supabaseFetch(PUSH_TABLE + "?select=endpoint,subscription&user_id=eq." + encodeURIComponent(String(userId)) + "&limit=100"); }
  catch (error) { console.warn("[RIZORA] Push subscription lookup failed:", error.message); return { sent: 0, failed: 1 }; }
  const message = JSON.stringify({
    title: clean(payload && payload.title, 100) || "RIZORA",
    body: clean(payload && payload.body, 240),
    url: clean(payload && payload.url, 500) || "/",
    tag: clean(payload && payload.tag, 80) || "rizora-notification",
    type: clean(payload && payload.type, 40) || "general"
  });
  let sent = 0, failed = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const subscription = validSubscription(row && row.subscription);
    if (!subscription) { failed++; continue; }
    try { await client.sendNotification(subscription, message, { TTL: 3600, urgency: "normal" }); sent++; }
    catch (error) {
      failed++;
      if (error && (error.statusCode === 404 || error.statusCode === 410)) {
        try { await supabaseFetch(PUSH_TABLE + "?endpoint=eq." + encodeURIComponent(subscription.endpoint), { method: "DELETE", headers: supabaseHeaders(config, { Prefer: "return=minimal" }) }); } catch (_) {}
      } else console.warn("[RIZORA] Push send failed:", error && error.statusCode || "network");
    }
  }
  return { sent, failed };
}
async function sendRizoraPushToUsers(userIds, payload) {
  const ids = Array.from(new Set((Array.isArray(userIds) ? userIds : []).map(String).filter(Boolean))).slice(0, 2000);
  const results = await Promise.all(ids.map(id => sendRizoraPushToUser(id, payload)));
  return results.reduce(function(total, item) { total.sent += Number(item.sent || 0); total.failed += Number(item.failed || 0); total.skipped = total.skipped || item.skipped === true; return total; }, { sent: 0, failed: 0, skipped: false });
}
async function handleRizoraCreatorFeatures(ctx) {
  const req = ctx.req, res = ctx.res, db = ctx.db;
  const url = new URL(req.url, "http://rizora.local");
  const path = url.pathname, method = String(req.method || "GET").toUpperCase();
  const user = ctx.getCurrentUser(db, req);
  if (!(path.startsWith("/api/creator/") || path.startsWith("/api/push/"))) return false;

  if (path === "/api/creator/walkthrough") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method === "GET") {
      ctx.sendJSON(res, 200, { success: true, completed: Boolean(user.firstRunWalkthroughCompletedAt || user.firstRunWalkthroughSkipped), skipped: user.firstRunWalkthroughSkipped === true, completedAt: user.firstRunWalkthroughCompletedAt || null }); return true;
    }
    if (method === "POST") {
      let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
      if (!user.firstRunWalkthroughCompletedAt && user.firstRunWalkthroughSkipped !== true) {
        user.firstRunWalkthroughCompletedAt = new Date().toISOString();
        user.firstRunWalkthroughSkipped = body.action === "skip";
        ctx.saveDB(db);
      }
      ctx.sendJSON(res, 200, { success: true, completed: true, skipped: user.firstRunWalkthroughSkipped === true }); return true;
    }
    ctx.sendError(res, 405, "Method not allowed."); return true;
  }

  if (path === "/api/creator/command-center") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method === "GET") {
      const preferences = normalizePreferences(user.commandCenterPreferences);
      if (user.role !== "super_admin") preferences.hidden = preferences.hidden.filter(id => id !== "owner");
      ctx.sendJSON(res, 200, { success: true, preferences }); return true;
    }
    if (method === "PUT" || method === "POST") {
      let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
      const preferences = normalizePreferences(body.preferences || body);
      if (user.role !== "super_admin") preferences.hidden = preferences.hidden.filter(id => id !== "owner");
      user.commandCenterPreferences = preferences; user.commandCenterPreferencesUpdatedAt = new Date().toISOString();
      ctx.saveDB(db); ctx.sendJSON(res, 200, { success: true, preferences }); return true;
    }
    ctx.sendError(res, 405, "Method not allowed."); return true;
  }

  if (path === "/api/creator/weekly-plan") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method === "GET") {
      ctx.sendJSON(res, 200, { success: true, savedPlan: user.savedWeeklyContentPlan || null, lastGeneratedPlan: user.lastGeneratedWeeklyContentPlan || null }); return true;
    }
    ctx.sendError(res, 405, "Method not allowed."); return true;
  }
  if (path === "/api/creator/weekly-plan/generate") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method !== "POST") { ctx.sendError(res, 405, "Method not allowed."); return true; }
    let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const niche = clean(body.niche, 120), audience = clean(body.audience, 240);
    const platforms = Array.isArray(body.platforms) ? body.platforms.map(v => clean(v, 40)).filter(Boolean).slice(0, 5) : [];
    const goals = clean(body.goals, 360);
    if (!niche || !audience || !platforms.length || !goals) { ctx.sendError(res, 400, "Enter your niche, audience, at least one platform and your growth goal."); return true; }
    db.rizoraWeeklyPlanUsage = Array.isArray(db.rizoraWeeklyPlanUsage) ? db.rizoraWeeklyPlanUsage : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    db.rizoraWeeklyPlanUsage = db.rizoraWeeklyPlanUsage.filter(row => row && Number(row.createdAt) >= cutoff);
    const used = db.rizoraWeeklyPlanUsage.filter(row => row.userId === user.id).length;
    if (used >= 3) { ctx.sendError(res, 429, "You have used all three weekly-plan generations for today. Try again later."); return true; }
    if (!String(process.env.GROQ_API_KEY || "").trim()) { ctx.sendError(res, 503, "AI weekly planning is not configured yet. Add GROQ_API_KEY in the RIZORA Render environment."); return true; }
    db.rizoraWeeklyPlanUsage.push({ userId: user.id, createdAt: Date.now() }); ctx.saveDB(db);
    try {
      const response = await ctx.groqCompletion({
        apiKey: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL || "openai/gpt-oss-120b", maxCompletionTokens: 2800,
        messages: [
          { role: "system", content: "You are RIZORA's practical creator growth strategist. Return valid JSON only. Never promise guaranteed growth, paid reach, or external metrics." },
          { role: "user", content: "Create a practical original seven-day creator content plan. Niche: " + niche + ". Audience: " + audience + ". Platforms: " + platforms.join(", ") + ". Goal: " + goals + ". Return exactly {\"title\":\"...\",\"days\":[{\"day\":\"Monday\",\"platform\":\"...\",\"idea\":\"...\",\"hook\":\"...\",\"caption\":\"...\",\"postingTime\":\"...\"}]} with exactly seven days. Every day needs a concrete idea, natural hook, ready-to-edit caption, and suggested posting time in the audience's local timezone. Use only supplied platforms." }
        ]
      });
      if (!response.ok) { ctx.sendError(res, response.status === 429 ? 429 : 503, response.status === 429 ? "The AI planner is busy. Try again shortly." : "RIZORA could not generate your plan right now."); return true; }
      const data = await response.json();
      const generated = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const parsed = parseModelJSON(generated);
      const plan = normalizeWeeklyPlan(Object.assign({}, parsed, { niche, audience, platforms, goals }), user.id, ctx.uid);
      user.lastGeneratedWeeklyContentPlan = plan; ctx.saveDB(db);
      ctx.sendJSON(res, 200, { success: true, plan }); return true;
    } catch (error) {
      ctx.sendError(res, error.status || 502, error.message || "RIZORA could not generate the weekly plan. Try again."); return true;
    }
  }
  if (path === "/api/creator/weekly-plan/save") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method !== "POST") { ctx.sendError(res, 405, "Method not allowed."); return true; }
    let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const plan = user.lastGeneratedWeeklyContentPlan;
    if (!plan || (body.planId && body.planId !== plan.id)) { ctx.sendError(res, 404, "Generate a plan before saving it."); return true; }
    user.savedWeeklyContentPlan = Object.assign({}, plan, { status: "saved", savedAt: new Date().toISOString() });
    ctx.saveDB(db); ctx.sendJSON(res, 200, { success: true, savedPlan: user.savedWeeklyContentPlan }); return true;
  }

  if (path === "/api/push/public-key") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method !== "GET") { ctx.sendError(res, 405, "Method not allowed."); return true; }
    const config = pushConfig();
    ctx.sendJSON(res, 200, { success: true, enabled: config.ready, publicKey: config.publicKey || "" }); return true;
  }
  if (path === "/api/push/subscribe") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (method === "DELETE") {
      let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
      const endpoint = clean(body.endpoint, 2000);
      if (!/^https:\/\//i.test(endpoint)) { ctx.sendError(res, 400, "Invalid push subscription endpoint."); return true; }
      try {
        const config = supabaseConfig();
        if (!config) throw Object.assign(new Error("Supabase push storage is not configured."), { status: 503 });
        await supabaseFetch(PUSH_TABLE + "?endpoint=eq." + encodeURIComponent(endpoint) + "&user_id=eq." + encodeURIComponent(String(user.id)), { method: "DELETE", headers: supabaseHeaders(config, { Prefer: "return=minimal" }) });
        ctx.sendJSON(res, 200, { success: true });
      } catch (error) { ctx.sendError(res, error.status || 503, error.message); }
      return true;
    }
    if (method !== "POST") { ctx.sendError(res, 405, "Method not allowed."); return true; }
    let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const subscription = validSubscription(body.subscription);
    if (!subscription) { ctx.sendError(res, 400, "The browser returned an invalid push subscription."); return true; }
    if (!pushConfig().ready) { ctx.sendError(res, 503, "Web Push needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on Render."); return true; }
    try {
      const config = supabaseConfig();
      if (!config) throw Object.assign(new Error("Supabase push storage is not configured."), { status: 503 });
      await supabaseFetch(PUSH_TABLE + "?on_conflict=endpoint", {
        method: "POST",
        headers: supabaseHeaders(config, { Prefer: "resolution=merge-duplicates,return=minimal" }),
        body: JSON.stringify([{ endpoint: subscription.endpoint, user_id: String(user.id), subscription: subscription, updated_at: new Date().toISOString() }])
      });
      ctx.sendJSON(res, 201, { success: true });
    } catch (error) { ctx.sendError(res, error.status || 503, error.message || "Could not save your notification subscription."); }
    return true;
  }
  if (path === "/api/push/admin/announce") {
    if (!user || !ctx.isSuperAdmin(user)) { ctx.sendError(res, 403, "Super admin access required."); return true; }
    if (method !== "POST") { ctx.sendError(res, 405, "Method not allowed."); return true; }
    let body; try { body = await ctx.readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const title = clean(body.title, 100), message = clean(body.message, 240), target = clean(body.url, 500) || "/";
    if (!title || !message) { ctx.sendError(res, 400, "Add an announcement title and message."); return true; }
    const recipients = (db.users || []).filter(item => item && item.status === "active" && item.id !== user.id).map(item => item.id);
    sendRizoraPushToUsers(recipients, { title, body: message, url: target, tag: "rizora-admin-announcement", type: "announcement" }).catch(error => console.warn("[RIZORA] Announcement push failed:", error && error.message));
    ctx.sendJSON(res, 202, { success: true, queuedFor: recipients.length }); return true;
  }
  return false;
}
module.exports = { handleRizoraCreatorFeatures, sendRizoraPushToUser, sendRizoraPushToUsers, normalizePreferences, validSubscription, normalizeWeeklyPlan, parseModelJSON };
