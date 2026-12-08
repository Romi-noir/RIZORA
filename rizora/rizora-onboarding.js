/* First-time creator setup. Completion is tracked per signed-in RIZORA account. */
(function(){
  "use strict";
  var LEGACY_KEY="rizora_onboarding_v1";
  var KEY_PREFIX="rizora_onboarding_v1:";
  var steps=[
    {t:"Welcome to RIZORA",s:"CREATOR GROWTH. Three quick questions and your space is ready.",intro:true},
    {k:"create",t:"What do you create?",s:"Pick everything that fits you.",o:["Music","Short videos","Podcasts","Art & design","Writing","Gaming","Comedy","Education","Fashion","Photography"]},
    {k:"platforms",t:"Where do you post?",s:"We'll shape tips and growth missions around these.",o:["TikTok","Instagram","YouTube","X","Audius","Audiomack","Apple Music","Snapchat","Facebook","Threads","Twitch","Boomplay"]},
    {k:"goal",t:"What's your main goal?",s:"Choose one. You can change it later in settings.",single:true,o:["Grow my audience","Land brand deals","Release my music","Build a community","Earn from my content"]},
    {t:"You're all set",s:"Your feed, NOIR ® and growth missions now follow your picks.",end:true}
  ];
  var picks={create:[],platforms:[],goal:[]},index=0,el=null,user=null,timer=null,tries=0;
  function currentUser(){return window.RIZORA_CURRENT_USER||(window.state&&window.state.user)||null;}
  function inApp(){return !document.querySelector(".rz-public-shell,.rz-auth")&&document.querySelector(".rz-mobile-nav,.rz-top-brand,.rz-app-shell");}
  function accountKey(){return KEY_PREFIX+String(user&&user.id||"unknown");}
  function dispatchComplete(skipped){
    if(!user||!user.id)return;
    window.dispatchEvent(new CustomEvent("rizora:setup-complete",{detail:{userId:String(user.id),picks:picks,skipped:!!skipped}}));
  }
  function removeOverlay(){
    if(!el)return;
    el.classList.add("is-leaving");
    var old=el;el=null;
    setTimeout(function(){if(old&&old.parentNode)old.remove();},260);
  }
  function save(skipped){
    if(!user||!user.id)return;
    try{
      localStorage.setItem(accountKey(),JSON.stringify({done:true,skipped:!!skipped,picks:picks,at:Date.now()}));
      localStorage.removeItem(LEGACY_KEY);
    }catch(_){}
    removeOverlay();
    dispatchComplete(skipped);
  }
  function render(){
    if(!el)return;
    var step=steps[index];
    var dots=steps.map(function(_,n){return '<i class="'+(n===index?"on":"")+'"></i>';}).join("");
    var body=step.o?'<div class="rzo-chips" role="group" aria-label="'+step.t+'">'+step.o.map(function(value){
      var on=picks[step.k].indexOf(value)>-1;
      return '<button type="button" class="rzo-chip'+(on?" on":"")+'" aria-pressed="'+on+'">'+value+'</button>';
    }).join("")+"</div>":(step.intro||step.end?'<img class="rzo-logo" src="/rizora-logo.png" alt="RIZORA">':"");
    var canNext=!step.k||picks[step.k].length>0;
    el.querySelector(".rzo-card").innerHTML='<div class="rzo-dots">'+dots+'</div>'+body+'<h2>'+step.t+'</h2><p>'+step.s+'</p><div class="rzo-actions">'+
      (step.end?"":'<button type="button" class="rzo-skip">Skip</button>')+
      '<button type="button" class="rzo-next"'+(canNext?"":" disabled")+'>'+(step.intro?"Get started":step.end?"Start creating":"Continue")+'</button></div>';
    var card=el.querySelector(".rzo-card");
    card.classList.remove("rzo-in");void card.offsetWidth;card.classList.add("rzo-in");
  }
  function open(){
    el=document.createElement("div");el.className="rzo";
    el.setAttribute("role","dialog");el.setAttribute("aria-modal","true");el.setAttribute("aria-label","Set up your RIZORA account");
    el.innerHTML='<div class="rzo-card"></div>';
    document.body.appendChild(el);
    el.addEventListener("click",function(event){
      var button=event.target.closest("button");if(!button)return;
      var step=steps[index];
      if(button.classList.contains("rzo-skip"))return save(true);
      if(button.classList.contains("rzo-next")){if(step.end)return save(false);index++;return render();}
      if(button.classList.contains("rzo-chip")){
        var value=button.textContent,list=picks[step.k],position=list.indexOf(value);
        if(step.single)picks[step.k]=position>-1?[]:[value];
        else if(position>-1)list.splice(position,1);else list.push(value);
        render();
      }
    });
    render();
  }
  function maybeStart(){
    if(!inApp())return false;
    user=currentUser();
    if(!user||!user.id)return false;
    try{
      if(localStorage.getItem(accountKey())){dispatchComplete(false);return true;}
      /* Migrate the old browser-wide setup flag to the account that owns this open session. */
      if(localStorage.getItem(LEGACY_KEY)){localStorage.setItem(accountKey(),localStorage.getItem(LEGACY_KEY));localStorage.removeItem(LEGACY_KEY);dispatchComplete(false);return true;}
    }catch(_){}
    open();return true;
  }
  function start(){
    if(timer)clearInterval(timer);
    timer=setInterval(function(){tries++;if(maybeStart()||tries>600){clearInterval(timer);timer=null;}},500);
    maybeStart();
  }
  window.addEventListener("rizora:auth-ready",start);
  window.addEventListener("rizora:workspace-ready",start);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
  /* The core app can set state.user after this module has loaded. */
  var watcher=new MutationObserver(function(){if(!el&&maybeStart()){watcher.disconnect();}});
  if(document.body)watcher.observe(document.body,{childList:true,subtree:true});
})();