/* RIZORA chat presence, typing indicators and delivery/read receipts. */
(function(){
  "use strict";
  var HEARTBEAT_MS=30000,CHAT_POLL_MS=3500;
  var heartbeatTimer=null,activeChatPoller=null,currentTargetUser=null,typingTimeout=null;
  var typingTarget="",typingActive=false,started=false,lastTypingState=false;
  function callApi(path,options){
    if(typeof window.RIZORA_API_CALL==="function")return window.RIZORA_API_CALL(path,options||{});
    return fetch(path,Object.assign({credentials:"include"},options||{})).then(function(response){return response.json().then(function(data){if(!response.ok){var error=new Error(data.error||"RIZORA request failed.");error.status=response.status;throw error;}return data;});});
  }
  function formatPresence(lastActiveAt,isTyping){
    if(isTyping)return {text:"typing",className:"is-typing",isOnline:true,isTyping:true};
    if(!lastActiveAt)return {text:"Offline",className:"",isOnline:false,isTyping:false};
    var stamp=Date.parse(lastActiveAt),diff=Date.now()-stamp;
    if(!Number.isFinite(stamp)||diff<0)return {text:"Offline",className:"",isOnline:false,isTyping:false};
    var minutes=Math.floor(diff/60000),hours=Math.floor(minutes/60);
    if(minutes<2.5)return {text:"Active now",className:"is-active",isOnline:true,isTyping:false};
    if(minutes<6)return {text:"Online",className:"is-active",isOnline:true,isTyping:false};
    if(minutes<60)return {text:"Active "+minutes+"m ago",className:"",isOnline:false,isTyping:false};
    if(hours<24)return {text:"Active "+hours+"h ago",className:"",isOnline:false,isTyping:false};
    if(hours<48)return {text:"Active yesterday",className:"",isOnline:false,isTyping:false};
    var days=Math.floor(hours/24);
    return {text:days<7?"Active "+days+"d ago":"Offline",className:"",isOnline:false,isTyping:false};
  }
  function renderStatus(element,presence){
    if(!element)return;
    element.className="rz-chat-status "+(presence.className||"");
    element.replaceChildren(document.createTextNode(presence.text||"Offline"));
    if(presence.isTyping){
      var dots=document.createElement("span");dots.className="rz-typing-dots";dots.setAttribute("aria-hidden","true");
      for(var i=0;i<3;i++)dots.appendChild(document.createElement("span"));
      element.appendChild(dots);
    }
  }
  function renderTicks(message,isOwn){
    if(!isOwn)return "";
    var state=message&&message.read===true?"read":message&&(message.delivered===true||message.deliveredAt)?"delivered":"sent";
    var label=state==="read"?"Read":state==="delivered"?"Delivered":"Sent";
    return '<span class="rz-ticks '+state+'" title="'+label+'" aria-label="'+label+'">'+(state==="sent"?"✓":"✓✓")+'</span>';
  }
  function sendHeartbeat(){
    if(document.hidden||!window.RIZORA_CURRENT_USER)return Promise.resolve();
    return callApi("/api/v2/presence/heartbeat",{method:"POST",body:JSON.stringify({})}).catch(function(){});
  }
  function startHeartbeat(){
    if(!window.RIZORA_CURRENT_USER)return;
    if(heartbeatTimer)clearInterval(heartbeatTimer);
    sendHeartbeat();
    heartbeatTimer=setInterval(sendHeartbeat,HEARTBEAT_MS);
    if(!started){
      started=true;
      window.addEventListener("focus",sendHeartbeat);
      document.addEventListener("visibilitychange",function(){if(!document.hidden)sendHeartbeat();});
    }
  }
  function setTyping(target,active){
    if(!target)return Promise.resolve();
    return callApi("/api/v2/messages/"+encodeURIComponent(target)+"/typing",{method:"POST",body:JSON.stringify({active:active===true})}).catch(function(){});
  }
  function bindTypingListener(inputElement,target){
    if(!inputElement||!target)return;
    inputElement.addEventListener("input",function(){
      var value=String(inputElement.value||"").trim();
      if(value&&!typingActive){typingActive=true;typingTarget=target;setTyping(target,true);}
      if(typingTimeout)clearTimeout(typingTimeout);
      typingTimeout=setTimeout(function(){typingActive=false;setTyping(target,false);},2500);
    });
    inputElement.addEventListener("blur",function(){
      if(typingTimeout)clearTimeout(typingTimeout);
      typingActive=false;setTyping(target,false);
    });
  }
  async function syncChatroom(target){
    if(!target||target!==currentTargetUser||!window.RIZORA_CURRENT_USER)return;
    try{
      var data=await callApi("/api/v2/presence/"+encodeURIComponent(target));
      if(!data||data.success!==true)return;
      var presence=formatPresence(data.lastActiveAt,data.otherUserIsTyping===true);
      renderStatus(document.getElementById("rzChatStatusSubtitle"),presence);
      if(presence.isTyping&&!lastTypingState&&window.RizoraSnapNotifications)window.RizoraSnapNotifications.notifyTyping(target,"",target);
      lastTypingState=presence.isTyping;
      var dot=document.getElementById("rzChatHeaderPresenceDot");
      if(dot)dot.classList.toggle("online",presence.isOnline);
      var statusById=Object.create(null);
      (Array.isArray(data.messages)?data.messages:[]).forEach(function(item){statusById[String(item.id)]={read:item.read===true,delivered:item.delivered===true};});
      document.querySelectorAll(".rz-chat-history .rz-message-bubble.rz-message-own[data-msg-id]").forEach(function(bubble){
        var state=statusById[String(bubble.getAttribute("data-msg-id")||"")];
        if(!state)return;
        var meta=bubble.querySelector(".rz-message-meta");
        if(!meta)return;
        var old=meta.querySelector(".rz-ticks");
        var status=state.read?"read":state.delivered?"delivered":"sent";
        var label=status==="read"?"Read":status==="delivered"?"Delivered":"Sent";
        var value=status==="sent"?"✓":"✓✓";
        if(old){old.className="rz-ticks "+status;old.textContent=value;old.setAttribute("aria-label",label);old.setAttribute("title",label);}
        else{var tick=document.createElement("span");tick.className="rz-ticks "+status;tick.textContent=value;tick.setAttribute("aria-label",label);tick.setAttribute("title",label);meta.appendChild(tick);}
      });
    }catch(_){}
  }
  function startChatSync(target){
    currentTargetUser=String(target||"");lastTypingState=false;
    if(activeChatPoller)clearInterval(activeChatPoller);
    if(currentTargetUser){syncChatroom(currentTargetUser);activeChatPoller=setInterval(function(){syncChatroom(currentTargetUser);},CHAT_POLL_MS);}
  }
  function stopChatSync(){
    var previous=typingTarget;
    currentTargetUser=null;lastTypingState=false;
    if(activeChatPoller)clearInterval(activeChatPoller);
    activeChatPoller=null;
    if(typingTimeout)clearTimeout(typingTimeout);
    typingTimeout=null;
    typingActive=false;
    typingTarget="";
    if(previous)setTyping(previous,false);
  }
  window.RizoraPresence={startHeartbeat:startHeartbeat,startChatSync:startChatSync,stopChatSync:stopChatSync,formatPresence:formatPresence,renderTicks:renderTicks,bindTypingListener:bindTypingListener,syncChatroom:syncChatroom,sendHeartbeat:sendHeartbeat};
})();