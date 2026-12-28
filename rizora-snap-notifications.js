/* RIZORA floating Snap-style notification engine. User-supplied text is always inserted as text. */
(function(){
  "use strict";
  var audioContext=null,host=null,DEFAULT_AVATAR="/assets/rizora-r-emblem.svg?v=20261228-brand-v3";
  function safeText(value,fallback,max){var text=String(value==null?"":value).trim();return (text||fallback||"").slice(0,max||180);}
  function safeImage(value){
    var raw=String(value||"").trim();
    if(!raw)return DEFAULT_AVATAR;
    try{
      var parsed=new URL(raw,location.origin);
      if((parsed.protocol!=="https:"&&parsed.protocol!=="http:")||parsed.username||parsed.password)return DEFAULT_AVATAR;
      if(/\/(?:rizora-icon-(?:32|128)\.png|rizora-mark\.webp|rizora-cover\.png|logo-neon\.png)$/i.test(parsed.pathname))return DEFAULT_AVATAR;
      if(parsed.origin!==location.origin&&parsed.protocol!=="https:")return DEFAULT_AVATAR;
      return parsed.href;
    }catch(_){return DEFAULT_AVATAR;}
  }
  function chime(type){
    try{
      var Ctor=window.AudioContext||window.webkitAudioContext;if(!Ctor)return;
      if(!audioContext)audioContext=new Ctor();
      if(audioContext.state==="suspended")audioContext.resume();
      var now=audioContext.currentTime,osc=audioContext.createOscillator(),gain=audioContext.createGain();
      osc.connect(gain);gain.connect(audioContext.destination);
      if(type==="screenshot"||type==="recording"){osc.type="triangle";osc.frequency.setValueAtTime(620,now);osc.frequency.exponentialRampToValueAtTime(380,now+.14);gain.gain.setValueAtTime(.15,now);gain.gain.exponentialRampToValueAtTime(.001,now+.16);osc.start(now);osc.stop(now+.16);}
      else{osc.type="sine";osc.frequency.setValueAtTime(780,now);osc.frequency.exponentialRampToValueAtTime(1180,now+.08);gain.gain.setValueAtTime(.12,now);gain.gain.exponentialRampToValueAtTime(.001,now+.12);osc.start(now);osc.stop(now+.12);}
    }catch(_){}
  }
  function haptics(type){
    if(!navigator.vibrate||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    try{navigator.vibrate(type==="screenshot"||type==="recording"?[35,40,35,40,60]:type==="streak"?[20,50,40]:12);}catch(_){}
  }
  function getHost(){
    if(!host||!document.body.contains(host)){host=document.createElement("div");host.className="rz-snap-banner-host";host.id="rzSnapBannerHost";host.setAttribute("aria-live","polite");host.setAttribute("aria-relevant","additions");document.body.appendChild(host);}
    return host;
  }
  function typeDetails(type){
    var valid=["photo","video","chat","screenshot","recording","streak","typing"];
    if(valid.indexOf(type)<0)type="chat";
    var badge=type==="photo"?"photo-snap":type==="video"?"video-snap":type==="screenshot"?"screenshot-alert":type==="recording"?"recording-alert":type==="streak"?"streak-alert":"chat-msg";
    var mark=type==="screenshot"?"!":type==="recording"?"●":type==="streak"?"🔥":type==="typing"?"…":type==="video"?"▶":type==="photo"?"●":"✉";
    return {type:type,badge:badge,mark:mark};
  }
  function showBanner(options){
    var opts=options||{},details=typeDetails(opts.type||"chat");
    var sender=safeText(opts.sender,"RIZORA Creator",80),preview=safeText(opts.preview,"Sent you a message",220);
    var duration=Math.max(1800,Math.min(12000,Number(opts.duration)||(details.type==="screenshot"?6500:4200)));
    var avatarUrl=safeImage(opts.avatar);
    chime(details.type);haptics(details.type);
    var pill=document.createElement("div");pill.className="rz-snap-pill";pill.tabIndex=0;pill.setAttribute("role","button");pill.setAttribute("aria-label",sender+". "+preview);
    var avatarWrap=document.createElement("div");avatarWrap.className="rz-snap-avatar-wrap";
    var image=document.createElement("img");image.className="rz-snap-avatar-img";image.src=avatarUrl;image.alt="";image.loading="lazy";
    image.addEventListener("error",function(){image.src=DEFAULT_AVATAR;},{once:true});
    var badge=document.createElement("span");badge.className="rz-snap-type-badge "+details.badge;badge.textContent=details.mark;
    avatarWrap.appendChild(image);avatarWrap.appendChild(badge);
    var textCol=document.createElement("div");textCol.className="rz-snap-text-col";
    var header=document.createElement("div");header.className="rz-snap-header-row";
    var title=document.createElement("span");title.className="rz-snap-sender";title.textContent=sender;
    var stamp=document.createElement("span");stamp.className="rz-snap-timestamp";stamp.textContent="Just now";
    var body=document.createElement("div");body.className="rz-snap-message-preview";body.textContent=preview;
    header.appendChild(title);header.appendChild(stamp);textCol.appendChild(header);textCol.appendChild(body);
    var action=document.createElement("button");action.type="button";action.className="rz-snap-action-btn";action.title="Open";action.setAttribute("aria-label","Open notification");action.textContent="›";
    var handle=document.createElement("div");handle.className="rz-snap-drag-handle";handle.setAttribute("aria-hidden","true");
    pill.appendChild(avatarWrap);pill.appendChild(textCol);pill.appendChild(action);pill.appendChild(handle);
    getHost().appendChild(pill);
    var dismissed=false,timer=window.setTimeout(dismiss,duration);
    function dismiss(){if(dismissed)return;dismissed=true;clearTimeout(timer);pill.classList.add("is-dismissing");window.setTimeout(function(){if(pill.parentNode)pill.parentNode.removeChild(pill);},270);}
    function open(){dismiss();if(typeof opts.onOpen==="function"){opts.onOpen();return;}if(opts.target&&typeof window.RIZORA_OPEN_CHAT==="function"){window.RIZORA_OPEN_CHAT(String(opts.target));return;}if(typeof window.RIZORA_OPEN_MESSAGES==="function")window.RIZORA_OPEN_MESSAGES();}
    pill.addEventListener("click",open);
    pill.addEventListener("keydown",function(event){if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}else if(event.key==="Escape")dismiss();});
    action.addEventListener("click",function(event){event.stopPropagation();open();});
    var touchStart=0;
    pill.addEventListener("touchstart",function(event){touchStart=event.touches[0].clientY;},{passive:true});
    pill.addEventListener("touchend",function(event){if(touchStart-event.changedTouches[0].clientY>28)dismiss();},{passive:true});
    if(document.hidden)sendSystemNotification({title:sender,body:preview,icon:avatarUrl,tag:"rizora-"+details.type+"-"+sender});
    return {dismiss:dismiss,element:pill};
  }
  function sendSystemNotification(payload){
    if(!("Notification" in window)||Notification.permission!=="granted")return;
    var title=safeText(payload&&payload.title,"RIZORA",80),body=safeText(payload&&payload.body,"You have a new notification.",220),icon=safeImage(payload&&payload.icon),tag=safeText(payload&&payload.tag,"rizora-notification",100);
    try{
      if("serviceWorker" in navigator){navigator.serviceWorker.ready.then(function(reg){reg.showNotification(title,{body:body,icon:icon,badge:"/assets/rizora-r-emblem.svg?v=20261228-brand-v3",tag:tag,renotify:true,data:{url:"/?open=messages"}});}).catch(function(){});}
      else new Notification(title,{body:body,icon:icon,tag:tag});
    }catch(_){}
  }
  var api={
    showBanner:showBanner,
    notifyNewMessage:function(sender,avatarUrl,target,preview){return showBanner({type:"chat",sender:sender,avatar:avatarUrl,preview:preview||"Sent you a message",target:target});},
    notifyNewSnap:function(sender,hasVideo,avatarUrl,target){return showBanner({type:hasVideo?"video":"photo",sender:sender,avatar:avatarUrl,preview:hasVideo?"New video Snap · Tap to view":"New photo Snap · Tap to view",target:target});},
    notifyScreenshot:function(sender,targetName,avatarUrl){return showBanner({type:"screenshot",sender:"Screenshot detected",avatar:avatarUrl,preview:safeText(sender,"A creator",80)+" captured "+safeText(targetName,"your chat",80)+".",duration:7000});},
    notifyScreenRecording:function(sender,avatarUrl){return showBanner({type:"recording",sender:"Screen recording",avatar:avatarUrl,preview:safeText(sender,"A creator",80)+" started screen recording.",duration:7000});},
    notifyStreakAlert:function(friendName,days,hours,avatarUrl){return showBanner({type:"streak",sender:"Streak expiring soon",avatar:avatarUrl,preview:"Send a Snap to @"+safeText(friendName,"friend",80)+" to keep your "+Math.max(0,Number(days)||0)+"-day streak ("+Math.max(1,Number(hours)||2)+"h left).",duration:8000});},
    notifyReplay:function(sender,avatarUrl){return showBanner({type:"photo",sender:sender,avatar:avatarUrl,preview:"Replayed your Snap."});},
    notifyTyping:function(sender,avatarUrl,target){return showBanner({type:"typing",sender:sender,avatar:avatarUrl,preview:"is typing a message…",duration:3000,target:target});},
    sendSystemNotification:sendSystemNotification,
    requestSystemPermission:function(){if(!("Notification" in window))return Promise.resolve("unsupported");return Notification.requestPermission();}
  };
  window.RizoraSnapNotifications=api;
})();