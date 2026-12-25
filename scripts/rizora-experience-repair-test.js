"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

const server = read("server.js");
const proxy = read("api/ai/chat.js");
const music = read("rizora-v2-music-ui.js");
const media = read("rizora-v2-media.js");
const studio = read("rizora-v2-studio-page.js");
const daw = read("rizora-v2-studio-daw.js");
const dawCss = read("rizora-v2-studio-daw.css");
const live = read("rizora-v2-live-client.js");
const owner = read("rizora-owner-command-center.js");
const core = read("rizora-v2.js");
const finishAuthStart = core.indexOf("async function finishAuth");
const finishAuthEnd = core.indexOf('$("verifyOtp").onclick', finishAuthStart);
const finishAuthSource = core.slice(finishAuthStart, finishAuthEnd);
assert.ok(finishAuthSource.includes("shell();") && finishAuthSource.indexOf("shell();") < finishAuthSource.indexOf("load().catch"), "Password and OTP sign-in must render the app before waiting for workspace APIs.");
assert.ok(!finishAuthSource.includes("await load()"), "Post-login UI must not block on optional workspace hydration.");
const googleStart = core.indexOf("google.accounts.id.initialize");
const googleEnd = core.indexOf("google.accounts.id.renderButton", googleStart);
const googleAuthSource = core.slice(googleStart, googleEnd);
assert.ok(googleAuthSource.includes("shell();") && googleAuthSource.indexOf("shell();") < googleAuthSource.indexOf("return load()"), "Google sign-in must open the workspace before hydration completes.");
const bootStart = core.lastIndexOf("async function boot()");
const bootSource = core.slice(bootStart);
assert.ok(bootSource.includes("shell();") && bootSource.includes("load().then(function(loaded)"), "Restored sessions must show the workspace while profile and home data load.");
assert.ok(!bootSource.includes("await load()"), "Initial session restoration must not block first workspace paint.");

const theme = read("rizora-theme.css");
const layout = read("rizora-v2-layout-repair.css");
const favour = read("favour-studio.css");
const index = read("index.html");
const manifest = JSON.parse(read("manifest.json"));
const worker = read("service-worker.js");
const globalUi = read("rizora-v2-global-ui.js");
const info = read("info.html");

// NOIR must try native audio understanding with realistic response windows.
assert.ok(server.includes("GEMINI_AUDIO_MODEL"));
assert.ok(server.includes("Listen to the attached voice note itself"));
assert.ok(server.includes("AbortSignal.timeout(24000)"));
assert.ok(server.includes("AbortSignal.timeout(12000)"));
assert.ok(server.includes("AbortSignal.timeout(15000)"));
assert.ok(proxy.includes("AbortSignal.timeout(55000)"));

// A readiness probe outage must not prevent the actual authenticated generator request.
assert.ok(music.includes("You can still try generating"));
assert.ok(music.includes("button.disabled=false"));

// Media and Studio request paths must not leak generic browser network errors.
assert.ok(media.includes("RIZORA could not reach media storage"));
assert.ok(studio.includes("RIZORA could not reach media generation"));

// Manual Production actions must be understandable and labels must wrap at word boundaries.
assert.ok(daw.includes("Attach audio from device"));
assert.ok(daw.includes("Choose an audio file from your device"));
assert.ok(daw.includes("Generated track"));
assert.ok(daw.includes("Beat sketch"));
assert.ok(dawCss.includes("overflow-wrap: normal !important"));
assert.ok(dawCss.includes("word-break: normal !important"));
assert.ok(dawCss.includes("@media (max-width: 370px)"));

// Live Spaces can recover from one unavailable SDK host; CSP must permit the fallback.
assert.ok(live.includes("unpkg.com/livekit-client@2.26.3"));
assert.ok(server.includes("https://cdn.jsdelivr.net https://unpkg.com"));

// Favour receives the dedicated design workspace, not Command Centre permissions.
assert.ok(server.includes("function isProductOperator(user)"));
assert.ok(server.includes("return isSuperAdmin(user);"));
assert.ok(server.includes("!isRestrictedAdmin(user)"));
assert.ok(server.includes('normalizeUsername(studioUser.username) === "favour"'));
assert.ok(server.includes("studioUser.restrictedAdmin === true"));
assert.ok(owner.includes('return Boolean(user&&user.role==="super_admin")'));
assert.ok(core.includes('mobile.push({id:"favour-studio",label:"Your Studio",icon:"studio"})'));

// Shared theme/layout work is present without changing the System/White/Black theme model.
assert.ok(theme.includes("RIZORA experience surfaces — shared System / White / Black theme contract"));
assert.ok(layout.includes("RIZORA Creator OS — shared desktop and mobile interaction finish"));
assert.ok(favour.includes(".fs-card:hover"));
assert.ok(favour.includes("@media(max-width:560px)"));

