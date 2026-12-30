"use strict";

const { spawn } = require("child_process");

const port = 3410;
const base = "http://127.0.0.1:" + port;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function request(path, options) {
  const opts = Object.assign({}, options || {});
  const headers = Object.assign({}, opts.headers || {});
  const cookieHeader = String(headers.Cookie || headers.cookie || "");
  const hasSessionCookie = cookieHeader.split(";").some(part => part.trim().startsWith("rizora_session="));
  const hasCsrfHeader = Object.keys(headers).some(key => key.toLowerCase() === "x-csrf-token");
  if (hasSessionCookie && !hasCsrfHeader && /^\/(?:api)\//.test(String(path || ""))) {
    const csrfCookie = cookieHeader.split(";").map(part => part.trim()).find(part => part.startsWith("rizora_csrf="));
    if (csrfCookie) {
      const rawToken = csrfCookie.slice("rizora_csrf=".length);
      try { headers["X-CSRF-Token"] = decodeURIComponent(rawToken); }
      catch (_) { headers["X-CSRF-Token"] = rawToken; }
    }
  }
  opts.headers = headers;
  const res = await fetch(base + path, opts);
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
  return { res, data };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function cookieFrom(response) {
  const getter = response.headers.getSetCookie;
  const values = typeof getter === "function" ? getter.call(response.headers) : [];
  const pairs = values.map(value => String(value).split(";")[0].trim()).filter(Boolean);
  if (pairs.length) return pairs.join("; ");
  const raw = response.headers.get("set-cookie") || "";
  // RIZORA cookies use Max-Age, not Expires, so the combined fallback header
  // can be split at cookie separators without splitting an Expires date.
  return raw.split(/,(?=\s*[^;,=\s]+=[^;,]*)/).map(value => value.trim().split(";")[0]).filter(Boolean).join("; ");
}

async function main() {
  const indexSource = require("fs").readFileSync("index.html", "utf8");
  const infoSource = require("fs").readFileSync("info.html", "utf8");
  const infoRefreshSource = require("fs").readFileSync("rizora-info-refresh.css", "utf8");
  const suiteSource = require("fs").readFileSync("rizora-v2-suite.js", "utf8");
  const serviceWorkerSource = require("fs").readFileSync("service-worker.js", "utf8");
  const vercelConfig = JSON.parse(require("fs").readFileSync("vercel.json", "utf8"));
  const vercelIgnore = require("fs").readFileSync(".vercelignore", "utf8");
  const frontendModules = [
    "rizora-v2.js",
    "favour-studio.js",
    "scripts/rizora-favour-studio-test.js",
    "rizora-v2-enterprise-ui.js",
    "rizora-v2-suite.js",
    "rizora-v2-next.js",
    "rizora-v2-growth-ui.js",
    "rizora-v2-modern-ui.js",
    "rizora-v2-upgrades-ui.js",
    "rizora-v2-global-ui.js",
    "rizora-v2-media.js",
    "rizora-v2-voice.js",
    "rizora-v2-series-ui.js",
    "rizora-v2-events-ui.js",
    "rizora-v2-business-ui.js",
    "rizora-v2-comments-ui.js",
    "rizora-v2-labs-ui.js",
    "rizora-v2-hub.js",
    "rizora-v2-music-ui.js",
    "rizora-v2-studio-page.js",
    "rizora-v2-live.js",
    "rizora-v2-downloads.js"
  ];
  for (const modulePath of frontendModules) {
    const checked = require("child_process").spawnSync(process.execPath, ["--check", modulePath], { encoding: "utf8" });
    assert(checked.status === 0, "Frontend module syntax check failed: " + modulePath + "\n" + (checked.error ? checked.error.message : (checked.stderr || checked.stdout || "")));
  }

  assert(/(^|\n)database\/(?:\r?\n|$)/.test(vercelIgnore), "Vercel ignore must block the backend database directory");
  const backendFiles = [
    "server.js",
    "rizora-paystack.js",
    "rizora-csrf.js",
    "rizora-seo.js",
    "rizora-v2-backend.js",
    "rizora-v2-enterprise.js",
    "rizora-v2-global.js",
    "rizora-v2-labs.js",
    "rizora-v2-series.js",
    "rizora-v2-events.js",
    "rizora-v2-platform.js",
    "rizora-v2-growth.js",
    "rizora-v2-modern.js",
    "rizora-v2-upgrades.js",
    "rizora-v2-fans.js",
    "rizora-v2-comments.js",
    "rizora-v2-media-backend.js",
    "rizora-v2-business.js"
  ];
  for (const backendFile of backendFiles) {
    assert(vercelIgnore.split(/\r?\n/).includes(backendFile), "Vercel ignore must block backend module: " + backendFile);
  }
  const serviceWorkerAssets = Array.from(serviceWorkerSource.matchAll(/["']\/(?:[^"'?]+\.(?:js|css|png|json|html))["']/g)).map(m => m[1] || m[0].slice(1,-1));
  const premiumUiSource = require("fs").readFileSync("rizora-v2-enterprise-ui.js", "utf8");
  const coreUiSource = require("fs").readFileSync("rizora-v2.js", "utf8");
  const themeUiSource = require("fs").readFileSync("rizora-v2-modern-ui.js", "utf8");
  const themeBootstrapSource = require("fs").readFileSync("rizora-theme.js", "utf8");
  const profileThemeUiSource = require("fs").readFileSync("rizora-v2-community-fixes.js", "utf8");
  const monochromeUiSource = require("fs").readFileSync("rizora-v2-monochrome.css", "utf8");
  const csrfBackendSource = require("fs").readFileSync("rizora-csrf.js", "utf8");
  const serverSource = require("fs").readFileSync("server.js", "utf8");
  const mediaModuleSource = require("fs").readFileSync("rizora-v2-media.js", "utf8");
  const voiceModuleSource = require("fs").readFileSync("rizora-v2-voice.js", "utf8");
  const studioModuleSource = require("fs").readFileSync("rizora-v2-studio-page.js", "utf8");
  const musicModuleSource = require("fs").readFileSync("rizora-v2-music-ui.js", "utf8");
  const favourShellSource = require("fs").readFileSync("favour-studio.html", "utf8");
  const favourCssSource = require("fs").readFileSync("favour-studio.css", "utf8");
  const favourAppSource = require("fs").readFileSync("favour-studio.js", "utf8");

  assert(csrfBackendSource.includes("function requiresCsrf") && csrfBackendSource.includes("crypto.timingSafeEqual"), "CSRF helper must enforce cookie-bound tokens with constant-time comparison");
  assert(serverSource.includes("requiresCsrf(req, earlyRequestPath)") && serverSource.includes('pathname === "/api/auth/csrf"') && serverSource.includes("Access-Control-Expose-Headers"), "Backend must gate API mutations before all route handlers and expose the CSRF bootstrap token");
  assert(coreUiSource.includes("ensureRizoraCsrfToken") && coreUiSource.includes('"X-CSRF-Token"'), "Frontend API helper must send CSRF tokens on mutating API requests");
  assert(mediaModuleSource.includes("window.RIZORA_CSRF_HEADERS") && voiceModuleSource.includes("window.RIZORA_CSRF_HEADERS") && studioModuleSource.includes("window.RIZORA_CSRF_HEADERS") && musicModuleSource.includes("window.RIZORA_CSRF_HEADERS"), "Direct media, voice, Studio and music fallback API calls must carry CSRF tokens");
  assert(!indexSource.includes("rizora-3d-showcase.css") && !indexSource.includes("rizora-3d-showcase.js") && indexSource.includes("rizora-presentation-stability.css") && indexSource.includes("rizora-focus-logo.js"), "Legacy 3D showcase must be removed while retaining the desktop focus logo");
  assert(!coreUiSource.includes("loadDesktopShowcase") && !coreUiSource.includes('id="rzShowcase"'), "The old 3D landing scene and loader must be removed.");
  assert(!serviceWorkerSource.includes("rizora-3d-showcase.js") && !serviceWorkerSource.includes("rizora-3d-showcase.css"), "PWA install must not pre-cache the retired 3D scene.");
  assert(indexSource.includes("/rizora-v2-landing-mobile.css?v=20261218-system-white-glass-select") && serviceWorkerSource.includes("/rizora-v2-landing-mobile.css"), "The restored mobile landing and final glass-selector stylesheet must be loaded and cached.");
  assert(coreUiSource.includes('var m=await api("/api/auth/me")') && coreUiSource.includes("state.user=m.user") && !coreUiSource.includes('if((routePath==="/"||routePath==="/index.html")&&!hasPrivateEntry){landing();return;}') && coreUiSource.includes("var hasPrivateEntry=allowedViews.indexOf(requestedView)>=0;") && coreUiSource.includes("else if(hasPrivateEntry)") && coreUiSource.includes("encodeURIComponent(location.pathname+location.search)"), "The root restores an existing session on refresh while logged-out visitors remain on the public landing.");
  assert(coreUiSource.includes('if(/^website$/i.test(query))') && coreUiSource.includes('href="/info">Open INFO page</a>'), "Searching for Website must resolve to the public INFO page.");
  assert(favourShellSource.includes("favour-studio.css") && favourShellSource.includes("favour-studio.js") && favourShellSource.includes("favour-studio.webmanifest"), "Favour desktop workspace shell assets are missing.");
  assert(favourCssSource.includes(".fs-desktop{") && favourCssSource.includes("min-width:1260px"), "Favour workspace must preserve the full PC canvas on phone screens.");
  assert(serverSource.includes('pathname === "/api/favour/studio"') && serverSource.includes('normalizeUsername(studioUser.username) === "favour"') && serverSource.includes("studioUser.restrictedAdmin === true"), "Favour workspace must be restricted to her designated admin account.");
  for (const toolName of ["workboard","briefs","wireframe","library","qa","implementation","releases","assets","notes","tokens"]) assert(favourAppSource.includes(toolName), "Favour workspace tool is missing: " + toolName);
  assert(!indexSource.includes("/rizora-v2-growth.js"), "frontend must not load the backend-only rizora-v2-growth.js module");
  assert(suiteSource.includes("function modal("), "Creator Suite modal constructor is missing");
  assert(suiteSource.includes("function toast("), "Creator Suite toast helper is missing");
  assert(suiteSource.includes("bindSuiteButtons(b);"), "Creator Suite controls are not bound");
  assert(/RIZORA_CACHE="rizora-v2-shell-v\d+(?:-[a-z0-9-]+)?"/.test(serviceWorkerSource), "PWA cache version is missing or malformed");
  assert(!serviceWorkerSource.includes('"/rizora-v2-growth.js"'), "PWA cache must not contain the backend-only growth module");
  assert(!("framework" in vercelConfig), "Static Vercel config should not force a framework");
  assert(!("buildCommand" in vercelConfig), "Static Vercel config should not force a build command");
  assert(!("installCommand" in vercelConfig), "Static Vercel config should not force an install command");
  assert(!("outputDirectory" in vercelConfig), "Static Vercel config should serve the repository root directly");
  assert(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.some(x => x.source === "/login" && x.destination === "/"), "Vercel login rewrite is missing");
  for (const assetPath of new Set(serviceWorkerAssets)) {
    const fsPath = String(assetPath).replace(/^\//, "");
    assert(require("fs").existsSync(fsPath), "Service worker asset is missing: " + assetPath);
  }
  assert(indexSource.includes("/rizora-v2-experience.css"), "RIZORA experience stylesheet is not linked");
  assert(indexSource.includes("/rizora-v2-creator-os.css"), "RIZORA Creator OS stylesheet is not linked");
  assert(indexSource.includes("/rizora-v2-monochrome.css?v=20261210-transparent-chat-surfaces") && indexSource.includes("/rizora-theme.css?v=20261229-social-stories-trial-topics-v1") && indexSource.includes("/rizora-theme.js?v=20261228-system-theme-v2") && indexSource.includes("/rizora-v2-modern-ui.js?v=20261228-graphite-violet-settings") && indexSource.includes("/rizora-v2-community-fixes.js?v=20261230-audio-reactive-visualizer-v1") && indexSource.includes("/rizora-v2-player-responsive.css?v=20261212-credits-collapsed") && indexSource.includes("/rizora-v2-landing-mobile.css?v=20261218-system-white-glass-select") && indexSource.includes("/rizora-v2-player.js?v=20261223-creator-workspace-live-ai") && !indexSource.includes("/rizora-3d-showcase.css") && indexSource.includes("/rizora-presentation-stability.css?v=20261217-mobile-ui-final") && indexSource.includes("/rizora-focus-logo.js?v=20261215-focus-logo-final") && indexSource.includes("/rizora-v2.js?v=20261229-social-stories-trial-topics-v1"), "RIZORA System appearance, glass selectors, responsive player, restored mobile landing, focus logo and app shell assets must be loaded and cache-busted");
  assert(infoSource.includes('id="rzInfoHub"') && infoSource.includes('href="/rizora-info-refresh.css?v=20261228-info-refresh"') && infoSource.includes('href="/rizora-theme.css?v=20261229-auth-experience-v2"'), "Info Hub must load its refreshed responsive styles.");
  assert(infoSource.includes("https://www.instagram.com/rizora.hq") && infoSource.includes("https://www.tiktok.com/@official_rizora.hq") && !infoSource.includes("rz-mobile-dock"), "Info Hub must use official social links and a single mobile section navigation.");
  assert(!/Technical Infrastructure|PostgreSQL|Web Audio API|32-bit floating point|Tech Stack|Discover Video Feed &amp; Outro/i.test(infoSource), "Public Info Hub must not expose infrastructure details or stale feature copy.");
  assert(infoRefreshSource.includes("@media(max-width:900px)") && infoRefreshSource.includes("prefers-reduced-motion") && infoRefreshSource.includes("--rz-info-muted:#4d5968"), "Info Hub styles must include responsive, reduced-motion and readable contrast rules.");
  assert(coreUiSource.includes("wireNoirAttachments") && coreUiSource.includes('data-ai-attach="document"') && coreUiSource.includes('data-ai-attach="audio"') && coreUiSource.includes('data-ai-attach="image"') && coreUiSource.includes('data-ai-attach="video"') && coreUiSource.includes('RIZORA_UPLOAD_FILE(uploadFile,status,{purpose:"private"})') && coreUiSource.includes("state.aiVoiceNoteId=String(media.id)") && !coreUiSource.includes("/api/ai/transcribe") && coreUiSource.includes("aiImageData"), "NOIR must attach original voice notes, images and device files privately");
  assert(coreUiSource.includes("Browse posts in Discover") && coreUiSource.includes('openDiscover.onclick=function(){state.discoverCategory="for-you";state.feedTab="for-you";state.feedOffset=0;state.feed=[];') && coreUiSource.includes('navigateView("discover")'), "Create must route published posts to Discover");
  assert(coreUiSource.includes('var openDiscover=$("openDiscoverFeed");if(openDiscover)openDiscover.onclick=') && coreUiSource.includes('state.feedTab="for-you";state.feedOffset=0;state.feed=[]'), "The Create-to-Discover link must open a fresh For You feed");
  assert(monochromeUiSource.includes(".rz-auth > .rz-site-footer") && monochromeUiSource.includes("position: static !important") && monochromeUiSource.includes("justify-content: flex-start !important") && monochromeUiSource.includes(".rz-discover-explore-grid"), "Auth footer flow or Discover media grid styles are missing");
  assert(monochromeUiSource.includes("--rz-purple: var(--text)") && monochromeUiSource.includes(".rz-ai-media-lab") && monochromeUiSource.includes(".rzs-feature-promo") && monochromeUiSource.includes(".rz-public-copy h1 em"), "Public, NOIR and Studio surfaces must follow the black and white theme");
  assert(coreUiSource.includes("postMediaEditor") && coreUiSource.includes("wirePostMediaEditor") && coreUiSource.includes("mediaStyle:JSON.parse") && coreUiSource.includes("data-media-adjust") && coreUiSource.includes("data-media-crop") && coreUiSource.includes("data-media-speed") && coreUiSource.includes("data-media-trim") && coreUiSource.includes("data-rz-editor-overlay") && monochromeUiSource.includes(".rz-media-style-tool[aria-pressed=\"true\"]"), "Create/Edit must preview and persist media filters, effects, trim, text and adjustments");
  assert(coreUiSource.includes("rz-auth-footer-copy") && coreUiSource.includes("rz-auth-footer-links") && monochromeUiSource.includes("grid-template-columns: minmax(0, 1fr)"), "Auth copyright and legal links must stay in a separate footer row below the form");
  assert(indexSource.includes("/rizora-v2-voice.js"), "RIZORA voice module is not linked");
  const voiceSource = require("fs").readFileSync("rizora-v2-voice.js", "utf8");
  const commentsSource = require("fs").readFileSync("rizora-v2-comments.js", "utf8");
   const mediaSource = require("fs").readFileSync("rizora-v2-media.js", "utf8");
  assert(voiceSource.includes('"/api/ai/transcribe"'), "AI voice transcription route is missing from voice module");
  assert(voiceSource.includes('data-chat-target'), "Voice module is not wired to one-to-one chats");
  assert(voiceSource.includes('data-post-id'), "Voice module is not wired to comments");
  assert(voiceSource.includes('id="aiInput"') || voiceSource.includes("#aiInput"), "Voice module is not wired to the AI composer");
  assert(voiceSource.includes("RIZORA_UPLOAD_FILE"), "Voice module is not wired to the media uploader");
  assert(voiceSource.includes("RIZORA_AI_SPEAK"), "AI voice playback helper is missing");
   assert(coreUiSource.includes("data-ai-speak"), "AI voice playback controls are missing from the AI UI");
  assert(mediaSource.includes('"audio/webm"'), "Media uploader must allow recorded WebM voice notes");
  assert(commentsSource.includes("mediaUrl:comment.mediaUrl||\"\""), "Comment moderation formatter must preserve voice media URL");
  assert(commentsSource.includes("messageType:comment.messageType||\"text\""), "Comment moderation formatter must preserve message type");

  assert(require("fs").existsSync("assets/rizora_verified_badge.svg"), "RIZORA verified badge asset is missing");
  assert(indexSource.includes("/assets/rizora_verified_badge.svg"), "RIZORA full verified badge is not wired into the landing UI");
  assert(serviceWorkerSource.includes("/rizora-v2-experience.css"), "RIZORA experience stylesheet is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/assets/rizora_verified_badge.svg"), "RIZORA verified badge is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/assets/rizora_verified_mark.svg"), "RIZORA verified mark is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/rizora-v2-voice.js"), "RIZORA voice module is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/rizora-v2-music-ui.js"), "RIZORA music UI is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/rizora-v2-live.js"), "RIZORA live UI is not cached by the PWA shell");
  assert(serviceWorkerSource.includes("/rizora-v2-ads-ui.js"), "RIZORA Ads UI is not cached by the PWA shell");
  assert(premiumUiSource.includes("premium_plus"), "Premium+ UI wiring is missing");
  assert(premiumUiSource.includes('plan:"premium_plus"'), "Premium+ checkout plan is missing");
  assert(coreUiSource.includes("rzPremiumVerificationHint"), "Premium suggestion block is missing");
  assert(coreUiSource.includes("rzDismissPremiumSuggestion"), "Premium suggestion dismiss control is missing");
  assert(coreUiSource.includes('usernameOption.value="username"') && coreUiSource.includes('contact.username||contact.phone||contact.email'), "Login form must accept username, email, or phone.");
  assert(themeBootstrapSource.includes('return "system"') && themeUiSource.includes('data-rz-settings-theme="system"') && themeUiSource.includes('data-rz-settings-theme="white"') && themeUiSource.includes('data-rz-settings-theme="black"') && profileThemeUiSource.includes('data-rz-profile-theme="system"') && profileThemeUiSource.includes('data-rz-profile-theme="white"') && profileThemeUiSource.includes('data-rz-profile-theme="black"') && !themeUiSource.includes('data-rz-settings-theme="light"') && themeUiSource.includes("System follows your device"), "App appearance must default to device-aware System and offer White and Black choices.");
  const assetRefs = [
    ...Array.from(indexSource.matchAll(/src=["']\/([^"'?]+\.js)(?:\?[^"']*)?["']/g)).map(m => m[1]),
    ...Array.from(indexSource.matchAll(/href=["']\/([^"'?]+\.css)(?:\?[^"']*)?["']/g)).map(m => m[1])
  ].filter(Boolean);
  for (const asset of new Set(assetRefs)) {
    assert(require("fs").existsSync(asset), "Indexed frontend asset is missing: " + asset);
  }
  assert(!("buildCommand" in vercelConfig), "Static Vercel config should not force a Node build command");
  assert(!("installCommand" in vercelConfig), "Static Vercel config should not force dependency installation");
  assert(!("outputDirectory" in vercelConfig), "Static Vercel config should serve the repository root directly");

  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      RIZORA_PUBLIC_URL: base
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let logs = "";
  child.stdout.on("data", chunk => { logs += chunk.toString(); });
  child.stderr.on("data", chunk => { logs += chunk.toString(); });

  try {
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const out = await request("/api/health");
        if (out.res.status === 200 && out.data.ok === true) {
          healthy = true;
          break;
        }
      } catch (_) {}
      await sleep(250);
    }
    assert(healthy, "Server did not become healthy.\n" + logs);

    for (const path of [
      "/api/auth/google/config",
      "/api/official/profiles",
      "/api/verification/me",
      "/robots.txt",
      "/sitemap.xml"
    ]) {
      const out = await request(path);
      if (path === "/api/verification/me") {
        assert([401, 200].includes(out.res.status), path + " unexpected status " + out.res.status);
      } else {
        assert(out.res.status === 200, path + " returned " + out.res.status);
      }
    }

    const badgeAsset = await request("/assets/rizora_verified_badge.svg");
    assert(badgeAsset.res.status === 200, "RIZORA verified badge asset is not publicly available");

    const officialProfiles = await request("/api/official/profiles");
    assert(officialProfiles.res.status === 200 && Array.isArray(officialProfiles.data.profiles), "official profiles endpoint failed");
    const officialHandles = new Set((officialProfiles.data.profiles || []).map(p => String(p.publicUsername || p.username || "").toLowerCase()));
    assert(officialHandles.has("rizora"), "RIZORA official verified profile is missing");
    assert(officialHandles.has("romi.noir"), "RoMi official verified profile is missing");
    assert((officialProfiles.data.profiles || []).filter(p => p.verified === true).length >= 2, "Expected two verified official identities");
    const rizoraOfficial = (officialProfiles.data.profiles || []).find(p => String(p.publicUsername || p.username || "").toLowerCase() === "rizora");
    const romiOfficial = (officialProfiles.data.profiles || []).find(p => String(p.publicUsername || p.username || "").toLowerCase() === "romi.noir");
    assert(rizoraOfficial && rizoraOfficial.links && rizoraOfficial.links.tiktok, "RIZORA official social links are missing");
    assert(romiOfficial && romiOfficial.links && romiOfficial.links.tiktok, "RoMi official social link is missing");

    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const username = "smoke_" + suffix;
    const email = username + "@example.com";
    const smokeIp = "198.51.100." + (Math.floor(Math.random() * 200) + 1);

    const signup = await request("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": smokeIp },
      body: JSON.stringify({
        username,
        displayName: "RIZORA Smoke",
        email,
        password: "SmokePass123",
        confirmPassword: "SmokePass123"
      })
    });
    assert(signup.res.status === 201, "signup failed: " + JSON.stringify(signup.data));
    assert(signup.data.emailDelivery && typeof signup.data.emailDelivery.configured === "boolean", "signup email delivery status is missing");

    const sitemapAfterSignup = await request("/sitemap.xml");
    assert(sitemapAfterSignup.res.status === 200 && String(sitemapAfterSignup.data.raw || "").includes("/creator/" + username), "public sitemap does not include a signed-up creator");
    const publicCreatorPage = await request("/creator/" + username);
    assert(publicCreatorPage.res.status === 200 && String(publicCreatorPage.data.raw || "").includes("<title>RIZORA Smoke (@"), "server-rendered creator profile is missing its SEO title");

    const login = await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: username, password: "SmokePass123" })
    });
    assert(login.res.status === 200 && login.data.token && login.data.user && login.data.user.username === username, "login route failed: " + JSON.stringify(login.data));

    const cookie = cookieFrom(signup.res);
    assert(cookie.startsWith("rizora_session="), "signup did not return a session cookie");

    const authHeaders = { Cookie: cookie, "Content-Type": "application/json" };

    const me = await request("/api/auth/me", { headers: authHeaders });
    const welcomeNotifications = await request("/api/v2/notifications", { headers: authHeaders });
    assert(welcomeNotifications.res.status === 200 && (welcomeNotifications.data.notifications || []).some(n => n.type === "system" && /welcome/i.test(String(n.title || ""))), "welcome notification was not created");
    assert(me.res.status === 200 && me.data.user && me.data.user.username === username, "auth/me cookie session failed");

    const bearerHeaders = {
      Authorization: "Bearer " + signup.data.token,
      "Content-Type": "application/json"
    };

    const bearerMe = await request("/api/auth/me", { headers: bearerHeaders });
    assert(bearerMe.res.status === 200 && bearerMe.data.user && bearerMe.data.user.username === username, "auth/me bearer session failed");

    const v2me = await request("/api/v2/me", { headers: bearerHeaders });
    assert(v2me.res.status === 200 && v2me.data.user, "v2/me bearer session failed");

    const secondUsername = "smoke_chat_" + Date.now().toString(36);
    const secondSignup = await request("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100." + (Math.floor(Math.random() * 200) + 1) },
      body: JSON.stringify({ username: secondUsername, displayName: "RIZORA Chat Smoke", email: secondUsername + "@example.com", password: "SmokePass123", confirmPassword: "SmokePass123" })
    });
    assert(secondSignup.res.status === 201, "second chat smoke signup failed: " + JSON.stringify(secondSignup.data));
    const secondAuthHeaders = { Cookie: cookieFrom(secondSignup.res), "Content-Type": "application/json" };
    const createdPost = await request("/api/v2/posts", { method: "POST", headers: authHeaders, body: JSON.stringify({ text: "Before edit #smokebefore", mediaStyle: { filter: "golden-hour", effect: "grain", strength: 72, crop: "story", rotation: 90, flipX: true, speed: 1.5, brightness: 120, contrast: 110, saturation: 130, warmth: 20, sharpness: 55, highlights: -15, shadows: 30, overlayText: "Night ride", overlayColor: "black", overlayAnimation: "typewriter", overlayX: 22, overlayY: 78, trimStart: 1.2, trimEnd: 5.8 } }) });
    assert(createdPost.res.status === 201 && createdPost.data.post && createdPost.data.post.id, "post creation for edit smoke test failed: " + JSON.stringify(createdPost.data));
    assert(createdPost.data.post.mediaStyle.filter === "golden-hour" && createdPost.data.post.mediaStyle.effect === "grain" && createdPost.data.post.mediaStyle.strength === 72 && createdPost.data.post.mediaStyle.crop === "story" && createdPost.data.post.mediaStyle.rotation === 90 && createdPost.data.post.mediaStyle.flipX === true && createdPost.data.post.mediaStyle.speed === 1.5 && createdPost.data.post.mediaStyle.brightness === 120 && createdPost.data.post.mediaStyle.sharpness === 55 && createdPost.data.post.mediaStyle.highlights === -15 && createdPost.data.post.mediaStyle.shadows === 30 && createdPost.data.post.mediaStyle.overlayText === "Night ride" && createdPost.data.post.mediaStyle.overlayColor === "black" && createdPost.data.post.mediaStyle.overlayAnimation === "typewriter" && createdPost.data.post.mediaStyle.overlayX === 22 && createdPost.data.post.mediaStyle.trimStart === 1.2 && createdPost.data.post.mediaStyle.trimEnd === 5.8, "post edit style settings were not persisted on create");
    const editedPost = await request("/api/v2/posts/" + encodeURIComponent(createdPost.data.post.id), { method: "PATCH", headers: authHeaders, body: JSON.stringify({ text: "After edit #smokeafter", mediaUrl: "", mediaStyle: { filter: "noir", effect: "slow-zoom", strength: 45, crop: "square", rotation: 180, flipX: false, speed: 2, brightness: 90, contrast: 125, saturation: 80, warmth: -30, sharpness: 25, highlights: 40, shadows: -20, overlayText: "Updated type", overlayColor: "white", overlayAnimation: "fade", overlayX: 58, overlayY: 34, trimStart: 2.5, trimEnd: 9.4 } }) });
    assert(editedPost.res.status === 200 && editedPost.data.post.text === "After edit #smokeafter" && editedPost.data.post.hashtags.includes("smokeafter"), "owner post edit did not save caption and hashtags: " + JSON.stringify(editedPost.data));
    assert(editedPost.data.post.mediaStyle.filter === "noir" && editedPost.data.post.mediaStyle.effect === "slow-zoom" && editedPost.data.post.mediaStyle.strength === 45 && editedPost.data.post.mediaStyle.crop === "square" && editedPost.data.post.mediaStyle.rotation === 180 && editedPost.data.post.mediaStyle.speed === 2 && editedPost.data.post.mediaStyle.brightness === 90 && editedPost.data.post.mediaStyle.warmth === -30 && editedPost.data.post.mediaStyle.highlights === 40 && editedPost.data.post.mediaStyle.shadows === -20 && editedPost.data.post.mediaStyle.overlayText === "Updated type" && editedPost.data.post.mediaStyle.overlayAnimation === "fade" && editedPost.data.post.mediaStyle.overlayX === 58 && editedPost.data.post.mediaStyle.trimStart === 2.5 && editedPost.data.post.mediaStyle.trimEnd === 9.4, "post media adjustments were not persisted on edit");
    const strangerEdit = await request("/api/v2/posts/" + encodeURIComponent(createdPost.data.post.id), { method: "PATCH", headers: secondAuthHeaders, body: JSON.stringify({ text: "Unauthorized change" }) });
    assert(strangerEdit.res.status === 403, "post editing was not restricted to the author.");
    const editedHashtag = await request("/api/v2/hashtags/smokeafter", { headers: authHeaders });
    assert(editedHashtag.res.status === 200 && (editedHashtag.data.posts || []).some(postItem => postItem.id === createdPost.data.post.id), "edited post was not discoverable under its new hashtag.");
    const styledPoll = await request("/api/v2/polls", { method: "POST", headers: authHeaders, body: JSON.stringify({ question: "Which edit feels right?", options: [{ label: "Clean" }, { label: "Soft" }], text: "Filter choice #stylepoll", mediaStyle: { filter: "cool", effect: "mirror", crop: "portrait", rotation: 270, brightness: 115 } }) });
    assert(styledPoll.res.status === 201 && styledPoll.data.post.mediaStyle.filter === "cool" && styledPoll.data.post.mediaStyle.effect === "mirror" && styledPoll.data.post.mediaStyle.crop === "portrait" && styledPoll.data.post.mediaStyle.rotation === 270 && styledPoll.data.post.mediaStyle.brightness === 115, "poll media edits did not persist");
    const futurePostTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const styledSchedule = await request("/api/v2/schedules", { method: "POST", headers: authHeaders, body: JSON.stringify({ text: "Scheduled edit #styleschedule", scheduledFor: futurePostTime, mediaStyle: { filter: "vivid", effect: "slow-zoom", crop: "landscape", speed: 2, brightness: 130 } }) });
    assert(styledSchedule.res.status === 201 && styledSchedule.data.schedule.content.mediaStyle.filter === "vivid" && styledSchedule.data.schedule.content.mediaStyle.crop === "landscape" && styledSchedule.data.schedule.content.mediaStyle.speed === 2, "scheduled media edits did not persist");
    const styledSchedulePublish = await request("/api/v2/schedules/" + encodeURIComponent(styledSchedule.data.schedule.id) + "/publish", { method: "POST", headers: authHeaders, body: "{}" });
    assert(styledSchedulePublish.res.status === 201 && styledSchedulePublish.data.post.mediaStyle.filter === "vivid" && styledSchedulePublish.data.post.mediaStyle.effect === "slow-zoom" && styledSchedulePublish.data.post.mediaStyle.crop === "landscape" && styledSchedulePublish.data.post.mediaStyle.speed === 2, "scheduled post lost its media edits when published");
    const firstChatMessage = await request("/api/v2/messages/" + encodeURIComponent(secondUsername), { method: "POST", headers: authHeaders, body: JSON.stringify({ text: "First side of the streak." }) });
    assert(firstChatMessage.res.status === 201 && Number(firstChatMessage.data.streak.count) === 0, "a one-sided message incorrectly started a chat streak");
    const repeatedChatMessage = await request("/api/v2/messages/" + encodeURIComponent(secondUsername), { method: "POST", headers: authHeaders, body: JSON.stringify({ text: "Another message from the same person." }) });
    assert(repeatedChatMessage.res.status === 201 && Number(repeatedChatMessage.data.streak.count) === 0, "repeated one-sided messages incorrectly increased a chat streak");
    const mutualChatMessage = await request("/api/v2/messages/" + encodeURIComponent(username), { method: "POST", headers: secondAuthHeaders, body: JSON.stringify({ text: "Now both people have replied." }) });
    assert(mutualChatMessage.res.status === 201 && Number(mutualChatMessage.data.streak.count) === 1, "mutual daily messaging did not start a one-day streak");
    const repeatedMutualMessage = await request("/api/v2/messages/" + encodeURIComponent(username), { method: "POST", headers: secondAuthHeaders, body: JSON.stringify({ text: "More messages today." }) });
    assert(repeatedMutualMessage.res.status === 201 && Number(repeatedMutualMessage.data.streak.count) === 1, "repeated messages inflated the daily chat streak");

    const feed = await request("/api/v2/feed?tab=for-you", { headers: authHeaders });
    assert(feed.res.status === 200 && Array.isArray(feed.data.posts), "feed failed");

    const discover = await request("/api/v2/discover", { headers: authHeaders });
    assert(discover.res.status === 200 && Array.isArray(discover.data.posts) && Array.isArray(discover.data.creators) && Array.isArray(discover.data.trendingHashtags), "Discover recommendations failed");
    const discoverPost = await request("/api/v2/posts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ text: "Discover pagination smoke #discoverSmoke" })
    });
    assert(discoverPost.res.status === 201 && discoverPost.data.post && discoverPost.data.post.id, "Discover test post could not be published");
    const discoverPage = await request("/api/v2/feed?tab=for-you&category=all&offset=0&limit=1", { headers: authHeaders });
    assert(discoverPage.res.status === 200 && discoverPage.data.posts.length === 1 && discoverPage.data.nextOffset === 1 && discoverPage.data.total >= 1, "Discover feed pagination failed");
    const photosPage = await request("/api/v2/feed?tab=for-you&category=photos&limit=20", { headers: authHeaders });
    assert(photosPage.res.status === 200 && !photosPage.data.posts.some(post => post.id === discoverPost.data.post.id), "Discover photo filter included a text-only post");
    const discoverSearch = await request("/api/v2/search?q=discoverSmoke", { headers: authHeaders });
    assert(discoverSearch.res.status === 200 && discoverSearch.data.posts.some(post => post.id === discoverPost.data.post.id) && discoverSearch.data.hashtags.some(tag => tag.tag === "discoversmoke"), "Discover live search did not find its post and hashtag");
    const hashtagPage = await request("/api/v2/hashtags/discoversmoke", { headers: authHeaders });
    assert(hashtagPage.res.status === 200 && hashtagPage.data.posts.some(post => post.id === discoverPost.data.post.id), "Discover hashtag page did not include its post");
    const hashtagFollow = await request("/api/v2/hashtags/discoversmoke/follow", { method: "POST", headers: authHeaders, body: "{}" });
    assert(hashtagFollow.res.status === 200 && hashtagFollow.data.following === true, "Following a Discover hashtag failed");
    const followedHashtagPage = await request("/api/v2/hashtags/discoversmoke", { headers: authHeaders });
    assert(followedHashtagPage.res.status === 200 && followedHashtagPage.data.viewerFollowing === true, "Discover hashtag follow state was not saved");
    const unfollowHashtag = await request("/api/v2/hashtags/discoversmoke/follow", { method: "POST", headers: authHeaders, body: "{}" });
    assert(unfollowHashtag.res.status === 200 && unfollowHashtag.data.following === false, "Unfollowing a Discover hashtag failed");

    const referralState = await request("/api/referrals/me", { headers: authHeaders });
    assert(referralState.res.status === 200 && referralState.data && referralState.data.referralCode, "referral endpoint failed");

    const leaderboard = await request("/api/leaderboard", { headers: authHeaders });
    assert(leaderboard.res.status === 200 && Array.isArray(leaderboard.data.leaderboard || leaderboard.data.users || leaderboard.data.rows), "leaderboard endpoint failed");

    const boosts = await request("/api/boosts", { headers: authHeaders });
    assert(boosts.res.status === 200 && Array.isArray(boosts.data.boosts || boosts.data.items || boosts.data.campaigns), "boosts endpoint failed");

    const socialOverview = await request("/api/social/overview", { headers: authHeaders });
    assert(socialOverview.res.status === 200 && socialOverview.data && typeof socialOverview.data === "object", "social overview endpoint failed");

    const adsAccess = await request("/api/v2/ads/access");
    assert(adsAccess.res.status === 200 && adsAccess.data && adsAccess.data.paymentProvider === "paystack", "RIZORA Ads access endpoint failed");

    const adsFeed = await request("/api/v2/ads");
    assert(adsFeed.res.status === 200 && Array.isArray(adsFeed.data.ads), "RIZORA Ads public feed endpoint failed");

    const tasks = await request("/api/tasks", { headers: authHeaders });
    const corsPreflight = await request("/api/v2/profile", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "PATCH"
      }
    });
    assert(corsPreflight.res.status === 204 && /PATCH/i.test(corsPreflight.res.headers.get("access-control-allow-methods") || ""), "CORS preflight does not allow PATCH requests");

    assert(tasks.res.status === 200 && Array.isArray(tasks.data.tasks), "tasks failed");
    assert(!(tasks.data.tasks || []).some(t => t.type === "social_follow"), "legacy social missions are still duplicated in the general task feed");
    assert(!(tasks.data.tasks || []).some(t => t.type === "generated" || t.type === "community" || t.id === "rizora_explore"), "unverified timer-only tasks are still claimable");
    assert(Number(tasks.data.generatedCount || 0) === 0, "legacy generated tasks are still being issued");
    const disabledExploreStart = await request("/api/tasks/start", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ taskId: "rizora_explore" })
    });
    assert(disabledExploreStart.res.status === 409, "timer-only Explore task can still be started");
    const disabledExploreClaim = await request("/api/tasks/complete", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ taskId: "rizora_explore" })
    });
    assert(disabledExploreClaim.res.status === 409, "timer-only Explore reward can still be claimed");

    const socialTasks = await request("/api/social/tasks", { headers: authHeaders });
    assert(socialTasks.res.status === 200 && Array.isArray(socialTasks.data.tasks), "social tasks endpoint failed");
    const officialSocial = (socialTasks.data.tasks || []).filter(t => ["rz_official_tiktok","rz_official_instagram","rz_official_x","rz_romi_tiktok"].includes(t.id));
    assert(officialSocial.length === 4, "official social mission set is incomplete");
    const socialRewards = Object.fromEntries(officialSocial.map(t => [t.id, Number(t.reward || 0)]));
    assert(socialRewards.rz_official_tiktok === 100, "official TikTok social reward is not 100");
    assert(socialRewards.rz_official_instagram === 75, "official Instagram social reward is not 75");
    assert(socialRewards.rz_official_x === 75, "official X social reward is not 75");
    assert(socialRewards.rz_romi_tiktok === 75, "RoMi TikTok social reward is not 75");
    const pointsBeforeSocialReview = await request("/api/v2/me", { headers: authHeaders });
    const socialComplete = await request("/api/social/tasks/complete", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ taskId: "rz_official_tiktok" })
    });
    assert(socialComplete.res.status === 400 && /screenshot/i.test(socialComplete.data.message || socialComplete.data.error || ""), "social mission without evidence returned " + socialComplete.res.status + ": " + JSON.stringify(socialComplete.data));
    assert(!socialComplete.data.user || !Object.prototype.hasOwnProperty.call(socialComplete.data.user, "passwordHash"), "social task response leaked passwordHash");

    const aiIdentity = await request("/api/ai/chat", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ message: "who is romi" })
    });
    assert(aiIdentity.res.status === 200 && aiIdentity.data.deterministic === true && /creator of RIZORA/i.test(aiIdentity.data.reply || ""), "NOIR ® identity answer failed: " + aiIdentity.res.status + " " + JSON.stringify(aiIdentity.data));

    const aiUserIdentity = await request("/api/ai/chat", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ message: "who am i" })
    });
    assert(aiUserIdentity.res.status === 200 && aiUserIdentity.data.deterministic === true && new RegExp(username, "i").test(aiUserIdentity.data.reply || ""), "NOIR ® signed-in identity answer failed: " + aiUserIdentity.res.status + " " + JSON.stringify(aiUserIdentity.data));

    const media = await request("/api/v2/media/config", { headers: authHeaders });
    assert(media.res.status === 200 && Number(media.data.maxFileBytes) > 0, "media config failed");

    const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const mediaUpload = await request("/api/v2/media/upload", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        filename: "smoke.png",
        mimeType: "image/png",
        data: tinyPng
      })
    });
    assert(mediaUpload.res.status === 201 && mediaUpload.data.media && mediaUpload.data.media.url, "media upload failed");
    const mediaFetch = await request(mediaUpload.data.media.url, { headers: { Cookie: cookie } });
    assert(mediaFetch.res.status === 200, "uploaded media could not be fetched");

    const socialReviewSubmit = await request("/api/social/tasks/complete", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ taskId: "rz_official_tiktok", proofMediaId: mediaUpload.data.media.id })
    });
    assert(socialReviewSubmit.res.status === 202 && socialReviewSubmit.data.pendingReview === true && socialReviewSubmit.data.completion.status === "pending" && Number(socialReviewSubmit.data.reward) === 0, "social mission did not enter review before payout");
    const pointsDuringSocialReview = await request("/api/v2/me", { headers: authHeaders });
    assert(Number(pointsDuringSocialReview.data.user.points) === Number(pointsBeforeSocialReview.data.user.points), "social mission paid out before reviewer approval");
    const tasksDuringSocialReview = await request("/api/social/tasks", { headers: authHeaders });
    const pendingOfficialTask = (tasksDuringSocialReview.data.tasks || []).find(t => t.id === "rz_official_tiktok");
    assert(pendingOfficialTask && pendingOfficialTask.completed === true && pendingOfficialTask.completionStatus === "pending", "pending mission state was not returned to the task list");
    const unauthorizedReviewQueue = await request("/api/social/tasks/review-queue", { headers: authHeaders });
    assert(unauthorizedReviewQueue.res.status === 403, "regular creator could access the task proof review queue");
    const repeatedSocialReview = await request("/api/social/tasks/complete", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ taskId: "rz_official_tiktok", proofMediaId: mediaUpload.data.media.id })
    });
    assert(repeatedSocialReview.res.status === 409, "duplicate pending social proof was accepted");

    const voiceUpload = await request("/api/v2/media/upload", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        filename: "smoke-voice.webm",
        mimeType: "audio/webm",
        data: "AAAA"
      })
    });
    assert(voiceUpload.res.status === 201 && voiceUpload.data.media && voiceUpload.data.media.id, "voice media upload failed");

    const voicePeerUsername = "voicepeer_" + suffix;
    const voicePeerEmail = voicePeerUsername + "@example.com";
    const voicePeerSignup = await request("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": smokeIp },
      body: JSON.stringify({
        username: voicePeerUsername,
        displayName: "RIZORA Voice Peer",
        email: voicePeerEmail,
        password: "SmokePass123",
        confirmPassword: "SmokePass123"
      })
    });
    assert(voicePeerSignup.res.status === 201, "voice peer signup failed: " + JSON.stringify(voicePeerSignup.data));
    const voiceRecipient = voicePeerUsername;
    const voiceMessage = await request("/api/v2/messages/" + encodeURIComponent(voiceRecipient), {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mediaId: voiceUpload.data.media.id,
        messageType: "voice"
      })
    });
    assert(voiceMessage.res.status === 201, "voice one-to-one message failed");

    const voiceThread = await request("/api/v2/messages/" + encodeURIComponent(voiceRecipient), { headers: authHeaders });
    const voiceRecord = (voiceThread.data.messages || []).find(m => m.messageType === "voice" && m.mediaUrl);
    assert(voiceRecord && voiceRecord.mediaUrl, "voice message media URL missing");
    const voiceOwnerFetch = await request(voiceRecord.mediaUrl, { headers: authHeaders });
    assert(voiceOwnerFetch.res.status === 200, "voice owner could not fetch the voice media");
    const voicePeerMe = await request("/api/auth/me", { headers: { Cookie: cookieFrom(voicePeerSignup.res) } });
    assert(voicePeerMe.res.status === 200 && voicePeerMe.data.user, "voice peer session failed");
    const voicePeerHeaders = { Cookie: cookieFrom(voicePeerSignup.res) };
    const voicePeerFetch = await request(voiceRecord.mediaUrl, { headers: voicePeerHeaders });
    assert(voicePeerFetch.res.status === 200, "voice recipient could not fetch the voice media");


    assert(voiceThread.res.status === 200 && voiceThread.data.messages.some(m => m.messageType === "voice" && m.mediaUrl), "voice one-to-one message did not round-trip");

    const postForVoice = await request("/api/v2/posts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ text: "Voice comment smoke test" })
    });
    assert(postForVoice.res.status === 201 && postForVoice.data.post, "voice comment post creation failed");

    const voiceComment = await request("/api/v2/posts/" + encodeURIComponent(postForVoice.data.post.id) + "/comment", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mediaId: voiceUpload.data.media.id,
        messageType: "voice"
      })
    });
    assert(voiceComment.res.status === 201, "voice comment creation failed");

    const voiceComments = await request("/api/v2/posts/" + encodeURIComponent(postForVoice.data.post.id) + "/comments", { headers: authHeaders });
    assert(voiceComments.res.status === 200 && voiceComments.data.comments.some(c => c.messageType === "voice" && c.mediaUrl), "voice comment did not round-trip");

    const transcribeReject = await request("/api/ai/transcribe", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ audio: "not-a-data-url", mimeType: "audio/webm" })
    });
    assert(transcribeReject.res.status === 400, "AI voice transcription validation route failed");

    const channel = await request("/api/v2/channels", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "Smoke Channel", description: "Runtime test" })
    });
    assert(channel.res.status === 201 && channel.data.channel, "channel creation failed");

    const channelList = await request("/api/v2/channels", { headers: authHeaders });
    assert(channelList.res.status === 200 && Array.isArray(channelList.data.channels), "channel list failed");

    const post = await request("/api/v2/posts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ text: "RIZORA smoke test #rizora" })
    });
    assert(post.res.status === 201 && post.data.post, "post creation failed");

    const feed2 = await request("/api/v2/feed?tab=for-you", { headers: authHeaders });
    assert(feed2.res.status === 200 && feed2.data.posts.some(p => p.id === post.data.post.id), "created post missing from feed");


    const draft = await request("/api/v2/drafts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Smoke draft",
        text: "Draft content for runtime verification."
      })
    });
    assert(draft.res.status === 201 && draft.data.draft, "draft creation failed");

    const draftPublish = await request("/api/v2/drafts/" + encodeURIComponent(draft.data.draft.id) + "/publish", {
      method: "POST",
      headers: authHeaders,
      body: "{}"
    });
    assert(draftPublish.res.status === 201 && draftPublish.data.post, "draft publish failed");

    const scheduled = await request("/api/v2/schedules", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        scheduledFor: new Date(Date.now() + 120000).toISOString(),
        text: "Scheduled content for runtime verification."
      })
    });
    assert(scheduled.res.status === 201 && scheduled.data.schedule, "schedule creation failed");

    const scheduledPublish = await request("/api/v2/schedules/" + encodeURIComponent(scheduled.data.schedule.id) + "/publish", {
      method: "POST",
      headers: authHeaders,
      body: "{}"
    });
    assert(scheduledPublish.res.status === 201 && scheduledPublish.data.post, "scheduled publish failed");

    const poll = await request("/api/v2/polls", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        text: "Runtime poll",
        question: "Does the smoke test work?",
        options: ["Yes", "Absolutely"]
      })
    });
    assert(poll.res.status === 201 && poll.data.post && poll.data.post.poll, "poll creation failed");

    const series = await request("/api/v2/series", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Smoke Series",
        description: "Runtime series verification"
      })
    });
    assert(series.res.status === 201 && series.data.series, "series creation failed");

    const seriesEpisode = await request("/api/v2/series/" + encodeURIComponent(series.data.series.id) + "/episodes", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        postId: post.data.post.id,
        episodeNumber: 1,
        episodeTitle: "Episode One"
      })
    });
    assert(seriesEpisode.res.status === 200 && seriesEpisode.data.series, "series episode attach failed");

    const event = await request("/api/v2/events", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Smoke Event",
        description: "Runtime event verification",
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        durationMinutes: 30,
        visibility: "public"
      })
    });
    assert(event.res.status === 201 && event.data.event, "event creation failed");

    const rsvp = await request("/api/v2/events/" + encodeURIComponent(event.data.event.id) + "/rsvp", {
      method: "POST",
      headers: authHeaders,
      body: "{}"
    });
    assert(rsvp.res.status === 200 && rsvp.data.event && rsvp.data.event.going === true, "event RSVP failed");

    const eventCancel = await request("/api/v2/events/" + encodeURIComponent(event.data.event.id) + "/cancel", {
      method: "POST",
      headers: authHeaders,
      body: "{}"
    });
    assert(eventCancel.res.status === 200 && eventCancel.data.event && eventCancel.data.event.status === "cancelled", "event cancel failed");

    const customFeed = await request("/api/v2/custom-feeds", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Smoke Feed",
        query: "rizora",
        hashtags: ["rizora"],
        creators: [username]
      })
    });
    assert(customFeed.res.status === 201 && customFeed.data.feed, "custom feed creation failed");

    const experiments = await request("/api/v2/experiments", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title: "Smoke Experiment",
        hypothesis: "Variant B will improve engagement.",
        metric: "engagement",
        variantA: "Version A",
        variantB: "Version B"
      })
    });
    assert(experiments.res.status === 201 && experiments.data.experiment, "experiment creation failed");

    const memberships = await request("/api/v2/memberships/me", { headers: authHeaders });
    assert(memberships.res.status === 200 && Array.isArray(memberships.data.joined), "membership endpoint failed");

    const freeTier = await request("/api/v2/memberships/free-tiers", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        name: "Smoke Community",
        description: "Free membership runtime verification",
        perks: ["Community access"],
        priceNaira: 0
      })
    });
    assert(freeTier.res.status === 201 && freeTier.data.tier && Number(freeTier.data.tier.priceNaira) === 0, "free tier creation failed");

    const joinUsername = "smoke_join_" + suffix;
    const joinEmail = joinUsername + "@example.com";
    const signup2 = await request("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": smokeIp },
      body: JSON.stringify({
        username: joinUsername,
        displayName: "RIZORA Smoke Member",
        email: joinEmail,
        password: "SmokePass123",
        confirmPassword: "SmokePass123"
      })
    });
    assert(signup2.res.status === 201, "second signup failed: " + JSON.stringify(signup2.data));
    const cookie2 = cookieFrom(signup2.res);
    assert(cookie2.startsWith("rizora_session="), "second signup did not return a session cookie");

    const joinHeaders = { Cookie: cookie2, "Content-Type": "application/json" };
    const freeJoin = await request("/api/v2/memberships/free-tiers/" + encodeURIComponent(freeTier.data.tier.id) + "/join", {
      method: "POST",
      headers: joinHeaders,
      body: "{}"
    });
    assert(freeJoin.res.status === 201 && freeJoin.data.joined === true, "free membership join failed");

    const freeCancel = await request("/api/v2/memberships/free-memberships/" + encodeURIComponent(freeJoin.data.membership.id) + "/cancel", {
      method: "POST",
      headers: joinHeaders,
      body: "{}"
    });
    assert(freeCancel.res.status === 200 && freeCancel.data.status === "cancelled", "free membership cancel failed");

    const products = await request("/api/v2/products", { headers: authHeaders });
    assert(products.res.status === 200 && Array.isArray(products.data.products), "products endpoint failed");

    const contentAnalytics = await request("/api/v2/analytics/content", { headers: authHeaders });
    assert(contentAnalytics.res.status === 200 && Array.isArray(contentAnalytics.data.posts), "content analytics failed");

    const aiStatus = await request("/api/ai/status");
    assert(aiStatus.res.status === 200 && aiStatus.data.success === true && ["configured","transcriptionConfigured","musicConfigured","imageConfigured","videoConfigured","voiceIsolationConfigured"].every(key => typeof aiStatus.data[key] === "boolean") && !("provider" in aiStatus.data) && !("model" in aiStatus.data), "AI status must return capability flags only, with no provider or model identifiers, in CI and production");

    const preferences = await request("/api/v2/preferences", { headers: authHeaders });
    assert(preferences.res.status === 200 && preferences.data.preferences, "preferences endpoint failed");

    const trials = await request("/api/v2/trials/mine", { headers: authHeaders });
    assert(trials.res.status === 200 && Array.isArray(trials.data.trials), "creator trials endpoint failed");

    const protection = await request("/api/v2/protection/mine", { headers: authHeaders });
    assert(protection.res.status === 200 && Array.isArray(protection.data.proofs), "content protection endpoint failed");

    const dataExport = await request("/api/v2/data/export", { headers: authHeaders });
    assert(dataExport.res.status === 200 && dataExport.data.data, "data export endpoint failed");

    const premium = await request("/api/v2/premium/status", { headers: authHeaders });
    assert(premium.res.status === 200 && "active" in premium.data, "premium status failed");

    const assistant = await request("/api/v2/assistant/brief", { headers: authHeaders });
    assert(assistant.res.status === 200 && assistant.data.brief && Array.isArray(assistant.data.brief.actions), "creator assistant failed");

    const insight = await request("/api/v2/search-insights?q=rizora", { headers: authHeaders });
    assert(insight.res.status === 200 && insight.data.insights, "search insights failed");

    const onboarding = await request("/api/v2/onboarding", { headers: authHeaders });
    assert(onboarding.res.status === 200 && Array.isArray(onboarding.data.tasks), "onboarding endpoint failed");

    const profile = await request("/api/v2/profiles/" + encodeURIComponent(username), { headers: authHeaders });
    assert(profile.res.status === 200 && profile.data.profile && profile.data.profile.username === username, "public creator profile failed");

    const support = await request("/api/v2/support/tickets", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        subject: "Smoke support ticket",
        message: "Runtime support workflow verification."
      })
    });
    assert(support.res.status === 201 && support.data.ticket, "support ticket creation failed");

    const business = await request("/api/v2/business/summary", { headers: authHeaders });
    assert(business.res.status === 200 && business.data.business && business.data.business.totals, "business summary failed");

    const portfolio = await request("/api/v2/portfolio", { headers: authHeaders });
    assert(portfolio.res.status === 200 && portfolio.data.portfolio, "portfolio endpoint failed");

    const plans = await request("/api/v2/plans", { headers: authHeaders });
    assert(plans.res.status === 200 && Array.isArray(plans.data.plans), "planning endpoint failed");

    const globalFeed = await request("/api/v2/feeds", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        name: "Smoke Global Feed",
        hashtags: ["rizora"],
        creatorIds: [username]
      })
    });
    assert(globalFeed.res.status === 201 && globalFeed.data.feed, "global custom feed creation failed");

    const globalFeedItems = await request("/api/v2/feeds/" + encodeURIComponent(globalFeed.data.feed.id) + "/items", { headers: authHeaders });
    assert(globalFeedItems.res.status === 200 && Array.isArray(globalFeedItems.data.posts), "global custom feed items failed");

    const insights = await request("/api/v2/search-insights?q=rizora", { headers: authHeaders });
    assert(insights.res.status === 200 && insights.data.insights && Array.isArray(insights.data.insights.trending), "search insights failed");

    console.log("RIZORA runtime smoke test: PASS");
  } finally {
    child.kill("SIGTERM");
    await sleep(500);
  }
}

main().catch(error => {
  console.error("RIZORA runtime smoke test: FAIL");
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
