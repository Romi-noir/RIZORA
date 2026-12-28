"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");

const core=read("rizora-v2.js");
const studio=read("rizora-v2-studio-page.js");
const studioTools=read("rizora-v2-studio-tools.js");
const growth=read("rizora-v2-growth.js");
const media=read("rizora-v2-community-fixes.js");
const liveCss=read("rizora-v2-community-fixes.css");
const experience=read("rizora-v2-creator-experience.css");
const index=read("index.html");
const worker=read("service-worker.js");
const server=read("server.js");
const packageJson=JSON.parse(read("package.json"));

const effects=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"];
const editor=core.slice(core.indexOf("function postMediaEditor("),core.indexOf("function wirePostMediaEditor("));
assert.ok(editor.includes('effects=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"]'),"Create must expose all ten effect choices.");
assert.ok(editor.includes('data-media-effect="')&&editor.includes('aria-pressed='),"Create effect choices must be real accessible toggle controls.");
for(const label of ['none:"None"','blur:"Blur"','glow:"Glow"','vhs:"VHS"','grain:"Film Grain"','"slow-zoom":"Slow Zoom"','shake:"Camera Shake"','mirror:"Mirror"','fisheye:"Fisheye"','sparkle:"Sparkle"']){
  assert.ok(editor.includes(label),"Create is missing its visible effect name: "+label);
}
for(const selector of [".rz-media-effect-glow",".rz-media-effect-vhs",".rz-media-effect-grain",".rz-media-effect-slow-zoom",".rz-media-effect-shake",".rz-media-effect-sparkle"]){
  assert.ok(experience.includes(selector),"Create preview effect has no visual styling: "+selector);
}
assert.ok(experience.includes("@keyframes rzCreatorMediaShake")&&experience.includes("@keyframes rzCreatorMediaZoom"),"Create motion effects must be implemented.");
assert.ok(experience.includes("prefers-reduced-motion"),"Create motion effects must respect reduced-motion settings.");

assert.ok(media.includes("async function mediaRequest")&&media.includes("window.RIZORA_CSRF_HEADERS"),"AI image/video generation must use the shared CSRF header provider.");
assert.ok(media.includes("X-RIZORA-CSRF-Token")&&media.includes("retryHeaders"),"AI image/video generation must retry once with the fresh server-issued CSRF token.");
assert.ok(media.includes("async function generateImage")&&media.includes("async function generateAiVideo")&&media.includes("function generateVideo"),"Image, AI video and local visualizer actions must all have handlers.");
assert.ok(media.includes("canvas.captureStream(30)")&&media.includes("recorder.ondataavailable")&&media.includes("recorder.onstop"),"The local visualizer must record the canvas stream into a downloadable video.");
assert.ok(media.includes("drawArtwork(prompt,frame,canvas)"),"The visualizer must reuse its canvas instead of allocating a new canvas for every frame.");
assert.ok(media.includes("videoFilename"),"Generated video filenames must match their actual media container.");

assert.ok(core.includes("function chatMessageMediaMarkup(message)"),"Chat needs a type-aware media renderer.");
assert.ok(core.includes('type==="image"')&&core.includes('type==="video"')&&core.includes('type==="voice"'),"Chat must render photo, video and audio attachments by their actual type.");
assert.ok(core.includes('id="rzConversationSearch"')&&core.includes("rzConversationNoResults"),"Messages must offer working conversation filtering and a no-results state.");
assert.ok(core.includes('id="rzChatBack"')&&core.includes('classList.remove("has-open-chat")'),"Mobile chat must provide a working return-to-inbox control.");
assert.ok(!/var audio="";\s*if\(m\.mediaUrl&&!m\.isViewOnce\)/.test(core),"Chat must not place every uploaded attachment inside an audio element.");

assert.ok(!studio.includes("focusStudioFeature")&&!studio.includes("host.scrollTo("),"Music Studio tabs must not force-scroll to a feature panel.");
assert.ok(studio.includes("function resetStudioScroll")&&studio.includes("panel.hidden=panel.getAttribute('data-rzs-panel')!==id"),"Music Studio must show one selected feature room at a time.");
assert.ok(core.includes('classList.remove("rz-studio-scroll-host")')&&core.includes('removeAttribute("data-rz-studio-scroll-host")'),"Leaving Music Studio must release its dedicated scroll owner.");
assert.ok(experience.includes(".rzs-feature-page[hidden]"),"Inactive Studio rooms must remain hidden.");

