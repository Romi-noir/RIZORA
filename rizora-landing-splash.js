/* Root landing splash. The regular RIZORA loader remains responsible for internal loading. */
(function(){
  "use strict";
  var root=document.documentElement;
  if(!root||root.getAttribute("data-rizora-landing-splash")!=="true")return;
  var splash=document.getElementById("rzLandingSplash");
  if(!splash)return;
  var reduced=!!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var started=Date.now(),minimum=reduced?250:950,done=false,scheduled=false,observer=null,failSafe=null;
  function rendered(){return !!document.querySelector(".rz-public-shell,.rz-auth,.rz-top");}
  function removeSplash(){
    if(done||!splash.isConnected)return;
    done=true;
    if(observer)observer.disconnect();
    if(failSafe!==null)clearTimeout(failSafe);
    splash.classList.add("is-leaving");
    splash.setAttribute("aria-hidden","true");
    splash.setAttribute("aria-busy","false");
    window.setTimeout(function(){if(splash.parentNode)splash.parentNode.removeChild(splash);},reduced?0:420);
  }
  function finish(){
    if(done||scheduled)return;
    scheduled=true;
    window.setTimeout(removeSplash,Math.max(0,minimum-(Date.now()-started)));
  }
  function check(){if(rendered())finish();}
  if(typeof MutationObserver==="function"){
    observer=new MutationObserver(check);
    observer.observe(document.documentElement,{childList:true,subtree:true});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",check,{once:true});
  else check();
  window.addEventListener("load",check,{once:true});
  failSafe=window.setTimeout(finish,7600);
  window.RIZORA_LANDING_SPLASH_READY=finish;
})();