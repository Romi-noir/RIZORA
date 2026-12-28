"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

const server = read("server.js");
const app = read("rizora-v2.js");
const owner = read("rizora-owner-command-center.js");
const live = read("rizora-v2-live.js");
const index = read("index.html");
const stability = read("rizora-presentation-stability.css");
const sw = read("service-worker.js");
const vercel = JSON.parse(read("vercel.json"));

// Favour is bootstrapped only from a runtime secret, never a committed password.
assert.match(server, /process\.env\.RIZORA_FAVOUR_ADMIN_PASSWORD/);
assert.match(server, /function ensureConfiguredFavourAdminAccount\(db\)/);
assert.match(server, /username = "favour"/);
assert.match(server, /role: "admin"/);
assert.match(server, /plan: "premium_plus"/);
assert.match(server, /restrictedAdmin: true/);
assert.match(server, /function isRestrictedAdmin\(user\)/);
assert.match(server, /restrictedAdmin: isRestrictedAdmin\(user\)/);

// Favour receives operational counts and a creator directory without private contact fields.
const adminUsersRoute = server.slice(server.indexOf('pathname === "/api/admin/users"'), server.indexOf('pathname === "/api/admin/referrals"'));
assert.match(adminUsersRoute, /isRestrictedAdmin\(user\)/);
assert.match(adminUsersRoute, /delete row\.email/);
assert.match(adminUsersRoute, /delete row\.phone/);
const adminStatsRoute = server.slice(server.indexOf('pathname === "/api/admin/stats"'), server.indexOf('pathname === "/api/admin/users"'));
assert.match(adminStatsRoute, /getAdminStats\(db\)/);
assert.doesNotMatch(adminStatsRoute, /delete stats\.totalUsers|delete stats\.activeUsers/);