assert.ok(media.includes('RIZORA LIVE')&&!media.includes('/assets/rizora-live.png'),"The misplaced Live Room image asset must not be injected into the Live page.");
assert.ok(liveCss.includes(".rz-live-banner-copy")&&!liveCss.includes(".rz-live-banner img{width:70px"),"The Live banner must use a compact text-only layout.");
assert.ok(experience.includes("html.dark body select")&&experience.includes("backdrop-filter:blur(20px) saturate(145%)"),"Dark-mode selectors must use transparent glass instead of white blocks.");
assert.ok(experience.includes("::selection")&&experience.includes("rgba(166,132,222,.34)"),"Text selection in dark mode must use a translucent glass tint.");

assert.ok(index.includes("rizora-v2-creator-experience.css?v=20261228-messages-glass-studio-v2"),"The new experience stylesheet must load after the shared theme.");
assert.ok(index.indexOf("rizora-v2-creator-experience.css")>index.indexOf("rizora-theme.css"),"The creator experience stylesheet must override legacy theme controls.");
assert.ok(index.includes("rizora-v2.js?v=20261228-messages-groups-v2")&&index.includes("rizora-v2-community-fixes.js?v=20261228-account-menu-brand-v2"),"Updated Creator and media scripts must be cache-busted.");
assert.ok(worker.includes("rizora-v2-shell-v126-messages-groups-studio")&&worker.includes("rizora-v2-creator-experience.css?v=20261228-messages-glass-studio-v2"),"The PWA shell must precache the refreshed Creator Experience styles.");
assert.ok(server.includes('"rizora-v2-creator-experience.css"'),"The server static allowlist must include the new stylesheet.");
assert.ok(packageJson.scripts.test.includes("rizora-creator-experience-test.js"),"The new regression suite must run as part of npm test.");


assert.ok(experience.includes("Typography guardrails: preserve complete glyph shapes"),"Typography regression guardrails must be present.");
assert.ok(experience.includes("line-height:1.12!important")&&experience.includes("letter-spacing:-.035em!important"),"Music Studio hero heading must not compress glyphs into clipped shapes.");
assert.ok(experience.includes("line-height:1.14!important")&&experience.includes("letter-spacing:-.028em!important"),"Public landing heading must keep complete letterforms.");
assert.ok(experience.includes("line-height:1.2!important")&&experience.includes("letter-spacing:-.025em!important"),"Command Centre heading must retain readable spacing.");
assert.ok(experience.includes("body.rz-app-open .rzda-tool-buttons .rzda-action")&&experience.includes("font-size:10.5px!important"),"Manual Production actions must keep readable, uncut labels on mobile.");
assert.ok(experience.includes(".rzda-timeline-track b")&&experience.includes("font-size:10px!important"),"Manual Production timeline labels must stay legible.");


assert.ok(growth.includes("async function handleInboxMessageRoutes")&&growth.includes('path === "/api/v2/messages"')&&growth.includes('path === "/api/v2/messages/groups"'),"The main inbox must have authenticated list and group-creation endpoints.");
assert.ok(growth.includes("inboxBlocked")&&growth.includes("Conversation not found."),"Message threads must enforce membership and block privacy.");
assert.ok(core.includes('data-message-filter="group"')&&core.includes("openNewMessageGroup")&&core.includes("isGroup=d.isGroup===true"),"The Messages UI must expose working Groups and group threads without sample chats.");
assert.ok(studioTools.includes("observer.observe(content,{childList:true})")&&!studioTools.includes("observer.observe(content,{childList:true,subtree:true})"),"Studio setup must not observe every nested control mutation.");
assert.ok(studioTools.includes("pageRoot.__rzsToolsAugmented"),"Studio tools must be augmented once per mounted Studio page.");
assert.ok(server.includes('reasoning_effort: "none"')&&server.includes("temperature: 0.7"),"NOIR vision fallback must use the efficient instruct-mode request settings.");
assert.ok(experience.includes(".rz-live-avatar-ring")&&experience.includes("color-scheme:dark!important")&&experience.includes("backdrop-filter:blur(22px)"),"Live avatar rings are suppressed and dark selection menus follow the active glass theme.");
assert.ok(index.includes("rizora-v2.js?v=20261228-messages-groups-v2")&&index.includes("rizora-v2-studio-tools.js?v=20261228-studio-observer-v2"),"Updated inbox and Studio scripts must use fresh asset versions.");
assert.ok(worker.includes("rizora-v2-shell-v126-messages-groups-studio")&&worker.includes("rizora-v2.js?v=20261228-messages-groups-v2"),"The PWA cache must refresh the inbox and Studio repair.");
assert.ok(packageJson.scripts.test.includes("rizora-v2-messaging-integration-test.js"),"The group messaging integration regression test must run with npm test.");

console.log("RIZORA Creator Experience: Create effects, AI media CSRF, Messages, Studio isolation and glass UI: PASS");
