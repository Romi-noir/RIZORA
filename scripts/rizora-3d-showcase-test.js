"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const root = process.cwd();
const core = fs.readFileSync("rizora-v2.js", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("rizora-3d-showcase.css", "utf8");
const showcase = fs.readFileSync("rizora-3d-showcase.js", "utf8");
const serviceWorker = fs.readFileSync("service-worker.js", "utf8");

function makeClassList() {
  const values = new Set();
  return {
    add(name) { values.add(name); },
    remove(name) { values.delete(name); },
    contains(name) { return values.has(name); },
    toggle(name, force) {
      if (force === undefined) force = !values.has(name);
      if (force) values.add(name);
      else values.delete(name);
      return Boolean(force);
    }
  };
}

function makeElement() {
  const listeners = new Map();
  return {
    listeners,
    classList: makeClassList(),
    attributes: {},
    style: {
      display: "none",
      transform: "",
      removeProperty(name) { delete this[name]; },
      setProperty(name, value, priority) {
        this[name] = value;
        if (priority) this[name + "Priority"] = priority;
      }
    },
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      const entries = listeners.get(name) || [];
      listeners.set(name, entries.filter(entry => entry !== fn));
    },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] == null ? null : this.attributes[name]; },
    removeAttribute(name) { delete this.attributes[name]; }
  };
}

function makeEnvironment(options) {
  const mediaListeners = [];
  const pendingFrames = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const section = makeElement();
  section.offsetHeight = 4000;
  section.rectTop = 0;
  section.connected = true;
  section.getBoundingClientRect = function() { return { top: section.rectTop }; };

  const steps = Array.from({ length: 4 }, () => makeElement());
  section.querySelectorAll = () => steps;

  const logo = makeElement();
  logo.src = "";
  logo.hidden = false;
  const fallback = makeElement();
  fallback.hidden = false;
  section.querySelector = selector => {
    if (selector === "[data-rz-showcase-logo]") return logo;
    if (selector === ".rz-mark-fallback") return fallback;
    return null;
  };

  const ids = {
    rzShowcase: section,
    rz3dRig: makeElement(),
    rzSlabA: makeElement(),
    rzSlabB: makeElement(),
    rzScreenCore: makeElement(),
    rzScreenDAW: makeElement(),
    rzScreenNoir: makeElement(),
    rzScreenGrowth: makeElement(),
    rzScrollLabel: { textContent: "" },
    rzShowcaseStageCount: { textContent: "" }
  };

  const rootElement = {
    classList: makeClassList(),
    contains(node) { return node && node.connected !== false; }
  };

  const media = {
    matches: options.matches,
    addEventListener(name, fn) { if (name === "change") mediaListeners.push(fn); },
    addListener(fn) { mediaListeners.push(fn); },
    change(matches) {
      media.matches = matches;
      mediaListeners.slice().forEach(fn => fn({ matches }));
    }
  };

  let nextFrame = 1;
  const window = {
    navigator: { maxTouchPoints: options.touchPoints || 0 },
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia() { return media; },
    addEventListener(name, fn) {
      if (!windowListeners.has(name)) windowListeners.set(name, []);
      windowListeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      const entries = windowListeners.get(name) || [];
      windowListeners.set(name, entries.filter(entry => entry !== fn));
    },
    requestAnimationFrame(fn) {
      const id = nextFrame++;
      pendingFrames.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) {
      pendingFrames.delete(id);
      window.cancelledFrames++;
    },
    cancelledFrames: 0,
    MutationObserver: class {
      constructor(callback) { this.callback = callback; this.disconnected = false; }
      observe() {}
      disconnect() { this.disconnected = true; }
    }
  };

  const document = {
    documentElement: rootElement,
    body: {},
    visibilityState: "visible",
    getElementById(id) { return ids[id] || null; },
    addEventListener(name, fn) {
      if (!documentListeners.has(name)) documentListeners.set(name, []);
      documentListeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      const entries = documentListeners.get(name) || [];
      documentListeners.set(name, entries.filter(entry => entry !== fn));
    }
  };

  function runFrame() {
    const entry = pendingFrames.entries().next();
    assert.equal(entry.done, false, "expected a scheduled animation frame");
    pendingFrames.delete(entry.value[0]);
    entry.value[1]();
  }

  return {
    window, document, media, section, ids, steps, pendingFrames,
    windowListeners, documentListeners, runFrame
  };
}

