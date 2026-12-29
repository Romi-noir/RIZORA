"use strict";
const assert = require("assert").strict;
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const html = read("index.html");
const css = read("rizora-loader.css");
const landingCss = read("rizora-landing-splash.css");
const landingJs = read("rizora-landing-splash.js");
const reactants = read("rizora-ui-reactants.css");
const js = read("rizora-loader.js");
const sw = read("service-worker.js");
const server = read("server.js");
const audit = read("scripts/rizora-predeploy-audit.js");

assert.ok(html.includes('data-rizora-landing-splash') && html.includes('id="rzLandingSplash"'));
assert.ok(html.includes('/assets/rizora-landing-splash.webp'));
assert.ok(html.includes('/rizora-landing-splash.css?v=20261212-tiktok-entry'));
assert.ok(html.includes('/rizora-landing-splash.js?v=20261212-tiktok-entry'));
assert.ok(landingCss.includes('html[data-rizora-landing-splash="true"] #rizoraBoot'));
assert.ok(landingJs.includes("RIZORA_LANDING_SPLASH_READY") && landingJs.includes("MutationObserver"));
assert.ok(js.includes("window.RizoraLoader") && html.includes('id="rizoraBoot"'), "The original app loader must remain intact.");
assert.ok(html.includes('href="/rizora-loader.css?v=20261214-zoom-dismiss"'));
assert.ok(html.includes('href="/rizora-ui-reactants.css?v=20261209-creator-os"'));
assert.ok(html.includes('src="/rizora-mark.webp"') && !html.includes('src="/assets/rizora-r-emblem.svg"'));
assert.ok(html.includes('<div class="rz-boot-sub">CREATOR OS</div>'));
assert.ok(html.includes('<script src="/rizora-loader.js?v=20261214-zoom-dismiss" defer></script>'));
assert.ok(!html.includes("CREATE. GROW ONLY"));
assert.ok(!html.includes("/rizora-logo.png"));
assert.ok(css.includes('[data-phase="loading"]'));
assert.ok(css.includes(".rz-boot.is-dismissed"));
assert.ok(css.includes(".rz-loader-overlay.is-active"));
assert.ok(css.includes(".rz-loader-mark.is-sm"));
assert.ok(css.includes("prefers-reduced-motion"));
assert.ok(reactants.includes(":focus-visible"));
assert.ok(reactants.includes(".rz-skeleton"));
assert.ok(reactants.includes(".rz-audio-reactive-bar"));
assert.ok(js.includes("window.RizoraLoader"));
assert.ok(js.includes("show: show") && js.includes("hide: hide") && js.includes("markup: markup") && js.includes("setButtonLoading: setButtonLoading"));
assert.ok(js.includes("MutationObserver"));
assert.ok(js.includes(".rz-public-shell, .rz-auth, .rz-top"));
assert.ok(js.includes("8000"));
assert.ok(js.includes('var LOGO = "/assets/rizora-r-emblem.svg"'));
assert.ok(sw.includes("rizora-v2-shell-v130-social-stories-trial-topics"),"Offline app shell must include the latest RIZORA workspace cache.");
for (const asset of ["/rizora-loader.css","/rizora-ui-reactants.css","/rizora-loader.js","/assets/rizora-r-emblem.svg"]) {
  assert.ok(sw.includes(asset), "Missing service-worker asset: " + asset);
}
for (const asset of ['"rizora-loader.css"','"rizora-loader.js"','"rizora-ui-reactants.css"']) {
  assert.ok(server.includes(asset), "Missing backend static allowlist asset: " + asset);
}
assert.ok(server.includes('normalized.startsWith("assets/")'));
assert.ok(audit.includes("rizora-v2-shell-v130-social-stories-trial-topics") && audit.includes("favour-studio.html"));
assert.ok(audit.includes("CREATE\\.\\s*GROW\\s*ONLY"));
console.log("RIZORA loader behavior: PASS");
