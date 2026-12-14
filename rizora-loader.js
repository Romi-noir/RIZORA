/* RIZORA LOADER & SPLASH CONTROLLER
   Phase 1: isolated R emblem. Phase 2: circular purple loading frame.
   Global API: RizoraLoader.show(), hide(), markup(), setButtonLoading(). */
(function () {
  "use strict";
  var LOGO = "/assets/rizora-r-emblem.svg";
  var activeCount = 0;
  var overlay = null;

  function markup(small) {
    return '<span class="rz-loader-mark' + (small ? ' is-sm' : '') + '" role="status" aria-label="Loading">' +
      '<i class="rz-loader-ring" aria-hidden="true"></i>' +
      '<span class="rz-loader-dash" aria-hidden="true"></span>' +
      '<img src="' + LOGO + '" class="rz-loader-logo" alt="">' +
    '</span>';
  }

  function ensureOverlay() {
    if (overlay && overlay.isConnected) return overlay;
    overlay = document.createElement("div");
    overlay.className = "rz-loader-overlay";
    overlay.id = "rzGlobalLoader";
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    overlay.setAttribute("aria-busy", "true");
    overlay.innerHTML = '<div class="rz-loader-box">' + markup(false) +
      '<div class="rz-loader-label">Starting RIZORA...</div></div>';
    (document.body || document.documentElement).appendChild(overlay);
    return overlay;
  }

  function show(text) {
    var current = ensureOverlay();
    activeCount += 1;
    var label = current.querySelector(".rz-loader-label");
    if (label) label.textContent = String(text || "Loading...");
    current.setAttribute("aria-busy", "true");
    current.classList.add("is-active");
  }

  function hide(force) {
    activeCount = force ? 0 : Math.max(0, activeCount - 1);
    if (overlay && activeCount === 0) {
      overlay.classList.remove("is-active");
      overlay.setAttribute("aria-busy", "false");
    }
  }

  function setButtonLoading(button, isLoading, loadingText) {
    if (!button) return;
    if (isLoading) {
      if (!button.hasAttribute("data-rz-loader-original-html")) {
        button.setAttribute("data-rz-loader-original-html", button.innerHTML);
        button.setAttribute("data-rz-loader-original-disabled", button.disabled ? "true" : "false");
        button.setAttribute("data-rz-loader-original-busy", button.getAttribute("aria-busy") || "");
        button.setAttribute("data-rz-loader-had-busy", button.hasAttribute("aria-busy") ? "true" : "false");
      }
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.classList.add("is-loading");
      button.innerHTML = markup(true);
      if (loadingText) {
        var label = document.createElement("span");
        label.className = "rz-loader-button-label";
        label.style.marginLeft = "8px";
        label.textContent = String(loadingText);
        button.appendChild(label);
      }
      return;
    }

    if (button.hasAttribute("data-rz-loader-original-html")) {
      button.innerHTML = button.getAttribute("data-rz-loader-original-html") || "";
      button.disabled = button.getAttribute("data-rz-loader-original-disabled") === "true";
      button.classList.remove("is-loading");
      if (button.getAttribute("data-rz-loader-had-busy") === "true") {
        button.setAttribute("aria-busy", button.getAttribute("data-rz-loader-original-busy") || "");
      } else {
        button.removeAttribute("aria-busy");
      }
      [
        "data-rz-loader-original-html",
        "data-rz-loader-original-disabled",
        "data-rz-loader-original-busy",
        "data-rz-loader-had-busy"
      ].forEach(function (name) { button.removeAttribute(name); });
    }
  }

  window.RizoraLoader = {
    show: show,
    hide: hide,
    markup: markup,
    setButtonLoading: setButtonLoading
  };

  var boot = document.getElementById("rizoraBoot");
  if (!boot) return;

  try {
    if (document.documentElement && boot.parentNode !== document.documentElement) {
      document.documentElement.appendChild(boot);
    }
  } catch (_) {}

  var reduceMotion = !!(window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var startedAt = Date.now();
  var minDuration = reduceMotion ? 350 : 1600;
  var bootFinished = false;
  var dismissalScheduled = false;
  var observer = null;
  var phaseTimer = null;
  var failSafeTimer = null;
  var dismissTimer = null;

  boot.dataset.phase = "splash";
  boot.setAttribute("aria-busy", "true");

  function appHasRendered() {
    return !!document.querySelector(".rz-public-shell, .rz-auth, .rz-top");
  }

  function completeBoot() {
    if (bootFinished || !boot || !boot.isConnected) return;
    bootFinished = true;
    if (observer) observer.disconnect();
    if (phaseTimer !== null) window.clearTimeout(phaseTimer);
    if (failSafeTimer !== null) window.clearTimeout(failSafeTimer);
    if (dismissTimer !== null) window.clearTimeout(dismissTimer);
    boot.dataset.phase = "leaving";
    boot.classList.add("is-dismissed");
    boot.setAttribute("aria-hidden", "true");
    boot.setAttribute("aria-busy", "false");
    window.setTimeout(function () {
      if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    }, reduceMotion ? 0 : 480);
  }

  function finishBoot(force) {
    if (bootFinished || dismissalScheduled) return;
    dismissalScheduled = true;
    var remaining = force ? 0 : Math.max(0, minDuration - (Date.now() - startedAt));
    dismissTimer = window.setTimeout(completeBoot, remaining);
  }

  function checkReady() {
    if (appHasRendered()) finishBoot(false);
  }

  if (!reduceMotion) {
    phaseTimer = window.setTimeout(function () {
      if (!bootFinished && boot && boot.isConnected) boot.dataset.phase = "loading";
    }, 1050);
  }

  if (typeof window.MutationObserver === "function") {
    observer = new window.MutationObserver(checkReady);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkReady, { once: true });
  } else {
    checkReady();
  }
  window.addEventListener("load", checkReady, { once: true });

  /* Fail open if the application bundle fails or a network asset hangs. */
  failSafeTimer = window.setTimeout(function () { finishBoot(true); }, 8000);
  window.RIZORA_LOADER_READY = function () { finishBoot(false); };
})();
