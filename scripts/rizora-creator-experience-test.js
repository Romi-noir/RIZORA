"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

const core = read("rizora-v2.js");
const theme = read("rizora-theme.js");
const themeCss = read("rizora-theme.css");
const experience = read("rizora-v2-creator-experience.css");
const studio = read("rizora-v2-studio-page.js");
const studioTools = read("rizora-v2-studio-tools.js");
const media = read("rizora-v2-community-fixes.js");
const chatUi = read("rizora-v2-chat-ui.js");
const chatExtensions = read("rizora-v2-chat-extensions.js");
const growth = read("rizora-v2-growth.js");
const server = read("server.js");
const index = read("index.html");
const worker = read("service-worker.js");

const editor = core.slice(core.indexOf("function postMediaEditor("), core.indexOf("function wirePostMediaEditor("));
assert.ok(editor.includes('effects=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"]'), "Create must expose all ten effects.");
assert.ok(editor.includes('data-media-effect="') && editor.includes("aria-pressed="), "Create effect choices must be accessible controls.");
for (const label of ["none:\"None\"","blur:\"Blur\"","glow:\"Glow\"","vhs:\"VHS\"","grain:\"Film Grain\"","\"slow-zoom\":\"Slow Zoom\"","shake:\"Camera Shake\"","mirror:\"Mirror\"","fisheye:\"Fisheye\"","sparkle:\"Sparkle\""]) {
  assert.ok(editor.includes(label), "Missing Create effect label: " + label);
}
for (const selector of [".rz-media-effect-glow",".rz-media-effect-vhs",".rz-media-effect-grain",".rz-media-effect-slow-zoom",".rz-media-effect-shake",".rz-media-effect-sparkle"]) {
  assert.ok(experience.includes(selector), "Missing styled Create effect: " + selector);
}
assert.ok(experience.includes("@keyframes rzCreatorMediaShake") && experience.includes("@keyframes rzCreatorMediaZoom"), "Create motion effects must render.");
assert.ok(experience.includes("prefers-reduced-motion"), "Create effects must respect reduced-motion preferences.");

assert.ok(media.includes("async function mediaRequest") && media.includes("window.RIZORA_CSRF_HEADERS"), "AI image/video requests must use shared CSRF headers.");
assert.ok(media.includes("X-RIZORA-CSRF-Token") && media.includes("retryHeaders"), "AI media requests must retry once with a fresh server-issued CSRF token.");
assert.ok(media.includes("async function generateImage") && media.includes("async function generateAiVideo") && media.includes("function generateVideo"), "AI image, AI video and local visualizer actions must be wired.");
assert.ok(media.includes("canvas.captureStream(30)") && media.includes("recorder.ondataavailable") && media.includes("recorder.onstop"), "The visualizer must record its canvas stream.");
assert.ok(media.includes("var canvas=document.createElement(\"canvas\")") && media.includes("function draw()") && media.includes("ctx.fillRect(0,0,w,h)") && media.includes("getByteFrequencyData") && !media.includes("var next=drawArtwork(prompt,frame)"), "The visualizer must reuse a single canvas and draw audio-reactive frames.");
assert.ok(media.includes("function videoFilename(blob,base)") && media.includes('videoFilename(mediaState.videoBlob,"rizora-ai-video")') && media.includes('videoFilename(mediaState.videoBlob,"rizora-visualizer")'), "Downloaded video extensions and filenames must match their actual media container.");

assert.ok(core.includes("function chatMessageMediaMarkup(message)"), "Messages must have a type-aware attachment renderer.");
for (const marker of ['type==="image"','type==="video"','type==="voice"','type==="audio"']) assert.ok(core.includes(marker), "Missing message media type: " + marker);
assert.ok(core.includes('id="rzChatBack"') && core.includes('classList.remove("has-open-chat")'), "Mobile chat must return to the inbox.");
assert.ok(core.includes('id="rzChatSearch"') && core.includes("rzChatSearch"), "Messages must offer conversation search.");
assert.ok(core.includes('function wireChatCamera()') && core.includes("rzChatCaptureStory") && core.includes("rzChatCapturePost"), "Chat camera must hand off media to reviewable Story/Post drafts.");
assert.ok(core.includes("Prepare for NOIR") && core.includes("Studio Drop") && core.includes("state.aiPrefill"), "Selected chat text must have opt-in, review-before-send NOIR/Studio handoffs.");
assert.ok(core.includes("data-chat-route=\"communities\"") && core.includes("data-chat-route=\"channels\""), "Messages must offer creator and topic discovery routes.");
assert.ok(chatUi.includes("rzGroupCreate") && chatUi.includes("Create group"), "Group creation must be available in Messages.");
assert.ok(chatUi.includes("/api/v2/groups") && chatUi.includes("/api/v2/calls"), "Group and call UI must use registered routes.");
assert.ok(core.includes("imagePreviewDataUrl") && core.includes("delete copy.imagePreviewDataUrl") && core.includes("rz-ai-attachment-preview"), "NOIR image previews must not persist base64 data in recent chat history.");

