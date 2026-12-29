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
const scrollFix = read("rizora-studio-scroll-fix.css");
const server = read("server.js");
const seo = read("rizora-seo.js");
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
assert.ok(pageJs.includes("root.__rzStudioWiredPage===currentPageRoot"), "Studio controls must rewire when the content container receives a new Studio page instance.");

const navigation = core.slice(core.indexOf("function navigateView("), core.indexOf("window.RIZORA_GOTO"));
assert.ok(navigation.includes("renderView()") && !navigation.includes("shell();"), "In-app navigation must update the existing workspace instead of rebuilding the full document shell.");
assert.ok(navigation.includes("load({refreshAccount:false})"), "Workspace navigation must reuse the authenticated user instead of refetching account state on every click.");
assert.ok(core.includes("var refreshAccount=options.refreshAccount!==false"), "Workspace refresh must support a fast path for the selected view.");
assert.ok(layoutRepair.includes("RIZORA Music Studio — design system refresh") && layoutRepair.includes(".rzs-feature-symbol") && layoutRepair.includes(".rzp-playlist-art"), "Music Studio must use the refreshed themed controls and non-black icon/artwork surfaces.");
assert.ok(index.includes("20261229-social-stories-trial-topics-v1") && index.includes("20261224-studio-scroll-owner-v1"), "The current workspace shell and Studio visual assets must be cache-busted.");
assert.ok(!pageJs.includes("Audius tracks"), "Music Studio catalog copy must stay provider-neutral.");

