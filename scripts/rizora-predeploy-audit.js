"use strict";

const fs=require("fs");
const path=require("path");
const root=process.cwd();

function read(p){
  const f=path.join(root,p);
  if(!fs.existsSync(f)) throw new Error("Missing required file: "+p);
  return fs.readFileSync(f,"utf8");
}
function assert(ok,msg){
  if(!ok) throw new Error(msg);
}
function listRefs(html,regex){
  return [...html.matchAll(regex)].map(m=>m[1].replace(/^\//,"").split("?")[0]);
}

const index=read("index.html");
const scripts=listRefs(index,/<script[^>]+src=["']([^"']+\.js)(?:\?[^"']*)?["']/gi);
const styles=listRefs(index,/<link[^>]+href=["']([^"']+\.css)(?:\?[^"']*)?["']/gi);
const requiredScripts=[
  "rizora-v2.js","rizora-v2-enterprise-ui.js","rizora-v2-suite.js","rizora-v2-next.js",
  "rizora-v2-growth-ui.js","rizora-v2-modern-ui.js","rizora-v2-upgrades-ui.js",
  "rizora-v2-global-ui.js","rizora-v2-media.js","rizora-v2-voice.js",
  "rizora-v2-series-ui.js","rizora-v2-events-ui.js","rizora-v2-business-ui.js",
  "rizora-v2-ads-ui.js","rizora-v2-comments-ui.js","rizora-v2-labs-ui.js",
  "rizora-v2-hub.js","rizora-v2-music-ui.js","rizora-v2-downloads.js","rizora-community-hq-ui.js","rizora-v2-live-client.js"
];
const requiredStyles=[
  "rizora-v2.css","rizora-v2-enterprise.css","rizora-v2-suite.css","rizora-v2-next.css",
  "rizora-v2-growth.css","rizora-v2-modern.css","rizora-v2-upgrades.css","rizora-v2-global.css","rizora-v2-creator-os.css",
  "rizora-v2-media.css","rizora-v2-series.css","rizora-v2-events.css","rizora-v2-business.css",
  "rizora-v2-comments.css","rizora-v2-labs.css","rizora-v2-downloads.css","rizora-v2-experience.css",
  "rizora-v2-monochrome.css","rizora-community-hq.css","rizora-v2-live-media.css"
];
for(const p of requiredScripts) assert(scripts.includes(p),"index.html does not load "+p);
for(const p of requiredStyles) assert(styles.includes(p),"index.html does not load "+p);
for(const p of [...scripts,...styles,"manifest.json","service-worker.js","terms.html","privacy.html","copyright.html","info.html","romi-noir.html","rizora-mark.webp","rizora-cover.png","rizora-icon-32.png","rizora-icon-128.png","rizora-brand-system.css","assets/logo-neon.png","assets/rizora-wallpaper-grain.svg","assets/rizora-play-logo.jpg","assets/ads/rizora-ad-1.mp3","assets/ads/rizora-ad-2.mp3","assets/ads/rizora-video-ad.mp4","assets/rizora_verified_badge.svg","assets/rizora_verified_mark.svg","assets/rizora_verified_early.svg","assets/rizora_verified_premium.svg","assets/rizora_verified_premium_plus.svg"]){
  assert(fs.existsSync(path.join(root,p)),"Missing frontend asset: "+p);
}

const jsFiles=scripts.filter(p=>fs.existsSync(path.join(root,p)));
const source=jsFiles.map(p=>fs.readFileSync(path.join(root,p),"utf8")).join("\n");
const definedExports=new Set();
for(const m of source.matchAll(/window\.([A-Z][A-Z0-9_]+)\s*=/g)) definedExports.add(m[1]);
const refs=new Set();
for(const m of source.matchAll(/window\.([A-Z][A-Z0-9_]+)\b/g)) refs.add(m[1]);
const ignore=new Set(["RIZORA_API_BASE","RIZORA_CURRENT_USER","RIZORA_SUITE_PROMPT","RIZORA_ADS_OBSERVER","RIZORA_UPGRADES","RIZORA_3D_SHOWCASE_INIT","RIZORA_3D_SHOWCASE_DESTROY"]);
for(const x of [...refs].filter(x=>x.startsWith("RIZORA_")&&!ignore.has(x))) {
  assert(definedExports.has(x),"Undefined cross-module RIZORA export: window."+x);
}

const core=read("rizora-v2.js");
const voice=read("rizora-v2-voice.js");
const communityFixes=read("rizora-v2-community-fixes.js");
const platform=read("rizora-v2-platform.js");
const media=read("rizora-v2-media.js");
const server=read("server.js");
const creatorStats=read("rizora-creator-stats.js");
const renderConfig=read("render.yaml");
const envExample=read(".env.example");
const integrations=read("rizora-integrations.js");
const mediaBackend=read("rizora-v2-media-backend.js");
const musicUi=read("rizora-v2-music-ui.js");
const studioPage=read("rizora-v2-studio-page.js");
const brand=read("rizora-brand-system.css");
const monochrome=read("rizora-v2-monochrome.css");
const music=read("rizora-v2-music.js");
const musicServices=read("rizora-v2-music-services.js");
const player=read("rizora-v2-player.js");
const businessUi=read("rizora-v2-business-ui.js");
const v2backend=read("rizora-v2-backend.js");
const growthBackend=read("rizora-v2-growth.js");
const communityBackend=read("rizora-community-hq.js");
const communityFrontend=read("rizora-community-hq-ui.js");

const email=read("rizora-email.js");
const enterprise=read("rizora-v2-enterprise.js");
const paystack=read("rizora-paystack.js");
const csrf=read("rizora-csrf.js");
const sw=read("service-worker.js");
const authLayoutCss=read("rizora-theme.css");
assert(!authLayoutCss.includes(".rz-public-feature b){background:var(--rzt-glass-strong)") && authLayoutCss.includes("#rzPublicLanding .rz-public-feature > b{") && authLayoutCss.includes("background:transparent !important"),"Public landing feature action labels must be transparent and free of glass-button backgrounds.");
const focusLogo=read("rizora-focus-logo.js");
const favourShell=read("favour-studio.html");
assert(favourShell.includes("favour-studio.css"),"Favour workspace must load its dedicated desktop stylesheet.");
assert(favourShell.includes("favour-studio.js"),"Favour workspace must load its protected application.");
assert(server.includes("handleRizoraCommunityHQ") && communityBackend.includes("function handleRizoraCommunityHQ"),"Community HQ API handler must be mounted in the backend.");
assert(communityBackend.includes("task_claim") && communityBackend.includes("task_submit") && communityBackend.includes("task_review"),"Community task claim, evidence submission and review workflows are required.");
assert(communityBackend.includes("settings_update") && communityBackend.includes("event_create") && communityBackend.includes("feedback_submit"),"Group settings, events and support actions are required.");
assert(communityFrontend.includes("function mount(") && communityFrontend.includes("task_review") && communityFrontend.includes("copy-referral"),"Community HQ frontend must wire its member and operator actions.");
assert(communityBackend.includes('action==="spotlight_setup"') && communityBackend.includes('action==="spotlight_request"') && communityBackend.includes('action==="spotlight_review"'),"Community HQ point redemption and review routes must be present.");
assert(communityBackend.includes("community_spotlight_redemption") && communityBackend.includes("community_spotlight_refund"),"Community Spotlight must debit points and refund rejected requests through the ledger.");
assert(communityFrontend.includes('data-form="spotlightRequest"') && communityFrontend.includes('data-form="spotlightSetup"') && communityFrontend.includes("spotlight-approve") && communityFrontend.includes("spotlight-reject"),"Community Spotlight member and operator controls must be wired.");
assert(communityBackend.includes("Royal Saents Developers") && communityBackend.includes("https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn") && communityBackend.includes('platform==="whatsapp"'),"The supplied Royal Saents Developers GC must be preconfigured and validated as a WhatsApp group.");
assert(communityFrontend.includes("DEVELOPER GROUP CHAT") && communityFrontend.includes("RIZORA WHATSAPP COMMUNITY") && communityFrontend.includes("Open Royal Saents Developers GC"),"The member UI must connect the developer GC and separate WhatsApp community to the in-app Developer Hub.");
assert(read("server.js").includes("activationReadyAt") && read("server.js").includes("communityOffer.spotlightEnabled"),"Referral rewards must remain pending until the redemption offer is enabled.");
assert(server.includes('pathname === "/api/favour/studio"'),"Favour workspace API must be registered in the backend.");

assert(!/loadDesktopShowcase|rz3dRig|id="rzShowcase"/.test(core),"Legacy 3D scene and loader are removed from active UI.");
assert(!index.includes("rizora-3d-showcase.css")&&!index.includes("rizora-3d-showcase.js"),"Landing HTML must not load the 3D scene.");
assert(focusLogo.includes('matchMedia("(min-width: 981px) and (hover: hover) and (pointer: fine)")'),"RIZORA focus logo remains desktop-only.");
assert(focusLogo.includes('addEventListener("focusin"'),"Focus logo responds to field focus.");
assert(index.includes("rizora-v2-landing-mobile.css"),"Previous mobile landing stylesheet is restored.");
assert(sw.includes("rizora-v2-landing-mobile.css"),"Previous mobile landing stylesheet is cached.");
assert(paystack.includes("function validatePaystackPayment") && paystack.includes("function verifyPaystackSignature"),"Shared Paystack order/signature validation helpers are missing.");
assert(server.includes('require("./rizora-paystack")') && server.includes("item.reference === reference && item.userId === user.id") && server.includes("delegateEnterpriseWebhook"),"Paystack routes must bind legacy verification to the order owner and forward enterprise webhooks.");
assert(server.includes("validatePaystackPayment(data.data, payment)") && server.includes("verifyPaystackSignature(rawBody, signature, PAYSTACK_SECRET_KEY)"),"Legacy Paystack verification and webhooks must validate order details and use constant-time signatures.");
assert(enterprise.includes('require("./rizora-paystack")') && /validatePaystackPayment\s*\(\s*data\s*,\s*sub\s*\)/.test(enterprise) && /validatePaystackPayment\s*\(\s*data\s*,\s*record\s*\)/.test(enterprise) && /validatePaystackPayment\s*\(\s*data\s*,\s*chargeOrder\s*\)/.test(enterprise),"Enterprise Paystack verification and webhooks must validate Premium and checkout orders.");
assert(csrf.includes("function requiresCsrf") && csrf.includes("crypto.timingSafeEqual") && csrf.includes("function validateCsrfRequest"),"CSRF helper must enforce safe methods, session cookies and constant-time token comparison.");
assert(server.includes('require("./rizora-csrf")') && server.includes("requiresCsrf(req, earlyRequestPath)") && server.includes('pathname === "/api/auth/csrf"'),"Server must apply CSRF validation before route handlers and provide a token bootstrap endpoint.");
assert(core.includes("ensureRizoraCsrfToken") && core.includes('"X-CSRF-Token"') && core.includes("X-RIZORA-CSRF-Token"),"Frontend API helper must fetch and send CSRF tokens on mutation requests.");
assert(media.includes("window.RIZORA_CSRF_HEADERS") && voice.includes("window.RIZORA_CSRF_HEADERS") && studioPage.includes("window.RIZORA_CSRF_HEADERS"),"Media, voice and Studio direct API mutation fallbacks must send CSRF tokens.");
assert(musicUi.includes("window.RIZORA_CSRF_HEADERS"),"Music API fallback must send CSRF tokens.");
assert(read(".vercelignore").split(/\r?\n/).includes("rizora-paystack.js"),"Server-only Paystack helper must not be deployed as a static Vercel asset.");
assert(!/remita/i.test(source),"Deferred Remita UI must not expose unfinished frontend routes.");
for (const key of ["GROQ_API_KEY","ELEVENLABS_API_KEY"]) {
  assert(new RegExp("- key: " + key + "\\s+sync: false").test(renderConfig),key+" must be declared as a private Render environment variable.");
  assert(envExample.includes(key+"="),key+" is missing from .env.example.");
}
for (const key of ["POLLINATIONS_API_KEY","NOVAI_API_KEY"]) {
  assert(new RegExp("- key: " + key + "\\s+sync: false").test(renderConfig),key+" must be declared as a private Render environment variable.");
  assert(envExample.includes(key+"="),key+" is missing from .env.example.");
}
for (const key of ["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","CLOUDINARY_CLOUD_NAME","CLOUDINARY_API_KEY","CLOUDINARY_API_SECRET","TURNSTILE_SITE_KEY","TURNSTILE_SECRET_KEY"]) {
  assert(new RegExp("- key: " + key + "\\s+sync: false").test(renderConfig),key+" must be declared as a private Render environment variable.");
  assert(envExample.includes(key+"="),key+" is missing from .env.example.");
}
for (const key of ["GOOGLE_CLIENT_ID"]) {
  assert(new RegExp("- key: " + key + "\\s+sync: false").test(renderConfig),key+" must be declared as a private Render environment setting.");
  assert(envExample.includes(key+"="),key+" is missing from .env.example.");
}
assert(!/APPLE_CLIENT_ID|APPLE_REDIRECT_URI/.test(server+renderConfig+envExample) && !core.includes("AppleID") && !core.includes("appleButton") && !server.includes("/api/auth/apple"),"Apple sign-in remains available in the app or server.");
assert(!/Creator Earnings/i.test(businessUi) && !/CREATE\.\s*GROW\.\s*EARN\./i.test(index+email),"The old EARN branding remains visible in the active app.");
assert(core.includes('usernameOption.value="username"') && core.includes('contact.username||contact.phone||contact.email') && core.includes('channel:pending.channel'),"Login UI must offer username, email and phone with username OTP support.");
assert(server.includes('const loginUsername = intent === "signup" ? "" : normalizeUsername(body.username || (body.channel === "username" ? body.identifier : ""))') && (server.match(/authContactForUser\(localUser\)/g)||[]).length>=2,"Username login codes must resolve the account contact for both send and verify.");
assert(communityFixes.includes('||"system"') && communityFixes.includes('data-rz-profile-theme="system"') && communityFixes.includes('data-rz-profile-theme="black"') && !communityFixes.includes('data-rz-profile-theme="light"'),"App theme must default to System and offer Black as the optional dark appearance.");
assert(core.includes('if(state.view==="create")c.innerHTML=postComposerView()') && core.includes('if(state.view==="discover")c.innerHTML=discoverView()') && !core.includes('if(state.view==="flow")c.innerHTML='),"The post composer must live in Create and post feeds must live in Discover.");
assert(core.includes('var openDiscover=$("openDiscoverFeed");if(openDiscover)openDiscover.onclick=') && core.includes('state.feedTab="for-you";state.feedOffset=0;state.feed=[]'),"The Create-to-Discover link must open a fresh For You feed.");
assert(core.includes("data-edit-post") && core.includes('method:"PATCH"') && v2backend.includes('if(method==="PATCH"&&editPostRoute)') && v2backend.includes("You can only edit your own posts."),"Authors need a working, owner-checked post edit flow.");
assert(core.includes("postMediaEditor") && core.includes("wirePostMediaEditor") && core.includes("data-media-adjust") && core.includes("data-media-crop") && core.includes("data-media-speed") && core.includes("data-media-trim") && core.includes("data-rz-editor-overlay") && core.includes("mediaStyle:JSON.parse") && v2backend.includes("normalizePostMediaStyle(pb.mediaStyle)") && v2backend.includes("mediaStyle:normalizePostMediaStyle(post.mediaStyle)") && v2backend.includes('range("brightness",50,150,100)') && v2backend.includes('range("shadows",-100,100,0)') && v2backend.includes("trimStart:Math.round") && v2backend.includes("overlayText:String(style.overlayText||\"\").slice(0,160)"),"Create/Edit filters, effects, adjustments, text overlay and video trim settings must persist.");
assert(growthBackend.includes("mediaStyle:normalizePostMediaStyle(data.mediaStyle)") && growthBackend.includes("normalizePostMediaStyle(sb.mediaStyle)") && growthBackend.includes("mediaStyle:normalizePostMediaStyle(post.mediaStyle)") && growthBackend.includes("mediaStyle:pollBody.mediaStyle") && growthBackend.includes("trimEnd:Math.round"),"Polls and scheduled posts must preserve validated post media edits.");
assert(core.includes('openDiscoverHashtag(button.getAttribute("data-hashtag"))') && v2backend.includes("editTarget.hashtags=nextTags"),"Post hashtags must remain tappable and update on edits.");
assert(core.includes('id="forgotPasswordBox"') && core.includes('requestCode("password_reset")') && !core.includes('api("/api/auth/forgot-password"') && core.includes("turnstileToken:turnstileToken") && core.includes("function setAuthControls(sectionId,enabled)") && server.includes("function sendRizoraLocalEmailOtp") && server.includes("function verifyRizoraLocalEmailOtp"),"Auth must use RIZORA first-party email OTP for password reset and verify the fresh Cloudflare challenge.");
assert(monochrome.includes('Auth pages scroll as one document') && monochrome.includes('overflow-y: auto !important') && monochrome.includes('.rz-auth > .rz-site-footer') && monochrome.includes('justify-content: flex-start !important'),"Auth footer and signup content must scroll without covering each other.");
assert(source.includes('data-rz-settings-theme="system"') && source.includes('data-rz-settings-theme="white"') && source.includes('data-rz-settings-theme="black"') && !source.includes('data-rz-settings-theme="light"') && source.includes('data-rz-settings-wallpaper="plain"') && source.includes('data-rz-settings-wallpaper="soft"'),"Settings must expose System, White and Black themes plus functional plain and soft wallpaper choices.");
assert(index.includes('name="color-scheme" content="dark light"'),"Browser theme metadata must support both black and white modes.");
const systemThemeCss=read("rizora-v2-landing-mobile.css");
assert(systemThemeCss.includes('html[data-rizora-theme="dark"] body select') && systemThemeCss.includes("backdrop-filter: blur(18px)") && systemThemeCss.includes("background-color: #211d29"),"Black theme selectors and option lists must use the glass dropdown palette.");
assert(index.includes('meta name="theme-color" content="#ffffff"') && index.includes("rizora-theme.js?v=20261228-system-theme") && index.includes("rizora-v2-modern-ui.js?v=20261218-system-white-theme") && index.includes("rizora-v2-community-fixes.js?v=20261228-account-menu-brand-v2") && index.includes("rizora-v2-creator-experience.css?v=20261228-account-menu-brand-v2") && index.includes("rizora-v2.js?v=20261228-account-menu-brand-v2") && index.includes("rizora-v2-studio-page.css?v=20261223-creator-workspace-live-ai") && index.includes("rizora-v2-studio-page.js?v=20261224-studio-scroll-owner-v1") && index.includes("rizora-v2.css?v=20261223-creator-workspace-live-ai") && index.includes("rizora-v2.js?v=20261228-account-menu-brand-v2") && index.includes("rizora-v2-live-client.js?v=20261223-livekit-fallback-v1") && index.includes("rizora-v2-live-media.css?v=20261223-creator-workspace-live-ai"),"System theme, auth, Music Studio and LiveKit assets must be deployed.");
assert(sw.includes("rizora-v2-shell-v124-current-brand") && sw.includes("/rizora-theme.js?v=20261228-system-theme") && sw.includes("/rizora-info-refresh.css?v=20261228-info-refresh") && sw.includes("/rizora-v2.js?v=20261228-account-menu-brand-v2") && sw.includes("/rizora-v2-creator-experience.css?v=20261228-account-menu-brand-v2") && sw.includes("/rizora-v2-community-fixes.js?v=20261228-account-menu-brand-v2"),"Offline shell must include refreshed public, theme and Info Hub assets.");

assert(renderConfig.includes("SUPABASE_PRIVATE_MEDIA_BUCKET") && renderConfig.includes("value: rizora-private-media"),"Render must target the private RIZORA Supabase media bucket.");
assert(integrations.includes("turnstile/v0/siteverify") && integrations.includes("function verifyTurnstile"),"Server-side Cloudflare Turnstile verification is missing.");
assert(creatorStats.includes("function calculateCreatorSocialStats") && server.includes('require("./rizora-creator-stats")') && server.includes("stats: socialStats") && server.includes("posts:socialStats.posts"),"Public creator profiles must use live statistics from social records.");
assert(integrations.includes("function cloudinarySignature") && integrations.includes("overwrite: false"),"Signed Cloudinary uploads must prevent overwriting an existing asset.");
assert(mediaBackend.includes("createPrivateUploadIntent") && mediaBackend.includes("storedBytes===Number(intent.size)"),"Private Supabase uploads must be signed and checked against stored size.");
assert(!/- key:\s*RIZORA_MEDIA_ROOT\b/.test(renderConfig),"Production media must not rely on an unmounted Render filesystem.");
assert(envExample.includes("POLLINATIONS_IMAGE_MODEL=black-forest-labs/flux.1-schnell"),"Pollinations image model default is missing from .env.example.");
assert(envExample.includes("NOVAI_VIDEO_MODEL=cogvideox-flash"),"AIAPI-Pro video model default is missing from .env.example.");
assert(core.includes("var timeoutMs=Number(opt.timeoutMs)") && core.includes("Math.min(timeoutMs,119000)"),"API timeout overrides must be bounded below Vercel rewrite timeout limits.");
assert(musicUi.includes("timeoutMs:119000") && musicUi.includes("timeoutMs:100000"),"Music and voiceover generation timeouts are missing.");
assert(server.includes("AbortSignal.timeout(12000)") && server.includes("AbortSignal.timeout(15000)") && server.includes("AbortSignal.timeout(24000)"),"NOIR chat, transcription and native audio response timeouts are missing.");
assert(core.includes("timeoutMs:50000") && core.includes("timeoutMs:60000"),"AI idea and main chat client timeouts are missing.");
assert(voice.includes("timeoutMs:60000"),"AI voice transcription client timeout is missing.");
assert(musicUi.includes("timeoutMs:50000"),"Music AI client timeout is missing.");
assert(studioPage.includes("timeoutMs:45000") && studioPage.includes("generate-audio-status?jobId=") && studioPage.includes("attempt<180"),"NOIR queued song generation timeout and status polling are missing.");
assert(communityFixes.includes("waitLimit=isVideo?8*60*1000:3*60*1000") && communityFixes.includes("queued.jobId"),"AIAPI-Pro async video polling is missing.");
assert(communityFixes.includes("providerName=isVideo?") && communityFixes.includes("delayMs=isVideo?15000:2200") && !communityFixes.includes("AIAPI-Pro") && !communityFixes.includes("Pollinations"),"Media UI must poll jobs using NOIR-branded, provider-neutral progress text.");
assert(studioPage.includes("var timeoutMs=130000"),"Studio cover-art generation deadline is missing.");
assert(server.includes("https://gen.pollinations.ai/image/") && server.includes('Authorization:"Bearer " + providerKey') && server.includes("POLLINATIONS_API_KEY"),"Pollinations image generation is missing or not using server-side bearer auth.");
assert(server.includes('https://aiapi-pro.com/v1/video/generations') && server.includes('provider:"aiapi-pro"') && server.includes("aiMediaGenerations"),"AIAPI-Pro async video generation is missing.");
const aiStatusStart=server.indexOf('pathname === "/api/ai/status"'); const aiStatusEnd=server.indexOf('pathname === "/robots.txt"',aiStatusStart); const publicAiStatus=aiStatusStart>=0&&aiStatusEnd>aiStatusStart?server.slice(aiStatusStart,aiStatusEnd):""; assert(publicAiStatus.includes("configured:") && publicAiStatus.includes("transcriptionConfigured:") && publicAiStatus.includes("musicConfigured:") && publicAiStatus.includes("imageConfigured:") && publicAiStatus.includes("videoConfigured:") && publicAiStatus.includes("voiceIsolationConfigured:") && !publicAiStatus.includes("provider:") && !publicAiStatus.includes("imageModel") && !publicAiStatus.includes("videoModel"),"Public AI readiness must report working capabilities without exposing provider or model identifiers.");
assert(server.includes('voiceIsolationConfigured:Boolean(String(process.env.ELEVENLABS_API_KEY||"").trim())') && server.includes('voiceAndMusicConfigured:Boolean(String(process.env.ELEVENLABS_API_KEY||"").trim())'),"ElevenLabs voice and music status is missing.");
assert(!server.includes("InferenceClient") && !renderConfig.includes("RIZORA_HF_TOKEN") && !envExample.includes("RIZORA_HF_TOKEN"),"Hugging Face is still configured as an image/video provider.");
assert(/id=[\'"]aiInput[\'"]/.test(core) && /id=[\'"]aiForm[\'"]/.test(core),"AI composer wiring is missing.");
assert(/data-ai-speak=[\'"]/.test(core),"AI voice playback controls are missing.");
assert(/data-chat-target=[\'"]/.test(core),"One-to-one chat voice target wiring is missing.");
assert(platform.includes("Reply target not found in this conversation.") && platform.includes("(existing.fromUserId===user.id&&existing.toUserId===recipient.id)") && platform.includes("(existing.fromUserId===recipient.id&&existing.toUserId===user.id)"),"Message reply targets must belong to the exact direct conversation.");
assert(platform.includes("VIEW_ONCE_TTL_MS") && platform.includes("viewOnceTokenKey") && platform.includes('safe.viewOnceAvailable') && platform.includes('safe.mediaUrl=""') && platform.includes('safe.mediaId=""'),"View-once messages must use expiring server tokens and redact media identifiers from conversation history.");
assert(mediaBackend.includes("validateViewOnceMediaToken") && mediaBackend.includes("viewOnceMessageForMedia") && mediaBackend.includes("private, no-store, max-age=0") && mediaBackend.includes('if(!record||viewOnceMessageForMedia(db,record))return false;'),"View-once media must require a recipient-bound, expiring token and must never be public or cacheable.");
assert(core.includes("data-rz-view-once-open") && core.includes("/open") && core.includes("/close") && core.includes("pagehide"),"The chat viewer must use server open/close routes and close when the viewer leaves.");
assert(communityFixes.includes("View once photo / video") && communityFixes.includes('purpose:"private"') && communityFixes.includes("isViewOnce:!!(media&&media.isViewOnce)"),"View-once uploads must use private storage and mark the message on send.");
assert(player.includes("function disposeLocalMedia") && player.includes("URL.revokeObjectURL") && player.includes('window.addEventListener("pagehide",disposeLocalMedia)'),"Local player object URLs must be revoked when leaving the page.");
assert(core.includes("data-rz-chat-reply") && core.includes("data-rz-reply-to") && communityFixes.includes('replyTo:form.getAttribute("data-rz-reply-to")') && voice.includes('replyTo:form.getAttribute("data-rz-reply-to")'),"Text, media and voice replies must preserve their selected parent message.");
assert(/data-post-id=[\'"]/.test(core),"Comment voice post wiring is missing.");
assert(voice.includes("RIZORA_AI_SPEAK"),"AI voice playback helper is missing.");
assert(voice.includes('/api/ai/transcribe'),"AI voice transcription wiring is missing.");
assert(voice.includes('/api/v2/messages/'),"One-to-one voice message wiring is missing.");
assert(voice.includes('/api/v2/posts/'),"Voice comment wiring is missing.");
assert(media.includes('"audio/webm"'),"Media uploader does not allow WebM voice notes.");
assert(server.includes('pathname === "/api/ai/chat"'),"AI chat route is missing.");
assert(server.includes('pathname === "/api/ai/transcribe"'),"AI transcription route is missing.");
assert(/recognize the signed-in creator/i.test(server),"AI signed-in creator context is missing.");
assert(server.includes("knownRizoraIdentityAnswer"),"Deterministic RIZORA identity answers are missing.");
assert(!server.includes("configuredSuperAdminPassword("), "Stale configuredSuperAdminPassword() reference remains.");
assert(server.includes("function configuredPasswordForUser"), "configuredPasswordForUser helper is missing.");
assert(server.includes("function hasConfiguredSuperAdminPassword"), "hasConfiguredSuperAdminPassword helper is missing.");
assert(server.includes('username: "rizora"'),"Official RIZORA account bootstrap is missing.");
assert(server.includes('username: "romi"'),"Official RoMi account bootstrap is missing.");
assert(server.includes('verificationType: "official_creator"'),"RoMi verified-account type is missing.");
assert(server.includes('verificationType: "official_platform"'),"RIZORA verified-account type is missing.");
assert(server.includes('rz_official_tiktok'),"Official TikTok task is missing.");
assert(server.includes('rz_official_instagram'),"Official Instagram task is missing.");
assert(server.includes('rz_official_x'),"Official X task is missing.");
assert(server.includes('rz_romi_tiktok'),"Official RoMi TikTok task is missing.");
assert(server.includes("7 * 60 * 1000"),"7-minute social task cooldown is missing.");
assert(server.includes('require("./rizora-email")'),"Transactional email helper is not wired to backend.");
assert(server.includes("sendRizoraWelcomeEmail"),"Welcome email delivery is not wired.");
assert(email.includes("RESEND_API_KEY"),"Resend API key support is missing.");
assert(email.includes("RIZORA_EMAIL_FROM"),"RIZORA sender address configuration is missing.");
assert(sw.includes("rizora-v2-voice.js"),"Service worker does not cache voice module.");
assert(sw.includes("rizora-v2-ads-ui.js"),"Service worker does not cache RIZORA Ads UI.");
assert(sw.includes("rizora_verified_badge.svg"),"Service worker does not cache verified badge.");
assert(sw.includes("rizora_verified_mark.svg"),"Service worker does not cache verified mark.");
assert(sw.includes("rizora-v2-experience.css"),"Service worker does not cache experience CSS.");
assert(sw.includes("assets/rizora-r-emblem.svg") && sw.includes("work-with-rizora.html") && !sw.includes("assets/logo-neon.png"), "PWA must cache the current mark and collaboration page without retired logo assets.");
assert(sw.includes("rizora-brand-system.css") && sw.includes("assets/rizora-r-emblem.svg") && !sw.includes("assets/rizora-r-emblem.svg") && !sw.includes("rizora-mark.webp") && !sw.includes("rizora-icon-32.png") && !sw.includes("rizora-icon-128.png") && !sw.includes("assets/logo-neon.png") && !sw.includes("rizora-cover.png") && sw.includes("rizora-wallpaper-grain.svg") && sw.includes("rizora-v2-monochrome.css"),"Service worker must cache the current RIZORA emblem and never precache retired logo assets.");
assert(sw.includes("rizora_verified_early.svg") && sw.includes("rizora_verified_premium.svg") && sw.includes("rizora_verified_premium_plus.svg"),"Service worker does not cache tier badges.");
assert(monochrome.includes("--rz-action-bg") && monochrome.includes("data-rizora-theme=\"light\"") && monochrome.includes(".rz-ai-workspace::before"),"Shared black-and-white styling for RIZORA and NOIR is missing.");
assert(monochrome.includes("--rz-purple: var(--text)") && monochrome.includes(".rz-ai-media-lab") && monochrome.includes(".rzs-feature-promo") && monochrome.includes(".rz-public-copy h1 em"),"Public, NOIR and Studio surfaces must follow the black and white theme.");
assert(index.includes("rizora-v2-monochrome.css") && index.includes("rizora-theme.css") && index.includes("rizora-theme.js") && index.includes("rz-boot-ring") && index.includes("src=\"/assets/rizora-r-emblem.svg\""),"RIZORA monochrome styling, saved theme assets, or the main-logo loading animation is missing.");
assert(index.includes("data-rizora-wallpaper") && !index.includes("#c7a65a") && !index.includes("199,166,90"),"The page shell must honor saved black/white wallpapers without gold inline styling.");
assert(!/CREATE\.\s*GROW\s*ONLY/i.test(index+core),"The old CREATE. GROW ONLY. tagline remains in active RIZORA branding.");
assert(!core.includes('removeAttribute("data-rizora-theme")') && core.includes("RIZORA PLAY") && core.includes("Feel the vibe. Own the sound."),"Public routing must preserve the selected theme and use RIZORA PLAY branding.");
assert(communityFixes.includes("rizora_app_wallpaper") && communityFixes.includes("Soft texture"),"Global monochrome wallpaper controls are missing.");
assert(music.includes('require("./rizora-v2-music-services")') && music.includes("handleRizoraMusicServices") && musicServices.includes('path === "/api/music/audius/search"') && musicServices.includes('path === "/api/music/audius/search-unified"'),"Legacy Audius endpoints must delegate to the shared rights-aware music services handler.");
assert(player.includes("/api/music/search?q=") && player.includes("Playing from RIZORA streaming.") && player.includes("Search RIZORA releases and music tracks.") && !/Audius results|No Audius tracks|Audius search is temporarily|Playing from Audius|· Audius|No matching RIZORA or Audius|Jamendo|MusicBrainz|LRCLIB/i.test(player),"RIZORA PLAY must use unified search and keep all external provider branding out of visible player code.");
assert(musicServices.includes('path === "/api/music/trending"') && core.includes('id="rzpTrending"') && player.includes("loadTrendingCatalog"),"RIZORA PLAY trending discovery must be wired to the rights-filtered RIZORA streaming service.");
assert(musicServices.includes('path === "/api/music/search"') && musicServices.includes('path === "/api/music/lyrics"') && musicServices.includes('path === "/api/music/metadata/search"') && musicServices.includes("JAMENDO_CLIENT_ID") && musicServices.includes("cleanLyrics") && musicServices.includes("audiodownload_allowed") && musicServices.includes("jamendoLicenseAllowsCommercial"),"Unified catalog, licensing-aware playback, lyrics and metadata services are missing.");
assert(musicServices.includes('parsed.protocol !== "https:"') && musicServices.includes("parsed.username || parsed.password"),"External music asset URLs must require HTTPS and reject embedded credentials.");
assert(musicServices.includes("function safeAudiusUrl") && musicServices.includes('"attribution-cc-by"') && musicServices.includes("audiusTrackHasRequiredCredits"),"Audius relative track links and alternative CC attribution rules must be supported without inventing OML copyright owners.");
assert(core.includes('id="rzpLyrics"') && core.includes('id="rzpMetadata"') && player.includes("function updateLyricsProgress") && player.includes("function openMetadata"),"RIZORA PLAY lyrics sync and metadata controls are not active.");
assert(envExample.includes("JAMENDO_CLIENT_ID=") && envExample.includes("JAMENDO_PLAY_APPROVED=false") && envExample.includes("MUSICBRAINZ_COMMERCIAL_USE_APPROVED=false") && musicServices.includes("jamendoPlayApproved") && musicServices.includes("MUSICBRAINZ_COMMERCIAL_USE_APPROVED"),"Jamendo and metadata integrations must remain gated until applicable commercial-use permissions are confirmed.");
assert(/- key: JAMENDO_CLIENT_ID\s+sync: false/.test(renderConfig) && /- key: JAMENDO_PLAY_APPROVED\s+value: "false"/.test(renderConfig) && /- key: MUSICBRAINZ_COMMERCIAL_USE_APPROVED\s+value: "false"/.test(renderConfig) && /- key: LRCLIB_LYRICS_DISPLAY_APPROVED\s+value: "false"/.test(renderConfig),"Render must keep Jamendo, MusicBrainz and full-lyrics permission gates disabled by default.");
assert(index.includes("rizora-landing-splash.css") && index.includes("rizora-chatroom.css") && index.includes("rizora-snap-notifications.css"),"Landing splash and chat notification styles must be linked.");
assert(index.includes("rizora-landing-splash.js") && index.includes("rizora-chatroom.js") && index.includes("rizora-snap-notifications.js"),"Landing splash and chat notification scripts must be linked.");

assert(fs.existsSync(path.join(root,"rizora-account-deletion.js")),"Verified account deletion service must be present.");
assert(fs.existsSync(path.join(root,"delete-account.html")),"External account deletion page must be present.");
assert(server.includes("handleRizoraAccountDeletion"),"Account deletion routes must be wired into the API.");
assert(server.includes('requestedPath === "/delete-account"'),"External account deletion route must be served.");
assert(sw.includes("/delete-account.html"),"External account deletion page must be cached by the service worker.");
assert(fs.readFileSync(path.join(root,"privacy.html"),"utf8").includes("/delete-account"),"Privacy page must link to account deletion.");
assert(fs.readFileSync(path.join(root,"rizora-v2-modern.js"),"utf8").includes("/api/v2/reports"),"UGC reporting API must be present.");
assert(fs.readFileSync(path.join(root,"rizora-v2-modern-ui.js"),"utf8").includes("Community reports"),"Moderator report inbox must be present.");
assert(fs.readFileSync(path.join(root,"rizora-v2.js"),"utf8").includes("data-ai-report"),"AI responses must have an in-app report action.");
assert(fs.readFileSync(path.join(root,"rizora-v2-modern.js"),"utf8").includes('"ai_output"'),"AI-generated output reports must be accepted by the moderation API.");
assert(fs.readFileSync(path.join(root,"rizora-account-deletion.js"),"utf8").includes("cleanupPendingUploads"),"Account deletion must remove unfinished media uploads.");
assert(fs.readFileSync(path.join(root,"android/app/build.gradle"),"utf8").includes("releaseSigningReady"),"Android release signing must be configurable from protected CI secrets.");
assert(read("terms.html").includes("Report response"),"Terms must disclose reporting AI-generated responses.");
assert(sw.includes("rizora-v2-shell-v124-current-brand") && sw.includes("rizora-v2-live-client.js") && sw.includes("rizora-v2-live-media.css") && sw.includes("rizora-community-hq-ui.js") && sw.includes("rizora-community-hq.css") && sw.includes("assets/rizora-r-emblem.svg") && !sw.includes("rizora-mark.webp") && sw.includes("rizora-theme.css") && sw.includes("rizora-theme.js") && sw.includes("rizora-presentation-stability.css") && sw.includes("rizora-v2-landing-mobile.css") && sw.includes("favour-studio.html") && sw.includes("favour-studio.js"),"Service worker cache version, theme assets, restored mobile landing or Favour workspace assets are stale.");
for(const asset of ["rizora-ad-1.mp3","rizora-ad-2.mp3"]){assert(player.includes("/assets/ads/"+asset),"Music player is missing audio ad asset "+asset+".");}
assert(player.includes("function ensureSoundGraph") && player.includes("function isEnhanceableTrack") && player.includes("player.setSoundEnhance=setSoundEnhance"),"RIZORA Clarity audio processing is missing.");
assert(player.includes('track.source==="external"') && player.includes("setSoundEnhance"),"Rights-aware external streams must retain the expected audio enhancement path.");
assert(core.includes('id="rzpEnhance"') && player.includes('querySelector("#rzpEnhance")'),"The RIZORA Clarity control is not wired into the player.");
assert(player.includes("startsSinceAd>=2") && player.includes("userGetsAdFree") && player.includes("playAd()"),"Non-subscriber audio ad scheduling is missing.");
assert(player.includes("control.disabled=player.isAd") && core.includes("window.RIZORA_PLAYER.isAd"),"A listener can skip or close the player before a required audio ad finishes.");
assert(player.includes("function moveQueue") && player.includes("function removeQueue") && player.includes("function clearQueue") && player.includes("function previousTrack"),"Editable queue controls or playback history are missing.");
assert(player.includes("repeatMode===\"one\"") && player.includes("repeatMode===\"all\"") && player.includes("function toggleShuffle"),"Shuffle and repeat modes are not fully implemented.");
assert(core.includes("rzpQueueClear") && core.includes("rzpQueueCount") && player.includes("data-rzp-queue-remove") && player.includes("data-rzp-queue-down"),"The player queue controls are not mounted.");
assert(read("scripts/rizora-player-queue-test.js").includes("RIZORA player queue regression tests"),"Player queue regression tests are missing.");
assert(read("rizora-v2-ads-ui.js").includes("rizora-video-ad.mp4"),"RIZORA video media ad is not wired into the feed.");

const verifiedPath=/verifiedBadgeUrl/;
assert(verifiedPath.test(server),"Backend public profile does not expose verified badge metadata.");
const vercel=JSON.parse(read("vercel.json"));
assert(Array.isArray(vercel.rewrites) && vercel.rewrites.some(rule=>rule && rule.source==="/login" && rule.destination==="/"),"Vercel rewrite/config is missing.");
assert(vercel.rewrites.some(rule=>rule && rule.source==="/sitemap.xml" && rule.destination==="https://rizora-guse.onrender.com/sitemap.xml"),"Dynamic sitemap forwarding is missing.");
assert(vercel.rewrites.some(rule=>rule && rule.source==="/creator/:path*" && rule.destination==="https://rizora-guse.onrender.com/creator/:path*"),"Public creator profile forwarding is missing.");
const vercelIgnore=read(".vercelignore").split(/\r?\n/);
assert(vercelIgnore.includes("sitemap.xml"),"Static sitemap must be excluded so the dynamic sitemap rewrite can run.");
assert(vercelIgnore.includes("rizora-seo.js"),"Server-only SEO helper must not be deployed as a static frontend asset.");
assert(vercelIgnore.includes("rizora-csrf.js"),"Server-only CSRF helper must not be deployed as a static frontend asset.");
assert(vercelIgnore.includes("rizora-livekit.js"),"LiveKit token-signing helper must remain server-only and never be deployed as a public Vercel asset.");
assert(vercelIgnore.includes("rizora-community-hq.js"),"Community HQ server handler must not be deployed as a public static asset.");
const stemEngine=read("rizora-stem-separation.js");
assert(vercelIgnore.includes("rizora-v2-music.js") && vercelIgnore.includes("rizora-stem-separation.js"),"Server-only music and stem provider modules must not be deployed as public static assets.");
assert(music.includes("createStemPrediction") && music.includes("getStemPrediction") && music.includes("downloadStemFile") && !music.includes("REPLICATE_API_TOKEN"),"NOIR must use the isolated provider adapter instead of simulating stem output.");
assert(stemEngine.includes("redirect: \"error\"") && stemEngine.includes("MAX_OUTPUT_BYTES"),"NOIR stem downloads must reject redirects and enforce output size limits.");
assert(integrations.includes("function createPrivateDownloadUrl") && integrations.includes("function uploadPrivateObject") && music.includes('media.provider==="supabase"') && mediaBackend.includes('provider:"supabase"') && mediaBackend.includes("uploadPrivateObject(objectPath,buffer,mimeType)"),"NOIR must use expiring private Supabase source URLs and store generated stems in private media storage.");
assert(!read("rizora-v2-studio-tools.js").includes("frequency-isolated stems"),"Studio must not describe frequency filters as true source separation.");
assert(read("scripts/rizora-stem-separation-test.js").includes("RIZORA NOIR real stem separation tests"),"NOIR stem separation regression tests are missing.");
const render=read("render.yaml");
assert(envExample.includes("DATABASE_URL="),"DATABASE_URL is missing from .env.example.");
assert(/- key:\s*DATABASE_URL\s+sync:\s*false/.test(render),"Render must receive the external PostgreSQL URL through a private environment variable.");
assert(!/^databases:/m.test(render),"Do not provision a second Render database while production uses the external PostgreSQL URL.");
console.log("RIZORA predeploy audit: PASS");
