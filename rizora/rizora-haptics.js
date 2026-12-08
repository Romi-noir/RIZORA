/* Small device haptics. No vibration on unsupported devices or reduced-motion preference. */
(function(){
  "use strict";
  function reduced(){return !!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);}
  function vibrate(pattern){
    if(reduced()||!navigator||typeof navigator.vibrate!=="function")return;
    try{navigator.vibrate(pattern);}catch(_){}
  }
  document.addEventListener("pointerdown",function(event){
    var button=event.target.closest("button,[role=button],.rz-btn");
    if(!button||button.disabled||button.getAttribute("aria-disabled")==="true"||button.hasAttribute("data-no-haptic"))return;
    vibrate(10);
  },{passive:true});
  document.addEventListener("keydown",function(event){
    if(event.repeat||!(event.key==="Enter"||event.key===" "))return;
    var button=event.target.closest("button,[role=button],.rz-btn");
    if(!button||button.disabled||button.getAttribute("aria-disabled")==="true"||button.hasAttribute("data-no-haptic"))return;
    vibrate(10);
  });
  document.addEventListener("change",function(event){
    var control=event.target;
    if(!control||!(control.matches("input[type=checkbox],input[role=switch],[role=switch]")))return;
    vibrate(15);
  });
  window.addEventListener("rizora:mission-completed",function(){vibrate([20,40,20]);});
  window.RIZORA_HAPTIC=function(kind){
    if(kind==="mission")vibrate([20,40,20]);
    else if(kind==="toggle")vibrate(15);
    else vibrate(10);
  };
})();