/* RIZORA loading frame: window.RizoraLoader.show(text) / hide(); RizoraLoader.markup(small) for inline spinners. */
(function(){
  var LOGO="/rizora-logo.png";
  function markup(small){return '<span class="rz-loader-mark'+(small?' is-sm':'')+'" role="img" aria-label="Loading"><i aria-hidden="true"></i><img src="'+LOGO+'" alt=""></span>';}
  var el=null,count=0;
  function ensure(){if(el&&el.isConnected)return el;el=document.createElement("div");el.className="rz-loader";el.setAttribute("aria-live","polite");el.innerHTML='<div class="rz-loader-inner">'+markup(false)+'<div class="rz-loader-text">Loading</div></div>';document.body.appendChild(el);return el;}
  function show(text){var n=ensure();count++;n.querySelector(".rz-loader-text").textContent=text||"Loading";n.classList.add("is-on");}
  function hide(force){count=force?0:Math.max(0,count-1);if(el&&!count)el.classList.remove("is-on");}
  window.RizoraLoader={show:show,hide:hide,markup:markup};
  // Splash shows the R symbol first, then switches to the circular loading frame.
  var boot=document.getElementById("rizoraBoot");
  if(boot&&!boot.dataset.phase)boot.dataset.phase="splash";
  /* Keep the splash outside <body> so the app's first render can't wipe it, then fade it out after a short minimum. */
  if(boot){
    try{document.documentElement.appendChild(boot);}catch(_){}
    var reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    var minMs=reduce?350:1700,start=Date.now(),loaded=document.readyState==="complete";
    if(!reduce)setTimeout(function(){if(boot.isConnected)boot.dataset.phase="loading";},1100);
    function finish(){var wait=Math.max(0,minMs-(Date.now()-start));setTimeout(function(){boot.classList.add("is-done");setTimeout(function(){boot.remove();},reduce?0:420);},wait);}
    if(loaded)finish();else window.addEventListener("load",finish,{once:true});
    setTimeout(function(){if(boot.isConnected)boot.remove();},8000);
  }
})();
