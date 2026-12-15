"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const index = read("index.html");
const focusLogo = read("rizora-focus-logo.js");
const presentation = read("rizora-presentation-stability.css");
const serviceWorker = read("service-worker.js");

// The legacy 3D showcase must stay out of the shipped page and offline cache.
assert.doesNotMatch(index, /rizora-3d-showcase\.(?:css|js)/);
assert.doesNotMatch(serviceWorker, /rizora-3d-showcase\.(?:css|js)/);

// The replacement logo and presentation layer must load on the production shell.
assert.match(index, /rizora-presentation-stability\.css/);
assert.match(index, /rizora-focus-logo\.js/);
assert.match(serviceWorker, /rizora-presentation-stability\.css/);
assert.match(serviceWorker, /rizora-focus-logo\.js/);

// The old scene is hidden; the logo is a fixed right-side focus affordance.
assert.match(presentation, /#rzShowcase\s*\{\s*display:none!important;?\s*\}/);
assert.match(presentation, /\.rz-focus-logo\s*\{[^}]*position:fixed;[^}]*right:clamp\(/s);
assert.match(presentation, /\.rz-focus-logo\.is-visible/);
assert.match(presentation, /@keyframes\s+rzFocusLogoFloat/);
assert.match(presentation, /prefers-reduced-motion:reduce/);
assert.match(presentation, /@media\(max-width:980px\)/);

// Only fine-pointer desktop devices mount the logo; it appears while a field is focused.
assert.match(focusLogo, /matchMedia\("\(min-width: 981px\) and \(hover: hover\) and \(pointer: fine\)"\)/);
assert.match(focusLogo, /logo\.src="\/rizora-mark\.webp\?v=20261214-final-mark"/);
assert.match(focusLogo, /addEventListener\("focusin"/);
assert.match(focusLogo, /addEventListener\("focusout"/);
assert.match(focusLogo, /classList\.add\("is-visible"\)/);
assert.match(focusLogo, /classList\.remove\("is-visible"\)/);

console.log("RIZORA focus-logo replacement tests: PASS");