assert.ok(growth.includes("async function handleInboxMessageRoutes") && growth.includes('path === "/api/v2/messages"') && growth.includes('path === "/api/v2/messages/groups"'), "Authenticated direct inbox and group creation endpoints must exist.");
assert.ok(server.includes('const { handleRizoraGrowth, publishDueSchedules } = require("./rizora-v2-growth");') && server.includes("if (await handleRizoraGrowth({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;"), "The main backend dispatcher must invoke authenticated inbox and growth routes.");
const inboxDispatchOrder=server.indexOf("if (await handleRizoraGrowth("), genericV2DispatchOrder=server.indexOf("if (await handleRizoraV2(");
assert.ok(inboxDispatchOrder>=0 && genericV2DispatchOrder>inboxDispatchOrder, "Inbox routes must be dispatched before the generic V2 router.");
assert.ok(growth.includes("inboxBlocked") && growth.includes("replyTo") && growth.includes("readBy"), "Inbox threads must enforce privacy and track replies/read state.");
assert.ok(chatExtensions.includes("handleRizoraChatExtensions") && chatExtensions.includes("/api/v2/groups") && chatExtensions.includes("/api/v2/calls"), "Group and call backend handlers must be present.");

assert.ok(core.includes("function openRizoraAccountMenu") && core.includes("renderLogoutConfirmation"), "The account menu and logout confirmation must be wired.");
assert.ok(core.includes('data-rz-account-action="logout"') && core.includes('api("/api/auth/logout"'), "Logout must call the authenticated endpoint.");
assert.ok(core.includes("rzProfileMore") && core.includes("pfAvatarFile") && core.includes("pfBannerFile"), "Profile must expose account options and editable media.");

assert.ok(!studio.includes("focusStudioFeature") && !studio.includes("host.scrollTo("), "Studio tabs must not auto-scroll into feature sections.");
assert.ok(studio.includes("function resetStudioScroll") && studio.includes("panel.hidden=panel.getAttribute('data-rzs-panel')!==id"), "Studio must show one feature room and reset its local scroll.");
assert.ok(!studio.includes("subtree:true"), "Studio must not observe every nested DOM mutation.");
assert.ok(studioTools.includes("observer.observe(content,{childList:true})") && !studioTools.includes("observer.observe(content,{childList:true,subtree:true})"), "Studio tools must use a shallow observer.");
assert.ok(experience.includes(".rzs-feature-page[hidden]") && experience.includes("Typography guardrails"), "Studio and typography fixes must be styled.");

assert.ok(experience.includes("--rzx-bg:#100d17") && experience.includes("--rzx-accent:#b995ef"), "Dark Creator Experience surfaces must use RIZORA graphite-violet tokens.");
assert.ok(experience.includes("backdrop-filter:blur(20px) saturate(145%)") && experience.includes("color-scheme:dark"), "Dark selectors must use transparent glass.");
assert.ok(!read("rizora-v2.css").includes(".rz-avatar-wrap:has(.rz-live-badge)"), "The retired red LIVE avatar halo must remain removed.");
assert.ok(index.includes("rizora-v2-creator-experience.css?v=20261228-create-messages-studio"), "The Creator Experience stylesheet must load.");
assert.ok(index.indexOf("rizora-v2-creator-experience.css") > index.indexOf("rizora-theme.css"), "Creator Experience styles must load after the shared theme.");
assert.ok(index.includes("rizora-v2.js?v=20261229-social-stories-trial-topics-v1"), "The current app script must use its release asset version.");
assert.ok(index.includes("rizora-v2-studio-tools.js?v=20261228-studio-observer-v2"), "Studio tools must use the observer repair version.");
assert.ok(worker.includes("v131-device-picker-chat-repairs") && worker.includes("rizora-v2-creator-experience.css?v=20261228-create-messages-studio"), "Offline shell must cache the new Creator Experience stylesheet.");
assert.ok(server.includes('"rizora-v2-creator-experience.css"'), "The server static allowlist must serve the new stylesheet.");
assert.ok(theme.includes('return "system"') && themeCss.includes("#100d17"), "System appearance must remain the default while Black remains an option.");
const communityTheme = read("rizora-v2-community-fixes.js");
const settingsTheme = read("rizora-v2-modern-ui.js");
assert.ok(communityTheme.includes('||"system"') && communityTheme.includes('data-rz-profile-theme="system"') && !communityTheme.includes("Black is the default") && settingsTheme.includes('||"system"') && settingsTheme.includes('indexOf(currentTheme)<0)currentTheme="system"') && !settingsTheme.includes("Black is the default"), "Profile and Settings must preserve System as the first-launch appearance.");