// Browser and installed-app icon metadata use the current RIZORA mark and fresh cache keys.
assert.ok(index.includes("rizora-mark.webp?v=20261223-rizora-mark-v4"));
assert.ok(index.includes("rizora-manifest-v4"));
assert.ok(index.includes("20261224-studio-scroll-owner-v1"));
assert.ok(index.includes("20261224-studio-navigation-flow-v2"));
assert.ok(index.includes("audio-readiness-v2"));
assert.ok(index.includes("livekit-fallback-v1"));
assert.ok(index.includes("project-import-word-wrap-v2"));
assert.equal(manifest.icons.length, 1);
assert.ok(manifest.icons[0].src.includes("rizora-mark-v4"));
assert.ok(worker.includes("rizora-v2-shell-v118-launch-readiness"));
for (const key of [
  "20261224-studio-navigation-flow-v2",
  "network-errors-v1",
  "audio-readiness-v2",
  "livekit-fallback-v1",
  "20261224-studio-scroll-owner-v1",
  "theme-aware-production-v4",
  "project-import-word-wrap-v2"
]) assert.ok(worker.includes(key), "Service worker is missing refreshed asset: " + key);


// Public landing content must be available before JavaScript, and the rendered
// landing must retain the same launch-critical product, access and trust details.
assert.match(index, /<title>RIZORA — Creator OS for Social, Music &amp; AI \| RoMi Noir<\/title>/);
assert.ok(index.includes('name="description" content="RIZORA is the Creator OS'));
assert.ok(index.includes('property="og:image" content="https://rizora.com.ng/assets/rizora-landing-splash.webp"'));
assert.ok(index.includes('name="twitter:image" content="https://rizora.com.ng/assets/rizora-landing-splash.webp"'));
assert.ok(index.includes('href="/assets/rizora-r-emblem.svg"'));
assert.ok((index.match(/<details><summary>/g)||[]).length===5, "The static landing must expose five semantic FAQs.");
for (const key of [
  "Main Creator OS workspace screenshot",
  "NOIR strategy session screenshot",
  "analytics dashboard screenshot",
  "Growth missions and boosts",
  "Creator campaigns and opportunities",
  "NOIR ®",
  "TikTok, Instagram or X",
  "Add to Home Screen",
  "Ajiboye Hallelujah Oluwaromi",
  "support@rizora.com.ng",
  "[TODO:"
]) assert.ok(index.includes(key), "Static launch page is missing: "+key);
assert.ok(index.includes('href="/signup">Create your account</a>'));
assert.ok(index.includes('href="/login">Log in to RIZORA</a>'));
assert.ok(index.includes('href="/info">RIZORA Info Hub</a>'));
assert.ok(index.includes('allow JavaScript for rizora.com.ng'));
assert.ok(index.includes('href="/signup">Create your account</a>') && index.includes('href="/login">Log in to RIZORA</a>'), "The no-JavaScript fallback must keep direct signup and login links.");
assert.ok(index.includes('launch=20261225-v1'));
assert.ok(worker.includes('launch=20261225-v1'));

// The interactive page repeats the product explanation and uses one primary signup CTA.
assert.ok(core.includes('Create your account <span aria-hidden="true">&rarr;</span>'));
assert.ok(core.includes('Growth missions and boosts'));
assert.ok(core.includes('Creator campaigns and opportunities') || core.includes('CAMPAIGNS AND OPPORTUNITIES'));
assert.ok(core.includes('What NOIR ® takes in'));
assert.ok(core.includes('RIZORA-native activity'));
assert.ok((core.match(/<details><summary>/g)||[]).length>=5, "The rendered landing must contain the five FAQ entries.");
assert.ok(core.includes('Beta tester feedback 01') && core.includes('Beta tester feedback 02'));
assert.ok(core.includes('[TODO: confirm support@rizora.com.ng before deployment]'));

// A known effect may never render as the JavaScript string "undefined".
for (const key of ['blur:"Blur"','glow:"Glow"','vhs:"VHS"','grain:"Film Grain"','shake:"Shake"','mirror:"Mirror"','fisheye:"Fisheye"','sparkle:"Sparkle"']) {
  assert.ok(core.includes(key), "Media editor is missing a display label: "+key);
}
assert.ok(core.includes('String(labels[name]||name.split("-").map(function(part)'));
assert.ok(core.includes('image.dataset.rzAvatarFallback="1"'));
assert.ok(core.includes('/assets/rizora-default-avatar.svg'));
assert.ok(globalUi.includes('rzCreatorDeskTop') && globalUi.includes('rz-global-top-button'));
assert.ok(index.includes('.rz-global-fab{display:none!important}') && index.includes('.rz-global-top-button{display:inline-flex!important}'));
assert.ok(index.includes('.rz-command-card .rz-command-icon') && index.includes('.rz-feature-showcase-slide .rz-feature-showcase-icon'));
assert.ok(info.includes('rizora-info-mobile-clearance') && info.includes('safe-area-inset-bottom'));

console.log("RIZORA experience repair regression tests: PASS");
