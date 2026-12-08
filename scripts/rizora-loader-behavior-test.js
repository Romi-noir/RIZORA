"use strict";

const assert = require("assert").strict;
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

const html = read("index.html");
const loaderCss = read("rizora-loader.css");
const reactantsCss = read("rizora-ui-reactants.css");
const loaderJs = read("rizora-loader.js");
const serviceWorker = read("service-worker.js");
const server = read("server.js");

assert.ok(html.includes('<link rel="stylesheet" href="/rizora-loader.css?v=20261208">'));
assert.ok(html.includes('<link rel="stylesheet" href="/rizora-ui-reactants.css?v=20261208">'));
assert.ok(html.includes('id="rizoraBoot" class="rz-boot" data-phase="splash"'));
assert.ok(html.includes('src="/rizora-cover.png" alt="RIZORA logo"'));
assert.ok(!html.includes("/rizora-logo.png"), "The splash must use the checked-in logo asset.");
assert.ok(
  /<\/div><script src="\/rizora-loader\.js\?v=20261208" defer><\/script><div id="toast"/.test(html),
  "The loader controller must be placed immediately after the splash element."
);
assert.ok(!html.includes("rzBootRetry"), "The obsolete refresh timeout fallback must be removed.");

assert.ok(loaderCss.includes('[data-phase="leaving"]'));
assert.ok(loaderCss.includes("prefers-reduced-motion"));
assert.ok(reactantsCss.includes(":focus-visible"));
assert.ok(reactantsCss.includes("#seoLanding"));

assert.ok(loaderJs.includes("MutationObserver"));
assert.ok(loaderJs.includes(".rz-public-shell, .rz-auth, .rz-top"));
assert.ok(loaderJs.includes("12000"));
assert.ok(loaderJs.includes("RIZORA_LOADER_READY"));

assert.ok(serviceWorker.includes("rizora-v2-shell-v78-loader-controller"));
for (const asset of ["/rizora-loader.css", "/rizora-ui-reactants.css", "/rizora-loader.js"]) {
  assert.ok(serviceWorker.includes(asset), `Service worker does not pre-cache ${asset}.`);
}
for (const asset of ['"rizora-loader.css"', '"rizora-loader.js"', '"rizora-ui-reactants.css"']) {
  assert.ok(server.includes(asset), `Backend static allowlist is missing ${asset}.`);
}

console.log("RIZORA loader behavior: PASS");
