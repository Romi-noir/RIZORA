(function(){
  "use strict";
  var activeRoom=null,activeLiveId="",isHost=false,modal=null,stage=null,sdkPromise=null;
  function api(path,options){
    if(!window.RIZORA_API_CALL)throw new Error("RIZORA is still connecting. Try again in a moment.");
    return window.RIZORA_API_CALL(path,options||{});
  }
  function esc(value){return String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function loadSdk(){
    if(window.LivekitClient)return Promise.resolve(window.LivekitClient);
    if(sdkPromise)return sdkPromise;
    sdkPromise=new Promise(function(resolve,reject){
      var script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/livekit-client@2.25.0/dist/livekit-client.umd.min.js";
      script.async=true;
      script.onload=function(){window.LivekitClient?resolve(window.LivekitClient):reject(new Error("The LiveKit browser SDK did not initialize."));};
      script.onerror=function(){reject(new Error("The real-time video service could not load. Check your connection and content blockers."));};
      document.head.appendChild(script);
    });
    return sdkPromise;
  }
  function ensureModal(liveId,publishing){
    closeModal(false);
    var root=document.createElement("div");
    root.className="rz-live-room-overlay";
    root.innerHTML='<section class="rz-live-room-dialog" role="dialog" aria-modal="true" aria-label="RIZORA Live Space"><header><div><span class="rz-live-room-kicker">RIZORA LIVE SPACE</span><h2>Live room</h2><p id="rzLiveRoomStatus" role="status" aria-live="polite">Connecting securely…</p></div><button type="button" class="rz-live-room-close" data-live-close aria-label="Close live room">×</button></header><div id="rzLiveRoomStage" class="rz-live-room-stage"><div class="rz-live-room-wait">Preparing your live room…</div></div><div class="rz-live-room-toolbar"><span id="rzLiveRoomPeople">Connecting participants…</span><div class="rz-live-room-actions"><button type="button" id="rzLiveEnableAudio">Enable audio</button><button type="button" id="rzLiveMic">Mute mic</button><button type="button" id="rzLiveCamera">Turn camera off</button><button type="button" id="rzLiveLeave" class="danger">'+(publishing?"End live":"Leave live")+'</button></div></div>'+(publishing?'<div class="rz-live-room-invite"><label for="rzLiveInviteNames">Invite creators to join your Live Space</label><div><input id="rzLiveInviteNames" type="text" maxlength="400" placeholder="creator1, creator2"><button type="button" id="rzLiveSendInvites">Send invitations</button></div><p id="rzLiveInviteStatus" role="status"></p></div>':'')+'</section>';
    var style=document.getElementById("rzLiveRoomStyles");
    if(!style){style=document.createElement("style");style.id="rzLiveRoomStyles";style.textContent='.rz-live-room-overlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.78);backdrop-filter:blur(14px);display:grid;place-items:center;padding:16px}.rz-live-room-dialog{width:min(1080px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#111;color:#fff;border:1px solid #343434;border-radius:22px;padding:20px;box-shadow:0 24px 80px rgba(0,0,0,.45)}.rz-live-room-dialog header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.rz-live-room-kicker{font-size:10px;letter-spacing:.16em;color:#b9a6ff}.rz-live-room-dialog h2{margin:5px 0;font-size:24px}.rz-live-room-dialog header p{margin:0;color:#bdbdbd;font-size:13px}.rz-live-room-close{border:0;background:#252525;color:white;border-radius:50%;width:38px;height:38px;font-size:24px}.rz-live-room-stage{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px;margin:18px 0;min-height:220px}.rz-live-room-stage video{width:100%;aspect-ratio:16/9;object-fit:cover;background:#050505;border-radius:14px}.rz-live-room-stage audio{display:none}.rz-live-room-wait{grid-column:1/-1;display:grid;place-items:center;min-height:220px;border:1px solid #333;border-radius:14px;color:#bbb}.rz-live-room-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;color:#bbb;font-size:12px}.rz-live-room-actions{display:flex;gap:8px;flex-wrap:wrap}.rz-live-room-actions button,.rz-live-room-invite button{border:1px solid #444;background:#222;color:#fff;border-radius:10px;padding:10px 13px;cursor:pointer}.rz-live-room-actions .danger{background:#9d1e31;border-color:#9d1e31}.rz-live-room-invite{margin-top:18px;padding-top:16px;border-top:1px solid #333}.rz-live-room-invite label{display:block;font-size:13px;margin-bottom:8px}.rz-live-room-invite>div{display:flex;gap:8px}.rz-live-room-invite input{min-width:0;flex:1;background:#202020;color:#fff;border:1px solid #444;border-radius:10px;padding:11px}.rz-live-room-invite p{font-size:12px;color:#c7b8ff;min-height:16px}@media(max-width:600px){.rz-live-room-dialog{padding:14px;border-radius:18px}.rz-live-room-actions button{flex:1}.rz-live-room-toolbar{align-items:stretch}.rz-live-room-invite>div{flex-direction:column}}';document.head.appendChild(style);}
    document.body.appendChild(root);modal=root;stage=root.querySelector("#rzLiveRoomStage");activeLiveId=liveId;isHost=publishing===true;
    root.addEventListener("click",function(event){if(event.target===root||event.target.closest("[data-live-close]"))closeModal(true);});
    root.querySelector("#rzLiveEnableAudio").onclick=function(){if(activeRoom&&activeRoom.startAudio)activeRoom.startAudio().catch(function(){});};
    root.querySelector("#rzLiveMic").onclick=async function(){if(!activeRoom)return;var enabled=activeRoom.localParticipant.isMicrophoneEnabled;await activeRoom.localParticipant.setMicrophoneEnabled(!enabled);this.textContent=enabled?"Unmute mic":"Mute mic";};
    root.querySelector("#rzLiveCamera").onclick=async function(){if(!activeRoom)return;var enabled=activeRoom.localParticipant.isCameraEnabled;await activeRoom.localParticipant.setCameraEnabled(!enabled);this.textContent=enabled?"Turn camera on":"Turn camera off";};
    root.querySelector("#rzLiveLeave").onclick=function(){closeModal(true);};
    var inviteButton=root.querySelector("#rzLiveSendInvites");
    if(inviteButton)inviteButton.onclick=async function(){var names=String(root.querySelector("#rzLiveInviteNames").value||"").split(/[,\s]+/).map(function(x){return x.trim().replace(/^@/,"");}).filter(Boolean);var status=root.querySelector("#rzLiveInviteStatus");if(!names.length){status.textContent="Enter at least one RIZORA username.";return;}inviteButton.disabled=true;try{var result=await api("/api/v2/live/invite",{method:"POST",body:JSON.stringify({liveId:activeLiveId,usernames:names})});status.textContent=(result.invited||[]).length+" invitation(s) sent."+(result.notFound&&result.notFound.length?" Not found: "+result.notFound.join(", "):"");}catch(error){status.textContent=error.message||"Invitations could not be sent.";}finally{inviteButton.disabled=false;}};
    return root;
  }
  function participantTile(identity,name,local){
    var tile=document.createElement("div");tile.className="rz-live-room-tile";tile.dataset.participant=identity;
    var label=document.createElement("span");label.className="rz-live-room-name";label.textContent=(name||identity||"Creator")+(local?" · You":"");label.style.cssText="display:block;color:#ddd;font-size:12px;padding:6px 2px";
    tile.appendChild(label);return tile;
  }
  function getTile(participant){
    if(!stage)return null;
    var identity=participant.identity||"participant",tile=stage.querySelector('[data-participant="'+CSS.escape(identity)+'"]');
    if(!tile){tile=participantTile(identity,participant.name||identity,participant===activeRoom.localParticipant);stage.querySelector(".rz-live-room-wait")?.remove();stage.appendChild(tile);}
    return tile;
  }
  function attach(track,participant){
    if(!track||!participant||!stage)return;
    var tile=getTile(participant),element=track.attach();
    if(track.kind==="video"){element.autoplay=true;element.playsInline=true;element.muted=participant===activeRoom.localParticipant;}
    tile.appendChild(element);
  }
  function updatePeople(){
    if(!modal||!activeRoom)return;
    var count=1+(activeRoom.remoteParticipants?activeRoom.remoteParticipants.size:0);
    var label=modal.querySelector("#rzLiveRoomPeople");if(label)label.textContent=count+" participant"+(count===1?"":"s")+" connected";
  }
  async function open(liveId){
    if(!liveId)throw new Error("The Live Space ID is missing.");
    var sdk=await loadSdk();
    var credentials=await api("/api/v2/live/token",{method:"POST",body:JSON.stringify({liveId:liveId})});
    var root=ensureModal(liveId,credentials.canPublish===true);
    var status=root.querySelector("#rzLiveRoomStatus");
    try{
      var room=new sdk.Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:sdk.VideoPresets&&sdk.VideoPresets.h720?sdk.VideoPresets.h720.resolution:undefined}});
      activeRoom=room;
      room.on(sdk.RoomEvent.TrackSubscribed,function(track,publication,participant){attach(track,participant);});
      room.on(sdk.RoomEvent.TrackUnsubscribed,function(track){track.detach().forEach(function(element){element.remove();});});
      room.on(sdk.RoomEvent.ParticipantConnected,updatePeople);
      room.on(sdk.RoomEvent.ParticipantDisconnected,function(participant){var tile=stage&&stage.querySelector('[data-participant="'+CSS.escape(participant.identity)+'"]');if(tile)tile.remove();updatePeople();});
      room.on(sdk.RoomEvent.Disconnected,function(){if(status)status.textContent="Connection ended.";});
      await room.connect(credentials.serverUrl,credentials.token);
      if(credentials.canPublish){
        await room.localParticipant.setCameraEnabled(true,{resolution:sdk.VideoPresets&&sdk.VideoPresets.h720?sdk.VideoPresets.h720.resolution:undefined});
        await room.localParticipant.setMicrophoneEnabled(true);
        room.localParticipant.videoTrackPublications.forEach(function(publication){if(publication.track)attach(publication.track,room.localParticipant);});
      }
      if(status)status.textContent=credentials.canPublish?"You are live. Your camera and microphone are on.":"You are watching this Live Space.";
      updatePeople();
      room.remoteParticipants.forEach(function(participant){participant.trackPublications.forEach(function(publication){if(publication.track&&publication.isSubscribed)attach(publication.track,participant);});});
      return true;
    }catch(error){
      if(status)status.textContent=error.message||"Could not connect to the Live Space.";
      throw error;
    }
  }
  async function closeModal(endLive){
    var room=activeRoom,liveId=activeLiveId,host=isHost;activeRoom=null;activeLiveId="";isHost=false;
    if(room){try{if(room.localParticipant){await room.localParticipant.setCameraEnabled(false);await room.localParticipant.setMicrophoneEnabled(false);}await room.disconnect();}catch(_){}}
    if(liveId&&endLive){try{if(host)await api("/api/v2/live/end",{method:"POST"});else await api("/api/v2/live/leave",{method:"POST",body:JSON.stringify({liveId:liveId})});}catch(error){if(window.RIZORA_POPUP)window.RIZORA_POPUP("Live room",error.message||"Could not close the Live Space.","warning");}}
    if(modal){modal.remove();modal=null;stage=null;}
    if(window.RIZORA_API_CALL&&window.state&&window.state.view==="live")window.RIZORA_API_CALL("/api/v2/live/discover").then(function(data){window.state.live=data.lives||[];window.RIZORA_GOTO("live");}).catch(function(){});
  }
  document.addEventListener("click",async function(event){
    var accept=event.target.closest("[data-live-invite-accept]"),decline=event.target.closest("[data-live-invite-decline]");
    var button=accept||decline;if(!button)return;event.preventDefault();button.disabled=true;
    try{var result=await api("/api/v2/live/invites/respond",{method:"POST",body:JSON.stringify({inviteId:button.getAttribute("data-invite-id"),accept:!!accept})});if(accept){await open(result.liveId);}else{button.closest(".rz-live-invite-card")?.remove();}}
    catch(error){if(window.RIZORA_POPUP)window.RIZORA_POPUP("Live invitation",error.message||"Could not respond to the invitation.","warning");}
    finally{button.disabled=false;}
  });
  window.RIZORA_LIVE_CLIENT={open:open,close:function(){return closeModal(true);},isConnected:function(){return !!activeRoom;}};
})();