function runShowcase(env) {
  vm.runInNewContext(showcase, { window: env.window, document: env.document });
}

function testMobileDoesNotActivate() {
  const env = makeEnvironment({ matches: false, touchPoints: 0 });
  runShowcase(env);
  assert.equal(env.windowListeners.has("scroll"), false, "mobile must not attach a scroll listener");
  assert.equal(env.section.listeners.has("pointermove"), false, "mobile must not attach a pointer listener");
  assert.equal(env.pendingFrames.size, 0, "mobile must not start a requestAnimationFrame loop");
  assert.equal(env.document.documentElement.classList.contains("rz-showcase-desktop"), false);
  assert.equal(env.ids.rzShowcase.style.display, "none");
}

function testTouchDeviceDoesNotActivate() {
  const env = makeEnvironment({ matches: true, touchPoints: 5 });
  runShowcase(env);
  assert.equal(env.windowListeners.has("scroll"), false, "touch devices must not attach a scroll listener");
  assert.equal(env.section.listeners.has("pointermove"), false, "touch devices must not attach a pointer listener");
  assert.equal(env.pendingFrames.size, 0, "touch devices must not schedule animation frames");
  assert.equal(env.document.documentElement.classList.contains("rz-showcase-desktop"), false);
}

function testDesktopStagesAndCleanup() {
  const env = makeEnvironment({ matches: true, touchPoints: 0 });
  runShowcase(env);

  assert.equal(env.document.documentElement.classList.contains("rz-showcase-desktop"), true);
  assert.equal(env.ids.rzShowcase.style.display, undefined, "desktop activation removes the inline hidden state");
  assert.equal((env.windowListeners.get("scroll") || []).length, 1, "desktop attaches one scroll listener");
  assert.equal((env.section.listeners.get("pointermove") || []).length, 1, "desktop attaches one pointer listener");
  assert.equal(env.pendingFrames.size, 1, "desktop schedules an initial render");
  env.runFrame();
  assert.equal(env.pendingFrames.size, 0, "idle showcase must not run a permanent animation loop");
  assert.equal(env.ids.rzScreenCore.classList.contains("active"), true);
  assert.match(env.ids.rzScrollLabel.textContent, /SCROLL TO EXPLORE/);

  env.section.rectTop = -1700;
  env.windowListeners.get("scroll")[0]();
  env.runFrame();
  assert.equal(env.ids.rzScreenNoir.classList.contains("active"), true, "scroll progress must activate the NOIR stage");
  assert.equal(env.ids.rzShowcaseStageCount.textContent, "03 / 04");

  const pointerMove = env.section.listeners.get("pointermove")[0];
  pointerMove({ pointerType: "mouse", clientX: 1300, clientY: 90 });
  assert.equal(env.pendingFrames.size, 1, "cursor movement schedules a frame");
  env.media.change(false);
  assert.equal(env.pendingFrames.size, 0, "leaving desktop mode cancels the pending frame");
  assert.ok(env.window.cancelledFrames > 0, "a scheduled animation frame must be cancelled on deactivation");
  assert.equal(env.windowListeners.get("scroll").length, 0, "desktop scroll listener must be detached");
  assert.equal(env.section.listeners.get("pointermove").length, 0, "desktop pointer listener must be detached");
  assert.equal(env.document.documentElement.classList.contains("rz-showcase-desktop"), false);
  assert.equal(env.ids.rzShowcase.style.display, "none", "the stage is hidden again when desktop conditions stop matching");
}