const workPage = read("work-with-rizora.html");
const vercel = read("vercel.json");
const sitemap = read("sitemap.xml");
const verification = read("verification.html");
const verificationFallback = read("www/verification/index.html");
const notifications = read("rizora-snap-notifications.js");
const manifest = read("manifest.json");
const renderConfig = read("render.yaml");
const envExample = read(".env.example");
assert.ok(workPage.includes("mailto:rizora.hq@gmail.com?subject=Work%20with%20RIZORA") && workPage.includes('id="copyEmail"'), "Work with RIZORA must provide a working email and copy action.");
assert.ok(workPage.includes(">rizora.hq@gmail.com</a>") && workPage.includes('email="rizora.hq@gmail.com"') && !workPage.includes("official@rizora.com.ng"), "Visible, copy and mailto contact details must all use the verified RIZORA HQ address.");
assert.ok(workPage.includes("/rizora-mark.webp") && !workPage.includes("rizora-r-emblem.svg"), "Work with RIZORA must use the official logo.");
assert.ok(vercel.includes('"/work-with-rizora"') && vercel.includes('"/work-with-rizora.html"') && server.includes('"/work-with-rizora.html"'), "Work with RIZORA route must resolve through Vercel and the backend.");
assert.ok(sitemap.includes("https://rizora.com.ng/work-with-rizora"), "Work with RIZORA must be discoverable in the sitemap.");
assert.ok(verification.includes("getVerificationCsrfToken") && verification.includes("X-CSRF-Token") && verification.includes("X-RIZORA-CSRF-Token") && verification.includes("requestCard.replaceChildren()"), "Verification must use safe status rendering and retry once with a fresh CSRF token.");
assert.ok(verification.includes("window.RIZORA_API_BASE || window.location.origin") && !verification.includes(".onrender.com") && verificationFallback.includes("window.RIZORA_API_BASE || window.location.origin") && !verificationFallback.includes(".onrender.com"), "Public verification pages must use same-origin API routing and hide infrastructure hostnames.");
assert.ok(index.includes("window.RIZORA_API_BASE=window.location.origin") && !index.includes(".onrender.com"), "The public homepage must use same-origin API routing without disclosing infrastructure hostnames.");
assert.ok(verificationFallback.includes("getVerificationCsrfToken") && verificationFallback.includes("X-CSRF-Token"), "The fallback verification page must preserve secure form submission.");
assert.ok(index.includes('class="rz-boot-animation" src="/rizora-mark.webp"') && !index.includes("/assets/rizora-r-emblem.svg"), "The boot experience must use the official RIZORA mark.");
assert.ok(notifications.includes('DEFAULT_AVATAR="/rizora-mark.webp"') && notifications.includes('badge:"/rizora-mark.webp"'), "System notification avatars and badges must use the official mark.");
assert.ok(manifest.includes("/rizora-mark.webp") && !manifest.includes("rizora-r-emblem.svg"), "The installable app manifest must use the official mark.");
assert.ok(renderConfig.includes("GROQ_VISION_MODEL") && renderConfig.includes("GEMINI_API_KEY") && renderConfig.includes("FAL_KEY") && renderConfig.includes("REPLICATE_API_TOKEN") && renderConfig.includes("LIVEKIT_URL") && renderConfig.includes("LIVEKIT_API_SECRET"), "Render blueprint must declare the existing AI, media and call environment variables.");
assert.ok(envExample.includes("GROQ_VISION_MODEL=qwen/qwen3.8-27b") && envExample.includes("GEMINI_API_KEY=") && envExample.includes("FAL_KEY=") && envExample.includes("REPLICATE_API_TOKEN="), "The local environment template must document AI and media variables without secrets.");

console.log("RIZORA Creator Experience: Create effects, media CSRF, inbox media, group/call APIs, account controls, Studio isolation and graphite-violet styling: PASS");
