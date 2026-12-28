/* RIZORA appearance preference: Black is the default; White and System remain explicit choices. */
(function () {
  var root = document.documentElement;
  var systemMedia = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var migrationKey = "rizora_theme_default_contract_v2";
  function normalizePreference(value) {
    value = String(value || "").toLowerCase();
    if (value === "black" || value === "dark") return "black";
    if (value === "white" || value === "light") return "white";
    if (value === "system") return "system";
    return "black";
  }
  function readPreference() {
    try {
      var saved = localStorage.getItem("rizora_app_theme") || localStorage.getItem("rizora_profile_theme");
      if (localStorage.getItem(migrationKey) !== "1") {
        var legacy = String(saved || "").toLowerCase();
        if (!legacy || legacy === "system") saved = "black";
        localStorage.setItem(migrationKey, "1");
      }
      var preference = normalizePreference(saved);
      if (!saved || String(saved).toLowerCase() !== preference) localStorage.setItem("rizora_app_theme", preference);
      localStorage.setItem("rizora_profile_theme", preference);
      return preference;
    } catch (_) { return "black"; }
  }
  function sync() {
    var preference = readPreference();
    var landing = !!document.querySelector(".rz-public-shell");
    var effective = preference === "black" ? "dark" : preference === "white" ? "light" : (systemMedia && systemMedia.matches ? "dark" : "light");
    root.setAttribute("data-rizora-preference", preference);
    root.classList.toggle("rz-landing", landing);
    root.classList.toggle("dark", effective === "dark");
    if (root.getAttribute("data-rizora-theme") !== effective) root.setAttribute("data-rizora-theme", effective);
    if (document.body && document.body.getAttribute("data-rizora-theme") !== effective) document.body.setAttribute("data-rizora-theme", effective);
    root.style.colorScheme = effective;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", effective === "dark" ? "#100d17" : "#f7f5f8");
  }
  window.RIZORA_SYNC_THEME = sync;
  sync();
  if (systemMedia) {
    if (typeof systemMedia.addEventListener === "function") systemMedia.addEventListener("change", sync);
    else if (typeof systemMedia.addListener === "function") systemMedia.addListener(sync);
  }
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-rizora-theme", "class"] });
  var timer;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(sync, 60); }).observe(root, { childList: true, subtree: true });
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