function testResponsiveWiringAndContent() {
  assert.match(index, /rizora-3d-showcase\.css[^>]+media="\(min-width: 981px\) and \(hover: hover\) and \(pointer: fine\)"/);
  assert.ok(index.includes("rizora-3d-showcase.css?v=20261209-desktop-first-visit-fix"), "The first-visit 3D stylesheet must use a new cache version.");
  assert.ok(index.includes("rizora-v2.js?v=20261209-auth-public-shell-report"), "The first-visit gate must ship with a cache-busted app script.");
  assert.match(css, /#rzShowcase\s*\{\s*display:\s*none\s*!important;/);
  assert.match(css, /@media\s*\(min-width:\s*981px\)\s*and\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)/);
  assert.match(css, /height:\s*400vh;/, "the first-visit experience must retain its scroll-driven stages");
  assert.match(css, /position:\s*sticky;/, "the 3D showcase must remain pinned while its stages change");
  assert.match(css, /overflow-x:\s*clip\s*!important;/, "the landing shell must not create a vertical sticky scroll container");
  assert.match(css, /overflow-y:\s*visible\s*!important;/, "the landing shell must allow the pinned scene to travel through all stages");
  assert.match(css, /\.rz-showcase-scene\s*\{/);
  assert.doesNotMatch(css, /Keep the desktop Creator OS showcase in normal document flow/);
  assert.ok(core.includes("rizora_landing_3d_seen_desktop_v2"), "the 3D experience must be gated by a persistent first-visit marker");
  assert.ok(core.includes("window.__RIZORA_3D_SHOWCASE_LOADER=update"), "the desktop gate must re-evaluate the visit state when the landing view re-renders");
  assert.ok(core.includes("if(hasSeenIntro())") && core.includes("hideShowcase();"), "returning desktop visitors must be hidden when the landing view re-renders");
  assert.ok(core.includes("IntersectionObserver") && core.includes("rememberIntro"), "the visit marker must be set only once the visitor reaches the showcase");
  assert.match(core, /maxTouchPoints/);
  assert.match(core, /rizora-3d-showcase\.js/);
  assert.match(core, /style="display:none!important"/);
  for (const feature of [
    "RIZORA CREATOR OS",
    "MUSIC STUDIO · AUDIO TOOLS",
    "NOIR ® AI · CREATOR TOOLS",
    "CREATOR GROWTH TOOLS"
  ]) assert.ok(core.includes(feature), "missing showcase feature: " + feature);
  const gateStart = core.indexOf("function loadDesktopShowcase()");
  const gateEnd = core.indexOf("window.RIZORA_LIVE_USERS", gateStart);
  const gate = core.slice(gateStart, gateEnd);
  assert.ok(gate.includes('rizora_landing_3d_seen_desktop_v2'), "the desktop introduction must use the corrected visit marker");
  assert.ok(gate.includes("return Boolean(media.matches)&&Number(nav.maxTouchPoints||0)===0;"), "desktop eligibility must require a fine-pointer query and no touch points");
  assert.ok(!gate.includes("ontouchstart"), "a browser touch API must not disqualify a fine-pointer desktop");
  const updateStart = gate.indexOf("function update()");
  const updateEnd = gate.indexOf("window.__RIZORA_3D_SHOWCASE_LOADER", updateStart);
  const updateBlock = gate.slice(updateStart, updateEnd);
  assert.ok(updateBlock.indexOf("if(!canRun())") < updateBlock.indexOf("markReady();"),
    "touch and non-desktop devices must be excluded before the visit observer is attached");
  assert.ok(gate.includes('classList.contains("rz-showcase-desktop")'), "the visit must only be remembered after the 3D desktop stage is active");
  assert.ok(gate.includes("rizora-3d-showcase.js?v=20261209-desktop-first-visit-fix"),
    "the dynamically loaded 3D module must be cache-busted with the desktop gate fix");
  assert.match(showcase, /maxTouchPoints/);
  assert.match(showcase, /removeEventListener\("scroll"/);
  assert.match(showcase, /removeEventListener\("pointermove"/);
  assert.match(showcase, /cancelAnimationFrame/);
  assert.ok(!serviceWorker.includes("rizora-3d-showcase.js") && !serviceWorker.includes("rizora-3d-showcase.css"), "mobile service-worker install must not pre-cache PC-only showcase assets");
  assert.ok(core.includes("data-rz-showcase-logo") && showcase.includes("/assets/rizora-r-emblem.svg"), "desktop stage must request the specified transparent RIZORA mark lazily");
}

testMobileDoesNotActivate();
testTouchDeviceDoesNotActivate();
testDesktopStagesAndCleanup();
function testFinePointerDesktopWithTouchApi(){
  const env = makeEnvironment({ matches: true, touchPoints: 0 });
  env.window.ontouchstart = null;
  runShowcase(env);
  assert.equal(env.document.documentElement.classList.contains("rz-showcase-desktop"), true,
    "a fine-pointer desktop must still run when the browser exposes the touch API");
}
testFinePointerDesktopWithTouchApi();
testResponsiveWiringAndContent();
console.log("RIZORA PC-only 3D showcase tests: PASS");
