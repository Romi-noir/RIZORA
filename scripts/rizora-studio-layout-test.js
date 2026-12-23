"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

const pageCss = read("rizora-v2-studio-page.css");
const layoutRepair = read("rizora-v2-layout-repair.css");
const pageJs = read("rizora-v2-studio-page.js");
const core = read("rizora-v2.js");
const communityJs = read("rizora-v2-community-fixes.js");
const communityCss = read("rizora-v2-community-fixes.css");
const live = read("rizora-v2-live.js");
const index = read("index.html");
const worker = read("service-worker.js");
const server = read("server.js");
const studioTools = read("rizora-v2-studio-tools.js");
const dawCss = read("rizora-v2-studio-daw.css");
const liveClient = read("rizora-v2-live-client.js");
const vercelConfig = JSON.parse(read("vercel.json"));

// Studio feature rooms and tool actions must be wired to real handlers/routes.
for (const feature of ["beats", "player", "production", "voice", "releases", "collaboration", "library"]) {
  assert.ok(pageJs.includes("'" + feature + "'"), "Music Studio must include the " + feature + " workspace.");
}
assert.ok(pageJs.includes("pageRoot.addEventListener('click'"), "Studio feature navigation and action buttons must have a click handler.");
assert.ok(pageJs.includes("history.pushState({rizoraStudio:true,feature:feature}"), "Studio tabs must update deep-link routes.");
assert.ok(pageJs.includes("window.RIZORA_PLAYER.wire(root)"), "Studio must wire the music player controls.");
assert.ok(pageJs.includes("data-rzs-open-releases") && pageJs.includes("data-rzs-open-deals") && pageJs.includes("data-rzs-open-hub"), "Studio shortcuts must expose their connected app actions.");
assert.match(pageCss, /\.rzs-feature-mount\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, "Studio feature cards must use balanced desktop columns.");
assert.match(pageCss, /@media\(max-width:780px\)\{\s*\.rzs-feature-mount\{grid-template-columns:minmax\(0,1fr\)/, "Studio feature cards must stack on mobile.");
assert.match(pageCss, /\.rzs-feature-mount>\.rzda-studio[\s\S]*grid-column:1\/-1/, "The DAW must span the full feature mount.");
assert.ok(index.includes("rizora-v2-studio-page.css?v=20261223-creator-workspace-live-ai"), "The manual/song workspace stylesheet must be cache-busted.");
assert.ok(index.includes('<script src="/rizora-v2-live-client.js?v=20261223-livekit-fallback-v1" defer></script>') && index.includes('<script src="/rizora-v2-music-ui.js?v=20261223-audio-readiness-v2" defer></script>'), "LiveKit and Music Studio clients must be valid, loadable script tags.");
const scriptTags=[...index.matchAll(/<script\\b[^>]*>/gi)].map(match=>match[0]);
assert.ok(scriptTags.filter(tag=>tag.includes("src=")).every(tag=>/^<script src="[^"]+"(?:\\s+[^>]*)?>$/.test(tag)), "Every external JavaScript module must have a valid quoted src attribute.");
assert.ok(index.includes("rizora-v2-studio-page.js?v=20261223-media-network-errors-v1"), "The Studio song generation module must be cache-busted.");
assert.ok(index.includes('rizora-v2-layout-repair.css?v=20261223-experience-ui-v2'), "The final layout polish layer must load after the app styles.");
assert.ok(layoutRepair.includes("grid-template-columns: 200px minmax(0, 1fr) !important;") && layoutRepair.includes("max-width: 1380px"), "Laptop widths must reclaim the right rail for the main Studio workspace.");
assert.ok(layoutRepair.includes("body.rz-app-open .rzs-page") && layoutRepair.includes("height: auto !important;") && layoutRepair.includes("body.rz-app-open .rzda-studio"), "Studio pages and the DAW must use the main page scroller instead of nested fixed-height frames.");
assert.ok(pageJs.includes("function ensureStudioScrollHost") && pageJs.includes("function focusStudioFeature") && pageJs.includes("focusStudioFeature(root,pageRoot,feature)"), "Switching Studio tabs must focus the selected feature in the app scroll host.");
assert.ok(layoutRepair.includes("#content.rz-studio-scroll-host") && layoutRepair.includes("overflow-y: auto !important;") && layoutRepair.includes("overscroll-behavior-y: contain !important;"), "Music Studio must have one explicit vertical scroll host on desktop and mobile.");
assert.ok(layoutRepair.includes(".rz-profile-theme-buttons") && layoutRepair.includes("grid-template-columns: repeat(3, minmax(0, 1fr))"), "System, White and Black must render as a single three-way theme selector.");
assert.ok(studioTools.includes("Save a draft anytime.") && !studioTools.includes("Checking your plan…"), "The release panel must not remain on a permanent plan-check loading message.");

assert.ok(pageJs.includes('id="rzsBeatsToolsMount"')&&pageJs.includes("['#rzsMerge',beats]"),"AI Arrangement and beat/vocal merge must live in the AI & Beats panel.");
assert.ok(studioTools.includes('id="rzsVoiceFile"')&&studioTools.includes('id="rzsBeatFile"')&&studioTools.includes("function mergeAudio(root)"),"Voice Tools and AI & Beats share the same vocal take and beat merge state.");

// The LIVE ring should not be injected by avatar rendering or community decoration.
assert.ok(!core.includes("rz-avatar-live") && !core.includes("rz-live-badge"), "App avatar rendering must not inject a LIVE ring.");
assert.ok(!communityJs.includes("rz-avatar-live") && !communityCss.includes("rz-avatar-live"), "Community decoration and styles must not restore LIVE avatar rings.");

// Live Spaces allow any authenticated creator to host and support guest invitations.
const liveStart = live.slice(live.indexOf('if(path==="/api/v2/live/start"'), live.indexOf('if(path==="/api/v2/live/join"'));
assert.ok(liveStart.length > 0, "Live start route must exist.");
assert.doesNotMatch(liveStart, /hasPremium|800 followers|Premium subscription required/, "Live hosting must not be blocked by premium/follower gates.");
for (const route of ["/api/v2/live/invite", "/api/v2/live/invitations", "/api/v2/live/invitation/respond"]) {
  assert.ok(live.includes(route), "Live Space route must exist: " + route);
}

assert.ok(server.includes('Permissions-Policy", "geolocation=(), camera=(self), microphone=(self)'), "Live camera/microphone access must be allowed on RIZORA only.");
assert.ok(vercelConfig.headers.some(entry=>entry.headers.some(header=>header.key==="Permissions-Policy"&&header.value==="geolocation=(), camera=(self), microphone=(self)")), "Vercel must allow same-origin camera/microphone while keeping geolocation disabled.");
// Favor's media import/workspace modules remain part of the cache shell and are guarded by their own suite.
assert.ok(worker.includes('"/favour-studio.html"') && worker.includes('"/favour-studio.js"'), "Favor workspace assets must remain available.");
console.log("RIZORA Studio layout, navigation and Live Space tests: PASS");

assert.ok(!read("rizora-v2-player.js").includes("Orekelewa") && !read("rizora-v2-player.js").includes("rizora-ad-3-orekelewa"), "Orekelewa must not be included in the RIZORA player ad rotation.");
assert.ok(read("rizora-v2-player.js").includes("is-art-fallback"), "Broken artwork URLs must render a branded fallback rather than a blank tile.");
assert.ok(layoutRepair.includes(".rzp-track-list") && layoutRepair.includes(".rzp-queue-list") && layoutRepair.includes("overflow-y:auto!important"), "Music Player songs and queue must scroll independently from the persistent player dock.");
assert.ok(layoutRepair.includes(".rzs-feature-page[hidden]{display:none!important}") && layoutRepair.includes(".rzs-page{"), "Music Studio must switch feature rooms using the header tabs without scrolling into adjacent feature pages.");
assert.ok(dawCss.includes(".rzda-tool-buttons .rzda-action") && dawCss.includes("overflow-wrap:normal !important") && dawCss.includes("word-break:normal !important") && dawCss.includes("white-space:normal") && dawCss.includes("@media(max-width:370px)"), "Manual Production Add to Project actions must wrap at word boundaries on desktop and narrow mobile screens.");
assert.ok(dawCss.includes('html[data-rizora-theme="light"] body.rz-app-open .rzda-studio') && dawCss.includes('html[data-rizora-theme="dark"] body.rz-app-open .rzda-studio'), "Manual Production must follow the selected RIZORA light/dark theme.");
assert.ok(read("rizora-v2-studio-daw.js").includes("Attach audio from device") && read("rizora-v2-studio-daw.js").includes("Choose an audio file from your device"), "Manual Production must expose an accessible device file picker.");
assert.ok(liveClient.includes("unpkg.com/livekit-client@2.26.3"), "Live Spaces must have a fallback media SDK host if the primary CDN is unavailable.");
assert.ok(core.includes('mobile.push({id:"favour-studio",label:"Your Studio",icon:"studio"})'), "The Favour mobile navigation must expose its private Design Studio link.");
assert.ok(server.includes("https://cdn.jsdelivr.net https://unpkg.com"), "The Content Security Policy must allow the LiveKit fallback SDK host.");
assert.ok(read("rizora-v2-media.js").includes("RIZORA could not reach media storage"), "Device media upload network failures must be translated into a RIZORA message.");
assert.ok(pageJs.includes("RIZORA could not reach media generation"), "Studio AI media network failures must be translated into a RIZORA message.");
assert.ok(index.includes("rizora-mark.webp?v=20261223-rizora-mark-v4") && index.includes("rizora-manifest-v4"), "Chrome and the installable app must use the current versioned RIZORA mark.");
assert.ok(worker.includes("rizora-v2-shell-v113-experience-repair"), "The app shell cache must be rotated so browsers pick up the repaired client assets.");
assert.ok(core.includes('id="rzLiveStartForm"') && core.includes('name="description"') && core.includes('name="tags"') && core.includes('/api/v2/live/start') && core.includes('RIZORA_LIVE_MEDIA.open(result.live.id,"host"'), "Create Room must submit a real room configuration and open its host control room.");
assert.ok(liveClient.includes("roomReactionAllowlist") && liveClient.includes("events.DataReceived") && liveClient.includes("publishRoomData") && liveClient.includes('topic:"rizora-room"'), "Live Space chat and reactions must use shared LiveKit data events, not static decorative UI.");
console.log("RIZORA video review: Studio tabs, artwork, independent player scroll and ad removal: PASS");