assert.ok(pageJs.includes("data-rzs-open-releases") && pageJs.includes("data-rzs-open-deals") && pageJs.includes("data-rzs-open-hub"), "Studio shortcuts must expose their connected app actions.");
assert.match(pageCss, /\.rzs-feature-mount\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, "Studio feature cards must use balanced desktop columns.");
assert.match(pageCss, /@media\(max-width:780px\)\{\s*\.rzs-feature-mount\{grid-template-columns:minmax\(0,1fr\)/, "Studio feature cards must stack on mobile.");
assert.match(pageCss, /\.rzs-feature-mount>\.rzda-studio[\s\S]*grid-column:1\/-1/, "The DAW must span the full feature mount.");
assert.ok(index.includes("rizora-v2-studio-page.css?v=20261223-creator-workspace-live-ai"), "The manual/song workspace stylesheet must be cache-busted.");
assert.ok(index.includes("rizora-v2-studio-page.js?v=20261224-studio-scroll-owner-v1"), "The Studio song generation module must be cache-busted.");
assert.ok(index.includes('rizora-v2-layout-repair.css?v=20261224-studio-scroll-owner-v1'), "The final layout polish layer must load after the app styles.");
assert.ok(layoutRepair.includes("grid-template-columns: 200px minmax(0, 1fr) !important;") && layoutRepair.includes("max-width: 1380px"), "Laptop widths must reclaim the right rail for the main Studio workspace.");
assert.ok(layoutRepair.includes("RIZORA Music Studio: feature tabs switch isolated rooms") && layoutRepair.includes("height:clamp(500px,calc(100dvh - 150px),980px)!important;") && layoutRepair.includes("body.rz-app-open .rzda-studio"), "Studio must use a contained frame with feature-local scrolling.");
assert.ok(pageJs.includes("function ensureStudioScrollHost") && pageJs.includes("function resetStudioScroll(root,id)") && pageJs.includes("resetStudioScroll(root,feature)") && !pageJs.includes("focusStudioFeature") && !pageJs.includes("host.scrollTo("), "Switching Studio tabs must keep the app scroll host in place and reset only the active feature panel.");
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
assert.ok(dawCss.includes(".rzda-tool-buttons .rzda-action") && dawCss.includes("overflow-wrap: normal !important") && dawCss.includes("word-break: normal !important") && dawCss.includes("white-space:normal") && dawCss.includes("@media (max-width: 370px)"), "Manual Production Add to Project actions must wrap cleanly on desktop and narrow mobile screens.");
assert.ok(dawCss.includes('html[data-rizora-theme="light"] body.rz-app-open .rzda-studio') && dawCss.includes('html[data-rizora-theme="dark"] body.rz-app-open .rzda-studio'), "Manual Production must follow System, White and Black appearance settings.");
assert.ok(index.includes('<link rel="stylesheet" href="/rizora-v2-studio-daw.css?v=20261223-theme-aware-production-v4">'), "The theme-aware DAW stylesheet must load through a valid link tag.");
const externalAssetTags=[...index.matchAll(/<(?:script|link)\b[^>]*>/gi)].map(match=>match[0]).filter(tag=>/\b(?:src|href)=/.test(tag));
assert.ok(externalAssetTags.every(tag=>/\b(?:src|href)="[^"]+"(?:\s|\/?>)/.test(tag)), "All linked scripts and stylesheets must have complete quoted asset URLs.");
assert.ok(index.includes('<script src="/rizora-v2-live-client.js?v=20261223-livekit-fallback-v1" defer></script>') && index.includes('<script src="/rizora-v2-music-ui.js?v=20261223-audio-readiness-v2" defer></script>'), "LiveKit and Music Studio modules must load as valid scripts.");
assert.ok(core.includes('id="rzLiveStartForm"') && core.includes('name="description"') && core.includes('name="tags"') && core.includes('/api/v2/live/start') && core.includes('RIZORA_LIVE_MEDIA.open(result.live.id,"host"'), "Create Room must submit a real room configuration and open its host control room.");
assert.ok(liveClient.includes("roomReactionAllowlist") && liveClient.includes("events.DataReceived") && liveClient.includes("publishRoomData") && liveClient.includes('topic:"rizora-room"'), "Live Space chat and reactions must use shared LiveKit data events, not static decorative UI.");
console.log("RIZORA video review: Studio tabs, artwork, independent player scroll and ad removal: PASS");


// Regression: #content owns vertical scrolling; Studio panels grow naturally.
assert.ok(layoutRepair.includes("body.rz-app-open:has(.rzs-page) > .rz-social-main > #content.rz-studio-scroll-host"), "Studio must use #content as its single scroll owner.");
assert.ok(layoutRepair.includes("overflow-y:auto!important;") && layoutRepair.includes("touch-action:pan-y!important;"), "The Studio scroll owner must accept native touch and wheel scrolling.");
assert.ok(layoutRepair.includes("#content.rz-studio-scroll-host > .rzs-page") && layoutRepair.includes("height:auto!important;") && layoutRepair.includes("overflow:visible!important;"), "Studio page and feature panels must grow naturally instead of clipping.");
assert.ok(pageJs.includes("panel.scrollTop=0") && !pageJs.includes("host.scrollTo({top:Math.max(0,target)"), "Feature tab changes must scroll the selected feature panel only.");
assert.ok(core.includes("var restoredScrollTop=currentContent?currentContent.scrollTop:0") && core.includes("if(nextContent)nextContent.scrollTop=restoredScrollTop"), "Background workspace refreshes must preserve the user's scroll position.");
assert.ok(index.includes("20261224-studio-scroll-owner-v1") && worker.includes("20261224-studio-scroll-owner-v1"), "The Studio scroll fix must be cache-busted in HTML and the service worker.");
console.log("RIZORA Studio single-owner scrolling regression: PASS");

const info = read("info.html");
const homePage = read("index.html");
const visibleCopy = source => source.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
assert.ok(info.includes("CREATE. CONNECT. GROW."), "The public Info Hub must use the official RIZORA tagline.");
assert.ok(homePage.includes("CREATE. CONNECT. GROW."), "The public homepage metadata and intro must use the official RIZORA tagline.");
for (const handle of ["@romi.noir", "@rominoir01", "@RoMiNoir01", "@official_rizora.hq", "@rizora.hq", "@Rizora_hq"]) {
  assert.ok(!visibleCopy(info).includes(handle) && !visibleCopy(homePage).includes(handle), "Public page labels must not expose social usernames: " + handle);
}
for (const competitor of ["BandLab", "Audius", "Spotify", "TikTok-style", "Snapchat", "WhatsApp", "Cloudinary", "Vercel", "Render", "Resend", "Cloudflare"]) {
  assert.ok(!info.toLowerCase().includes(competitor.toLowerCase()), "Public Info Hub copy must remain RIZORA-only: " + competitor);
}
for (const unsupportedClaim of ["zero downtime", "full copyright ownership", "low-latency edge nodes", "real organic reach"]) {
  assert.ok(!info.toLowerCase().includes(unsupportedClaim.toLowerCase()), "Public Info Hub must not make unsupported guarantees: " + unsupportedClaim);
}
assert.ok(seo.includes("${base}/info") && seo.includes("${base}/romi-noir"), "The generated sitemap must include the public Info Hub and founder profile.");
assert.ok(worker.includes("rizora-v2-shell-v130-social-stories-trial-topics") && worker.includes("20261224-studio-scroll-owner-v1") && worker.includes("20261229-creator-tools-v1"), "The service worker must refresh the Studio and Audio Engine assets.");
assert.ok(index.includes("rizora-studio-scroll-fix.css?v=20261229-scroll-owner-v2") && pageJs.includes("host.classList.add('rz-studio-scroll-host')"), "Music Studio must activate the outer scroll host and load the current repair layer.");
assert.ok(scrollFix.includes("#content.rz-studio-scroll-host>.rzs-page") && scrollFix.includes("height:auto!important") && scrollFix.includes("overflow:visible!important"), "The page and feature rooms must grow naturally while #content owns scrolling.");