// Product Ops dashboard and read-only health use the scoped product-operator guard.
const dashboardRoute = server.slice(server.indexOf('pathname === "/api/superadmin/dashboard"'), server.indexOf('pathname === "/api/superadmin/users"'));
assert.match(dashboardRoute, /requireProductOperator\(/);
const integrationHealthRoute = server.slice(server.indexOf('pathname === "/api/superadmin/integrations/health"'));
assert.match(integrationHealthRoute, /requireProductOperator\(res, user\)/);

// Normal homepage visits restore valid sessions; guests remain on the public landing.
assert.ok(app.includes('var m=await api("/api/auth/me")')&&app.includes("state.user=m.user"));
assert.ok(!app.includes('(routePath==="/"||routePath==="/index.html")&&!hasPrivateEntry'));
assert.ok(app.includes("hasPrivateEntry")&&app.includes("allowedViews.indexOf(requestedView)>=0"));
assert.doesNotMatch(app, /location\.replace\("\/favour-studio"\)/);
assert.doesNotMatch(app, /rootSession\s*=\s*await api\(["']\/api\/auth\/me["']\)/);

// The live-start route must parse its own JSON body before reading title/category/tags.
const liveStart = live.slice(live.indexOf('if(path==="/api/v2/live/start"'), live.indexOf('if(path==="/api/v2/live/join"'));
assert.match(liveStart, /data = await readLiveBody\(req\)/);
assert.match(liveStart, /title:safeString\(data\.title/);
assert.doesNotMatch(liveStart, /hasPremium|800 followers|Premium subscription required/);
assert.match(live, /\/api\/v2\/live\/invite/);
assert.match(live, /\/api\/v2\/live\/invitations/);
assert.match(live, /\/api\/v2\/live\/invitation\/respond/);
assert.match(live, /async function readLiveBody\(req\)/);


// Image analysis uses a server-side Gemini key and validates uploaded image data.
const visionRoute = server.slice(server.indexOf('pathname === "/api/ai/vision"'), server.indexOf('pathname === "/api/ai/chat"'));
assert.match(visionRoute, /process\.env\.GEMINI_API_KEY/);
assert.ok(visionRoute.includes('process.env.GEMINI_VISION_MODEL || "gemini-3.8-flash"'));
assert.ok(visionRoute.includes(":generateContent"));
assert.ok(visionRoute.includes("GROQ_API_KEY"));
assert.ok(visionRoute.includes('"qwen/qwen3.8-27b"'));
assert.match(visionRoute, /480 \* 1024/);
assert.match(visionRoute, /validImageSignature/);
assert.match(visionRoute, /inlineData: \{ mimeType: mimeType, data: imageData \}/);
assert.match(app, /data-ai-attach="image">Image/);
assert.match(app, /data-ai-attach="audio">Voice note or audio file/);
assert.match(app, /data-ai-attach="video">Video/);
assert.match(app, /imageInput\.type="file"/);
assert.match(app, /audioInput\.type="file"/);
assert.match(app, /videoInput\.type="file"/);
assert.match(app, /audioMediaId:voiceId\|\|undefined/);
assert.match(server, /const audioMediaId = String\(body\.audioMediaId/);
assert.match(server, /audio: audioAttachment/);
assert.match(server, /When a private voice note is attached, listen to the audio itself and respond to the actual spoken request/);
assert.ok(app.includes('var endpoint=imageData?"/api/ai/vision"'));
assert.match(app, /render\(1100,\.72\)/);
assert.doesNotMatch(app, /Image analysis · unavailable/);

// Presentation changes are shipped: the legacy 3D scene is replaced by the focus logo.
assert.match(index, /rizora-presentation-stability\.css/);
assert.match(index, /rizora-focus-logo\.js/);
assert.doesNotMatch(index, /rizora-3d-showcase\.css/);
assert.match(stability, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
assert.match(stability, /min-width:681px/);

console.log("RIZORA presentation security and live-route regression tests passed.");


// Production music generation requires configured durable media storage, not a local-only disk path.
assert.match(server, /storage\.publicStorage \|\| storage\.privateStorage/);
assert.doesNotMatch(server, /IS_PRODUCTION && !String\(process\.env\.RIZORA_MEDIA_ROOT/);

// Super Admin receives read-only connectivity checks; public provider config stays limited.
assert.match(server, /pathname === "\/api\/superadmin\/integrations\/health"/);
assert.match(server, /requireProductOperator\(res, user\)/);
assert.match(server, /async function buildRizoraIntegrationHealth/);
assert.match(server, /api\.groq\.com\/openai\/v1\/models/);
assert.match(server, /generativelanguage\.googleapis\.com\/v1beta\/models/);
assert.match(server, /api\.paystack\.co\/plan\?perPage=1/);
assert.match(server, /api\.elevenlabs\.io\/v1\/user/);
assert.match(server, /api\.replicate\.com\/v1\/account/);
assert.match(server, /api\.resend\.com\/domains/);
assert.match(server, /Paused until/);
assert.match(owner, /var endpoint="\/api\/superadmin\/integrations\/health"/);
assert.match(owner, /data-cmd-health-refresh/);

// Mobile interface typography must not split normal words into vertical letter stacks.
assert.match(stability, /Mobile text integrity/);
assert.match(stability, /overflow-wrap:normal!important/);
assert.match(stability, /word-break:normal!important/);
assert.match(index, /rizora-presentation-stability\.css\?v=20261217-mobile-ui-final/);
assert.ok(index.indexOf("rizora-presentation-stability.css") > index.indexOf("rizora-snap-notifications.css"));
assert.match(sw, /rizora-v2-shell-v121-public-experience/);
assert.match(sw, /rizora-presentation-stability\.css/);

assert.match(server, /sender domain is not verified/);
assert.match(stability, /\.rzp-track-copy/);

assert.match(owner, /Platform data loaded\. Checking connected services/);
assert.match(owner, /function refreshIntegrationHealth\(forceRefresh\)/);

assert.match(index, /rizora-v2-landing-mobile\.css\?v=20261218-system-white-glass-select/);
assert.match(sw, /rizora-v2-landing-mobile\.css/);
