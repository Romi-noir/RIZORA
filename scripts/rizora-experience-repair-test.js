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
const chatCss = read("rizora-chatroom.css");
const chatCss = read("rizora-chatroom.css");
const layout = read("rizora-v2-layout-repair.css");
const favour = read("favour-studio.css");
const index = read("index.html");
const manifest = JSON.parse(read("manifest.json"));
const worker = read("service-worker.js");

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
assert.ok(index.includes("20261228-studio-scroll-lock-v2"));
assert.ok(index.includes("20261228-noir-chat-image-v1"));
assert.ok(index.includes("audio-readiness-v2"));
assert.ok(index.includes("livekit-fallback-v1"));
assert.ok(index.includes("project-import-word-wrap-v2"));
assert.equal(manifest.icons.length, 1);
assert.ok(manifest.icons[0].src.includes("rizora-mark-v4"));
assert.ok(worker.includes("rizora-v2-shell-v122-noir-chat-studio"));
for (const key of [
  "20261228-noir-chat-image-v1",
  "network-errors-v1",
  "audio-readiness-v2",
  "livekit-fallback-v1",
  "20261228-studio-scroll-lock-v2",
  "theme-aware-production-v4",
  "project-import-word-wrap-v2"
]) assert.ok(worker.includes(key), "Service worker is missing refreshed asset: " + key);

// Chat list, attached-image previews, vision fallback and interaction states must stay connected.
const visionStart = server.indexOf('if (method === "POST" && pathname === "/api/ai/vision")');
const visionEnd = server.indexOf('pathname === "/api/ai/chat"', visionStart);
const visionRoute = server.slice(visionStart, visionEnd);
assert.ok(visionRoute.includes("GROQ_API_KEY") && visionRoute.includes("qwen/qwen3.8-27b"), "NOIR image analysis must use the configured vision-capable primary service.");
assert.ok(visionRoute.includes("gemini-3.7-flash") && visionRoute.includes("GEMINI_API_KEY"), "NOIR image analysis must keep its optional secondary fallback.");
assert.ok(visionRoute.includes("image_url") && visionRoute.includes("inlineData"), "Both vision request paths must pass the image bytes to the model.");
assert.ok(visionRoute.includes("{ success: true, reply: reply }") && !visionRoute.includes("provider:") && !visionRoute.includes("model:"), "The image-analysis response must not expose provider or model details.");
assert.ok(core.includes("rz-ai-attachment-preview") && core.includes("imagePreview:imagePreviewData"), "NOIR must show the selected image and retain it in the visible conversation bubble.");
assert.ok(core.includes("delete copy.imagePreview"), "Inline image bytes must not be copied into persistent recent-chat storage.");
assert.ok(core.includes("rz-chat-list-screen") && core.includes("data-chat-list-tab") && core.includes("rz-chat-list-unread"), "The chat list must use the live-backed chatroom design and category tabs.");
assert.ok(core.includes("rz-chat-attachment-image") && core.includes("mediaMarkup"), "Real chat images and other media must render in the conversation thread.");
assert.ok(theme.includes("-webkit-tap-highlight-color:transparent") && theme.includes("background-color:transparent!important"), "Dark-theme controls must not flash opaque white on tap.");
assert.ok(chatCss.includes(".rz-presence-dot,.rz-presence-dot.online{display:none!important"), "The animated live/presence ring must be removed.");
assert.ok(studio.includes("panel.inert=hidden") && studio.includes("focusMountedStudio"), "Studio must isolate hidden rooms and wait for its workspace before switching.");
assert.ok(layout.includes("Final Music Studio contract") && layout.includes("overflow-y:auto!important"), "Music Studio must retain a single working vertical scroll host.");

// Chat list, image previews, vision fallback and theme interaction stay connected.
const visionStart = server.indexOf('if (method === "POST" && pathname === "/api/ai/vision")');
const visionEnd = server.indexOf('pathname === "/api/ai/chat"', visionStart);
const visionRoute = server.slice(visionStart, visionEnd);
assert.ok(visionRoute.includes("GROQ_API_KEY") && visionRoute.includes("qwen/qwen3.8-27b"), "NOIR image analysis must use the configured vision primary.");
assert.ok(visionRoute.includes("GEMINI_API_KEY") && visionRoute.includes("gemini-3.7-flash"), "NOIR image analysis must retain its optional fallback.");
assert.ok(visionRoute.includes("image_url") && visionRoute.includes("inlineData"), "Both vision request paths must submit the image itself.");
assert.ok(visionRoute.includes("{ success: true, reply: reply }") && !visionRoute.includes("provider:") && !visionRoute.includes("model:"), "The NOIR response must not expose model/provider labels.");
assert.ok(core.includes("rz-ai-attachment-preview") && core.includes("imagePreview:imagePreviewData"), "NOIR attachments must render a real preview in the composer and conversation.");
assert.ok(core.includes("delete copy.imagePreview"), "Large inline images must not be written into persistent recent-chat records.");
assert.ok(core.includes("rz-chat-list-screen") && core.includes("data-chat-list-tab") && core.includes("rz-chat-list-unread"), "The chat list must use the live-backed chatroom layout and category tabs.");
assert.ok(core.includes("rz-chat-attachment-image") && core.includes("mediaMarkup"), "Real conversation media must render in chat bubbles.");
assert.ok(theme.includes("-webkit-tap-highlight-color:transparent") && theme.includes("background-color:transparent!important"), "Dark-theme controls must not flash white on tap.");
assert.ok(chatCss.includes(".rz-presence-dot,.rz-presence-dot.online{display:none!important"), "The animated live/presence ring must be hidden.");
assert.ok(studio.includes("panel.inert=hidden") && studio.includes("focusMountedStudio"), "Studio must isolate inactive panels and wait for the rendered workspace.");
assert.ok(layout.includes("Final Music Studio contract") && layout.includes("overflow-y:auto!important"), "Music Studio must keep a dedicated vertical scroll owner.");

console.log("RIZORA experience repair regression tests: PASS");
