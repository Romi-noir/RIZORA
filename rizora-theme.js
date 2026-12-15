/* Keeps the .dark class on <html> in sync with RIZORA's data-rizora-theme attribute.
   Light = no class (:root tokens). Dark / gold / custom = .dark tokens. */
(function () {
  var root = document.documentElement;
  function sync() {
    var saved;
    try { saved=localStorage.getItem("rizora_app_theme") || localStorage.getItem("rizora_profile_theme"); } catch (_) {}
    var mode=saved || root.getAttribute("data-rizora-theme") || "light";
    var landing=!!document.querySelector(".rz-public-shell");
    var effective=landing?"dark":(mode==="light"?"light":"dark");
    root.classList.toggle("rz-landing",landing);
    root.classList.toggle("dark",effective!=="light");
    if(root.getAttribute("data-rizora-theme")!==effective)root.setAttribute("data-rizora-theme",effective);
    if(document.body&&document.body.getAttribute("data-rizora-theme")!==effective)document.body.setAttribute("data-rizora-theme",effective);
    root.style.colorScheme=effective;
    var meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.setAttribute("content",effective==="dark"?"#0f0f0f":"#ffffff");
  }
  window.RIZORA_SYNC_THEME=sync;
  try {
    if (!root.getAttribute("data-rizora-theme")) {
      var saved = localStorage.getItem("rizora_app_theme") || localStorage.getItem("rizora_profile_theme") || "light";
      root.setAttribute("data-rizora-theme", saved === "light" ? "light" : "dark");
    }
  } catch (_) {}
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-rizora-theme", "class"] });
  /* Landing page is dark-only: re-check when screens change */
  var t; new MutationObserver(function(){ clearTimeout(t); t = setTimeout(sync, 60); }).observe(document.documentElement, { childList: true, subtree: true });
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
