/* RIZORA appearance preference.
   System is the default light Favour appearance; Black is the explicit dark option.
   Legacy saved values are migrated so existing Black users keep their choice. */
(function () {
  var root = document.documentElement;

  function normalizePreference(value) {
    return value === "white" ? "white" : (value === "black" || value === "dark" ? "black" : "system");
  }

  function readPreference() {
    try {
      var saved = localStorage.getItem("rizora_app_theme") || localStorage.getItem("rizora_profile_theme");
      var preference = normalizePreference(saved);
      if (!saved || saved !== preference) {
        localStorage.setItem("rizora_app_theme", preference);
      }
      localStorage.setItem("rizora_profile_theme", preference);
      return preference;
    } catch (_) {
      return "system";
    }
  }

  function sync() {
    var preference = readPreference();
    var landing = !!document.querySelector(".rz-public-shell");
    var effective = landing || preference === "black" ? "dark" : "light";
    var appearance = landing ? "landing" : preference;

    root.classList.toggle("rz-landing", landing);
    root.classList.toggle("dark", effective === "dark");
    root.setAttribute("data-rizora-appearance", appearance);
    if (document.body) document.body.setAttribute("data-rizora-appearance", appearance);
    if (root.getAttribute("data-rizora-theme") !== effective) {
      root.setAttribute("data-rizora-theme", effective);
    }
    if (document.body && document.body.getAttribute("data-rizora-theme") !== effective) {
      document.body.setAttribute("data-rizora-theme", effective);
    }
    root.style.colorScheme = effective;

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", effective === "dark" ? "#0f0f0f" : "#ffffff");
  }

  window.RIZORA_SYNC_THEME = sync;

  // Apply the default immediately, before the rest of the application is rendered.
  sync();
  new MutationObserver(sync).observe(root, {
    attributes: true,
    attributeFilter: ["data-rizora-theme", "class"]
  });

  // The public landing is dark-only; re-check after the app shell is mounted.
  var timer;
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(sync, 60);
  }).observe(root, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", sync);
})();

/* Scroll-in animation for sections and cards */
(function(){
  if(typeof window==="undefined"||!("IntersectionObserver" in window))return;
  if(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("rz-visible");io.unobserve(e.target);}});},{threshold:.08});
  function scan(){document.querySelectorAll("main section, main [class*='card']:not(.rz-anim-in)").forEach(function(el){
    if(el.classList.contains("rz-anim-in")||el.closest(".rz-boot"))return;
    var r=el.getBoundingClientRect(); if(r.top<innerHeight)return;
    el.classList.add("rz-anim-in");io.observe(el);});}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan);else scan();
  new MutationObserver(function(){clearTimeout(scan.t);scan.t=setTimeout(scan,200);}).observe(document.documentElement,{childList:true,subtree:true});
})();
