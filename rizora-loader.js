(function () {
  "use strict";

  var overlay = document.getElementById("rizoraBoot");
  if (!overlay) return;

  var completed = false;
  var observer = null;
  var fallbackTimer = null;

  function finish() {
    if (completed) return;
    completed = true;

    if (observer) observer.disconnect();
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);

    overlay.dataset.phase = "leaving";
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("aria-busy", "false");

    var reducedMotion = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(function () {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }, reducedMotion ? 0 : 420);
  }

  function appHasRendered() {
    return !!document.querySelector(".rz-public-shell, .rz-auth, .rz-top");
  }

  function checkReady() {
    if (appHasRendered()) finish();
  }

  if (typeof window.MutationObserver === "function") {
    observer = new window.MutationObserver(checkReady);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkReady, { once: true });
  } else {
    checkReady();
  }

  /* Fail open to the static SEO landing page if the application bundle fails. */
  fallbackTimer = window.setTimeout(finish, 12000);

  /* Supports an explicit ready signal from future application entry points. */
  window.RIZORA_LOADER_READY = finish;
})();
