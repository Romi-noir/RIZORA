(function initRizora3DShowcase(window, document) {
  "use strict";

  if (!window || !document || typeof window.matchMedia !== "function") return;

  var QUERY = "(min-width: 981px) and (hover: hover) and (pointer: fine)";
  var media = window.matchMedia(QUERY);
  var session = null;

  function hasTouchHardware() {
    var nav = window.navigator || {};
    return Number(nav.maxTouchPoints || 0) > 0 || ("ontouchstart" in window);
  }

  function desktopAllowed() {
    return Boolean(media.matches) && !hasTouchHardware();
  }

  function removeDesktopClass() {
    if (document.documentElement && document.documentElement.classList) {
      document.documentElement.classList.remove("rz-showcase-desktop");
    }
  }

  function destroy() {
    if (session) {
      session.stop();
      session = null;
    } else {
      removeDesktopClass();
    }
  }

  function init() {
    if (!desktopAllowed()) {
      destroy();
      return;
    }

    var section = document.getElementById("rzShowcase");
    if (!section || !document.documentElement.contains(section)) {
      destroy();
      return;
    }

    if (session && session.section === section) return;
    destroy();

    var rig = document.getElementById("rz3dRig");
    var slabA = document.getElementById("rzSlabA");
    var slabB = document.getElementById("rzSlabB");
    var coreScreen = document.getElementById("rzScreenCore");
    var screenDAW = document.getElementById("rzScreenDAW");
    var screenNoir = document.getElementById("rzScreenNoir");
    var screenGrowth = document.getElementById("rzScreenGrowth");
    var scrollLabel = document.getElementById("rzScrollLabel");
    var stageCount = document.getElementById("rzShowcaseStageCount");
    var textSteps = section.querySelectorAll(".rz-step-copy");

    if (!rig || !slabA || !slabB) { section.style.removeProperty("display"); section.classList.add("rz-showcase-fallback"); return; }

    var active = true;
    var rafId = 0;
    var currentTiltX = 0;
    var currentTiltY = 0;
    var targetTiltX = 0;
    var targetTiltY = 0;
    var activeStep = -1;
    var observer = null;
    var logoImage = section.querySelector("[data-rz-showcase-logo]");
    var logoFallback = section.querySelector(".rz-mark-fallback");

    function setLogoSource() {
      if (!logoImage || logoImage.getAttribute("data-rz-loaded") === "1") return;
      logoImage.setAttribute("data-rz-loaded", "1");
      logoImage.addEventListener("load", function() {
        if (logoFallback) logoFallback.hidden = true;
      }, { once: true });
      logoImage.addEventListener("error", function() {
        logoImage.hidden = true;
        if (logoFallback) logoFallback.hidden = false;
      }, { once: true });
      logoImage.src = "/assets/rizora-r-emblem.svg";
    }

    function getScrollProgress() {
      var rect = section.getBoundingClientRect();
      var totalDist = Math.max(1, section.offsetHeight - window.innerHeight);
      return Math.min(Math.max(-rect.top / totalDist, 0), 1);
    }

    function updateStage(nextStep, progress) {
      if (nextStep !== activeStep) {
        activeStep = nextStep;
        textSteps.forEach(function(el, index) {
          var isActive = index === activeStep;
          el.classList.toggle("active", isActive);
          if (isActive) el.setAttribute("aria-current", "step");
          else el.removeAttribute("aria-current");
        });
        if (coreScreen) coreScreen.classList.toggle("active", activeStep === 0);
        if (screenDAW) screenDAW.classList.toggle("active", activeStep === 1);
        if (screenNoir) screenNoir.classList.toggle("active", activeStep === 2);
        if (screenGrowth) screenGrowth.classList.toggle("active", activeStep === 3);
        if (stageCount) stageCount.textContent = "0" + (activeStep + 1) + " / 04";
      }

      if (scrollLabel) {
        scrollLabel.textContent = progress >= 0.96 ? "CREATOR GROWTH UNFOLDED" : "SCROLL TO EXPLORE";
      }
    }

    function scheduleRender() {
      if (!active || rafId || document.visibilityState === "hidden") return;
      rafId = window.requestAnimationFrame(render);
    }

    function render() {
      rafId = 0;
      if (!active) return;
      if (!document.documentElement.contains(section)) {
        stop();
        return;
      }

      var progress = getScrollProgress();
      currentTiltX += (targetTiltX - currentTiltX) * 0.085;
      currentTiltY += (targetTiltY - currentTiltY) * 0.085;

      var rotX = 10 + currentTiltX;
      var rotY = -23 + currentTiltY;
      var foldAngle = 12;
      var scale = 1;
      var step = 0;

      if (progress < 0.25) {
        var t0 = progress / 0.25;
        rotY = -23 + t0 * 13 + currentTiltY;
        foldAngle = 12 + t0 * 25;
        step = 0;
      } else if (progress < 0.5) {
        var t1 = (progress - 0.25) / 0.25;
        rotX = 10 - t1 * 5 + currentTiltX;
        rotY = -10 + t1 * 17 + currentTiltY;
        foldAngle = 37 + t1 * 33;
        scale = 1 + t1 * 0.08;
        step = 1;
      } else if (progress < 0.75) {
        var t2 = (progress - 0.5) / 0.25;
        rotX = 5 + t2 * 11 + currentTiltX;
        rotY = 7 - t2 * 24 + currentTiltY;
        foldAngle = 70 + t2 * 36;
        scale = 1.08;
        step = 2;
      } else {
        var t3 = (progress - 0.75) / 0.25;
        rotX = 16 - t3 * 16 + currentTiltX;
        rotY = -17 + t3 * 17 + currentTiltY;
        foldAngle = 106 + t3 * 68;
        scale = 1.08 - t3 * 0.04;
        step = 3;
      }

      rig.style.transform =
        "rotateX(" + rotX.toFixed(2) + "deg) " +
        "rotateY(" + rotY.toFixed(2) + "deg) " +
        "scale(" + scale.toFixed(3) + ")";
      slabA.style.transform = "rotateY(" + (-foldAngle * 0.5).toFixed(2) + "deg)";
      slabB.style.transform = "rotateY(" + (foldAngle * 0.5).toFixed(2) + "deg)";
      updateStage(step, progress);

      if (Math.abs(targetTiltX - currentTiltX) > 0.025 ||
          Math.abs(targetTiltY - currentTiltY) > 0.025) {
        scheduleRender();
      }
    }

    function onPointerMove(event) {
      if (event.pointerType && event.pointerType !== "mouse") return;
      var width = Math.max(1, window.innerWidth);
      var height = Math.max(1, window.innerHeight);
      var mouseX = event.clientX / width - 0.5;
      var mouseY = event.clientY / height - 0.5;
      targetTiltX = -mouseY * 15;
      targetTiltY = mouseX * 20;
      scheduleRender();
    }

    function onPointerLeave() {
      targetTiltX = 0;
      targetTiltY = 0;
      scheduleRender();
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        scheduleRender();
      }
    }

    function stop() {
      if (!active) return;
      active = false;
      window.removeEventListener("scroll", scheduleRender);
      window.removeEventListener("resize", scheduleRender);
      section.removeEventListener("pointermove", onPointerMove);
      section.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (observer) observer.disconnect();
      if (rig) rig.style.transform = "";
      if (slabA) slabA.style.transform = "";
      if (slabB) slabB.style.transform = "";
      section.style.setProperty("display", "none", "important");
      removeDesktopClass();
    }

    session = { section: section, stop: stop };

    document.documentElement.classList.add("rz-showcase-desktop");
    section.classList.remove("rz-showcase-fallback");
    section.style.removeProperty("display");
    setLogoSource();

    window.addEventListener("scroll", scheduleRender, { passive: true });
    window.addEventListener("resize", scheduleRender, { passive: true });
    section.addEventListener("pointermove", onPointerMove, { passive: true });
    section.addEventListener("pointerleave", onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (typeof window.MutationObserver === "function" && document.body) {
      observer = new window.MutationObserver(function() {
        if (!document.documentElement.contains(section)) stop();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    scheduleRender();
  }

  function onMediaChange() {
    if (desktopAllowed()) init();
    else destroy();
  }

  window.RIZORA_3D_SHOWCASE_INIT = init;
  window.RIZORA_3D_SHOWCASE_DESTROY = destroy;

  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onMediaChange);
  } else if (typeof media.addListener === "function") {
    media.addListener(onMediaChange);
  }

  init();
})(window, document);
