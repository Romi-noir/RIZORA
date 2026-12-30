(function(){
"use strict";
try{
  var initialInviteParams=new URLSearchParams(location.search||"");
  var initialInviteCode=String(initialInviteParams.get("ref")||"").trim();
  if(initialInviteCode){
    sessionStorage.setItem("rizora_community_referral_code",initialInviteCode.slice(0,100));
    sessionStorage.setItem("rizora_community_referral_source",String(initialInviteParams.get("source")||"direct").trim().slice(0,40));
  }
}catch(_){}
var API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,"");
function normalizeMediaUrl(value){var raw=String(value||"").trim();try{var parsed=new URL(raw,API);if(parsed.hostname==="rizora-guse.onrender.com"&&!/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)&&/^\/api\/v2\/media\//i.test(parsed.pathname))return location.origin+parsed.pathname+parsed.search;}catch(_){}return raw;}
window.RIZORA_CURRENT_USER=null;
var state={user:null,profile:null,activation:null,firstPublish:null,composerDraftId:"",composerDraftTimer:null,composerDraftSync:Promise.resolve(),view:(/^\/studio(?:\/|$)/.test(location.pathname))?"studio":"home",authMode:"login",feedTab:"for-you",feed:[],feedOffset:0,feedHasMore:false,discoverCategory:"for-you",discover:{posts:[],creators:[],trendingHashtags:[]},focusedPostId:"",focusedPost:null,activeHashtag:"",hashtagDetail:null,searchSequence:0,discoverBannerIndex:0,discoverSearchTimer:null,discoverBannerTimer:null,tasks:[],socialTasks:[],notifications:[],unreadNotificationCount:0,snapNotificationBaseline:false,snapSeenNotificationIds:[],verification:null,safety:null,points:0,query:"",search:null,aiMessages:[],aiBusy:false,aiRequestId:0,aiAttachmentName:"",aiAttachmentContent:"",aiImageData:"",aiImageMime:"",aiImageName:"",aiImagePreviewUrl:"",aiVoiceNoteName:"",aiVoiceNoteUrl:"",aiVoiceNoteId:"",aiVoiceTranscript:"",aiVideoAttachmentName:"",aiVideoAttachmentUrl:"",aiVideoAttachmentId:"",stories:[],trialPosts:[],feedPreferences:[],communities:[],conversations:[],opportunities:[],analytics:null,boosts:[],official:[],admin:null,adminVerification:[],adminSocialReviews:[],onboarding:[],live:[],liveError:"",composerPeopleTags:[],pendingPeopleTag:null,aiPrefill:"",studioPrefill:"",chatCaptureFile:null,chatCapturePreviewUrl:""};
state.updates=[];state.referralLink="";
window.state=state;

function $(id){return document.getElementById(id);}

function getActivationAnonymousId(){
  var key="rizora_activation_session_v1",value="";
  try{value=String(sessionStorage.getItem(key)||"");}catch(_){}
  if(/^[a-zA-Z0-9_-]{16,80}$/.test(value))return value;
  value="rz_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,18);
  try{sessionStorage.setItem(key,value);}catch(_){}
  return value;
}
function activationDeviceClass(){
  try{var width=Number(window.innerWidth||0);return width<=600?"mobile":width<=1024?"tablet":"desktop";}catch(_){return "unknown";}
}
function trackActivationEvent(eventName,surface){
  var allowed=["signup_started","composer_opened","post_publish_started","post_publish_failed"];
  if(allowed.indexOf(eventName)<0)return Promise.resolve(false);
  return api("/api/v2/activation/events",{method:"POST",body:JSON.stringify({event:eventName,anonymousId:getActivationAnonymousId(),deviceClass:activationDeviceClass(),surface:surface||"unknown"})})
    .then(function(result){return !!(result&&result.accepted);}).catch(function(){return false;});
}
function composerDraftStorageKey(){
  var owner=String(state.user&&state.user.id||"").trim();
  return owner?"rizora_composer_draft_v1:"+owner:"";
}
function composerDraftPayload(){
  if(!$("postForm"))return null;
  var styleNode=$("postMediaEditor")&&$("postMediaEditor").querySelector("[data-media-style-value]"),style={};
  try{style=JSON.parse(styleNode&&styleNode.value||"{}");}catch(_){}
  var options=["1","2","3","4"].map(function(n){var field=$("postPollOption"+n);return field?String(field.value||"").trim():"";}).filter(Boolean);
  return {id:state.composerDraftId||"",title:textPreview($("postText")&&$("postText").value||""),text:String($("postText")&&$("postText").value||""),mediaUrl:String($("postMedia")&&$("postMedia").value||""),mediaStyle:style,trial:!!($("postTrial")&&$("postTrial").checked),pollQuestion:String($("postPollQuestion")&&$("postPollQuestion").value||""),pollOptions:options,collab:String($("postCollab")&&$("postCollab").value||""),scheduledFor:String($("postSchedule")&&$("postSchedule").value||"")};
}
function cacheComposerDraft(){
  var key=composerDraftStorageKey(),payload=composerDraftPayload();
  if(!key||!payload||!(payload.text.trim()||payload.mediaUrl.trim()||payload.pollQuestion.trim()))return null;
  payload.id=state.composerDraftId||"";payload.updatedAt=new Date().toISOString();
  try{localStorage.setItem(key,JSON.stringify(payload));}catch(_){}
  return payload;
}
function restoreComposerDraft(draft){
  if(!draft||!$("postForm"))return;
  $("postText").value=String(draft.text||"");$("postMedia").value=String(draft.mediaUrl||"");if($("postTrial"))$("postTrial").checked=draft.trial===true;$("postPollQuestion").value=String(draft.pollQuestion||"");
  ["1","2","3","4"].forEach(function(n){var field=$("postPollOption"+n);if(field)field.value=String((draft.pollOptions||[])[Number(n)-1]||"");});
  $("postCollab").value=String(draft.collab||"");$("postSchedule").value=String(draft.scheduledFor||"");
  var styleNode=$("postMediaEditor")&&$("postMediaEditor").querySelector("[data-media-style-value]");
  if(styleNode&&draft.mediaStyle)styleNode.value=JSON.stringify(draft.mediaStyle);
  state.composerDraftId=String(draft.id||"");
  if(draft.mediaUrl&&$("postMediaStatus"))$("postMediaStatus").textContent="Saved media attachment restored.";
  if($("postStatus"))$("postStatus").textContent="Your unsent post has been restored.";
  var key=composerDraftStorageKey();if(key){try{localStorage.setItem(key,JSON.stringify(draft));}catch(_){}}
}
function clearComposerDraft(){
  if(state.composerDraftTimer){clearTimeout(state.composerDraftTimer);state.composerDraftTimer=null;}
  var key=composerDraftStorageKey();if(key){try{localStorage.removeItem(key);}catch(_){}}
  if(state.user){
    (state.composerDraftSync||Promise.resolve()).catch(function(){}).then(function(){
      var id=String(state.composerDraftId||"");state.composerDraftId="";
      if(id)return api("/api/v2/drafts/"+encodeURIComponent(id),{method:"DELETE"}).catch(function(){});
    });
  }else state.composerDraftId="";
}
function persistComposerDraft(showToast){
  var snapshot=cacheComposerDraft();if(!snapshot)return Promise.resolve(false);
  state.composerDraftSync=(state.composerDraftSync||Promise.resolve()).catch(function(){}).then(async function(){
    var latest=cacheComposerDraft()||snapshot;
    try{
      var result=await api("/api/v2/drafts",{method:"POST",body:JSON.stringify(latest)});
      state.composerDraftId=String(result&&result.draft&&result.draft.id||state.composerDraftId||"");
      latest.id=state.composerDraftId;latest.updatedAt=new Date().toISOString();
      var key=composerDraftStorageKey();if(key){try{localStorage.setItem(key,JSON.stringify(latest));}catch(_){}}
      if($("postStatus"))$("postStatus").textContent="Draft saved to your RIZORA account.";
      if(showToast)toast("Draft saved. You can resume it from Create.");
      return true;
    }catch(error){
      if($("postStatus"))$("postStatus").textContent="Draft saved on this device. Account sync will retry when connected.";
      if(showToast)toast("Your draft is saved on this device; account sync could not complete.");
      return false;
    }
  });
  return state.composerDraftSync;
}
function queueComposerDraftSave(){
  cacheComposerDraft();
  if(state.composerDraftTimer)clearTimeout(state.composerDraftTimer);
  state.composerDraftTimer=setTimeout(function(){state.composerDraftTimer=null;persistComposerDraft(false);},900);
}
function initializeComposerDraft(){
  var form=$("postForm");if(!form)return;
  var key=composerDraftStorageKey(),localDraft=null;
  if(key){try{localDraft=JSON.parse(localStorage.getItem(key)||"null");}catch(_){}}
  if(localDraft&&!String($("postText").value||"").trim()&&!String($("postMedia").value||"").trim())restoreComposerDraft(localDraft);
  form.addEventListener("input",queueComposerDraftSave);form.addEventListener("change",queueComposerDraftSave);
  var mediaStatus=$("postMediaStatus");
  if(mediaStatus&&typeof MutationObserver!=="undefined"){var observer=new MutationObserver(queueComposerDraftSave);observer.observe(mediaStatus,{childList:true,subtree:true,characterData:true});}
  var localId=String(localDraft&&localDraft.id||"");
  api("/api/v2/drafts").then(function(result){
    var drafts=Array.isArray(result.drafts)?result.drafts:[],latest=drafts[0],panel=$("rzDraftResume");
    if(!latest||!panel||String(latest.id||"")===localId||localDraft)return;
    panel.innerHTML='<div class="rz-draft-resume-copy"><strong>Saved draft available</strong><span class="rz-mini">Resume your last saved post without starting over.</span></div><button id="rzResumeSavedDraft" class="rz-btn" type="button">Resume saved draft</button>';
    var resume=$("rzResumeSavedDraft");
    if(resume)resume.onclick=function(){restoreComposerDraft(latest);wirePostMediaEditor("postMediaEditor","postMedia");panel.innerHTML='<span class="rz-mini">Saved draft restored.</span>';};
  }).catch(function(){});
}


window.RIZORA_LIVE_USERS=[];

function loadRizoraLivePresence(){
  fetch(API+"/api/v2/live/status")
    .then(function(r){return r.json();})
    .then(function(d){
      if(d && d.liveUsers){
        window.RIZORA_LIVE_USERS=d.liveUsers.map(function(x){
          return x.userId;
        });
      }else{
        window.RIZORA_LIVE_USERS=[];
      }
    })
    .catch(function(){});
}

loadRizoraLivePresence();
setInterval(loadRizoraLivePresence,30000);

function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function avatar(u){
  var image="<img class=\"rz-avatar\" src=\""+esc(normalizeMediaUrl(u&&u.avatarUrl||"/assets/rizora-default-avatar.svg"))+"\" alt=\""+esc((u&&(u.displayName||u.username)||"Creator")+" profile")+"\" loading=\"lazy\">";
  return "<span class=\"rz-avatar-wrap\" data-rz-avatar-user=\""+esc(u&&u.id||"")+"\">"+image+"</span>";
}
var POST_FILTERS=["original","noir","lagos","vintage","warm","cool","bw","cinematic","soft","golden-hour","vivid"];
var POST_EFFECTS=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"];
function normalizePostMediaStyle(value){
  var style=value&&typeof value==="object"?value:{};
  var filter=String(style.filter||"original"),effect=String(style.effect||"none"),strength=Number(style.strength);
  if(POST_FILTERS.indexOf(filter)<0)filter="original";
  if(POST_EFFECTS.indexOf(effect)<0)effect="none";
  if(!Number.isFinite(strength))strength=100;
  var crop=String(style.crop||"original"),rotation=Number(style.rotation),speed=Number(style.speed),overlayColor=String(style.overlayColor||"white"),overlayAnimation=String(style.overlayAnimation||"none"),trimStart=Number(style.trimStart),trimEnd=Number(style.trimEnd),overlayX=Number(style.overlayX),overlayY=Number(style.overlayY);
  if(["original","square","portrait","story","landscape"].indexOf(crop)<0)crop="original";
  if([0,90,180,270].indexOf(rotation)<0)rotation=0;
  if([.5,1,1.5,2].indexOf(speed)<0)speed=1;
  if(["white","black"].indexOf(overlayColor)<0)overlayColor="white";
  if(["none","fade","pop","typewriter"].indexOf(overlayAnimation)<0)overlayAnimation="none";
  if(!Number.isFinite(trimStart))trimStart=0;if(!Number.isFinite(trimEnd))trimEnd=0;if(!Number.isFinite(overlayX))overlayX=50;if(!Number.isFinite(overlayY))overlayY=82;
  var range=function(key,min,max,fallback){var value=Number(style[key]);return Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value))):fallback;};
  return {filter:filter,effect:effect,strength:Math.max(0,Math.min(100,Math.round(strength))),crop:crop,rotation:rotation,flipX:style.flipX===true,speed:speed,brightness:range("brightness",50,150,100),contrast:range("contrast",50,150,100),saturation:range("saturation",0,200,100),warmth:range("warmth",-100,100,0),sharpness:range("sharpness",0,100,0),highlights:range("highlights",-100,100,0),shadows:range("shadows",-100,100,0),overlayText:String(style.overlayText||"").slice(0,160),overlayColor:overlayColor,overlayAnimation:overlayAnimation,overlayX:Math.max(0,Math.min(100,overlayX)),overlayY:Math.max(0,Math.min(100,overlayY)),trimStart:Math.round(Math.max(0,Math.min(3600,trimStart))*10)/10,trimEnd:Math.round(Math.max(0,Math.min(3600,trimEnd))*10)/10};
}
function mediaFilterCss(style){
  var normalized=normalizePostMediaStyle(style),strength=normalized.strength/100;
  var n=function(value){return Number(value.toFixed(3));};
  var filter="";
  switch(normalized.filter){
    case "noir":filter="grayscale("+strength+") contrast("+n(1+.28*strength)+")";break;
    case "lagos":filter="saturate("+n(1+.35*strength)+") contrast("+n(1+.08*strength)+")";break;
    case "vintage":filter="sepia("+n(.36*strength)+") contrast("+n(1-.08*strength)+")";break;
    case "warm":case "golden-hour":filter="sepia("+n(.28*strength)+") saturate("+n(1+.12*strength)+")";break;
    case "cool":filter="hue-rotate("+n(-16*strength)+"deg) saturate("+n(1+.08*strength)+")";break;
    case "bw":filter="grayscale("+strength+")";break;
    case "cinematic":filter="saturate("+n(1-.15*strength)+") contrast("+n(1+.18*strength)+")";break;
    case "soft":filter="saturate("+n(1-.18*strength)+") contrast("+n(1-.08*strength)+")";break;
    case "vivid":filter="saturate("+n(1+.48*strength)+") contrast("+n(1+.06*strength)+")";break;
  }
  var bright=normalized.brightness/100*(1+normalized.highlights/650+normalized.shadows/420),contrast=normalized.contrast/100*(1+normalized.sharpness/420+normalized.highlights/700-normalized.shadows/600),saturation=normalized.saturation/100;
  filter+=" brightness("+n(Math.max(.2,bright))+") contrast("+n(Math.max(.2,contrast))+") saturate("+n(saturation)+")";
  if(normalized.warmth>0)filter+=" sepia("+n(normalized.warmth/360)+")";
  else if(normalized.warmth<0)filter+=" hue-rotate("+n(normalized.warmth*.16)+"deg)";
  if(normalized.effect==="blur")filter+=" blur("+n(8*strength)+"px)";
  return filter;
}
function mediaOverlayMarkup(style,editorPreview){
  if(!style.overlayText)return "";
  return '<span class="rz-post-overlay-text rz-overlay-text-'+style.overlayColor+' rz-overlay-animation-'+style.overlayAnimation+'" '+(editorPreview?'data-rz-editor-overlay="true"':'')+' style="left:'+style.overlayX+'%;top:'+style.overlayY+'%">'+esc(style.overlayText)+'</span>';
}
function peopleTagPillsMarkup(tags){return (Array.isArray(tags)?tags:[]).map(function(tag){var username=String(tag.username||"").replace(/^@/,"");if(!username)return "";return '<a class="rz-people-tag-pill" href="/creator/'+encodeURIComponent(username)+'/" style="left:'+Math.max(0,Math.min(100,Number(tag.x)||0))+'%;top:'+Math.max(0,Math.min(100,Number(tag.y)||0))+'%">@'+esc(username)+'</a>';}).join("");}
function syncComposerPeopleTags(editorRoot){
  var preview=editorRoot&&(editorRoot.querySelector?editorRoot.querySelector("[data-media-preview]"):null),media=preview&&preview.querySelector(".rz-post-media");
  if(!media)return;
  media.querySelectorAll(".rz-people-tag-marker").forEach(function(marker){marker.remove();});
  if(editorRoot.id!=="postMediaEditor")return;
  (state.composerPeopleTags||[]).forEach(function(tag,index){var marker=document.createElement("button");marker.type="button";marker.className="rz-people-tag-marker";marker.setAttribute("data-composer-tag-index",String(index));marker.setAttribute("aria-label","Move or remove tag for @"+String(tag.username||"creator"));marker.style.left=String(tag.x)+"%";marker.style.top=String(tag.y)+"%";marker.innerHTML='<span>@'+esc(tag.username||"creator")+'</span>';media.appendChild(marker);});
}
function renderMedia(url,mediaStyle,editorPreview,peopleTags){
  var raw=normalizeMediaUrl(url); if(!raw)return "";
  var safe=esc(raw), clean=raw.split("?")[0].toLowerCase(),style=normalizePostMediaStyle(mediaStyle),visual=/\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/.test(clean);
  var cropClass={square:"rz-media-crop-square",portrait:"rz-media-crop-portrait",story:"rz-media-crop-story",landscape:"rz-media-crop-landscape"}[style.crop]||"",transform="rotate("+style.rotation+"deg) scaleX("+(style.flipX||style.effect==="mirror"?-1:1)+") scale("+(style.effect==="fisheye"?1+.06*(style.strength/100):1)+")";
  var styleVars=visual?';--rz-media-strength:'+String(style.strength/100)+';--rz-media-effect-opacity:'+String(style.strength/100)+';--rz-media-effect-blur:'+String((style.strength*.08).toFixed(2))+'px;--rz-media-effect-shadow:'+String((style.strength*.18).toFixed(2))+'px;--rz-media-rotation:'+style.rotation+'deg;--rz-media-flip-x:'+(style.flipX?-1:1)+';--rz-media-effect-scale:'+String(style.effect==="slow-zoom"?1+.055*(style.strength/100):style.effect==="fisheye"?1+.06*(style.strength/100):1):'',wrapperClass='rz-post-media'+(visual?' rz-media-filter-'+style.filter+' rz-media-effect-'+style.effect+(cropClass?' '+cropClass:''):'');
  if(/\.(jpg|jpeg|png|webp|gif)$/.test(clean)) return '<div class="'+wrapperClass+'" style="'+styleVars.slice(1)+'"><img style="filter:'+esc(mediaFilterCss(style))+';transform:'+transform+'" src="'+safe+'" alt="Creator media" loading="lazy">'+mediaOverlayMarkup(style,editorPreview)+peopleTagPillsMarkup(peopleTags)+'</div>';
  if(/\.(mp4|webm|mov)$/.test(clean)) return '<div class="'+wrapperClass+'" data-rz-playback-rate="'+style.speed+'" data-rz-trim-start="'+style.trimStart+'" data-rz-trim-end="'+style.trimEnd+'" style="'+styleVars.slice(1)+'"><video style="filter:'+esc(mediaFilterCss(style))+';transform:'+transform+'" controls preload="metadata" playsinline src="'+safe+'"></video>'+mediaOverlayMarkup(style,editorPreview)+peopleTagPillsMarkup(peopleTags)+'</div>';
  if(/\.(mp3|m4a|wav|ogg)$/.test(clean)) return '<div class="rz-post-media"><audio controls preload="metadata" src="'+safe+'"></audio></div>';
  return '<div class="rz-post-media"><a class="rz-btn" href="'+safe+'" target="_blank" rel="noopener noreferrer">Open media</a></div>';
}
function postMediaEditor(mediaUrl,mediaStyle,prefix){
  var style=normalizePostMediaStyle(mediaStyle),filters=["original","noir","lagos","vintage","warm","cool","bw","cinematic","soft","golden-hour","vivid"],effects=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"];
  var labels={original:"Original",noir:"Noir",lagos:"Lagos",vintage:"Vintage",warm:"Warm",cool:"Cool",bw:"B&W",cinematic:"Cinematic",soft:"Soft","golden-hour":"Golden Hour",vivid:"Vivid",none:"None",blur:"Blur",glow:"Glow",vhs:"VHS",grain:"Film Grain","slow-zoom":"Slow Zoom",shake:"Camera Shake",mirror:"Mirror",fisheye:"Fisheye",sparkle:"Sparkle"};
  var adjustments=[{id:"brightness",label:"Brightness",min:50,max:150,step:1},{id:"contrast",label:"Contrast",min:50,max:150,step:1},{id:"saturation",label:"Saturation",min:0,max:200,step:1},{id:"warmth",label:"Warmth",min:-100,max:100,step:1},{id:"sharpness",label:"Sharpness",min:0,max:100,step:1},{id:"highlights",label:"Highlights",min:-100,max:100,step:1},{id:"shadows",label:"Shadows",min:-100,max:100,step:1}];
  var adjustmentMarkup=adjustments.map(function(item){return '<label class="rz-media-adjust-row"><span>'+item.label+'</span><input type="range" min="'+item.min+'" max="'+item.max+'" step="'+item.step+'" value="'+style[item.id]+'" data-media-adjust="'+item.id+'"><output data-media-adjust-output="'+item.id+'">'+style[item.id]+'</output></label>';}).join('');
  var crops=[{id:"original",label:"Original"},{id:"square",label:"1:1"},{id:"portrait",label:"4:5"},{id:"story",label:"9:16"},{id:"landscape",label:"16:9"}];
  return '<section class="rz-post-media-editor" id="'+esc(prefix)+'" aria-label="Media filters and effects"><div class="rz-post-media-preview" data-media-preview>'+(mediaUrl?renderMedia(mediaUrl,style,true):'<p class="rz-muted">Choose a photo or video to preview edits.</p>')+'</div><div class="rz-media-style-controls"><label class="rz-label">Filters</label><div class="rz-media-style-rail" role="group" aria-label="Choose a filter">'+filters.map(function(name){return '<button type="button" class="rz-media-style-tool" data-media-filter="'+name+'" aria-pressed="'+(style.filter===name?'true':'false')+'">'+labels[name]+'</button>';}).join('')+'</div><label class="rz-label">Effects</label><div class="rz-media-style-rail" role="group" aria-label="Choose an effect">'+effects.map(function(name){return '<button type="button" class="rz-media-style-tool" data-media-effect="'+name+'" aria-pressed="'+(style.effect===name?'true':'false')+'">'+labels[name]+'</button>';}).join('')+'</div><label class="rz-media-strength-label" for="'+esc(prefix)+'Strength"><span>Strength</span><output data-media-strength-output>'+style.strength+'%</output></label><input id="'+esc(prefix)+'Strength" type="range" min="0" max="100" step="1" value="'+style.strength+'" data-media-strength><details class="rz-media-adjustments"><summary>Adjust · Crop · Rotate · Speed · Trim · Text</summary><div class="rz-media-adjustment-grid">'+adjustmentMarkup+'</div><label class="rz-media-adjust-row"><span>Crop</span><select class="rz-input" data-media-crop>'+crops.map(function(item){return '<option value="'+item.id+'" '+(style.crop===item.id?'selected':'')+'>'+item.label+'</option>';}).join('')+'</select></label><div class="rz-actions"><button type="button" class="rz-text-action" data-media-rotate>Rotate 90°</button><button type="button" class="rz-text-action" data-media-flip aria-pressed="'+(style.flipX?'true':'false')+'">'+(style.flipX?'Flip horizontal: on':'Flip horizontal')+'</button><label class="rz-media-speed-label">Video speed<select class="rz-input" data-media-speed><option value="0.5" '+(style.speed===.5?'selected':'')+'>0.5×</option><option value="1" '+(style.speed===1?'selected':'')+'>1×</option><option value="1.5" '+(style.speed===1.5?'selected':'')+'>1.5×</option><option value="2" '+(style.speed===2?'selected':'')+'>2×</option></select></label></div><div class="rz-media-trim-controls"><label>Trim start <output data-trim-start-output>'+style.trimStart.toFixed(1)+'s</output><input type="range" min="0" max="60" step="0.1" value="'+style.trimStart+'" data-media-trim="start" disabled></label><label>Trim end <output data-trim-end-output>'+(style.trimEnd?style.trimEnd.toFixed(1)+'s':'Full clip')+'</output><input type="range" min="0" max="60" step="0.1" value="'+style.trimEnd+'" data-media-trim="end" disabled></label></div><div class="rz-media-overlay-tools"><label class="rz-media-overlay-label">Text on media<input class="rz-input" maxlength="160" value="'+esc(style.overlayText)+'" placeholder="Add a short text overlay" data-media-overlay-text></label><label>Text color<select class="rz-input" data-media-overlay-color><option value="white" '+(style.overlayColor==='white'?'selected':'')+'>White</option><option value="black" '+(style.overlayColor==='black'?'selected':'')+'>Black</option></select></label><label>Text motion<select class="rz-input" data-media-overlay-animation><option value="none" '+(style.overlayAnimation==='none'?'selected':'')+'>None</option><option value="fade" '+(style.overlayAnimation==='fade'?'selected':'')+'>Fade in</option><option value="pop" '+(style.overlayAnimation==='pop'?'selected':'')+'>Pop</option><option value="typewriter" '+(style.overlayAnimation==='typewriter'?'selected':'')+'>Typewriter</option></select></label><small class="rz-muted">Drag the text over the preview to place it.</small></div></details></div><input type="hidden" value="'+esc(JSON.stringify(style))+'" data-media-style-value></section>';
}
function wirePostMediaEditor(editorId,mediaInputId){
  var root=$(editorId),mediaInput=$(mediaInputId);if(!root)return;
  var value=root.querySelector("[data-media-style-value]"),preview=root.querySelector("[data-media-preview]"),strength=root.querySelector("[data-media-strength]"),output=root.querySelector("[data-media-strength-output]"),style=normalizePostMediaStyle({});
  try{style=normalizePostMediaStyle(JSON.parse(value&&value.value||"{}"));}catch(_){style=normalizePostMediaStyle(style);}
  function update(preserveVideo){
    var priorVideo=preserveVideo&&preview&&preview.querySelector("video"),priorTime=priorVideo&&Number(priorVideo.currentTime||0),wasPlaying=priorVideo&&!priorVideo.paused;
    style=normalizePostMediaStyle(style);if(value)value.value=JSON.stringify(style);
    root.querySelectorAll("[data-media-filter]").forEach(function(button){button.setAttribute("aria-pressed",button.getAttribute("data-media-filter")===style.filter?"true":"false");});
    root.querySelectorAll("[data-media-effect]").forEach(function(button){button.setAttribute("aria-pressed",button.getAttribute("data-media-effect")===style.effect?"true":"false");});
    if(strength)strength.value=String(style.strength);if(output)output.textContent=style.strength+"%";
    root.querySelectorAll("[data-media-adjust]").forEach(function(input){var key=input.getAttribute("data-media-adjust");input.value=String(style[key]);var result=root.querySelector('[data-media-adjust-output="'+key+'"]');if(result)result.textContent=String(style[key]);});
    var crop=root.querySelector("[data-media-crop]"),speed=root.querySelector("[data-media-speed]"),flip=root.querySelector("[data-media-flip]"),overlayText=root.querySelector("[data-media-overlay-text]"),overlayColor=root.querySelector("[data-media-overlay-color]"),overlayAnimation=root.querySelector("[data-media-overlay-animation]");if(crop)crop.value=style.crop;if(speed)speed.value=String(style.speed);if(flip){flip.setAttribute("aria-pressed",style.flipX?"true":"false");flip.textContent=style.flipX?"Flip horizontal: on":"Flip horizontal";}if(overlayText&&overlayText.value!==style.overlayText)overlayText.value=style.overlayText;if(overlayColor)overlayColor.value=style.overlayColor;if(overlayAnimation)overlayAnimation.value=style.overlayAnimation;
    if(preview){preview.innerHTML=mediaInput&&mediaInput.value?renderMedia(mediaInput.value,style,true):'<p class="rz-muted">Choose a photo or video to preview edits.</p>';syncComposerPeopleTags(root);var nextVideo=preview.querySelector("video"),trimInputs=root.querySelectorAll("[data-media-trim]");if(nextVideo){nextVideo.playbackRate=style.speed;var syncTrim=function(){var duration=Number(nextVideo.duration),max=Number.isFinite(duration)?Math.max(.1,Math.floor(duration*10)/10):60;trimInputs.forEach(function(input){input.disabled=false;input.max=String(max);});var startInput=root.querySelector('[data-media-trim="start"]'),endInput=root.querySelector('[data-media-trim="end"]');if(startInput)startInput.value=String(Math.min(style.trimStart,max));if(endInput)endInput.value=String(Math.min(style.trimEnd,max));var startOutput=root.querySelector("[data-trim-start-output]"),endOutput=root.querySelector("[data-trim-end-output]");if(startOutput)startOutput.textContent=style.trimStart.toFixed(1)+"s";if(endOutput)endOutput.textContent=style.trimEnd?style.trimEnd.toFixed(1)+"s":"Full clip";};if(nextVideo.readyState>=1)syncTrim();else nextVideo.addEventListener("loadedmetadata",syncTrim,{once:true});if(priorVideo){var restore=function(){if(Number.isFinite(priorTime)&&priorTime<nextVideo.duration)nextVideo.currentTime=priorTime;if(wasPlaying)nextVideo.play().catch(function(){});};if(nextVideo.readyState>=1)restore();else nextVideo.addEventListener("loadedmetadata",restore,{once:true});}}else trimInputs.forEach(function(input){input.disabled=true;});}
  }
  root.onclick=function(event){var filter=event.target.closest("[data-media-filter]"),effect=event.target.closest("[data-media-effect]"),rotate=event.target.closest("[data-media-rotate]"),flip=event.target.closest("[data-media-flip]");if(filter)style.filter=filter.getAttribute("data-media-filter");if(effect)style.effect=effect.getAttribute("data-media-effect");if(rotate)style.rotation=(style.rotation+90)%360;if(flip)style.flipX=!style.flipX;if(filter||effect||rotate||flip)update(true);};
  root.oninput=function(event){var target=event.target;if(target.matches("[data-media-strength]")){style.strength=Number(target.value);update(true);return;}var adjustment=target.closest("[data-media-adjust]");if(adjustment){style[adjustment.getAttribute("data-media-adjust")]=Number(adjustment.value);update(true);return;}if(target.matches("[data-media-overlay-text]")){style.overlayText=target.value;update(true);return;}var trim=target.closest("[data-media-trim]");if(trim){var duration=Number(trim.max)||60;if(trim.getAttribute("data-media-trim")==="start"){style.trimStart=Number(trim.value);if(style.trimEnd>0&&style.trimStart>=style.trimEnd)style.trimEnd=Math.min(duration,style.trimStart+.1);}else{style.trimEnd=Number(trim.value);if(style.trimEnd>0&&style.trimEnd<=style.trimStart)style.trimStart=Math.max(0,style.trimEnd-.1);}update(true);}};
  root.onchange=function(event){var target=event.target;if(target.matches("[data-media-crop]"))style.crop=target.value;if(target.matches("[data-media-speed]"))style.speed=Number(target.value);if(target.matches("[data-media-overlay-color]"))style.overlayColor=target.value;if(target.matches("[data-media-overlay-animation]"))style.overlayAnimation=target.value;if(target.matches("[data-media-crop],[data-media-speed],[data-media-overlay-color],[data-media-overlay-animation]"))update(true);};
  root.onpointerdown=function(event){var overlay=event.target.closest("[data-rz-editor-overlay]");if(!overlay)return;var media=overlay.closest(".rz-post-media");if(!media)return;event.preventDefault();root._rzOverlayDrag={overlay:overlay,media:media,pointerId:event.pointerId};if(overlay.setPointerCapture)overlay.setPointerCapture(event.pointerId);};
  root.onpointermove=function(event){var drag=root._rzOverlayDrag;if(!drag)return;var rect=drag.media.getBoundingClientRect();if(!rect.width||!rect.height)return;style.overlayX=Math.max(0,Math.min(100,Math.round((event.clientX-rect.left)/rect.width*100)));style.overlayY=Math.max(0,Math.min(100,Math.round((event.clientY-rect.top)/rect.height*100)));drag.overlay.style.left=style.overlayX+"%";drag.overlay.style.top=style.overlayY+"%";if(value)value.value=JSON.stringify(normalizePostMediaStyle(style));};
  root.onpointerup=root.onpointercancel=function(){root._rzOverlayDrag=null;};
  if(mediaInput)mediaInput.addEventListener("change",function(){update(false);});
  update(false);
}
document.addEventListener("play",function(event){var video=event.target&&event.target.closest&&event.target.closest("video[data-rz-playback-rate]");if(video){var rate=Number(video.parentElement&&video.parentElement.getAttribute("data-rz-playback-rate"));if([.5,1,1.5,2].indexOf(rate)>=0)video.playbackRate=rate;}},true);
document.addEventListener("loadedmetadata",function(event){var video=event.target,wrap=video&&video.closest&&video.closest("[data-rz-trim-start]");if(!wrap)return;var start=Number(wrap.getAttribute("data-rz-trim-start"))||0,end=Number(wrap.getAttribute("data-rz-trim-end"))||0;if(start>0&&start<video.duration)video.currentTime=start;if(end>start&&end<video.duration&&video.currentTime>=end)video.currentTime=start;},true);
document.addEventListener("timeupdate",function(event){var video=event.target,wrap=video&&video.closest&&video.closest("[data-rz-trim-start]");if(!wrap)return;var start=Number(wrap.getAttribute("data-rz-trim-start"))||0,end=Number(wrap.getAttribute("data-rz-trim-end"))||0;if(end>start&&video.currentTime>=end)video.currentTime=start;},true);
function bindMediaPicker(fileId,statusId,urlId){
  if(window.RIZORA_MEDIA_BIND) window.RIZORA_MEDIA_BIND(fileId,statusId,urlId);
}
function verified(u){var type=String(u&&u.verificationBadgeType||"");var path={early:"/assets/rizora_verified_early.svg",premium:"/assets/rizora_verified_premium.svg",premium_plus:"/assets/rizora_verified_premium_plus.svg"}[type];var label={early:"Early member",premium:"Premium",premium_plus:"Premium+"}[type];return path?'<img class="rz-verified" src="'+path+'" alt="'+label+' verified badge" title="'+label+' verified badge">':"";}
function toast(s){var t=$("toast");if(!t)return;t.textContent=s;t.classList.add("show");clearTimeout(window.__rt);window.__rt=setTimeout(function(){t.classList.remove("show");},2400);}function popup(title,message,kind){
  var old=document.getElementById("rzGlobalPopup");if(old)old.remove();
  var overlay=document.createElement("div");
  overlay.id="rzGlobalPopup";
  overlay.className="rz-overlay";
  var tone=kind==="error"?"#ff8d9d":kind==="success"?"#bda7ff":"#d9ccff";
  overlay.innerHTML='<div class="rz-modal" role="dialog" aria-modal="true" aria-labelledby="rzPopupTitle" style="max-width:520px;position:relative">'+
    '<button type="button" id="rzPopupClose" class="rz-btn" style="position:absolute;right:14px;top:14px" aria-label="Close popup">&times;</button>'+
    '<div class="rz-kicker" style="color:'+tone+'">RIZORA</div>'+
    '<h2 id="rzPopupTitle" style="margin:8px 42px 8px 0">'+esc(title||"RIZORA")+'</h2>'+
    '<p class="rz-muted" style="line-height:1.7;margin:0 0 18px">'+esc(message||"")+'</p>'+
    '<button type="button" id="rzPopupOkay" class="rz-btn primary">Continue</button>'+
  '</div>';
  document.body.appendChild(overlay);
  var close=function(){overlay.remove();};
  overlay.addEventListener("click",function(e){if(e.target===overlay)close();});
  document.getElementById("rzPopupClose").onclick=close;
  document.getElementById("rzPopupOkay").onclick=close;
  return overlay;
}
window.RIZORA_POPUP=popup;
window.RIZORA_TOAST=toast;
function textPreview(v){var s=String(v||"").trim().replace(/\s+/g," ");return s.slice(0,70)||"Untitled draft";}
function passwordEyeMarkup(visible){return visible?'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16.5 16.5 0 0 1-3.1 3.8"/><path d="M6.2 6.2A17.2 17.2 0 0 0 2 12s3.6 7 10 7a10.7 10.7 0 0 0 4-.8"/></svg>':'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';}
function bindPasswordToggles(root){(root||document).querySelectorAll("[data-rz-password-toggle]").forEach(function(b){b.onclick=function(){var id=b.getAttribute("data-rz-password-toggle"),i=document.getElementById(id);if(!i)return;var show=i.type==="password",label=b.getAttribute("data-rz-password-label")||"password";i.type=show?"text":"password";b.innerHTML=passwordEyeMarkup(show);b.setAttribute("aria-label",show?"Hide "+label:"Show "+label);b.setAttribute("title",show?"Hide "+label:"Show "+label);b.setAttribute("aria-pressed",show?"true":"false");};});}
function getRizoraAuthToken(){return String(window.RIZORA_AUTH_TOKEN||"").trim();}
var rizoraCsrfToken="";
function readRizoraCsrfCookie(){
  // Duplicate cookies can exist after a domain/path migration. The server parses
  // the last cookie with this name, so the client must use that same value.
  var latest="";
  try{
    var parts=String(document.cookie||"").split(";");
    for(var i=0;i<parts.length;i++){
      var entry=parts[i].trim();
      if(entry.indexOf("rizora_csrf=")===0){
        var value=entry.slice("rizora_csrf=".length);
        try{latest=decodeURIComponent(value);}catch(_){latest=value;}
      }
    }
  }catch(_){}
  return latest;
}
async function ensureRizoraCsrfToken(forceRefresh){
  var token=String(readRizoraCsrfCookie()||window.RIZORA_CSRF_TOKEN||rizoraCsrfToken||"").trim();
  if(!forceRefresh&&/^[a-f0-9]{64}$/i.test(token)){
    rizoraCsrfToken=token;
    window.RIZORA_CSRF_TOKEN=token;
    return token;
  }
  var response;
  try{
    response=await fetch(API+"/api/auth/csrf",{
      method:"GET",
      credentials:"include",
      mode:"cors",
      cache:"no-store",
      headers:{"Accept":"application/json","Cache-Control":"no-cache","Pragma":"no-cache"}
    });
  }catch(error){
    throw new Error("RIZORA could not prepare a secure session. Refresh the page and try again.");
  }
  var body={};
  try{body=await response.json();}catch(_){}
  token=String(body.csrfToken||response.headers.get("X-RIZORA-CSRF-Token")||"").trim();
  if(!response.ok||!/^[a-f0-9]{64}$/i.test(token)){
    throw new Error("RIZORA could not verify this session. Refresh the page and try again.");
  }
  rizoraCsrfToken=token;
  window.RIZORA_CSRF_TOKEN=token;
  return token;
}
function setRizoraAuthToken(token){var t=String(token||"").trim();window.RIZORA_AUTH_TOKEN=t;try{localStorage.removeItem("rizora_auth_token");}catch(e){}}
async function api(path,opt){
  opt=opt||{};
  var method=String(opt.method||"GET").toUpperCase();
  // Preserve community invite attribution across all supported auth/signup providers.
  if(method==="POST"&&String(path||"").indexOf("/api/auth/")===0&&typeof opt.body==="string"){
    try{
      var inviteParams=new URLSearchParams(location.search||"");
      var queryCode=String(inviteParams.get("ref")||"").trim();
      var inviteCode=queryCode,inviteSource=String(inviteParams.get("source")||"direct").trim();
      if(queryCode){
        try{sessionStorage.setItem("rizora_community_referral_code",queryCode.slice(0,100));sessionStorage.setItem("rizora_community_referral_source",inviteSource.slice(0,40));}catch(_){}
      }else{
        try{inviteCode=String(sessionStorage.getItem("rizora_community_referral_code")||"").trim();inviteSource=String(sessionStorage.getItem("rizora_community_referral_source")||"direct").trim();}catch(_){}
      }
      if(inviteCode){
        var authPayload=JSON.parse(opt.body);
        if(authPayload&&typeof authPayload==="object"&&!authPayload.referralCode){
          authPayload.referralCode=inviteCode.slice(0,100);
          authPayload.referralSource=(inviteSource||"direct").slice(0,40);
          opt=Object.assign({},opt,{body:JSON.stringify(authPayload)});
        }
      }
    }catch(_){}
  }
  var headers=Object.assign({"Accept":"application/json","Content-Type":"application/json"},opt.headers||{});
  if(/^\/api\//.test(String(path||""))&&["POST","PUT","PATCH","DELETE"].indexOf(method)>=0){
    if(!headers["X-CSRF-Token"])headers["X-CSRF-Token"]=await ensureRizoraCsrfToken();
  }
  var token=getRizoraAuthToken();
  if(token&&!headers.Authorization)headers.Authorization="Bearer "+token;
  var timeoutMs=Number(opt.timeoutMs);
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0)timeoutMs=25000;
  timeoutMs=Math.min(timeoutMs,119000);
  var request=function(h){var controller=typeof AbortController!=="undefined"?new AbortController():null;var timer=controller?setTimeout(function(){controller.abort();},timeoutMs):null;return fetch(API+path,{credentials:"include",mode:"cors",cache:"no-store",method:method,headers:h,body:opt.body,signal:opt.signal||controller&&controller.signal}).then(function(response){var nextCsrf=response.headers&&response.headers.get("X-RIZORA-CSRF-Token");if(nextCsrf&&/^[a-f0-9]{64}$/i.test(nextCsrf)){rizoraCsrfToken=nextCsrf;window.RIZORA_CSRF_TOKEN=nextCsrf;}return response;}).finally(function(){if(timer)clearTimeout(timer);});};
  var r;
  var activeHeaders=headers;
  try{r=await request(activeHeaders);}catch(fetchError){
    var networkMessage=fetchError&&fetchError.name==="AbortError"
      ?"RIZORA took too long to respond. Check your connection and try again."
      :"RIZORA could not connect to its service. Check your connection and try again.";
    var networkError=new Error(networkMessage);networkError.code=fetchError&&fetchError.name==="AbortError"?"RIZORA_REQUEST_TIMEOUT":"RIZORA_NETWORK_ERROR";networkError.cause=fetchError;throw networkError;
  }
  // A stale local bearer token must never override a valid HttpOnly session cookie.
  // Retry once without it before surfacing an auth error, so opening a feature cannot
  // log the creator out just because an older token is still in local storage.
  if(r.status===401&&token&&!opt._withoutBearer){
    activeHeaders=Object.assign({},headers);
    delete activeHeaders.Authorization;
    try{r=await request(activeHeaders);}catch(fetchError){var retryError=new Error(fetchError&&fetchError.name==="AbortError"?"RIZORA took too long to respond. Check your connection and try again.":"RIZORA could not connect to its service. Check your connection and try again.");retryError.code=fetchError&&fetchError.name==="AbortError"?"RIZORA_REQUEST_TIMEOUT":"RIZORA_NETWORK_ERROR";retryError.cause=fetchError;throw retryError;}
  }
  // If a session outlived or lost its readable CSRF cookie, the server rejects
  // the request before executing the route, refreshes the token and returns it
  // in this header. Retry exactly once with that fresh token.
  var csrfRefresh=r.headers&&r.headers.get("X-RIZORA-CSRF-Token");
  if(r.status===403&&csrfRefresh&&/^[a-f0-9]{64}$/i.test(csrfRefresh)){
    // Use the exact server-issued token returned with the refreshed cookie.
    // A second GET can race cookie updates across the frontend and API origins.
    var refreshedToken=String(csrfRefresh||"").trim();
    if(/^[a-f0-9]{64}$/i.test(refreshedToken)){
      rizoraCsrfToken=refreshedToken;window.RIZORA_CSRF_TOKEN=refreshedToken;
      activeHeaders=Object.assign({},activeHeaders,{"X-CSRF-Token":refreshedToken});
      try{r=await request(activeHeaders);}catch(fetchError){var csrfRetryError=new Error(fetchError&&fetchError.name==="AbortError"?"RIZORA took too long to respond. Check your connection and try again.":"RIZORA could not connect to its service. Check your connection and try again.");csrfRetryError.code=fetchError&&fetchError.name==="AbortError"?"RIZORA_REQUEST_TIMEOUT":"RIZORA_NETWORK_ERROR";csrfRetryError.cause=fetchError;throw csrfRetryError;}
    }
  }
  var x=await r.text(),d={};
  try{d=x?JSON.parse(x):{};}catch(e){d={error:x};}
  if(!r.ok){
    // Only the session bootstrap endpoints are allowed to clear local auth state.
    // Feature and permission errors stay in the current workspace and are shown in
    // context instead of forcing a full logout.
    var sessionCheck=path==="/api/auth/me"||path==="/api/v2/me";
    if(r.status===401&&sessionCheck){try{setRizoraAuthToken("");}catch(_){}}
    var err=new Error(d.message||d.error||"Request failed.");err.code=d.code||"";err.status=r.status;throw err;
  }
  return d;
}

window.RIZORA_API_CALL=api;
window.RIZORA_GET_AUTH_TOKEN=getRizoraAuthToken;
window.RIZORA_SET_AUTH_TOKEN=setRizoraAuthToken;
window.RIZORA_CLEAR_AUTH_TOKEN=function(){setRizoraAuthToken("");};
window.RIZORA_AUTH_HEADERS=function(extra){var h=Object.assign({},extra||{}),token=getRizoraAuthToken();if(token&&!h.Authorization)h.Authorization="Bearer "+token;return h;};
window.RIZORA_CSRF_HEADERS=async function(extra){var h=Object.assign({},extra||{});if(!h["X-CSRF-Token"])h["X-CSRF-Token"]=await ensureRizoraCsrfToken();return h;};
function isFavourDesignAccount(){return !!(state.user&&String(state.user.username||"").toLowerCase()==="favour"&&state.user.restrictedAdmin===true);}
var rzAppHistoryArmed=false;
function armRizoraHistory(){
  if(!state.user||rzAppHistoryArmed)return;
  try{
    var current=history.state;
    if(!current||current.rizoraApp!==true){
      var currentUrl=location.pathname+location.search+location.hash;
      history.replaceState({rizoraApp:true,view:state.view||"home",anchor:true},"",currentUrl);
    }
    rzAppHistoryArmed=true;
  }catch(_){}
}
function navigateView(view,options){
  options=options||{};
  var destination=String(view||"home");
  if(destination==="flow")destination="discover";
  if(state.user)armRizoraHistory();
  if(destination==="admin"&&isFavourDesignAccount())destination="home";
  if(state.view==="create"&&destination!=="create"){cacheComposerDraft();persistComposerDraft(false);}
  state.view=destination;
  if(destination!=="studio"){var previousContent=$("content");if(previousContent){previousContent.classList.remove("rz-studio-scroll-host");previousContent.removeAttribute("data-rz-studio-scroll-host");}}
  if(destination==="create"){
    if(!options.fromHistory)trackActivationEvent("composer_opened","create");
    state.composerPeopleTags=[];state.pendingPeopleTag=null;
  }
  if(!options.fromHistory){
    var nextUrl=destination==="studio"&&location.pathname.indexOf("/studio")===0
      ?location.pathname+location.search
      :"/?open="+encodeURIComponent(destination);
    if(location.pathname+location.search!==nextUrl){
      try{history.pushState({rizoraApp:true,view:destination},"",nextUrl);}catch(_){}
    }
  }
  // Keep the existing app shell and update only the active workspace.
  // Rebuilding document.body on every navigation reinitialised every widget,
  // discarded local UI state, and made Studio transitions feel like a freeze.
  document.querySelectorAll("[data-nav]").forEach(function(button){
    button.classList.toggle("active",button.getAttribute("data-nav")===destination);
  });
  renderView();
  var contentRoot=$("content");
  if(contentRoot)contentRoot.scrollTop=0;
  if(!options.skipLoad)load({refreshAccount:false});
}
window.RIZORA_GOTO=function(view,options){navigateView(view,options||{});};
if(!window.__rzAppHistoryListener){window.__rzAppHistoryListener=true;window.addEventListener("popstate",function(event){if(!state.user)return;var path=String(location.pathname||"/"),params=new URLSearchParams(location.search||""),destination=state.view||"home",studioRoute=path.indexOf("/studio")===0;if(studioRoute)destination="studio";else{var requested=String(params.get("open")||"");var allowed=["home","studio","discover","live","notifications","messages","grow","ai","profile","create","camera","admin","official","stories","communities","boosts","opportunities","analytics","safety"];if(allowed.indexOf(requested)>=0)destination=requested;else if(event.state&&event.state.rizoraApp&&allowed.indexOf(event.state.view)>=0)destination=event.state.view;}navigateView(destination,{fromHistory:true});if(studioRoute&&window.RIZORA_STUDIO_PAGE&&window.RIZORA_STUDIO_PAGE.showFeature){var feature=path.split("/")[2]||"beats";window.setTimeout(function(){window.RIZORA_STUDIO_PAGE.showFeature(feature);},80);}});}

function landing(){
  if(document.body){document.body.classList.remove("rz-public-music-open","rz-auth-page","rz-app-open");}
  if(document.documentElement)document.documentElement.classList.remove("rz-app-open");
  document.body.innerHTML='<div class="rz-public-shell" id="rzPublicLanding"><header class="rz-public-nav rz-shell"><button class="rz-public-brand" id="publicBrand" type="button"><img src="/rizora-mark.webp" alt="RIZORA"><span><strong>RIZORA</strong><small>CREATOR OS</small></span></button><div class="rz-public-nav-actions"><span class="rz-public-status"><i></i> Built for creators</span><button id="landingSignup" class="rz-btn primary">Create your account</button><button id="landingLogin" class="rz-btn">Log in</button><a class="rz-public-info-link" href="/info">RIZORA Info Hub</a></div></header><main><section class="rz-public-hero rz-shell"><div class="rz-public-copy"><div class="rz-kicker">RIZORA / CREATOR OS</div><h1>Build your <em>creative world</em> in one place.</h1><p>Your all-in-one Creator OS that helps creators grow, connect, create, and access opportunities.</p><div id="rzPublicCarousel" class="rz-public-carousel" role="region" aria-roledescription="carousel" aria-label="Explore RIZORA features"><div class="rz-public-slide-card"><span id="rzPublicSlideIcon" class="rz-public-slide-icon" aria-hidden="true">✦</span><span id="rzPublicSlideEyebrow" class="rz-public-slide-eyebrow">NOIR ®</span><h2 id="rzPublicSlideTitle">Ideas into action</h2><p id="rzPublicSlideCopy">An AI creative partner for your next idea, image, voice or video.</p></div><div class="rz-public-slide-footer"><div id="rzPublicSlideDots" class="rz-public-slide-dots" role="tablist" aria-label="Feature slides"></div><div class="rz-public-slide-controls"><button type="button" id="rzPublicSlideBack" aria-label="Previous feature">Back</button><button type="button" id="rzPublicSlideSkip">Skip</button><button type="button" id="rzPublicSlideNext" aria-label="Next feature">Next</button></div></div><span id="rzPublicSlideLive" class="rz-sr-only" aria-live="polite"></span></div><div class="rz-actions rz-public-actions"><button id="landingMusicHero" class="rz-btn">Listen to music</button></div><div class="rz-public-proof"><span><b>AI</b><small>ideas & strategy</small></span><span><b>MUSIC</b><small>make & release</small></span><span><b>GROWTH</b><small>missions & analytics</small></span><span><b>COMMUNITY</b><small>people & live</small></span></div></div><div class="rz-public-stage"><div class="rz-stage-glow"></div><div class="rz-stage-orbit rz-stage-orbit-a"></div><div class="rz-stage-orbit rz-stage-orbit-b"></div><div class="rz-stage-window"><div class="rz-stage-window-top"><span class="rz-stage-dot"></span><span class="rz-stage-dot"></span><span class="rz-stage-dot"></span><span class="rz-stage-window-label">RIZORA COMMAND CENTER</span></div><div class="rz-stage-window-body"><div class="rz-stage-greeting"><div><span class="rz-kicker">TODAY</span><strong>Move one idea forward.</strong></div><span class="rz-stage-live">CREATOR HOME</span></div><div class="rz-stage-focus"><div class="rz-stage-focus-icon">✦</div><div><strong>Creator focus</strong><span>Turn your next thought into a release, post or plan.</span></div><button class="rz-stage-mini-button" id="landingInstall" type="button">Install</button></div><div class="rz-stage-cards"><div><span>NOIR ®</span><strong>Ready when you are.</strong><small>Ideas · hooks · strategy</small></div><div><span>MUSIC STUDIO</span><strong>Make it move.</strong><small>Tracks · voice · audio</small></div><div><span>GROWTH</span><strong>Build momentum</strong><small>Missions · analytics · boosts</small></div></div></div></div></div></section><section class="rz-public-feature-section rz-shell"><div class="rz-public-section-heading"><div><div class="rz-kicker">ONE WORKSPACE</div><h2>Everything your next chapter needs.</h2></div><p>Every feature has a place, every place has a purpose, and the whole system keeps your creative energy moving.</p></div><div class="rz-public-feature-grid"><button class="rz-public-feature rz-public-feature-ai" data-public-action="ai"><span class="rz-public-feature-number">01</span><strong>Think with NOIR ®</strong><small>Get creator-aware ideas, hooks, content direction, analysis and voice playback without losing your own point of view.</small><b>Open intelligence <span aria-hidden="true">&rarr;</span></b></button><button class="rz-public-feature rz-public-feature-music" data-public-action="music"><span class="rz-public-feature-number">02</span><strong>Make and release music</strong><small>Create music and voiceovers, polish audio, and prepare release drafts in one workspace.</small><b>Enter Music Studio <span aria-hidden="true">&rarr;</span></b></button><button class="rz-public-feature rz-public-feature-grow" data-public-action="grow"><span class="rz-public-feature-number">03</span><strong>Turn consistency into growth</strong><small>Use missions, Boosts, referrals, analytics, collaborations and experiments to build real momentum.</small><b>Build momentum <span aria-hidden="true">&rarr;</span></b></button><button class="rz-public-feature rz-public-feature-community" data-public-action="community"><span class="rz-public-feature-number">04</span><strong>Find your people</strong><small>Post, message, go live, join communities, discover opportunities and keep your audience close.</small><b>Find your circle <span aria-hidden="true">&rarr;</span></b></button></div></section><section class="rz-public-trust rz-shell"><div><div class="rz-kicker">OFFICIAL SIGNAL</div><h2>Built by a creator, for creators.</h2><p>RIZORA is the Creator OS from RoMi Noir: a social, intelligence, music and growth platform built to help you make the work and move it forward.</p></div><div class="rz-public-trust-card"><img src="/assets/rizora_verified_badge.svg" alt="RIZORA Verified"><div><strong>RIZORA</strong><span>Official verified platform account</span></div></div><div class="rz-public-trust-card"><img src="/assets/rizora_verified_badge.svg" alt="RIZORA Verified Creator"><div><strong>RoMi Noir</strong><span>Founder · artist · digital creator</span></div></div></section><section class="rz-public-cta rz-shell"><div><div class="rz-kicker">YOUR NEXT MOVE</div><h2>Make something worth coming back to.</h2><p>Open your Creator OS and keep the whole journey in one place.</p></div><div class="rz-actions"><button id="landingSignupCta" class="rz-btn primary">Create your account</button><a id="landingAdvertise" class="rz-btn" href="/work-with-rizora.html">Work with RIZORA</a></div></section></main><footer class="rz-public-footer rz-shell"><span class="rz-public-footer-copy">© 2026 RIZORA. All rights reserved. Owned by RoMi Noir.</span><nav class="rz-legal-links" aria-label="Legal information"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/copyright">Copyright</a><a href="/info">INFO</a></nav><button id="landingLegacyInstall" class="rz-btn" type="button">Install RIZORA</button></footer></div>';
  var guestMarkup='<div id="rzPublicMusic" class="rz-public-music" hidden><div class="rz-public-music-backdrop" data-rz-guest-close></div><section class="rz-public-music-dialog" role="dialog" aria-modal="true" aria-labelledby="rzPublicMusicTitle" tabindex="-1"><header class="rz-public-music-heading"><div><span class="rz-kicker">RIZORA / LISTEN</span><h2 id="rzPublicMusicTitle">RIZORA PLAY</h2><p>Search RIZORA releases and tracks here. Create an account to download RIZORA releases.</p></div><button type="button" class="rz-btn" data-rz-guest-close aria-label="Close music player">Close</button></header><div id="rzsMusicPlayer" class="rzp-shell" data-rzp-guest-mode="1"><header class="rzp-top"><div><span class="rzp-brand">RIZORA PLAY ®</span><h3>Feel the vibe. Own the sound.</h3></div><label class="rzp-search"><span class="rzp-search-icon" aria-hidden="true">⌕</span><input id="rzpSearch" type="search" placeholder="Search songs, artists or albums" aria-label="Search songs, artists or albums"></label></header><p class="rzp-search-caption">Search RIZORA releases, streaming tracks and artists from one bar.</p><div class="rzp-layout"><aside class="rzp-library"><div class="rzp-side-title"><strong>Your Library</strong></div><button type="button" class="rzp-library-item active" data-rzp-view="all"><span>♫</span><span><b>RIZORA Catalog</b><small>Public releases</small></span></button><button type="button" class="rzp-library-item" data-rzp-view="liked"><span>♥</span><span><b>Liked Songs</b><small>Saved on this device</small></span></button><button type="button" class="rzp-library-item" data-rzp-view="albums"><span>▦</span><span><b>Albums</b><small>Browse artwork</small></span></button></aside><main class="rzp-center"><div class="rzp-playlist-hero"><div class="rzp-playlist-art" aria-hidden="true">♫</div><div><span>RIZORA PLAY</span><h4>Listen before you join</h4><p>Full RIZORA release downloads are available after you create an account.</p></div></div><div class="rzp-center-heading"><div><span>YOUR LISTENING ROOM</span><h4>Track list</h4></div><button type="button" id="rzpTrending" class="rzp-refresh">Trending</button><button type="button" id="rzpRetry" class="rzp-refresh">Refresh</button></div><div id="rzpStatus" class="rzp-status" role="status" aria-live="polite"></div><div id="rzpTrackList" class="rzp-track-list"><div class="rzp-empty">Loading RIZORA music…</div></div><div class="rzp-play-tools" aria-label="Track tools"><button type="button" id="rzpLyrics">Lyrics</button><button type="button" id="rzpMetadata">Track details</button></div><section id="rzpLyricsPanel" class="rzp-detail-panel" hidden aria-live="polite"></section><section id="rzpMetadataPanel" class="rzp-detail-panel" hidden aria-live="polite"></section></main><aside class="rzp-queue"><div class="rzp-side-title"><div><span>UP NEXT</span><strong>Queue <small id="rzpQueueCount">0</small></strong></div><button type="button" id="rzpQueueClear" class="rzp-queue-clear" disabled>Clear</button></div><div class="rzp-now"><div id="rzpNowArt" class="rzp-now-art"><span>♫</span></div><div><small>NOW PLAYING</small><strong id="rzpNowTitle">Choose a track</strong><span id="rzpNowArtist">RIZORA player</span></div><button type="button" id="rzpNowLike" class="rzp-heart" aria-label="Like current track" disabled>♡</button></div><div id="rzpQueueList" class="rzp-queue-list"><p class="rzp-empty">Your queue is clear. Add a track with ＋.</p></div></aside></div><footer class="rzp-dock"><div class="rzp-dock-track"><div id="rzpDockArt" class="rzp-dock-art"><span>♫</span></div><div><strong id="rzpDockTitle">Choose a track</strong><small id="rzpDockArtist">RIZORA PLAY</small></div></div><div class="rzp-transport"><div class="rzp-transport-buttons"><button type="button" id="rzpShuffle" aria-label="Shuffle">⤨</button><button type="button" id="rzpPrevious" aria-label="Previous track">|◀</button><button type="button" id="rzpPlayPause" class="rzp-play" aria-label="Play">▶</button><button type="button" id="rzpNext" aria-label="Next track">▶|</button><button type="button" id="rzpRepeat" aria-label="Repeat" aria-pressed="false">↻</button><button type="button" id="rzpEnhance" class="rzp-clarity" aria-label="Toggle RIZORA Clarity" aria-pressed="true" title="Toggle gentle RIZORA sound clarity processing">✦ Clarity</button></div><div class="rzp-progress-row"><span id="rzpElapsed">0:00</span><input type="range" id="rzpProgress" min="0" max="100" value="0" aria-label="Track position"><span id="rzpDuration">0:00</span></div></div><label class="rzp-volume">◖ <input type="range" id="rzpVolume" min="0" max="1" step="0.01" value="0.75" aria-label="Volume"></label></footer></div></section></div>';
  document.getElementById("rzPublicLanding").insertAdjacentHTML("beforeend",guestMarkup);
  var guestMusic=$("rzPublicMusic"),musicButton=$("landingMusicHero"),guestSearch=$("rzpSearch");
  function closeGuestMusic(){if(!guestMusic)return;if(window.RIZORA_PLAYER&&window.RIZORA_PLAYER.isAd)return;if(window.RIZORA_PLAYER&&window.RIZORA_PLAYER.audio)window.RIZORA_PLAYER.audio.pause();guestMusic.hidden=true;document.body.classList.remove("rz-public-music-open");if(musicButton)musicButton.focus();}
  function openGuestMusic(){if(!guestMusic)return;guestMusic.hidden=false;document.body.classList.add("rz-public-music-open");if(window.RIZORA_PLAYER&&window.RIZORA_PLAYER.wire)window.RIZORA_PLAYER.wire(document);setTimeout(function(){if(guestSearch)guestSearch.focus();},30);}
  if(musicButton)musicButton.onclick=openGuestMusic;
  if(guestMusic){guestMusic.querySelectorAll("[data-rz-guest-close]").forEach(function(button){button.onclick=closeGuestMusic;});guestMusic.addEventListener("keydown",function(event){if(event.key==="Escape"){event.preventDefault();closeGuestMusic();}});}
  window.RIZORA_GUEST_DOWNLOAD=function(){closeGuestMusic();openAuth("signup");};
  function openAuth(mode){state.authMode=mode;auth();}
  window.openAuth=openAuth;window.RIZORA_OPEN_AUTH=openAuth;
  ['landingSignup','landingSignupHero','landingSignupCta'].forEach(function(id){var el=$(id);if(el)el.onclick=function(){openAuth('signup');};});
  ['landingLogin'].forEach(function(id){var el=$(id);if(el)el.onclick=function(){openAuth('login');};});
  var showcaseLogin=$("rzShowcaseLogin");if(showcaseLogin)showcaseLogin.onclick=function(){openAuth("login");};
  var showcaseSignup=$("rzShowcaseSignup");if(showcaseSignup)showcaseSignup.onclick=function(){openAuth("signup");};
  ['landingInstall','landingLegacyInstall'].forEach(function(id){var el=$(id);if(el)el.onclick=function(){if(window.RIZORA_SUITE&&window.RIZORA_SUITE.install){window.RIZORA_SUITE.install();}else if(window.RIZORA_SUITE_PROMPT){window.RIZORA_SUITE_PROMPT.prompt();window.RIZORA_SUITE_PROMPT=null;}else{toast('Use your browser menu to install RIZORA.');}};});
  var brand=$('publicBrand');if(brand)brand.onclick=function(){window.scrollTo({top:0,behavior:'smooth'});};
  (function(){var carousel=$('rzPublicCarousel');if(!carousel)return;var slides=[
    {icon:"✦",eyebrow:"NOIR ®",title:"Ideas into action",copy:"Create images, shape ideas, and build a voice or video concept with NOIR ®."},
    {icon:"♫",eyebrow:"MUSIC STUDIO",title:"Make your sound yours",copy:"Create, record, mix, master, and find music from one listening room."},
    {icon:"◎",eyebrow:"CREATOR COMMUNITY",title:"Find your people",copy:"Share your work, message creators, follow, and build a real audience."},
    {icon:"↗",eyebrow:"CREATOR OS",title:"Turn momentum into progress",copy:"Plan your next move with missions, analytics, collaborations, and creator tools."}
  ];var index=0,timer=null,live=$('rzPublicSlideLive'),icon=$('rzPublicSlideIcon'),eyebrow=$('rzPublicSlideEyebrow'),title=$('rzPublicSlideTitle'),copy=$('rzPublicSlideCopy'),dots=$('rzPublicSlideDots'),next=$('rzPublicSlideNext'),back=$('rzPublicSlideBack'),skip=$('rzPublicSlideSkip');
    if(dots)dots.innerHTML=slides.map(function(_,i){return '<button type="button" data-rz-slide-index="'+i+'" aria-label="Show feature '+(i+1)+'" role="tab"></button>';}).join('');
    function show(nextIndex,announce){index=(nextIndex+slides.length)%slides.length;var item=slides[index];if(icon)icon.textContent=item.icon;if(eyebrow)eyebrow.textContent=item.eyebrow;if(title)title.textContent=item.title;if(copy)copy.textContent=item.copy;if(live&&announce)live.textContent=item.eyebrow+": "+item.title+". "+item.copy;if(dots)dots.querySelectorAll('button').forEach(function(dot,i){dot.classList.toggle('active',i===index);dot.setAttribute('aria-selected',i===index?'true':'false');});}
    function schedule(){if(timer)clearInterval(timer);if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(function(){if(document.visibilityState==='visible'&&!carousel.matches(':focus-within'))show(index+1,false);},5200);}
    function move(by){show(index+by,true);schedule();}
    if(next)next.onclick=function(){move(1);};if(back)back.onclick=function(){move(-1);};if(skip)skip.onclick=function(){openAuth('signup');};if(dots)dots.addEventListener('click',function(e){var dot=e.target.closest('[data-rz-slide-index]');if(dot){show(Number(dot.getAttribute('data-rz-slide-index')),true);schedule();}});
    carousel.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();move(1);}else if(e.key==='ArrowLeft'){e.preventDefault();move(-1);}});
    var touchX=null;carousel.addEventListener('touchstart',function(e){touchX=e.changedTouches[0].clientX;},{passive:true});carousel.addEventListener('touchend',function(e){if(touchX===null)return;var delta=e.changedTouches[0].clientX-touchX;touchX=null;if(Math.abs(delta)>44)move(delta<0?1:-1);},{passive:true});
    carousel.addEventListener('mouseenter',function(){if(timer)clearInterval(timer);});carousel.addEventListener('mouseleave',schedule);document.addEventListener('visibilitychange',schedule);show(0,false);schedule();
  })();
  document.querySelectorAll('[data-public-action]').forEach(function(button){button.onclick=function(){var action=button.getAttribute('data-public-action');if(action==='music'){openGuestMusic();return;}if(action==='ai'){openAuth('login');return;}if(action==='grow'||action==='community'){openAuth('signup');}};});
}
function auth(){
  var mode=state.authMode==="signup"?"signup":"login",otpMode=false,pending=null,countdown=0,countdownTimer=null,turnstileToken="",turnstileWidget=null,challengeRequired=true;
  if(mode==="signup")trackActivationEvent("signup_started","auth");
  document.body.classList.remove("rz-app-open");document.documentElement.classList.remove("rz-app-open");
  document.body.classList.add("rz-auth-page");
  window.RIZORA_TURNSTILE_TOKEN="";
  var recoveryParams=new URLSearchParams(String(location.hash||"").replace(/^#/,"")),recoveryToken=recoveryParams.get("access_token"),isRecovery=recoveryParams.get("type")==="recovery"&&!!recoveryToken;
  document.body.innerHTML='<div class="rz-auth"><aside class="rz-auth-showcase" aria-label="RIZORA creator platform"><div class="rz-auth-showcase-top"><div class="rz-auth-showcase-brand"><img class="rz-auth-showcase-logo" src="/rizora-mark.webp" alt="RIZORA"><span><strong>RIZORA</strong><small>CREATOR OS</small></span></div><span class="rz-auth-showcase-online"><i aria-hidden="true"></i> YOUR CREATIVE SPACE</span></div><div class="rz-auth-showcase-main"><p class="rz-auth-eyebrow">CREATE. CONNECT. GROW.</p><h2>Make room for<br><em>what you create.</em></h2><p class="rz-auth-showcase-description">One connected home for your ideas, your audience and the next thing you build.</p><div class="rz-auth-showcase-features"><div><span>01</span><div><strong>Create</strong><small>Bring your ideas to life.</small></div></div><div><span>02</span><div><strong>Connect</strong><small>Find your people and community.</small></div></div><div><span>03</span><div><strong>Grow</strong><small>Turn momentum into opportunity.</small></div></div></div></div><div class="rz-auth-showcase-bottom"><span>YOUR IDEAS. YOUR COMMUNITY.</span><span>BUILT FOR CREATORS</span></div></aside><main class="rz-auth-main"><div class="rz-auth-card"><nav class="rz-auth-top-links" aria-label="RIZORA navigation"><a id="backLanding" class="rz-auth-back" href="/" aria-label="Back to RIZORA landing">← Back</a><a class="rz-auth-info" href="/info">INFO</a></nav><div class="rz-brand"><img src="/rizora-mark.webp" alt="RIZORA"><div>RIZORA<small>CREATOR OS</small></div></div><h1 id="authHeading">'+(isRecovery?'Choose a new password':(mode==="login"?'Welcome back.':'Create your RIZORA account.'))+'</h1><p id="authIntro" class="rz-muted">'+(isRecovery?'Secure your RIZORA account.':(mode==="login"?'Pick up where your creativity left off.':'Create, connect and grow with RIZORA.'))+'</p><div id="authTabs" class="rz-auth-switch">'+(mode==="login"?'Don’t have an account? <a id="tabSignup" class="rz-auth-link" href="#signup">Sign up</a>':'Already have an account? <a id="tabLogin" class="rz-auth-link" href="#login">Log in</a>')+'</div><form id="authForm"><div id="loginBox"><div class="rz-field"><label class="rz-label" for="loginChannel">Continue with</label><select id="loginChannel" class="rz-input"><option value="email">Email</option><option value="sms">Phone number</option></select></div><div class="rz-field"><label id="loginIdentifierLabel" class="rz-label" for="identifier">Email address</label><input id="identifier" class="rz-input" type="text" autocomplete="username" placeholder="Your username, email or phone number" required></div><div id="passwordGroup" class="rz-field"><label class="rz-label" for="password">Password</label><div style="display:flex;gap:8px;align-items:center"><input id="password" class="rz-input" type="password" autocomplete="current-password" required style="flex:1"><button type="button" class="rz-eye" data-rz-password-toggle="password" data-rz-password-label="password" aria-label="Show password" title="Show password" aria-pressed="false">'+passwordEyeMarkup(false)+'</button></div></div><div id="loginLinks" class="rz-auth-links"><a id="loginCode" class="rz-auth-link" href="#code">Use a sign-in code</a><a id="forgotPassword" class="rz-auth-link" href="#forgot-password">Forgot password?</a></div></div><div id="signupBox" hidden></div><section id="forgotPasswordBox" class="rz-forgot-box" hidden><h2>Forgot password?</h2><p class="rz-muted">Enter the email address on your RIZORA account and we’ll send a reset link.</p><div class="rz-field"><label class="rz-label" for="resetEmail">Email address</label><input id="resetEmail" class="rz-input" type="email" autocomplete="email" placeholder="name@example.com" required></div><button id="sendResetLink" type="button" class="rz-btn primary" style="width:100%">Send Reset Link</button><a id="backToLogin" class="rz-auth-link" href="#login">Back to Login</a></section><section id="otpBox" class="rz-otp-box" hidden><p id="otpDestination" class="rz-muted" role="status" aria-live="polite"></p><div class="rz-otp-grid" aria-label="Enter the verification code">'+[0,1,2,3,4,5].map(function(i){return '<input class="rz-input" data-otp-index="'+i+'" inputmode="numeric" maxlength="1" autocomplete="'+(i===0?'one-time-code':'off')+'" aria-label="Verification digit '+(i+1)+'">';}).join("")+'</div><div id="resetPasswordFields" hidden><div class="rz-field"><label class="rz-label" for="resetPassword">New password</label><input id="resetPassword" class="rz-input" type="password" autocomplete="new-password"></div><div class="rz-field"><label class="rz-label" for="resetPasswordConfirm">Confirm new password</label><input id="resetPasswordConfirm" class="rz-input" type="password" autocomplete="new-password"></div></div><button id="verifyOtp" type="button" class="rz-btn primary" style="width:100%">Verify code</button><div class="rz-auth-links"><span class="rz-muted">Didn’t get code?</span> <a id="resendOtp" class="rz-auth-link is-disabled" href="#resend" aria-disabled="true" tabindex="-1">Resend code in 00:30</a> · <a id="changeContact" class="rz-auth-link" href="#change-details">Change details</a></div></section><div id="turnstileWidget" class="rz-turnstile" aria-label="Cloudflare security check"></div><div id="turnstileStatus" class="rz-mini" role="status" aria-live="polite">Loading Cloudflare security check…</div><button id="turnstileRetry" type="button" class="rz-auth-link" hidden>Retry Cloudflare check</button><button id="authSubmit" class="rz-btn primary" style="width:100%">Log in</button><div id="authDivider" class="rz-divider">OR</div><div id="socialAuthButtons"><div id="googleButton"></div></div><div id="authStatus" class="rz-mini" role="status" aria-live="polite"></div><div id="authError" class="rz-error" role="alert"></div></form></div><footer class="rz-site-footer rz-auth-footer"><span class="rz-auth-footer-copy">© 2026 RIZORA. All rights reserved. Owned by RoMi Noir.</span><nav class="rz-auth-footer-links" aria-label="Legal information"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/copyright">Copyright</a></nav></footer></main></div>';
  bindPasswordToggles(document.getElementById("authForm"));
  function setAuthControls(sectionId,enabled){
    var section=$(sectionId);if(!section)return;
    section.querySelectorAll("input,select,textarea,button").forEach(function(control){control.disabled=!enabled;});
  }
  setAuthControls("loginBox",mode==="login");
  setAuthControls("signupBox",false);
  setAuthControls("forgotPasswordBox",false);
  setAuthControls("otpBox",false);
  setAuthControls("resetPasswordFields",false);
  $("backLanding").onclick=function(event){event.preventDefault();landing();};
  if($("tabLogin"))$("tabLogin").onclick=function(event){event.preventDefault();state.authMode="login";auth();};
  if($("tabSignup"))$("tabSignup").onclick=function(event){event.preventDefault();state.authMode="signup";auth();};

  if(isRecovery){
    $("authTabs").hidden=true;$("loginBox").innerHTML='<div class="rz-field"><label class="rz-label" for="recoveryPassword">New password</label><input id="recoveryPassword" class="rz-input" type="password" autocomplete="new-password" required></div><div class="rz-field"><label class="rz-label" for="recoveryPasswordConfirm">Confirm new password</label><input id="recoveryPasswordConfirm" class="rz-input" type="password" autocomplete="new-password" required></div>';$("loginBox").hidden=false;$("authDivider").hidden=true;$("socialAuthButtons").hidden=true;$("turnstileWidget").hidden=true;
    $("authSubmit").textContent="Update password";$("authForm").onsubmit=async function(event){event.preventDefault();var password=$("recoveryPassword").value;if(password!==$("recoveryPasswordConfirm").value){$("authError").textContent="Passwords do not match.";return;}if(password.length<8||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password)){$("authError").textContent="Use at least 8 characters with uppercase, lowercase and a number.";return;}try{await api("/api/auth/reset-password",{method:"POST",body:JSON.stringify({accessToken:recoveryToken,password:password})});history.replaceState(null,"",location.pathname);toast("Password updated. Sign in with your new password.");state.authMode="login";auth();}catch(error){$("authError").textContent=error.message||"The reset link has expired. Request a new one.";}};return;
  }
  if(mode==="signup"){
    $("loginBox").hidden=true;setAuthControls("loginBox",false);$("authDivider").hidden=false;$("socialAuthButtons").hidden=false;
    $("signupBox").hidden=false;
    $("signupBox").innerHTML='<div class="rz-field"><label class="rz-label" for="username">Username</label><input id="username" class="rz-input" autocomplete="username" maxlength="30" required></div><div class="rz-field"><label class="rz-label" for="displayName">Display name</label><input id="displayName" class="rz-input" maxlength="80" autocomplete="name"></div><div class="rz-field"><label class="rz-label" for="signupReferralCode">Referral code (optional)</label><input id="signupReferralCode" class="rz-input" maxlength="100" autocomplete="off" placeholder="Enter a creator’s referral code"></div><div class="rz-field"><label class="rz-label" for="signupChannel">Sign up with</label><select id="signupChannel" class="rz-input"><option value="email">Email</option><option value="sms">Phone number</option></select></div><div id="signupEmailWrap" class="rz-field"><label class="rz-label" for="email">Email address</label><input id="email" class="rz-input" type="email" autocomplete="email" placeholder="name@example.com"></div><div id="signupPhoneWrap" class="rz-field" hidden><label class="rz-label" for="phone">Phone number</label><input id="phone" class="rz-input" type="tel" inputmode="tel" pattern="\\+[1-9][0-9]{7,14}" maxlength="16" autocomplete="tel" placeholder="+2348012345678"><small class="rz-mini">Include your country calling code. Your number stays private.</small></div><div class="rz-field"><label class="rz-label" for="signupPassword">Password</label><div style="display:flex;gap:8px;align-items:center"><input id="signupPassword" class="rz-input" type="password" autocomplete="new-password" required style="flex:1"><button type="button" class="rz-eye" data-rz-password-toggle="signupPassword" data-rz-password-label="password" aria-label="Show password" title="Show password" aria-pressed="false">'+passwordEyeMarkup(false)+'</button></div></div><div class="rz-field"><label class="rz-label" for="confirmPassword">Confirm password</label><input id="confirmPassword" class="rz-input" type="password" autocomplete="new-password" required></div><p class="rz-auth-legal">By continuing, you agree to <a class="rz-auth-link" href="/terms">Terms</a> and <a class="rz-auth-link" href="/privacy">Privacy</a>.</p>';
    var signupReferralField=$("signupReferralCode");if(signupReferralField){try{var referralQuery=new URLSearchParams(location.search||"");signupReferralField.value=String(referralQuery.get("ref")||sessionStorage.getItem("rizora_community_referral_code")||"").trim().slice(0,100);}catch(_){}}
    bindPasswordToggles(document.getElementById("signupBox"));
    setAuthControls("signupBox",true);
    $("signupChannel").onchange=function(){var phone=this.value==="sms";$("signupEmailWrap").hidden=phone;$("signupPhoneWrap").hidden=!phone;$("email").required=!phone;$("phone").required=phone;};
    $("signupChannel").onchange();$("authSubmit").textContent="Send verification code";
  }else{
    $("signupBox").hidden=true;setAuthControls("signupBox",false);setAuthControls("loginBox",true);
    var usernameOption=document.createElement("option");usernameOption.value="username";usernameOption.textContent="Username";$("loginChannel").insertBefore(usernameOption,$("loginChannel").firstChild);$("loginChannel").value="username";$("loginChannel").onchange=function(){var phone=this.value==="sms",username=this.value==="username",field=$("identifier");field.type=phone?"tel":username?"text":"email";field.inputMode=phone?"tel":username?"text":"email";field.placeholder=phone?"+2348012345678":username?"Your RIZORA username":"name@example.com";$("loginIdentifierLabel").textContent=phone?"Phone number (include country code)":username?"Username":"Email address";if(phone){field.setAttribute("pattern","\\+[1-9][0-9]{7,14}");field.maxLength=16;}else{field.removeAttribute("pattern");field.maxLength=100;}};
    $("loginChannel").onchange();
  }
  function setChallengeStatus(message){var node=$("turnstileStatus");if(node)node.textContent=message||"";}
  function challengeFailure(code){
    turnstileToken="";window.RIZORA_TURNSTILE_TOKEN="";
    var value=String(code||"");
    var messages={
      "110100":"Cloudflare rejected the Turnstile site key. Check the site key in your Cloudflare dashboard.",
      "110110":"Cloudflare could not find this Turnstile site key. Check the configured site key.",
      "110200":"Cloudflare does not allow this website hostname. Add rizora.com.ng and www.rizora.com.ng to the Turnstile widget's allowed hostnames.",
      "110600":"The Cloudflare challenge timed out. Check that your device clock is correct, then retry the security check.",
      "110620":"The Cloudflare security check timed out before it was completed. Complete the widget again.",
      "200100":"Cloudflare detected a clock or cached-challenge problem. Check your device time and reload RIZORA.",
      "200500":"The Cloudflare challenge could not load. Check your connection or browser extensions that may block challenges.cloudflare.com.",
      "400020":"Cloudflare rejected this Turnstile site key. Check that it is active and copied correctly.",
      "400021":"The Cloudflare site key is configured for a different region or domain. Check the Turnstile widget configuration.",
      "400070":"This Cloudflare Turnstile site key is disabled. Enable it in the Cloudflare dashboard.",
      "missing_site_key":"The Cloudflare Turnstile site key is missing from the RIZORA Render service.",
      "missing_secret_key":"The Cloudflare Turnstile secret key is missing from the RIZORA Render service.",
      "missing_both":"Cloudflare Turnstile is not fully configured on the RIZORA Render service.",
      "provider_config":"RIZORA could not load the Cloudflare security settings. Refresh the page and try again.",
      "challenge_failed":"Cloudflare could not complete this security check on this attempt. Retry it, and try another network if it keeps failing."
    };
    var message=messages[value]||"Cloudflare security could not start"+(value?" ("+value+")":"")+". Reload the page or retry the check.";
    setChallengeStatus(message);
    var retry=$("turnstileRetry");if(retry)retry.hidden=false;
    if($("authError"))$("authError").textContent=message;
  }
  function ensureChallenge(){
    if(!challengeRequired||turnstileToken)return true;
    var status=$("turnstileStatus"),message=status&&status.textContent||"";
    if(!message||/loading/i.test(message))message="Complete the Cloudflare security check before continuing.";
    $("authError").textContent=message;
    return false;
  }
  function resetChallenge(){
    turnstileToken="";window.RIZORA_TURNSTILE_TOKEN="";
    if(turnstileWidget!==null&&window.turnstile&&window.turnstile.reset){
      try{window.turnstile.reset(turnstileWidget);setChallengeStatus("Complete the Cloudflare security check again to continue.");}
      catch(_){challengeFailure("widget_reset");}
    }
  }
  function loadChallenge(){
    setChallengeStatus("Loading Cloudflare security check…");
    var retry=$("turnstileRetry");if(retry)retry.hidden=true;
    api("/api/auth/provider-config").then(function(response){
      var providers=response.providers||{};
      challengeRequired=providers.challengeRequired!==false;
      if(!providers.challenge){
        if(!challengeRequired){setChallengeStatus("");return;}
        challengeFailure(providers.challengeConfigState||"missing_both");
        return;
      }
      if(!providers.turnstileSiteKey){challengeFailure("missing_site_key");return;}
      var script=document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/"]');
      function renderWidget(){
        if(!window.turnstile){challengeFailure("200500");return;}
        if(turnstileWidget!==null)return;
        try{
          turnstileWidget=window.turnstile.render($("turnstileWidget"),{
            sitekey:providers.turnstileSiteKey,
            theme:"auto",
            callback:function(token){
              turnstileToken=String(token||"");
              window.RIZORA_TURNSTILE_TOKEN=turnstileToken;
              setChallengeStatus("Cloudflare security check complete.");
              if($("authError"))$("authError").textContent="";
              if($("turnstileRetry"))$("turnstileRetry").hidden=true;
            },
            "expired-callback":function(){
              turnstileToken="";window.RIZORA_TURNSTILE_TOKEN="";
              setChallengeStatus("The Cloudflare check expired. Complete it again.");
            },
            "timeout-callback":function(){challengeFailure("110600");},
            "error-callback":function(errorCode){
              var code=String(errorCode||"widget_error");
              if(/^(300|600)/.test(code)){
                challengeFailure("challenge_failed");
              }else{
                challengeFailure(code);
              }
              return true;
            }
          });
          setChallengeStatus("Complete the Cloudflare security check to continue.");
        }catch(_){challengeFailure("widget_render");}
      }
      if(window.turnstile){renderWidget();return;}
      if(!script){
        script=document.createElement("script");
        script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async=true;script.defer=true;
        script.addEventListener("load",renderWidget,{once:true});
        script.addEventListener("error",function(){script.remove();challengeFailure("200500");},{once:true});
        document.head.appendChild(script);
      }else{
        script.addEventListener("load",renderWidget,{once:true});
        script.addEventListener("error",function(){script.remove();challengeFailure("200500");},{once:true});
      }
      setTimeout(function(){
        if(!window.turnstile&&!turnstileToken)challengeFailure("200500");
      },12000);
    }).catch(function(){challengeFailure("provider_config");});
  }
  $("turnstileRetry").onclick=function(){
    turnstileToken="";window.RIZORA_TURNSTILE_TOKEN="";
    if(turnstileWidget!==null&&window.turnstile&&window.turnstile.reset){
      try{window.turnstile.reset(turnstileWidget);setChallengeStatus("Complete the Cloudflare security check to continue.");if($("turnstileRetry"))$("turnstileRetry").hidden=true;return;}catch(_){}
    }
    turnstileWidget=null;loadChallenge();
  };
  loadChallenge();
  function sanitizePhoneInput(input){if(!input)return;var raw=String(input.value||"");var hasPlus=raw.charAt(0)==="+";var digits=raw.replace(/[^0-9]/g,"");input.value=(hasPlus?"+":"")+digits;}
  var signupPhoneInput=$("phone");if(signupPhoneInput)signupPhoneInput.addEventListener("input",function(){sanitizePhoneInput(signupPhoneInput);});
  var loginPhoneInput=$("identifier");if(loginPhoneInput)loginPhoneInput.addEventListener("input",function(){if($("loginChannel").value==="sms")sanitizePhoneInput(loginPhoneInput);});
  function currentContact(){var channel=mode==="signup"?$("signupChannel").value:$("loginChannel").value;var value=mode==="signup"?($("signupChannel").value==="sms"?$("phone").value:$("email").value):$("identifier").value;return{channel:channel,username:mode!=="signup"&&channel==="username"?String(value||"").trim().replace(/^@/,"").toLowerCase():"",phone:channel==="sms"?String(value||"").trim():"",email:channel==="email"?String(value||"").trim().toLowerCase():""};}
  async function requestCode(intent){
    $("authError").textContent="";
    $("authStatus").textContent="";
    if(!ensureChallenge())return;
    var contact=currentContact();
    if(!contact.phone&&!contact.email&&!contact.username){
      $("authError").textContent=contact.channel==="username"?"Enter your username.":contact.channel==="sms"?"Enter your phone number.":"Enter your email address.";
      return;
    }
    var payload=Object.assign({intent:intent,channel:contact.channel,turnstileToken:turnstileToken},contact);
    if(intent==="signup"){
      payload.username=$("username").value.trim();
      payload.displayName=$("displayName").value.trim();
      try{
        var referralParams=new URLSearchParams(location.search||"");
        payload.referralCode=String(($("signupReferralCode")&&$("signupReferralCode").value)||referralParams.get("ref")||"").trim().slice(0,100);
        payload.referralSource=String(($("signupReferralCode")&&$("signupReferralCode").value.trim())?"signup_form":(referralParams.get("source")||"direct")).trim().slice(0,40);
      }catch(_){payload.referralCode="";payload.referralSource="direct";}
      payload.password=$("signupPassword").value;
      payload.confirmPassword=$("confirmPassword").value;
      if(payload.password!==payload.confirmPassword){$("authError").textContent="Passwords do not match.";return;}
      if(payload.password.length<8||!/[a-z]/.test(payload.password)||!/[A-Z]/.test(payload.password)||!/[0-9]/.test(payload.password)){
        $("authError").textContent="Use at least 8 characters with uppercase, lowercase and a number.";
        return;
      }
    }
    var submitButton=$("authSubmit");
    if(submitButton){submitButton.disabled=true;submitButton.textContent="Sending code…";}
    try{
      var result=await api("/api/auth/otp/send",{method:"POST",body:JSON.stringify(payload)});
      pending={
        intent:intent,channel:contact.channel,email:contact.email,phone:contact.phone,
        username:mode==="signup"?$("username").value.trim():contact.username,
        displayName:mode==="signup"?$("displayName").value.trim():"",
        referralCode:intent==="signup"?String(payload.referralCode||""):"",
        referralSource:intent==="signup"?String(payload.referralSource||"direct"):"",
        password:intent==="signup"?$("signupPassword").value:"",
        confirmPassword:intent==="signup"?$("confirmPassword").value:""
      };
      $("loginBox").hidden=true;setAuthControls("loginBox",false);
      $("signupBox").hidden=true;setAuthControls("signupBox",false);
      $("forgotPasswordBox").hidden=true;setAuthControls("forgotPasswordBox",false);
      $("authTabs").hidden=true;
      $("authSubmit").hidden=true;$("authDivider").hidden=true;$("socialAuthButtons").hidden=true;
      $("otpBox").hidden=false;setAuthControls("otpBox",true);
      if(intent==="password_reset"){
        $("resetPasswordFields").hidden=false;setAuthControls("resetPasswordFields",true);
        $("resetPassword").required=true;$("resetPasswordConfirm").required=true;
        $("otpDestination").textContent="Enter the code we emailed, then choose your new password.";
      }else{
        $("resetPasswordFields").hidden=true;setAuthControls("resetPasswordFields",false);
        $("resetPassword").required=false;$("resetPasswordConfirm").required=false;
        $("otpDestination").textContent=result.message||"Enter the verification code we sent.";
      }
      $("authStatus").textContent="The code expires in 10 minutes. Complete the Cloudflare check again before verifying.";
      resetChallenge();startCountdown();
      var first=$("otpBox").querySelector('[data-otp-index="0"]');if(first)first.focus();
    }catch(error){
      $("authError").textContent=error.message||"The code could not be sent. Try again.";
      resetChallenge();
    }finally{
      if(submitButton&&!submitButton.hidden){
        submitButton.disabled=false;
        submitButton.textContent=mode==="signup"?"Send verification code":otpMode?"Send sign-in code":"Log in";
      }
    }
  }
  function startCountdown(){if(countdownTimer)clearInterval(countdownTimer);countdown=30;var button=$("resendOtp");function update(){var waiting=countdown>0;button.textContent=waiting?"Resend code in 00:"+String(countdown).padStart(2,"0"):"Resend code";button.classList.toggle("is-disabled",waiting);button.setAttribute("aria-disabled",waiting?"true":"false");button.tabIndex=waiting?-1:0;}update();countdownTimer=setInterval(function(){countdown=Math.max(0,countdown-1);update();if(!countdown){clearInterval(countdownTimer);countdownTimer=null;}},1000);}
  var otpInputs=Array.prototype.slice.call(document.querySelectorAll("[data-otp-index]"));
  otpInputs.forEach(function(input,index){input.addEventListener("input",function(){var digits=String(input.value||"").replace(/\D/g,"");if(digits.length>1){digits.slice(0,6-index).split("").forEach(function(digit,offset){if(otpInputs[index+offset])otpInputs[index+offset].value=digit;});var next=otpInputs[Math.min(5,index+digits.length)];if(next)next.focus();}else{input.value=digits.slice(-1);if(input.value&&otpInputs[index+1])otpInputs[index+1].focus();}});input.addEventListener("keydown",function(event){if(event.key==="Backspace"&&!input.value&&otpInputs[index-1])otpInputs[index-1].focus();});input.addEventListener("paste",function(event){var text=(event.clipboardData||window.clipboardData).getData("text").replace(/\D/g,"").slice(0,6);if(!text)return;event.preventDefault();text.split("").forEach(function(digit,i){if(otpInputs[i])otpInputs[i].value=digit;});otpInputs[Math.min(5,text.length-1)].focus();});});
  async function verifyCode(){
    if(!pending)return;
    $("authError").textContent="";
    if(!ensureChallenge())return;
    var code=otpInputs.map(function(input){return input.value;}).join("");
    if(!/^\d{6}$/.test(code)){
      $("authError").textContent="Enter all six digits from your message.";
      return;
    }
    var payload={
      intent:pending.intent,channel:pending.channel,email:pending.email,phone:pending.phone,
      code:code,username:pending.username,displayName:pending.displayName,
      password:pending.password,confirmPassword:pending.confirmPassword,
      referralCode:pending.referralCode||"",
      referralSource:pending.referralSource||"direct",
      turnstileToken:turnstileToken
    };
    if(pending.intent==="password_reset"){
      payload.password=$("resetPassword").value;
      payload.confirmPassword=$("resetPasswordConfirm").value;
      if(payload.password!==payload.confirmPassword){$("authError").textContent="Passwords do not match.";return;}
      if(payload.password.length<8||!/[a-z]/.test(payload.password)||!/[A-Z]/.test(payload.password)||!/[0-9]/.test(payload.password)){
        $("authError").textContent="Use at least 8 characters with uppercase, lowercase and a number.";
        return;
      }
    }
    var verifyButton=$("verifyOtp");
    if(verifyButton){verifyButton.disabled=true;verifyButton.textContent="Verifying…";}
    try{
      var result=await api("/api/auth/otp/verify",{method:"POST",body:JSON.stringify(payload)});
      resetChallenge();
      if(result.token){await finishAuth(result,pending.intent);return;}
      $("authStatus").textContent=result.message||"Code verified.";
    }catch(error){
      $("authError").textContent=error.message||"That code did not work. Try again.";
      resetChallenge();
    }finally{
      if(verifyButton){verifyButton.disabled=false;verifyButton.textContent="Verify code";}
    }
  }
  async function finishAuth(result,intent){
  if(result&&result.token)setRizoraAuthToken(result.token);
  if(intent==="signup"){
    try{sessionStorage.removeItem("rizora_community_referral_code");sessionStorage.removeItem("rizora_community_referral_source");}catch(_){}
  }
  state.user=result&&result.user?result.user:null;
  if(!state.user)throw new Error("RIZORA did not return your account details. Please sign in again.");
  window.RIZORA_CURRENT_USER=state.user;
  state.points=Number(state.user.points||0);
  if(!state.profile)state.profile={};
  try{sessionStorage.removeItem("rz_premium_suggestion_dismissed");}catch(_){}
  // Resolve the post-login destination and leave the credential route behind.
  // This keeps refresh/back navigation inside the authenticated workspace.
  var allowedViews=["home","studio","discover","live","notifications","messages","grow","ai","profile","create","camera","admin","official","stories","communities","boosts","opportunities","analytics","safety"];
  var requestedView="";
  try{requestedView=new URLSearchParams(location.search||"").get("open")||"";}catch(_){}
  if(allowedViews.indexOf(requestedView)>=0)state.view=(requestedView==="admin"&&isFavourDesignAccount())?"home":requestedView;
  state.initialRouteConsumed=true;
  try{
    var nextParams=new URLSearchParams(location.search||"");
    nextParams.delete("next");
    nextParams.set("open",state.view||"home");
    history.replaceState({rizoraApp:true,view:state.view||"home"},"","/"+(nextParams.toString()?"?"+nextParams.toString():""));
  }catch(_){}
  // Render immediately; load() validates the session and hydrates data in parallel.
  shell();
  load().catch(function(error){
    console.warn("RIZORA post-login workspace refresh failed",error);
    if(state.user)toast("You’re signed in. Some workspace details are still loading.");
  });
  if(intent==="signup"){
    if(window.RIZORA_POPUP)window.RIZORA_POPUP("Welcome to RIZORA","@"+(state.user.publicUsername||state.user.username)+" is now live.","success");
    else toast("Welcome to RIZORA.");
  }else if(intent==="password_reset")toast("Password updated. You are signed in.");
  else toast("Welcome back to RIZORA.");
}
  $("verifyOtp").onclick=verifyCode;$("resendOtp").onclick=function(event){event.preventDefault();if(countdown===0&&pending)requestCode(pending.intent);};$("changeContact").onclick=function(event){
    event.preventDefault();if(countdownTimer)clearInterval(countdownTimer);pending=null;
    $("otpBox").hidden=true;setAuthControls("otpBox",false);
    $("resetPasswordFields").hidden=true;setAuthControls("resetPasswordFields",false);
    $("resetPassword").required=false;$("resetPasswordConfirm").required=false;
    $("authTabs").hidden=false;
    $("loginBox").hidden=mode==="signup";setAuthControls("loginBox",mode==="login");
    $("signupBox").hidden=mode!=="signup";setAuthControls("signupBox",mode==="signup");
    $("forgotPasswordBox").hidden=true;setAuthControls("forgotPasswordBox",false);
    $("authSubmit").hidden=false;$("authSubmit").disabled=false;
    $("authSubmit").textContent=mode==="signup"?"Send verification code":otpMode?"Send sign-in code":"Log in";
    $("authDivider").hidden=false;$("socialAuthButtons").hidden=false;
    $("passwordGroup").hidden=otpMode;$("password").required=!otpMode;$("password").disabled=otpMode;
    $("authError").textContent="";$("authStatus").textContent="";
    otpInputs.forEach(function(input){input.value="";});
  };
  if(mode==="signup"){
    $("authForm").onsubmit=function(event){event.preventDefault();requestCode("signup");};
  }else{
    $("loginCode").onclick=function(event){
      event.preventDefault();otpMode=!otpMode;
      $("passwordGroup").hidden=otpMode;$("password").required=!otpMode;$("password").disabled=otpMode;
      $("forgotPassword").hidden=otpMode;
      $("loginCode").textContent=otpMode?"Use password instead":"Use a sign-in code";
      $("authSubmit").textContent=otpMode?"Send sign-in code":"Log in";
    };
    $("forgotPassword").onclick=function(event){
      event.preventDefault();
      $("authHeading").textContent="Reset your password";
      $("authIntro").textContent="We’ll send a one-time code to your RIZORA account email.";
      $("authTabs").hidden=true;
      $("loginBox").hidden=true;setAuthControls("loginBox",false);
      $("signupBox").hidden=true;setAuthControls("signupBox",false);
      $("forgotPasswordBox").hidden=false;setAuthControls("forgotPasswordBox",true);
      $("authSubmit").hidden=true;$("authDivider").hidden=true;$("socialAuthButtons").hidden=true;
      $("authError").textContent="";$("authStatus").textContent="";
      $("resetEmail").value=currentContact().email||"";
      $("resetEmail").focus();
    };
    $("backToLogin").onclick=function(event){
      event.preventDefault();
      $("forgotPasswordBox").hidden=true;setAuthControls("forgotPasswordBox",false);
      $("authTabs").hidden=false;
      $("loginBox").hidden=false;setAuthControls("loginBox",true);
      $("signupBox").hidden=true;setAuthControls("signupBox",false);
      $("authSubmit").hidden=false;$("authSubmit").disabled=false;
      $("authDivider").hidden=false;$("socialAuthButtons").hidden=false;
      $("authHeading").textContent="Everything for creators.";
      $("authIntro").textContent="Social. Growth. AI. Community.";
      $("authError").textContent="";$("authStatus").textContent="";
    };
    $("sendResetLink").onclick=function(event){
      event.preventDefault();
      var email=String($("resetEmail").value||"").trim().toLowerCase();
      $("authError").textContent="";$("authStatus").textContent="";
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
        $("authError").textContent="Enter a valid email address.";
        $("resetEmail").focus();return;
      }
      $("loginChannel").value="email";$("loginChannel").onchange();
      $("identifier").value=email;
      requestCode("password_reset");
    };
    $("authForm").onsubmit=async function(event){
      event.preventDefault();
      if(otpMode){requestCode("login");return;}
      $("authError").textContent="";
      if(!ensureChallenge())return;
      var submitButton=$("authSubmit");
      if(submitButton){submitButton.disabled=true;submitButton.textContent="Signing in…";}
      try{
        var contact=currentContact();
        var payload={identifier:contact.username||contact.phone||contact.email,password:$("password").value,turnstileToken:turnstileToken};
        var twoFactor=$("twoFactorCode");if(twoFactor)payload.twoFactorCode=twoFactor.value;
        var result=await api("/api/auth/login",{method:"POST",timeoutMs:45000,body:JSON.stringify(payload)});
        resetChallenge();
        await finishAuth(result,"login");
      }catch(error){
        if(error.code==="TWO_FACTOR_REQUIRED"||error.code==="TWO_FACTOR_INVALID"){
          if(!$("twoFactorCode")){
            var wrap=document.createElement("div");wrap.className="rz-field";wrap.id="twoFactorWrap";
            wrap.innerHTML='<label class="rz-label">Authenticator code</label><input id="twoFactorCode" class="rz-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" required>';
            $("password").parentElement.after(wrap);
          }
          $("authError").textContent=error.code==="TWO_FACTOR_INVALID"?"That authenticator code is invalid. Try again.":"Enter the 6-digit authenticator code to continue.";
          $("twoFactorCode").focus();
        }else{
          $("authError").textContent=error.message||"Sign-in failed. Try again.";
          resetChallenge();
        }
      }finally{
        if(submitButton){submitButton.disabled=false;submitButton.textContent=otpMode?"Send sign-in code":"Log in";}
      }
    };
  }
  googleButton();
}
function googleButton(){
  var mount=$("googleButton");
  if(!mount)return;
  mount.innerHTML='<div class="rz-google-status" role="status">Checking Google sign-in…</div>';
  var loadGoogleScript=function(){return new Promise(function(resolve,reject){if(window.google&&google.accounts&&google.accounts.id){resolve();return;}var script=document.querySelector('script[src^="https://accounts.google.com/gsi/client"]');if(!script){script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;script.defer=true;document.head.appendChild(script);}var done=false,finish=function(error){if(done)return;done=true;error?reject(error):resolve();};script.addEventListener("load",function(){finish();},{once:true});script.addEventListener("error",function(){finish(new Error("Google sign-in could not load."));},{once:true});setTimeout(function(){finish(new Error("Google sign-in timed out."));},10000);});};
  api("/api/auth/google/config").then(function(c){
    if(!c.enabled||!c.clientId){mount.innerHTML='<div class="rz-google-status">Google sign-in is not configured on RIZORA yet. Use your password login.</div>';return null;}
    return loadGoogleScript().then(function(){
      if(!(window.google&&google.accounts&&google.accounts.id))throw new Error("Google sign-in is unavailable in this browser.");
      mount.innerHTML="";
      google.accounts.id.initialize({client_id:c.clientId,callback:function(r){
          if(!r||!r.credential){$("authError").textContent="Google did not return a sign-in credential. Try again.";return;}
          if(!ensureChallenge())return;
          api("/api/auth/google",{method:"POST",body:JSON.stringify({credential:r.credential,turnstileToken:window.RIZORA_TURNSTILE_TOKEN||""})}).then(function(d){
            if(d.token)setRizoraAuthToken(d.token);
            state.user=d.user;
            window.RIZORA_CURRENT_USER=state.user;
            state.points=Number(state.user&&state.user.points||0);
            if(!state.profile)state.profile={};
            // Google sign-in uses the same immediate workspace handoff as password and OTP.
            shell();
            return load().then(function(){
              if(d.created){
                var emailInfo=d.emailDelivery||{};
                var emailText=emailInfo.configured
                  ? "Your welcome email has been queued for "+(state.user.email||"your registered email address")+"."
                  : "Your account is live. Email delivery is still waiting for the RIZORA email provider.";
                if(window.RIZORA_POPUP)window.RIZORA_POPUP("Welcome to RIZORA","@"+(state.user.publicUsername||state.user.username)+" is now live with Google. "+emailText,"success");
                else toast("Welcome to RIZORA.");
              }else{
                toast("Welcome back to RIZORA.");
              }
            });
          }).catch(function(e){var errorNode=$("authError");if(errorNode)errorNode.textContent=e.message||"Google sign-in failed. Try your password instead.";else if(state.user)toast("You’re signed in. Some workspace details are still loading.");});
        }});
        google.accounts.id.renderButton(mount,{theme:"outline",size:"large",width:320,text:"continue_with",shape:"rectangular"});
    });
  }).catch(function(e){mount.innerHTML='<div class="rz-google-status">Google sign-in is temporarily unavailable. Use your password login.</div>';});
}
var rizoraAccountMenuLayer=null;
var rizoraAccountMenuKeyHandler=null;
function closeRizoraAccountMenu(){
  if(rizoraAccountMenuLayer&&rizoraAccountMenuLayer.parentNode)rizoraAccountMenuLayer.parentNode.removeChild(rizoraAccountMenuLayer);
  if(rizoraAccountMenuKeyHandler)document.removeEventListener("keydown",rizoraAccountMenuKeyHandler);
  rizoraAccountMenuLayer=null;rizoraAccountMenuKeyHandler=null;
  document.querySelectorAll("#rzTopProfile,#rzMiniProfile,#rzProfileMore").forEach(function(button){button.setAttribute("aria-expanded","false");});
}
function openRizoraAccountMenu(anchor){
  if(!anchor||!state.user)return;
  if(rizoraAccountMenuLayer&&rizoraAccountMenuLayer.__anchor===anchor){closeRizoraAccountMenu();return;}
  closeRizoraAccountMenu();
  var user=state.user||{},handle=String(user.publicUsername||user.username||"creator"),name=String(user.displayName||user.username||"Creator");
  var layer=document.createElement("div");layer.className="rz-account-menu-layer";layer.setAttribute("data-rz-account-menu-layer","true");
  var menu=document.createElement("section");menu.className="rz-account-menu-card";menu.setAttribute("role","menu");menu.setAttribute("aria-label","Account menu");
  layer.appendChild(menu);document.body.appendChild(layer);rizoraAccountMenuLayer=layer;layer.__anchor=anchor;anchor.setAttribute("aria-expanded","true");
  var rect=anchor.getBoundingClientRect(),width=288,left=Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width)),top=Math.max(12,Math.min(window.innerHeight-340,rect.bottom+8));
  menu.style.left=left+"px";menu.style.top=top+"px";
  function renderMenu(){
    menu.innerHTML='<div class="rz-account-menu-identity">'+avatar(user)+'<span><strong>'+esc(name)+'</strong><small>@'+esc(handle)+'</small></span></div><button type="button" role="menuitem" data-rz-account-action="profile">View profile</button><button type="button" role="menuitem" data-rz-account-action="settings">Settings and privacy</button><div class="rz-account-menu-divider" aria-hidden="true"></div><button type="button" role="menuitem" class="rz-account-menu-logout" data-rz-account-action="logout">Log out</button>';
    menu.querySelector('[data-rz-account-action="profile"]').onclick=function(){closeRizoraAccountMenu();navigateView("profile");};
    menu.querySelector('[data-rz-account-action="settings"]').onclick=function(){closeRizoraAccountMenu();if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.preferences)window.RIZORA_CONTROL_CENTER.preferences();else{navigateView("profile");toast("Settings are opening from your profile.");}};
    menu.querySelector('[data-rz-account-action="logout"]').onclick=renderLogoutConfirmation;
  }
  function renderLogoutConfirmation(){
    menu.innerHTML='<div class="rz-account-menu-confirm"><span class="rz-account-menu-kicker">ACCOUNT</span><h3>Log out of RIZORA?</h3><p>You can log back in at any time. This device will return to the sign-in screen.</p><p id="rzAccountLogoutStatus" class="rz-account-menu-status" role="status" aria-live="polite"></p><div class="rz-account-menu-confirm-actions"><button type="button" data-rz-account-cancel>Cancel</button><button type="button" class="danger" data-rz-account-confirm>Log out</button></div></div>';
    menu.querySelector("[data-rz-account-cancel]").onclick=renderMenu;
    menu.querySelector("[data-rz-account-confirm]").onclick=async function(){
      var button=this,status=menu.querySelector("#rzAccountLogoutStatus");button.disabled=true;button.textContent="Logging out…";
      try{
        await api("/api/auth/logout",{method:"POST",body:"{}"});
        closeRizoraAccountMenu();
        setRizoraAuthToken("");rizoraCsrfToken="";window.RIZORA_CSRF_TOKEN="";
        state.user=null;state.profile=null;window.RIZORA_CURRENT_USER=null;
        location.replace("/login");
      }catch(error){
        if(status)status.textContent=error&&error.message?error.message:"RIZORA could not log you out. Please try again.";
        button.disabled=false;button.textContent="Log out";
      }
    };
  }
  layer.addEventListener("click",function(event){if(event.target===layer)closeRizoraAccountMenu();});
  rizoraAccountMenuKeyHandler=function(event){if(event.key==="Escape"){closeRizoraAccountMenu();anchor.focus();}};
  document.addEventListener("keydown",rizoraAccountMenuKeyHandler);
  renderMenu();
}
function shell(){
  if(new URLSearchParams(location.search||"").get("open")==="noir")state.view="ai";
  document.body.classList.remove("rz-auth-page");
  document.body.classList.add("rz-app-open");document.documentElement.classList.add("rz-app-open");
  function navIcon(name){var icons={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',studio:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',flow:'<rect x="3" y="3" width="18" height="18" rx="6"/><path d="M12 7v10M7 12h10"/>',discover:'<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.6 5-5 2.6 2.6-5z"/>',live:'<circle cx="12" cy="12" r="3"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8m12.8-12.8a9 9 0 0 1 0 12.8M2.8 2.8a13 13 0 0 0 0 18.4m18.4-18.4a13 13 0 0 1 0 18.4"/>',notifications:'<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',messages:'<path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 9 9 0 0 1-4-.9L4 20l1.1-3.7A7.3 7.3 0 0 1 4 12c0-4.1 3.6-7.5 8-7.5s8 3.1 8 7z"/>',grow:'<path d="M4 19V5m0 14h17M7 15l4-4 3 2 6-7"/>',ai:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',lock:'<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'};return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.home)+'</svg>';}
  var desktopItems=[
    {id:"home",label:"Home",icon:"home",group:"WORKSPACE"},
    {id:"studio",label:"Music Studio",icon:"studio",group:"WORKSPACE"},
    {id:"discover",label:"Discover",icon:"discover",group:"WORKSPACE"},
    {id:"communities",label:"Community HQ",icon:"grow",group:"COMMUNITY"},
    {id:"live",label:"Live",icon:"live",group:"COMMUNITY"},
    {id:"notifications",label:"Notifications",icon:"notifications",group:"COMMUNITY"},
    {id:"messages",label:"Messages",icon:"messages",group:"COMMUNITY"},
    {id:"grow",label:"Grow",icon:"grow",group:"CREATOR TOOLS"},
    {id:"ai",label:"NOIR ®",icon:"ai",group:"CREATOR TOOLS"},
    {id:"profile",label:"Profile",icon:"profile",group:"ACCOUNT"}
  ];
  var isFavourStudioUser=!!(state.user&&String(state.user.username||"").toLowerCase()==="favour"&&state.user.restrictedAdmin===true);
  if(isFavourStudioUser){
    desktopItems.push({id:"favour-studio",label:"Your Studio",icon:"studio",group:"CREATOR STUDIO",href:"/favour-studio"});
  }
  var side="",activeGroup="";
  desktopItems.forEach(function(item){
    if(item.group!==activeGroup){activeGroup=item.group;side+='<div class="rz-xnav-heading">'+activeGroup+'</div>';}
    if(item.href){
      side+='<a class="rz-xnav-item rz-xnav-link" href="'+item.href+'"><span class="rz-xnav-icon">'+navIcon(item.icon)+'</span><span>'+item.label+'</span></a>';
    }else if(item.locked){
      side+='<button type="button" class="rz-xnav-item rz-xnav-item-locked" disabled aria-disabled="true" title="'+item.label+' is locked"><span class="rz-xnav-icon">'+navIcon(item.icon)+'</span><span>'+item.label+'</span><span class="rz-xnav-lock" aria-label="Locked"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span></button>';
    }else{
      side+='<button class="rz-xnav-item '+(state.view===item.id?"active":"")+'" data-nav="'+item.id+'"><span class="rz-xnav-icon">'+navIcon(item.icon)+'</span><span>'+item.label+'</span></button>';
    }
  });
  var mobile=[
    {id:"home",label:"Home",icon:"home"},
    {id:"discover",label:"Discover",icon:"discover"},
    {id:"create",label:"Create",icon:"flow"},
    {id:"messages",label:"Inbox",icon:"messages"},
    {id:"profile",label:"Profile",icon:"profile"}
  ];
  if(isFavourStudioUser) mobile.push({id:"favour-studio",label:"Your Studio",icon:"studio"});

  var unreadCount=Number(state.unreadNotificationCount||0);
  var unreadBadge=unreadCount>0?'<span class="rz-notification-count" aria-label="'+unreadCount+' unread notifications">'+(unreadCount>99?'99+':unreadCount)+'</span>':'';
  document.body.innerHTML=
    '<div class="rz-top"><div class="rz-shell rz-top-inner">'+
      '<button class="rz-btn rz-brand rz-top-brand" id="brand"><img src="/rizora-mark.webp" alt="RIZORA"><span>RIZORA</span><small>CREATOR OS</small></button><a class="rz-top-info" href="/info" aria-label="About RIZORA">INFO</a>'+
      '<div class="rz-top-search"><input id="rzGlobalSearch" class="rz-input" placeholder="Search creators, posts, hashtags" aria-label="Search RIZORA"><button id="rzGlobalSearchBtn" class="rz-btn">Search</button></div>'+
      '<div class="rz-actions"><button class="rz-btn rz-top-ai" id="rzTopAi">NOIR ®</button>'+(isFavourStudioUser?'<a class="rz-btn rz-top-studio" href="/favour-studio">Your Studio</a>':'')+'<button class="rz-notification-trigger" id="rzTopNotifications" type="button" aria-label="Notifications'+(unreadCount?' ('+unreadCount+' unread)':'')+'">'+navIcon('notifications')+unreadBadge+'</button><button class="rz-btn" id="refresh">Refresh</button><button class="rz-top-avatar" id="rzTopProfile">'+avatar(state.user)+'</button></div>'+
    '</div></div>'+
    '<main class="rz-shell rz-social-main">'+
      '<aside class="rz-sidebar rz-x-sidebar">'+
        '<div class="rz-xnav">'+side+'</div>'+
        '<button class="rz-btn primary rz-create-post" id="rzCreatePost">Create</button>'+
        '<div class="rz-x-profile-mini"><button class="rz-x-profile-button" id="rzMiniProfile">'+avatar(state.user)+'<span><strong>'+esc((state.user&&state.user.displayName)||"Creator")+'</strong><small>@'+esc((state.user&&(state.user.publicUsername||state.user.username))||"creator")+'</small></span><b>...</b></button></div>'+
        '<button class="rz-btn" id="rzDesktopSuite" style="width:100%">Creator Suite</button>'+
      '</aside>'+
      '<section class="rz-content rz-social-content" id="content"></section>'+
      '<aside class="rz-right-rail">'+
        '<div class="rz-card rz-search-card"><div class="rz-kicker">RIZORA SEARCH</div><h3>Find creators</h3><p class="rz-muted">Discover profiles, posts and hashtags.</p><button class="rz-btn primary" id="rzRailExplore">Explore RIZORA</button></div>'+
        '<div class="rz-card rz-account-card"><div class="rz-kicker">YOUR ACCOUNT</div><div class="rz-right-account">'+avatar(state.user)+'<div><strong>'+esc((state.user&&state.user.displayName)||"Creator")+'</strong><div class="rz-mini">@'+esc((state.user&&(state.user.publicUsername||state.user.username))||"creator")+'</div></div></div><div class="rz-right-stats"><span><b>'+Number(state.points||0)+'</b><small>points</small></span><span><b>'+Number((state.user&&state.user.followers)||0)+'</b><small>followers</small></span><span><b>'+Number((state.user&&state.user.posts)||0)+'</b><small>posts</small></span></div><div class="rz-actions"><button class="rz-btn" id="rzRailProfile">Profile</button><button class="rz-btn" id="rzRailSettings">Settings</button></div></div>'+
        '<div class="rz-card rz-right-growth"><div class="rz-kicker">BUILD MOMENTUM</div><h3>Grow your presence</h3><p class="rz-muted">Use missions, Boosts, AI and analytics to move your creator account.</p><div class="rz-actions"><button class="rz-btn" id="rzRailGrow">Grow</button><button class="rz-btn" id="rzRailAi">Ask AI</button></div></div>'+
        '<div class="rz-mini rz-right-footer">RIZORA · CREATOR OS</div>'+
      '</aside>'+
    '</main>'+
      '<nav class="rz-mobile-nav" aria-label="Main navigation">'+mobile.map(function(item){var badge=item.id==="notifications"&&unreadCount?'<span class="rz-notification-count" aria-label="'+unreadCount+' unread notifications">'+(unreadCount>99?'99+':unreadCount)+'</span>':'';return '<button class="'+(state.view===item.id?"active":"")+'" data-nav="'+item.id+'"><span>'+navIcon(item.icon)+badge+'</span><small>'+item.label+'</small></button>';}).join("")+'</nav><footer class="rz-site-footer">© 2026 RIZORA. All rights reserved. Owned by RoMi Noir.</footer>';

  document.querySelectorAll("[data-nav]").forEach(function(b){b.onclick=function(){var target=b.getAttribute("data-nav");if(target==="favour-studio"){location.href="/favour-studio";return;}navigateView(target);};});
  $("refresh").onclick=load;
  $("brand").onclick=function(){navigateView("home");};
  $("rzTopAi").onclick=function(){navigateView("ai");};
  var topOps=$("rzTopOps");if(topOps)topOps.onclick=function(){if(!isFavourDesignAccount())navigateView("admin");};
  $("rzTopNotifications").onclick=function(){navigateView("notifications");};
  $("rzCreatePost").onclick=function(){navigateView("create");};
  $("rzTopProfile").onclick=function(){openRizoraAccountMenu($("rzTopProfile"));};
  $("rzMiniProfile").onclick=function(){openRizoraAccountMenu($("rzMiniProfile"));};
  $("rzRailProfile").onclick=function(){navigateView("profile");};
  $("rzRailExplore").onclick=function(){navigateView("discover");};
  $("rzRailGrow").onclick=function(){navigateView("grow");};
  $("rzRailAi").onclick=function(){navigateView("ai");};
  $("rzRailSettings").onclick=function(){if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.preferences){window.RIZORA_CONTROL_CENTER.preferences();}else{toast("Profile settings are loading.");}};
  var searchInput=$("rzGlobalSearch"),searchBtn=$("rzGlobalSearchBtn");
  function runGlobalSearch(){
    var q=String(searchInput&&searchInput.value||"").trim();
    state.query=q;
    if(q){try{var recent=JSON.parse(localStorage.getItem("rizora_recent_searches")||"[]");if(!Array.isArray(recent))recent=[];recent=[q].concat(recent.filter(function(item){return String(item).toLowerCase()!==q.toLowerCase();})).slice(0,8);localStorage.setItem("rizora_recent_searches",JSON.stringify(recent));}catch(_){}}
    state.search=null;
    navigateView("discover",{skipLoad:true});
    if($("q"))$("q").value=q;
    wire();
    if(q){
      api("/api/v2/search?q="+encodeURIComponent(q)).then(function(d){state.search=d;view();wire();}).catch(function(e){toast(e.message);});
    } else {
      view();wire();
    }
  }
  if(searchBtn)searchBtn.onclick=runGlobalSearch;
  if(searchInput)searchInput.onkeydown=function(e){if(e.key==="Enter")runGlobalSearch();};
  var ds=$("rzDesktopSuite");if(ds)ds.onclick=function(){if(window.RIZORA_SUITE&&window.RIZORA_SUITE.open)window.RIZORA_SUITE.open();};
  view();
}
function card(title,body){return '<section class="rz-card"><div class="rz-kicker">'+title+'</div>'+body+'</section>';}

function creatorCommandCenter(){
  var openTasks=(state.onboarding||[]).filter(function(t){return !t.completed;});
  var next=openTasks[0];
  var firstName=String((state.user&&state.user.displayName)||state.user&&state.user.username||'Creator').split(/\s+/)[0];
  var feedCount=Number((state.feed||[]).length);
  var owner=!!(state.user&&(state.user.ownerAccount===true||state.user.role==='super_admin')),productOperator=owner;
  var ownerCard=productOperator?'<article class="rz-command-card rz-command-owner"><div class="rz-command-icon">◆</div><div class="rz-kicker">PRODUCT OPERATIONS</div><h3>Creator and platform operations</h3><p>Manage creator support, reports, verification, campaigns, growth missions and connected-service health.</p><div class="rz-command-actions"><button class="rz-btn primary" data-go="admin">Open product operations</button><a class="rz-btn" href="/favour-studio">Open design workspace</a></div></article>':'';
  return '<div class="rz-command-center">'+
    '<section class="rz-command-hero"><div><div class="rz-kicker">RIZORA MUSIC CREATOR OS '+(owner?'<span class="rz-owner-chip">PREMIUM+ · OWNER</span>':'')+'</div><h2>Good to see you, '+esc(firstName)+'.</h2><p>Make the track, shape the content, release through RIZORA, then grow the audience around your work.</p><div class="rz-command-actions"><button class="rz-btn primary" data-open-music="1">Open Music Studio</button><button class="rz-btn" data-go="ai">Ask NOIR ®</button><button class="rz-btn" data-go="create">'+(state.activation&&state.activation.activated?'Create a post':'Create your first post')+'</button></div></div><div class="rz-command-score"><b>'+Number(state.points||0)+'</b><span>creator points</span><div class="rz-command-progress"><i style="width:'+Math.min(100,Math.max(8,Number(state.points||0)%101))+'%"></i></div></div></section>'+
    (state.activation&&state.activation.activated!==true?'<section class="rz-card rz-activation-onboarding"><div class="rz-kicker">YOUR FIRST WIN</div><h3>Start with your first post</h3><p class="rz-muted">Give your creator profile a real beginning. Pick a creator lane to personalize your experience, or skip it and publish right away.</p><div class="rz-creator-lane-grid">'+[
      ["musician","Musician"],["video_creator","Skit / video creator"],["designer","Designer"],["writer_educator","Writer / educator"],["brand_business","Brand / business"],["other","Other creator"]
    ].map(function(item){return '<button type="button" class="rz-creator-lane '+(state.activation&&state.activation.creatorLane===item[0]?'active':'')+'" data-creator-lane="'+item[0]+'" aria-pressed="'+(state.activation&&state.activation.creatorLane===item[0]?'true':'false')+'">'+item[1]+'</button>';}).join('')+'</div><div class="rz-command-actions"><button type="button" class="rz-btn primary" data-go="create">Create your first post</button><span class="rz-mini">Choosing a lane is optional.</span></div></section>':'')+'<section class="rz-command-grid">'+
      '<article class="rz-command-card"><div class="rz-command-icon">↗</div><div class="rz-kicker">GROW</div><h3>Build momentum</h3><p>'+Number(state.tasks.length||0)+' growth tasks are ready. Track progress and find your next move in one place.</p><div class="rz-command-actions"><button class="rz-btn" data-go="grow">Open Grow</button></div></article>'+
      '<article class="rz-command-card"><div class="rz-command-icon">◎</div><div class="rz-kicker">COMMUNITY</div><h3>Turn your network into progress</h3><p>'+feedCount+' posts in your feed. Join missions, collaborate with creators and earn verified contribution points through Community HQ.</p><div class="rz-command-actions"><button class="rz-btn primary" data-go="communities">Open Community HQ</button><button class="rz-btn" data-go="discover">Discover</button><button class="rz-btn" data-go="messages">Inbox</button></div></article>'+
       '<article class="rz-command-card wide"><div class="rz-kicker">START HERE</div><h3>'+(next?esc(next.title):'Your Creator OS is ready')+'</h3><p>'+(next?esc(next.description||'Complete this step to build your RIZORA foundation.'): 'Publish something, shape your profile, or open Music Studio when you are ready.')+'</p><div class="rz-command-actions">'+(next?'<button class="rz-btn primary" data-onboarding-follow="'+esc(next.username)+'">Follow creator</button>':'<button class="rz-btn primary" data-go="profile">Open profile</button>')+'<button class="rz-btn" data-go="discover">Explore RIZORA</button></div></article>'+ownerCard+
     '</section>'+platformUpdatesMarkup()+featureShowcase()+'</div>';
}
function platformUpdatesMarkup(){
  var updates=(state.updates||[]).map(function(item){var media="";if(item.mediaUrl&&/^image\//i.test(item.mimeType||""))media='<img src="'+esc(normalizeMediaUrl(item.mediaUrl))+'" alt="RIZORA update" loading="lazy">';else if(item.mediaUrl&&/^video\//i.test(item.mimeType||""))media='<video src="'+esc(normalizeMediaUrl(item.mediaUrl))+'" controls playsinline preload="metadata"></video>';return '<article class="rz-card rz-platform-update">'+(media?'<div class="rz-platform-update-media">'+media+'</div>':'')+'<div class="rz-kicker">RIZORA UPDATE · '+esc(postTime(item.createdAt))+'</div><h3>'+esc(item.title)+'</h3>'+(item.message?'<p>'+esc(item.message)+'</p>':'')+'</article>';}).join("");
  return '<section class="rz-platform-updates"><div class="rz-section-title"><div><div class="rz-kicker">FROM THE RIZORA TEAM</div><h3>Updates</h3></div></div>'+(updates||'<div class="rz-empty">No updates yet. Check back here for news from the RIZORA team.</div>')+'</section>';
}
function featureShowcase(){
  var items=[
    ["✦","NOIR ®","Your creative co-pilot","Turn a prompt or voice note into ideas, visuals and video drafts.","ai","Open AI"],
    ["♫","MUSIC STUDIO","Make the sound yours","Create beats, record vocals, shape a mix and prepare a release.","beats","Open Studio","studio"],
    ["◎","CREATOR SOCIAL","Find your people","Post, follow, message and build a public creator profile.","discover","Explore creators"],
    ["↗","GROW","Move your work forward","See growth tools, analytics and opportunities in one workspace.","grow","Open Grow"],
    ["▣","MESSAGES","Stay in the conversation","Share media and keep creator collaborations moving.","messages","Open messages"]
  ];
  return '<section class="rz-feature-showcase" aria-labelledby="rzFeatureShowcaseTitle"><div class="rz-feature-showcase-head"><div><div class="rz-kicker">RIZORA IN ONE PLACE</div><h3 id="rzFeatureShowcaseTitle">Explore what you can make here.</h3><p>Swipe sideways through the rooms, then scroll down the page for your next move.</p></div><div class="rz-feature-showcase-controls"><button type="button" data-feature-slide="previous" aria-label="Previous feature">←</button><button type="button" data-feature-slide="next" aria-label="Next feature">→</button></div></div><div class="rz-feature-showcase-rail" tabindex="0" aria-label="RIZORA feature slides">'+items.map(function(item){var open=item[6]?'<button type="button" class="rz-btn primary" data-open-music="1" data-studio-feature="'+item[6]+'">'+item[5]+' →</button>':'<button type="button" class="rz-btn primary" data-go="'+item[4]+'">'+item[5]+' →</button>';return '<article class="rz-feature-showcase-slide"><span class="rz-feature-showcase-icon" aria-hidden="true">'+item[0]+'</span><div class="rz-kicker">'+item[1]+'</div><h4>'+item[2]+'</h4><p>'+item[3]+'</p><div>'+open+'</div></article>';}).join('')+'</div></section>';
}
function creatorStudioView(){
  if(window.RIZORA_STUDIO_PAGE&&typeof window.RIZORA_STUDIO_PAGE.html==="function")return window.RIZORA_STUDIO_PAGE.html();
  return '<div class="rz-creator-studio">'+
    '<section class="rz-studio-hero"><div><div class="rz-kicker">RIZORA CREATOR STUDIO</div><h2>Make something real.</h2><p>Start with a thought, shape the sound, then turn it into work you can share.</p><div class="rz-studio-hero-actions"><button class="rz-btn primary" data-open-music="1">Open Music Studio</button><button class="rz-btn" data-go="ai">Talk to NOIR ®</button></div></div><div class="rz-studio-orb" aria-hidden="true"><img src="/rizora-mark.webp" alt=""></div></section>'+
    '<section class="rz-studio-tools" aria-label="Creator tools">'+
      '<article class="rz-studio-tool rz-studio-tool-music"><div class="rz-studio-tool-mark">♫</div><div class="rz-kicker">MUSIC & AUDIO</div><h3>Make the sound yours</h3><p>Direct a track, sketch a beat, create a voiceover, polish a vocal and prepare your release.</p><button class="rz-btn primary" data-open-music="1">Enter Music Studio <span aria-hidden="true">→</span></button><small>Generation and export status are shown in the studio.</small></article>'+
      '<article class="rz-studio-tool"><div class="rz-studio-tool-mark">✳</div><div class="rz-kicker">IDEAS & CONTENT</div><h3>Get from blank page to first draft</h3><p>Bring your idea to NOIR ® for hooks, concepts, captions, scripts or a plan for what to make next.</p><button class="rz-btn" data-go="ai">Open AI workspace <span aria-hidden="true">→</span></button></article>'+
      '<article class="rz-studio-tool"><div class="rz-studio-tool-mark">◉</div><div class="rz-kicker">VOICE & PERFORMANCE</div><h3>Speak it, then shape it</h3><p>Use voice input with NOIR ®, hear responses aloud, or create a downloadable voiceover in Music Studio.</p><button class="rz-btn" data-go="ai">Start with your voice <span aria-hidden="true">→</span></button></article>'+
    '</section>'+
    '<section class="rz-studio-idea"><div><div class="rz-kicker">YOUR IDEA, WITH NOIR ®</div><h3>What are you trying to make?</h3><p>Share the rough version. RIZORA will help you find a clear next step.</p><label class="rz-studio-sr" for="rzStudioIdeaInput">Describe your idea</label><textarea id="rzStudioIdeaInput" class="rz-textarea" maxlength="1200" placeholder="A song, a video, a brand idea, a message you want to get right…"></textarea><div class="rz-studio-idea-actions"><select id="rzStudioIdeaType" class="rz-input" aria-label="Choose what RIZORA should help with"><option value="creative direction">Creative direction</option><option value="song concept and lyrics direction">Song concept</option><option value="short-form video script">Short video script</option><option value="social caption">Social caption</option><option value="creator growth plan">Growth plan</option></select><button id="rzStudioIdeaSubmit" class="rz-btn primary" type="button">Shape this idea</button></div><div id="rzStudioIdeaStatus" class="rz-mini" role="status" aria-live="polite"></div></div><div class="rz-studio-idea-result"><div class="rz-kicker">YOUR DRAFT</div><div id="rzStudioIdeaResult" class="rz-studio-result-empty">Your response will appear here. You can edit and make it your own.</div></div></section>'+
    '<section class="rz-studio-next"><div><div class="rz-kicker">KEEP MOVING</div><h3>Make it, share it, grow it.</h3><p>Publish your work, find your people, and keep track of your momentum.</p></div><div class="rz-studio-next-actions"><button class="rz-btn" data-go="create">Create a post</button><button class="rz-btn" data-go="discover">Explore creators</button><button class="rz-btn" data-go="grow">Open Grow</button></div></section>'+
  '</div>';
}
function liveView(){
  var invites=(state.liveInvites||[]).map(function(invite){
    return '<article class="rz-card rz-live-invite"><div><strong>'+esc(invite.hostDisplayName||invite.hostUsername||"A creator")+' invited you</strong><p class="rz-muted">'+esc(invite.title||"RIZORA Live Space")+'</p></div><div class="rz-actions"><button type="button" class="rz-btn primary" data-live-invite-action="accept" data-invite-id="'+esc(invite.id)+'" data-invite-title="'+esc(invite.title||"RIZORA Live Space")+'">Accept</button><button type="button" class="rz-btn" data-live-invite-action="decline" data-invite-id="'+esc(invite.id)+'">Decline</button></div></article>';
  }).join("");
  var rows=(state.live||[]).map(function(live){
    var title=String(live.title||"RIZORA Live");
    var thumb=live.thumbnail?'<img class="rz-live-thumb" src="'+esc(normalizeMediaUrl(live.thumbnail))+'" alt="" loading="lazy">':'<div class="rz-live-thumb rz-live-thumb-empty"><span>LIVE SPACE</span><small>CREATOR CONTROLLED</small></div>';
    var actions=live.isHost
      ? '<button type="button" class="rz-btn primary" data-live-open="'+esc(live.id)+'" data-live-title="'+esc(title)+'">Open room controls</button><form class="rz-live-invite-form" data-live-invite-form data-live-id="'+esc(live.id)+'"><label>Invite a creator<input name="username" maxlength="30" autocomplete="off" placeholder="@username" required></label><button type="submit" class="rz-btn">Invite to room</button></form><button type="button" class="rz-btn" data-live-end="'+esc(live.id)+'">End room</button>'
      : '<button type="button" class="rz-btn primary" data-live-join="'+esc(live.id)+'" data-live-title="'+esc(title)+'">Enter room</button>';
    return '<article class="rz-card rz-live-card">'+thumb+'<div class="rz-live-card-copy"><div class="rz-live-card-top"><span class="rz-badge ok"><i aria-hidden="true"></i> LIVE NOW</span><span class="rz-mini">'+Number(live.viewers||0)+' watching</span></div><h3>'+esc(title)+'</h3><p class="rz-muted">@'+esc(live.username||"creator")+' · '+esc(live.category||"general")+'</p>'+(live.description?'<p class="rz-live-description">'+esc(live.description)+'</p>':'')+(live.tags&&live.tags.length?'<div class="rz-live-tags">'+live.tags.map(function(tag){return '<span>'+esc(tag)+'</span>';}).join('')+'</div>':'')+'<div class="rz-live-card-actions">'+actions+'</div></div></article>';
  }).join("");
  var empty=state.liveError
    ? '<div class="rz-empty"><strong>Live Spaces are taking a moment.</strong><p>'+esc(state.liveError)+'</p><button type="button" class="rz-btn" id="rzLiveRetry">Try again</button></div>'
    : '<div class="rz-empty"><strong>No one is live right now.</strong><p>Create a room, set its name and purpose, then control the session yourself.</p></div>';
  var start='<form class="rz-card rz-live-start-form" id="rzLiveStartForm"><div class="rz-live-builder-head"><span class="rz-kicker">YOUR ROOM · YOUR RULES</span><strong>Build your Live Space</strong><p class="rz-muted">This is your room. Set its purpose, invite your people, control your camera and mic, share your screen, and close it whenever you choose.</p></div><div class="rz-live-builder-grid"><label for="rzLiveTitle">Room name<input id="rzLiveTitle" name="title" maxlength="100" value="RIZORA Live" required></label><label for="rzLiveCategory">Room type<select id="rzLiveCategory" name="category"><option value="music">Music & listening</option><option value="creative">Creative session</option><option value="community">Community hangout</option><option value="learning">Learning & feedback</option><option value="general" selected>Open conversation</option></select></label><label class="rz-live-description-field" for="rzLiveDescription">Room description<textarea id="rzLiveDescription" name="description" maxlength="400" rows="2" placeholder="What are you hosting? What should people bring to the conversation?"></textarea></label><label class="rz-live-tags-field" for="rzLiveTags">Topics · separate with commas<input id="rzLiveTags" name="tags" maxlength="240" placeholder="Afrobeats, feedback, studio"></label></div><div class="rz-live-builder-footer"><button type="submit" class="rz-btn primary" id="rzLiveStart">Create room & go live <span aria-hidden="true">↗</span></button><span class="rz-mini">Camera, mic, screen-share, reactions, room chat and invites open in your control room.</span></div></form>';
  return card("LIVE","<div class='rz-section-title'><div><h2>Live Spaces</h2><p class='rz-muted'>Rooms you host or join stay connected to their own controls.</p></div><button type='button' class='rz-btn' id='rzLiveRefreshTop'>Refresh</button></div>"+(invites?"<section class='rz-live-invitations'><h3>Room invitations</h3>"+invites+"</section>":"")+start+"<div class='rz-live-list'>"+(rows||empty)+"</div>");
}
function aiInline(value){return esc(value).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/`([^`]+)`/g,"<code>$1</code>");}
function aiFormattedText(value){
  var lines=String(value||"").replace(/\r/g,"").split("\n"),html="",inList=false;
  lines.forEach(function(line){
    var item=line.match(/^\s*[-*]\s+(.+)$/);
    if(item){if(!inList){html+="<ul>";inList=true;}html+="<li>"+aiInline(item[1])+"</li>";return;}
    if(inList){html+="</ul>";inList=false;}
    if(!line.trim()){html+="<br>";return;}
    html+="<p>"+aiInline(line)+"</p>";
  });
  if(inList)html+="</ul>";
  return html;
}
function aiMessageMarkup(message,index){
  var role=message.role==="you"?"user":(message.role==="error"?"error":"assistant"),label=role==="user"?"You":(role==="error"?"Connection":"NOIR ®"),mark=role==="user"?"You":(role==="error"?"!":'<img src="/rizora-mark.webp" alt="">'),listen=message.role==="ai"?'<button type="button" class="rz-ai-listen" data-ai-speak="'+index+'">Listen</button><button type="button" class="rz-ai-listen rz-ai-report" data-ai-report="'+index+'">Report response</button>':"",audio=message.audioUrl?'<div class="rz-ai-voice-note"><audio controls preload="metadata" src="'+esc(message.audioUrl)+'"></audio><small>'+esc(message.audioName||"Voice note")+'</small></div>':"",video=message.videoUrl?'<div class="rz-ai-video-note"><video controls preload="metadata" playsinline src="'+esc(message.videoUrl)+'"></video><small>'+esc(message.videoName||"Video attachment")+'</small></div>':"",preview=String(message.imagePreviewDataUrl||""),image=/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(preview)?'<figure class="rz-ai-image-attachment"><img src="'+esc(preview)+'" alt="Image sent to NOIR" loading="lazy"><figcaption>'+esc(message.imageName||"Attached image")+'</figcaption></figure>':"";
  return '<article class="rz-ai-message rz-ai-message-'+role+'"><div class="rz-ai-mark" aria-hidden="true">'+mark+'</div><div class="rz-ai-message-content"><div class="rz-ai-message-head"><strong>'+label+'</strong>'+listen+'</div><div class="rz-ai-message-text">'+aiFormattedText(message.text)+image+audio+video+'</div></div></article>';
}
function noirRecentKey(){return state.user&&state.user.id?"rizora_noir_recent_"+String(state.user.id):"";}
function noirRecentChats(){try{var key=noirRecentKey(),rows=key?JSON.parse(localStorage.getItem(key)||"[]"):[];return Array.isArray(rows)?rows:[];}catch(_){return[];}}
function saveNoirRecent(){if(!state.user||!state.aiMessages.some(function(message){return message.role==="you"||message.role==="ai";}))return;var key=noirRecentKey();if(!key)return;var rows=noirRecentChats(),id=state.aiCurrentId||(state.aiCurrentId="noir_"+Date.now().toString(36)),first=state.aiMessages.find(function(message){return message.role==="you";});rows=rows.filter(function(row){return row.id!==id;});rows.unshift({id:id,title:String(first&&first.text||"New chat").replace(/\s+/g," ").slice(0,64),messages:state.aiMessages.slice(-40).map(function(message){var copy=Object.assign({},message);if(!/^\/api\/v2\/media\//.test(String(copy.audioUrl||"")))delete copy.audioUrl;if(!/^\/api\/v2\/media\//.test(String(copy.videoUrl||"")))delete copy.videoUrl;delete copy.imagePreviewDataUrl;return copy;}),updatedAt:Date.now()});try{localStorage.setItem(key,JSON.stringify(rows.slice(0,12)));}catch(_){}}
function aiWorkspaceView(){
  var preparedPrompt=String(state.aiPrefill||"");state.aiPrefill="";
  var empty=state.aiMessages.length?"":'<div class="rz-ai-empty"><div class="rz-ai-orb" aria-hidden="true"><img src="/rizora-mark.webp" alt=""></div><div class="rz-kicker">NOIR ®</div><h3>What would you like to make?</h3><p>Ask for a clear answer, a creator idea, a caption or a music direction. RIZORA will say when a tool needs to create a file.</p><div class="rz-ai-suggestions"><button type="button" data-ai-starter="Help me shape a clear idea for my next post.">Shape a post idea <span>↗</span></button><button type="button" data-ai-starter="Give me three original hooks for an Amapiano track about a late night drive.">Write music hooks <span>↗</span></button><button type="button" data-ai-starter="Help me plan one small step to grow my creator profile this week.">Plan a growth step <span>↗</span></button></div></div>',recents=noirRecentChats();
  var recentMarkup=recents.length?'<nav class="rz-ai-recents" aria-label="Recent NOIR chats"><strong>Recent chats</strong>'+recents.slice(0,6).map(function(chat){return '<button type="button" data-ai-recent="'+esc(chat.id)+'">'+esc(chat.title||"New chat")+'</button>';}).join("")+'</nav>':'<p class="rz-ai-recents-empty">Your recent chats will appear here.</p>';
  return '<section class="rz-ai-workspace"><header class="rz-ai-header"><div class="rz-ai-header-brand"><img src="/rizora-mark.webp" alt="" class="rz-ai-logo"><div><div class="rz-kicker">YOUR CREATOR COPILOT</div><h2>NOIR ®</h2><p>Direct answers, creator ideas and thoughtful next steps.</p></div></div><button type="button" class="rz-btn" id="rzAiNewChat">New chat</button></header>'+recentMarkup+'<div class="rz-ai-thread" id="rzAiThread" aria-live="polite" aria-relevant="additions text">'+empty+state.aiMessages.map(aiMessageMarkup).join("")+(state.aiBusy?'<div class="rz-ai-typing"><span></span><span></span><span></span> RIZORA is thinking</div>':"")+'</div><div id="rzAiMediaMount" class="rz-ai-media-mount"></div><div id="rzNoirAudioTools" class="rz-ai-audio-tools"></div><form id="aiForm" class="rz-ai-composer"><label class="rz-sr-only" for="aiInput">Message NOIR ®</label><textarea id="aiInput" rows="1" maxlength="4000" placeholder="Message NOIR ®…" autocomplete="off">'+esc(preparedPrompt)+'</textarea><div class="rz-ai-composer-footer"><span>Enter to send · Shift + Enter for a new line</span><div><button type="button" class="rz-btn" id="rzAiVisualOpen">Visual tools</button><button class="rz-btn primary" type="submit" id="rzAiSend">Send <span aria-hidden="true">↑</span></button></div></div></form><p class="rz-ai-footnote">AI can make mistakes. For music, tracks and visuals, use the dedicated RIZORA Studio tools.</p></section>';
}
function wireNoirAttachments(form,input){
  if(!form||!input||form.querySelector(".rz-ai-attach-wrap"))return;
  var wrap=document.createElement("div");wrap.className="rz-ai-attach-wrap";
  wrap.innerHTML='<button type="button" class="rz-btn rz-ai-attach" id="rzAiAttach" aria-label="Attach file from device" title="Attach file from device" aria-expanded="false">+</button><div class="rz-ai-attach-menu" id="rzAiAttachMenu" hidden><div class="rz-ai-attach-heading">ATTACH FILE FROM DEVICE</div><button type="button" data-ai-attach="document">Text document</button><button type="button" data-ai-attach="audio">Voice note or audio file</button><button type="button" data-ai-attach="image">Image</button><button type="button" data-ai-attach="video">Video</button></div>';
  var documentInput=document.createElement("input");documentInput.type="file";documentInput.accept=".txt,.md,.csv,.json,.log,.html,.css,.js,text/plain,text/markdown,text/csv,application/json";documentInput.hidden=true;documentInput.setAttribute("aria-label","Choose a text document");
  var audioInput=document.createElement("input");audioInput.type="file";audioInput.accept="audio/*";audioInput.hidden=true;audioInput.setAttribute("aria-label","Choose an audio file to transcribe");
  var imageInput=document.createElement("input");imageInput.type="file";imageInput.accept="image/jpeg,image/png,image/webp";imageInput.hidden=true;imageInput.setAttribute("aria-label","Choose an image for NOIR analysis");
  var videoInput=document.createElement("input");videoInput.type="file";videoInput.accept="video/mp4,video/webm,video/quicktime";videoInput.hidden=true;videoInput.setAttribute("aria-label","Choose a video from your device");
  wrap.appendChild(documentInput);wrap.appendChild(audioInput);wrap.appendChild(imageInput);wrap.appendChild(videoInput);form.insertBefore(wrap,input);
  var status=document.createElement("div");status.className="rz-ai-attachment-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");form.insertBefore(status,form.querySelector(".rz-ai-composer-footer"));
  var trigger=wrap.querySelector("#rzAiAttach"),menu=wrap.querySelector("#rzAiAttachMenu");
  trigger.onclick=function(){menu.hidden=!menu.hidden;trigger.setAttribute("aria-expanded",menu.hidden?"false":"true");};
  wrap.querySelector('[data-ai-attach="document"]').onclick=function(){menu.hidden=true;trigger.setAttribute("aria-expanded","false");documentInput.click();};
  wrap.querySelector('[data-ai-attach="audio"]').onclick=function(){menu.hidden=true;trigger.setAttribute("aria-expanded","false");audioInput.click();};
  wrap.querySelector('[data-ai-attach="image"]').onclick=function(){menu.hidden=true;trigger.setAttribute("aria-expanded","false");imageInput.click();};
  wrap.querySelector('[data-ai-attach="video"]').onclick=function(){menu.hidden=true;trigger.setAttribute("aria-expanded","false");videoInput.click();};
  function setDocumentStatus(){
    status.textContent="";
    if(state.aiAttachmentContent){
      var doc=document.createElement("span");doc.textContent="Text attached: "+state.aiAttachmentName+". ";
      status.appendChild(doc);
      var removeDoc=document.createElement("button");removeDoc.type="button";removeDoc.className="rz-ai-attachment-remove";removeDoc.textContent="Remove text";
      removeDoc.onclick=function(){state.aiAttachmentName="";state.aiAttachmentContent="";setDocumentStatus();};
      status.appendChild(removeDoc);
    }
    if(state.aiVideoAttachmentName){var video=document.createElement("span");video.textContent="Video attached: "+state.aiVideoAttachmentName+". ";status.appendChild(video);var removeVideo=document.createElement("button");removeVideo.type="button";removeVideo.className="rz-ai-attachment-remove";removeVideo.textContent="Remove video";removeVideo.onclick=function(){state.aiVideoAttachmentName="";state.aiVideoAttachmentUrl="";state.aiVideoAttachmentId="";setDocumentStatus();};status.appendChild(removeVideo);}
    if(state.aiImageData){
      var image=document.createElement("img");image.className="rz-ai-attachment-preview";image.src=state.aiImagePreviewUrl;image.alt="Selected image preview for NOIR";
      status.appendChild(image);
      var imageLabel=document.createElement("span");imageLabel.textContent=state.aiImageName||"Image ready";
      status.appendChild(imageLabel);
      var removeImage=document.createElement("button");removeImage.type="button";removeImage.className="rz-ai-attachment-remove";removeImage.textContent="Remove image";
      removeImage.onclick=function(){state.aiImageData="";state.aiImageMime="";state.aiImageName="";state.aiImagePreviewUrl="";setDocumentStatus();};
      status.appendChild(removeImage);
    }
    if(!state.aiAttachmentContent&&!state.aiImageData&&!state.aiVideoAttachmentName)status.textContent="";
  }
  documentInput.onchange=async function(){
    var file=documentInput.files&&documentInput.files[0];documentInput.value="";if(!file)return;
    if(file.size>1024*1024){status.textContent="Choose a text document smaller than 1 MB.";return;}
    try{var content=await file.text();if(!content.trim())throw new Error("That document is empty.");state.aiAttachmentName=file.name;state.aiAttachmentContent=content.slice(0,2600);setDocumentStatus();}
    catch(error){status.textContent=error.message||"This text document could not be read.";}
  };
  videoInput.onchange=async function(){
    var file=videoInput.files&&videoInput.files[0];videoInput.value="";if(!file)return;
    if(!/^video\/(mp4|webm|quicktime)$/i.test(file.type)){status.textContent="Choose an MP4, WebM or MOV video.";return;}
    if(file.size>25*1024*1024){status.textContent="Choose a video smaller than 25 MB.";return;}
    if(!window.RIZORA_UPLOAD_FILE){status.textContent="Secure media upload is loading. Try again.";return;}
    status.textContent="Uploading your video securely…";
    try{var media=await window.RIZORA_UPLOAD_FILE(file,status,{purpose:"private"});if(!media||!media.id||!media.url)throw new Error("The video upload was not confirmed.");state.aiVideoAttachmentName=file.name||"Video attachment";state.aiVideoAttachmentUrl=String(media.url);state.aiVideoAttachmentId=String(media.id);setDocumentStatus();}
    catch(error){status.textContent=error.message||"The video could not be uploaded.";}
  };
  imageInput.onchange=async function(){
    var file=imageInput.files&&imageInput.files[0];imageInput.value="";if(!file)return;
    if(file.size>10*1024*1024){status.textContent="Choose an image smaller than 10 MB.";return;}
    if(!/^image\/(jpeg|png|webp)$/i.test(file.type)){status.textContent="Use a JPEG, PNG or WebP image.";return;}
    status.textContent="Preparing a private, compressed image for NOIR…";
    var objectUrl="";
    try{
      objectUrl=URL.createObjectURL(file);
      var dataUrl=await new Promise(function(resolve,reject){
        var image=new Image();
        image.onload=function(){
          try{
            function render(maxSide,quality){
              var scale=Math.min(1,maxSide/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
              var canvas=document.createElement("canvas");
              canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));
              canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
              var context=canvas.getContext("2d");if(!context)throw new Error("Image processing is unavailable in this browser.");
              context.fillStyle="#ffffff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
              return canvas.toDataURL("image/jpeg",quality);
            }
            var result=render(1100,.72);
            if(result.length>650000)result=render(900,.62);
            if(result.length>650000)result=render(720,.52);
            if(result.length>650000)throw new Error("This image is too detailed to send safely. Choose a smaller image.");
            resolve(result);
          }catch(error){reject(error);}
        };
        image.onerror=function(){reject(new Error("The selected image could not be decoded."));};
        image.src=objectUrl;
      });
      state.aiImageData=dataUrl.slice(dataUrl.indexOf(",")+1);
      state.aiImagePreviewUrl=dataUrl;state.aiImageMime="image/jpeg";state.aiImageName=file.name||"image.jpg";
      setDocumentStatus();
    }catch(error){status.textContent=error.message||"This image could not be prepared for analysis.";}
    finally{if(objectUrl)URL.revokeObjectURL(objectUrl);}
  };
  audioInput.onchange=async function(){
    var file=audioInput.files&&audioInput.files[0];audioInput.value="";if(!file)return;
    if(file.size>5.5*1024*1024){status.textContent="Choose a voice note under 5.5 MB.";return;}
    var mimeType=String(file.type||"audio/webm").toLowerCase().split(";")[0];
    if(mimeType==="audio/x-wav")mimeType="audio/wav";
    if(mimeType==="audio/mp3")mimeType="audio/mpeg";
    if(mimeType==="audio/x-m4a"||mimeType==="audio/m4a")mimeType="audio/mp4";
    if(["audio/webm","audio/ogg","audio/wav","audio/mp4","audio/mpeg"].indexOf(mimeType)<0){
      status.textContent="Choose a WebM, OGG, WAV, MP4 or MP3 voice note.";return;
    }
    if(typeof window.RIZORA_UPLOAD_FILE!=="function"){
      status.textContent="Secure voice-note upload is still loading. Try again.";return;
    }
    var uploadFile=file;
    if(typeof File==="function"&&String(file.type||"").toLowerCase()!==mimeType){
      uploadFile=new File([file],file.name||"rizora-voice-note",{type:mimeType,lastModified:file.lastModified||Date.now()});
    }
    status.textContent="Uploading your original voice note privately…";
    try{
      var media=await window.RIZORA_UPLOAD_FILE(uploadFile,status,{purpose:"private"});
      if(!media||!media.id||!media.url)throw new Error("RIZORA could not confirm the private voice-note upload.");
      state.aiVoiceNoteName=file.name||"Voice note";
      state.aiVoiceNoteUrl=String(media.url);
      state.aiVoiceNoteId=String(media.id);
      state.aiVoiceTranscript="";
      input.value="Please listen to my attached voice note and respond to what I said.";
      input.focus();
      status.textContent="Voice note attached. NOIR is listening to the original recording and will respond to the spoken request.";
      if(typeof form.requestSubmit==="function")form.requestSubmit();
    }catch(error){
      status.textContent=error.message||"The voice note could not be attached.";
    }
  };
}
function creatorWorkflowMarkup(){
  var groups=[
    ["FORMAT TOOLS",[["▤","Series & Episodes","series"]]],
    ["BUSINESS TOOLS",[["▣","Ads Manager","ads"],["♡","Free Membership","membership"],["↗","Gift Access","gift"]]],
    ["AUDIENCE TOOLS",[["◉","Events & Live","events"]]],
    ["CREATOR LAB",[["⌘","Custom Feeds","feeds"]]]
  ];
  return '<details class="rz-card rz-profile-workflow"><summary><span>Creator workflow</span><span class="rz-profile-workflow-toggle" aria-hidden="true">+</span></summary><div class="rz-workflow-groups">'+groups.map(function(group){return '<section class="rz-workflow-group"><h3>'+group[0]+'</h3><div class="rz-workflow-tools">'+group[1].map(function(tool){return '<button type="button" class="rz-workflow-tool" data-profile-workflow="'+tool[2]+'"><span class="rz-workflow-tool-icon" aria-hidden="true">'+tool[0]+'</span><span>'+tool[1]+'</span><span class="rz-workflow-tool-arrow" aria-hidden="true">→</span></button>';}).join("")+'</div></section>';}).join("")+'</div></details>';
}
function profileLinkMarkup(items){return (Array.isArray(items)?items:[]).map(function(item){var value=String(typeof item==="string"?item:(item&&(item.url||item.href)||"")).trim(),label=String(typeof item==="string"?"":(item&&(item.label||item.title)||"")).trim(),href="",host="";try{var parsed=new URL(value,location.origin);if(parsed.protocol==="https:"||parsed.protocol==="http:"){href=parsed.href;host=parsed.hostname;}}catch(_){}if(!href)return "";return '<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(label||host.replace(/^www\./,""))+' <span aria-hidden="true">↗</span></a>';}).filter(Boolean).join("");}
function profileView(){
 var u=state.user||{},p=state.profile||{},posts=Array.isArray(state.profilePosts)?state.profilePosts:[],tab=state.profileTab||"posts",followers=Number(u.followers||0),following=Number(u.following||0),totalPosts=Number(u.posts||0),likes=Number(u.likes||0),showPremium=true;
 if(["posts","saved","notifications","liked"].indexOf(tab)<0)tab="posts";
 try{showPremium=sessionStorage.getItem("rz_premium_suggestion_dismissed")!=="1";}catch(_){showPremium=true;}
 var selected=posts,panel="";
 if(tab==="notifications")panel=(state.notifications||[]).map(function(n){return "<article class='rz-card rz-notification-item'><strong>"+esc(n.title||"RIZORA notification")+"</strong><p>"+esc(n.message||"")+"</p></article>";}).join("")||"<div class='rz-empty'>You are all caught up.</div>";
  else panel=selected.length?selected.map(post).join(""):'<div class="rz-empty">'+(tab==="saved"?"No saved posts yet.":tab==="liked"?"No liked posts yet.":"No posts yet. Share something with your community.")+'</div>';
  var linkLines=(u.links||[]).map(function(item){var label=String(item.label||"").trim(),url=String(item.url||"").trim();return label?label+" | "+url:url;}).join("\n");
 return '<section class="rz-card rz-profile-card"><div class="rz-profile-cover"><img class="rz-profile-cover-image" src="'+esc(p.bannerUrl||"/assets/rizora-creator-banner.svg")+'" alt="Creator banner"></div><div class="rz-profile-inner"><div class="rz-profile-top"><div class="rz-avatar-wrap">'+avatar(u).replace('class="rz-avatar"','class="rz-avatar rz-profile-avatar"')+'</div><div class="rz-profile-actions"><button id="verify" class="rz-btn">'+(u.verified?"Verified":"Get verified")+'</button><button id="editProfile" class="rz-btn">Edit profile</button><button id="profileSettings" class="rz-btn">Settings</button><button id="rzProfileMore" class="rz-btn" type="button" aria-label="More account options" aria-haspopup="menu" aria-expanded="false">More</button></div></div><div class="rz-profile-name"><h2>'+esc(u.displayName||u.username||"Creator")+'</h2></div><div class="rz-mini rz-profile-handle">@'+esc(u.publicUsername||u.username||"")+verified(u)+'</div><p class="rz-profile-bio">'+esc(p.bio||"Creator on RIZORA. Build. Post. Grow.")+'</p><div class="rz-profile-stats"><span><strong>'+totalPosts+'</strong> posts</span><span><strong>'+followers+'</strong> followers</span><span><strong>'+following+'</strong> following</span><span><strong>'+likes+'</strong> likes</span></div><nav class="rz-profile-tabs" aria-label="Profile sections"><button type="button" data-profile-tab="posts" class="'+(tab==="posts"?"active":"")+'" aria-pressed="'+(tab==="posts")+'">Posts</button> <button type="button" data-profile-tab="saved" class="'+(tab==="saved"?"active":"")+'" aria-pressed="'+(tab==="saved")+'">Saved</button><button type="button" data-profile-tab="notifications" class="'+(tab==="notifications"?"active":"")+'" aria-pressed="'+(tab==="notifications")+'">Notifications</button><button type="button" data-profile-tab="liked" class="'+(tab==="liked"?"active":"")+'" aria-pressed="'+(tab==="liked")+'">Liked</button> </nav><section class="rz-profile-panel" aria-live="polite">'+panel+'</section></div></section>'+creatorWorkflowMarkup()+(showPremium?'<section class="rz-card rz-premium-hint" id="rzPremiumVerificationHint"><div class="rz-section-title"><div><div class="rz-kicker">CREATOR UPGRADE</div><h3>Strengthen your creator setup</h3></div><button id="rzDismissPremiumSuggestion" class="rz-btn" type="button" aria-label="Hide Premium suggestion">Hide</button></div><p class="rz-muted">Premium adds advanced creator tools and deeper insights. Verification is reviewed separately and Premium does not guarantee verification.</p><button id="rzOpenPremiumFromProfile" class="rz-btn primary">Explore Premium</button></section>':'')+'<section class="rz-card rz-profile-editor" id="rzProfileEditor" style="display:none"><div class="rz-section-title"><div><div class="rz-kicker">EDIT PROFILE</div><h3>Creator identity</h3></div><button id="closeProfileEditor" class="rz-btn" type="button">Close</button></div><form id="profileForm"><input id="pfAvatar" type="hidden" value="'+esc(p.avatarUrl||u.avatarUrl||"")+'"><input id="pfBanner" type="hidden" value="'+esc(p.bannerUrl||"")+'"><div class="rz-profile-edit-media"><div class="rz-profile-photo-edit"><img id="pfAvatarPreview" src="'+esc(p.avatarUrl||u.avatarUrl||"/assets/rizora-default-avatar.svg")+'" alt="Current profile photo"><div><strong>Profile photo</strong><span class="rz-mini">Choose a new photo to replace it.</span><label class="rz-profile-upload-button">Change photo<input id="pfAvatarFile" class="rz-media-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label><button id="pfAvatarReset" class="rz-btn" type="button">Remove photo</button><div id="pfAvatarStatus" class="rz-media-status" role="status" aria-live="polite"></div></div></div><div class="rz-profile-banner-edit"><div class="rz-profile-banner-preview"><img id="pfBannerPreview" src="'+esc(p.bannerUrl||"/assets/rizora-creator-banner.svg")+'" alt="Profile banner preview"></div><div class="rz-profile-banner-tools"><div><strong>Profile banner</strong><span class="rz-mini">A creator cover for your profile.</span></div><label class="rz-profile-upload-button">Change banner<input id="pfBannerFile" class="rz-media-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label><button id="pfBannerReset" class="rz-btn" type="button">Remove banner</button><div id="pfBannerStatus" class="rz-media-status" role="status" aria-live="polite"></div></div></div></div><textarea id="pfBio" class="rz-textarea" maxlength="600" placeholder="Bio">'+esc(p.bio||"")+'</textarea><input id="pfCategory" class="rz-input" maxlength="80" placeholder="Category" value="'+esc(p.category||"")+'"><input id="pfLocation" class="rz-input" maxlength="80" placeholder="Location" value="'+esc(p.location||"")+'"><label class="rz-field">Links <span class="rz-mini">One link per line. Use “Label | https://example.com”.</span><textarea id="pfLinks" class="rz-textarea" maxlength="5200" placeholder="LinkedIn | https://...&#10;INFO | https://rizora.com.ng/info">'+esc(linkLines)+'</textarea></label><button class="rz-btn primary" type="submit">Save profile</button></form></section>';
}
function peopleTagComposerMarkup(){
  return "<details id='postTagPeople' class='rz-compose-options'><summary>Tag People</summary><div class='rz-compose-option'><p class='rz-mini'>Choose a person, then tap the photo or video to place their tag. Drag a tag to move it; tap a label to remove it.</p><label class='rz-label' for='postTagSearch'>Find a creator</label><input id='postTagSearch' class='rz-input' type='search' autocomplete='off' placeholder='Search by name or @username'><div id='postTagStatus' class='rz-mini' role='status' aria-live='polite'></div><div id='postTagResults' class='rz-tag-search-results'></div><div id='postTagQueue' class='rz-tag-queue' aria-live='polite'></div></div></details>";
}
function postComposerView(){
  var trialPosts=Array.isArray(state.trialPosts)?state.trialPosts:[];
  var trialCards=trialPosts.map(function(item){
    var expired=item.trialStatus==="expired";
    return '<article class="rz-trial-post-row"><div class="rz-trial-post-copy"><strong>'+esc(textPreview(item.text||"Trial Post"))+'</strong><span class="rz-mini">'+(expired?"Test window ended — ready to publish when you choose.":"Testing with people who do not follow you.")+'</span><span class="rz-mini">Started '+esc(postTime(item.createdAt))+'</span></div><button type="button" class="rz-btn" data-publish-trial="'+esc(item.id)+'">Publish to profile</button></article>';
  }).join("");
  var trialManager='<section class="rz-trial-manager"><div class="rz-trial-manager-heading"><div><div class="rz-kicker">YOUR TEST POSTS</div><h3>Trial Posts</h3></div><span class="rz-badge">'+trialPosts.length+' active or saved</span></div><p class="rz-mini">Only creators who do not follow you can see a Trial Post. It stays off your profile until you publish it.</p><div class="rz-trial-post-list">'+(trialCards||'<div class="rz-empty">Your Trial Posts will appear here while you test ideas with new audiences.</div>')+'</div></section>';
  return card("CREATE","<h2>Create a post</h2><p class='rz-muted'>Create is for composing and publishing. All published posts and community browsing live in Discover.</p>"+(state.activation&&state.activation.activated!==true?"<p class='rz-mini rz-first-post-guidance'>Your first post is your first win on RIZORA. Share something you make, a thought, or a work in progress.</p>":"")+trialManager+"<div id='rzDraftResume' class='rz-draft-resume' aria-live='polite'></div><button id='openDiscoverFeed' class='rz-text-action' type='button'>Browse posts in Discover →</button><form id='postForm' class='rz-compose' style='margin-top:14px'><textarea id='postText' class='rz-textarea' placeholder='Write a caption. Use #hashtags and @mentions.'></textarea><input id='postMedia' type='hidden'><label class='rz-ai-toggle'><input id='postAiAssisted' type='checkbox'><span>AI-assisted</span></label><label class='rz-trial-option'><input id='postTrial' type='checkbox'><span><strong>Trial Post</strong><small>Test this post with people who do not follow you. It stays off your profile until you publish it. Trial runs for 24 hours.</small></span></label><div class='rz-media-picker'><input id='postMediaFile' class='rz-media-file' type='file' accept='image/*,video/*,audio/*'><div id='postMediaStatus' class='rz-media-status'></div></div>"+postMediaEditor("","","postMediaEditor")+peopleTagComposerMarkup()+"<details class='rz-compose-options'><summary>More post options</summary><div class='rz-compose-option-grid'><div class='rz-compose-option'><div class='rz-kicker'>POLL</div><input id='postPollQuestion' class='rz-input' placeholder='Ask your audience a question'><input id='postPollOption1' class='rz-input' placeholder='Option 1'><input id='postPollOption2' class='rz-input' placeholder='Option 2'><input id='postPollOption3' class='rz-input' placeholder='Option 3 (optional)'><input id='postPollOption4' class='rz-input' placeholder='Option 4 (optional)'></div><div class='rz-compose-option'><div class='rz-kicker'>SCHEDULE</div><input id='postSchedule' class='rz-input' type='datetime-local'><div class='rz-mini'>Choose a future time to publish automatically.</div><div class='rz-kicker' style='margin-top:12px'>COLLABORATOR</div><input id='postCollab' class='rz-input' placeholder='Invite @username after publishing'><div class='rz-mini'>The creator receives a collaboration invite.</div></div></div><div class='rz-actions' style='margin-top:10px'><button id='saveDraft' type='button' class='rz-btn'>Save draft</button><button id='clearPostOptions' type='button' class='rz-btn'>Clear options</button></div></details><div class='rz-actions'><button class='rz-btn primary' type='submit'>Publish</button></div><div id='postStatus' class='rz-mini' role='status' aria-live='polite'></div><div id='postError' class='rz-error' role='alert'></div></form>");
}
function discoverView(){
  var search=state.search||{},query=String(state.query||"").trim(),resultParts=[],data=state.discover||{};
  var users=Array.isArray(search.users)?search.users:[],hashtags=Array.isArray(search.hashtags)?search.hashtags:[],searchedPosts=Array.isArray(search.posts)?search.posts:[];
  var trendingTags=Array.isArray(data.trendingHashtags)?data.trendingHashtags:[],creators=Array.isArray(data.creators)?data.creators:[],trendingPosts=Array.isArray(data.posts)?data.posts:[];
  if(query){
    if(/^website$/i.test(query))resultParts.push('<section class="rz-discover-result-group"><h3>Official information</h3><article class="rz-card"><strong>RIZORA INFO</strong><p class="rz-muted">Official information for RIZORA and RoMi Noir.</p><a class="rz-btn primary" href="/info">Open INFO page</a></article></section>');
    if(users.length)resultParts.push('<section class="rz-discover-result-group"><h3>Creators</h3><div class="rz-discover-creator-list">'+users.map(function(u){var handle=u.publicUsername||u.username||"",url="/creator/"+encodeURIComponent(handle)+"/";return '<article class="rz-card rz-discover-profile">'+avatar(u)+'<a class="rz-discover-profile-open" href="'+url+'"><span class="rz-discover-identity"><strong>'+esc(u.displayName||handle||"Creator")+'</strong><small class="rz-profile-handle">@'+esc(handle)+verified(u)+'</small></span><span class="rz-discover-stats"><span>'+Number(u.posts||0)+' posts</span><span>'+Number(u.followers||0)+' followers</span></span></a><button class="rz-discover-follow" type="button" data-follow-user="'+esc(handle)+'" aria-pressed="'+(u.viewerFollowing===true?'true':'false')+'">'+(u.viewerFollowing===true?'Following':'Follow')+'</button></article>';}).join('')+'</div></section>');
    if(hashtags.length)resultParts.push('<section class="rz-discover-result-group"><h3>Hashtags</h3><div class="rz-discover-chip-rail">'+hashtags.map(function(h){return '<button class="rz-discover-chip" type="button" data-hashtag="'+esc(h.tag)+'">#'+esc(h.tag)+' <span>'+Number(h.count||0)+'</span></button>';}).join('')+'</div></section>');
    if(searchedPosts.length)resultParts.push('<section class="rz-discover-result-group"><h3>Posts</h3><div class="rz-feed">'+searchedPosts.map(post).join('')+'</div></section>');
    if(!resultParts.length)resultParts.push("<div class='rz-empty'>No results for “"+esc(query)+"”. Try a creator, post or hashtag.</div>");
  }
  var recent=[];try{recent=JSON.parse(localStorage.getItem("rizora_recent_searches")||"[]");if(!Array.isArray(recent))recent=[];}catch(_){recent=[];}
  var recentMarkup=!query&&recent.length?'<section class="rz-discover-recent"><div class="rz-discover-section-head"><h3>Recent searches</h3><button type="button" class="rz-text-action" id="clearRecentSearches">Clear</button></div><div class="rz-discover-chip-rail">'+recent.slice(0,8).map(function(item){return '<button class="rz-discover-chip" type="button" data-recent-search="'+esc(item)+'">'+esc(item)+'</button>';}).join('')+'</div></section>':'';
  var bannerItems=[
    {title:"Trending conversations",copy:trendingTags.length?"Join #"+trendingTags[0].tag+" and the conversations creators are building today.":"Find the conversations creators are building today.",action:"hashtags",label:"Explore hashtags"},
    {title:"Creators to know",copy:creators.length?"Meet "+(creators[0].user.displayName||creators[0].user.username)+" and discover new voices.":"Meet creators building something worth following.",action:"creators",label:"Meet creators"},
    {title:"Fresh work, every day",copy:"Browse music, videos and photos from the RIZORA community.",action:"for-you",label:"Explore posts"}
  ];
  var bannerMarkup='<div class="rz-discover-banner" aria-label="Discover highlights">'+bannerItems.map(function(item,index){return '<article class="rz-discover-banner-slide" data-discover-slide="'+index+'" '+(index===state.discoverBannerIndex?'':'hidden')+'><span class="rz-kicker">RIZORA / DISCOVER</span><h3>'+esc(item.title)+'</h3><p>'+esc(item.copy)+'</p><button class="rz-text-action" type="button" data-discover-category="'+item.action+'">'+esc(item.label)+' →</button></article>';}).join('')+'<div class="rz-discover-banner-dots">'+bannerItems.map(function(_,index){return '<button type="button" data-discover-banner="'+index+'" aria-label="Show highlight '+(index+1)+'" aria-pressed="'+(index===state.discoverBannerIndex?'true':'false')+'"></button>';}).join('')+'</div></div>';
  var tagRail='<section class="rz-discover-trending-tags"><div class="rz-discover-section-head"><h3>Trending hashtags</h3><button class="rz-text-action" type="button" data-discover-category="hashtags">See all</button></div><div class="rz-discover-chip-rail">'+(trendingTags.length?trendingTags.slice(0,10).map(function(h){return '<button class="rz-discover-chip" type="button" data-hashtag="'+esc(h.tag)+'">#'+esc(h.tag)+' <span>'+Number(h.posts||0)+'</span></button>';}).join(''):'<p class="rz-muted">Hashtags from new posts will appear here.</p>')+'</div></section>';
  var categories=[{id:"for-you",label:"For You"},{id:"music",label:"Music"},{id:"videos",label:"Videos"},{id:"photos",label:"Photos"},{id:"creators",label:"Creators"},{id:"hashtags",label:"Hashtags"}];
  var categoryTabs='<nav class="rz-discover-categories" aria-label="Discover categories">'+categories.map(function(item){return '<button type="button" data-discover-category="'+item.id+'" class="'+(state.discoverCategory===item.id?'active':'')+'" aria-pressed="'+(state.discoverCategory===item.id?'true':'false')+'">'+item.label+'</button>';}).join('')+'</nav>';
  var postPools=[state.feed,data.posts,state.hashtagDetail&&state.hashtagDetail.posts,search.posts],focusedPost=state.focusedPost||null;(postPools||[]).forEach(function(pool){(Array.isArray(pool)?pool:[]).forEach(function(item){if(String(item.id)===String(state.focusedPostId))focusedPost=item;});});
  var categoryContent='',feedMarkup=state.feed.length?state.feed.map(post).join(''):'<div class="rz-empty">'+(state.discoverCategory==="music"?'No music posts yet.':state.discoverCategory==="videos"?'No video posts yet.':state.discoverCategory==="photos"?'No photo posts yet.':'No posts yet. Be the first to post.')+'</div>';
  if(state.discoverCategory==="photos"||state.discoverCategory==="videos")feedMarkup=state.feed.length?'<div class="rz-discover-explore-grid">'+state.feed.map(function(item){var type=String(item.messageType||"").toLowerCase(),media=type==="image"?'<img src="'+esc(normalizeMediaUrl(item.mediaUrl))+'" alt="" loading="lazy">':'<video src="'+esc(normalizeMediaUrl(item.mediaUrl))+'" muted playsinline preload="metadata" aria-hidden="true"></video>';return '<button type="button" class="rz-discover-grid-card" data-open-post="'+esc(item.id)+'" aria-label="Open post by @'+esc(item.author&&(item.author.publicUsername||item.author.username)||"creator")+'">'+media+'<span class="rz-discover-grid-meta"><strong>@'+esc(item.author&&(item.author.publicUsername||item.author.username)||"creator")+'</strong><small>'+Number(item.metrics&&item.metrics.likes||0)+' likes</small></span></button>';}).join('')+'</div>':'<div class="rz-empty">'+(state.discoverCategory==="videos"?'No video posts yet.':'No photo posts yet.')+'</div>';
  if(state.activeHashtag&&state.hashtagDetail){categoryContent='<section class="rz-discover-hashtag-page"><div class="rz-discover-section-head"><div><button class="rz-text-action" type="button" id="backFromHashtag">← Discover</button><h3>#'+esc(state.hashtagDetail.tag||state.activeHashtag)+'</h3><p class="rz-muted">'+Number(state.hashtagDetail.count||0)+' posts</p></div><button type="button" class="rz-text-action" data-hashtag-follow="'+esc(state.activeHashtag)+'" aria-pressed="'+(state.hashtagDetail.viewerFollowing?'true':'false')+'">'+(state.hashtagDetail.viewerFollowing?'Following hashtag':'Follow hashtag')+'</button></div><div class="rz-feed">'+((state.hashtagDetail.posts||[]).length?state.hashtagDetail.posts.map(post).join(''):'<div class="rz-empty">No posts with this hashtag yet.</div>')+'</div></section>';}
  else if(state.focusedPostId)categoryContent='<section class="rz-discover-post-detail"><button class="rz-text-action" type="button" id="backFromDiscoverPost">← Back to Discover</button>'+(focusedPost?post(focusedPost):'<div class="rz-empty">This post is no longer available.</div>')+'</section>';
  else if(state.discoverCategory==="creators")categoryContent='<section><div class="rz-discover-section-head"><h3>Creators to discover</h3></div><div class="rz-discover-creator-list">'+(creators.length?creators.map(function(item){var u=item.user||{},handle=u.publicUsername||u.username||"",url="/creator/"+encodeURIComponent(handle)+"/";return '<article class="rz-card rz-discover-profile">'+avatar(u)+'<a class="rz-discover-profile-open" href="'+url+'"><span class="rz-discover-identity"><strong>'+esc(u.displayName||handle||"Creator")+'</strong><small class="rz-profile-handle">@'+esc(handle)+verified(u)+'</small></span><span class="rz-discover-stats"><span>'+Number(item.posts||0)+' posts</span><span>'+Number(item.followers||0)+' followers</span></span></a><button class="rz-discover-follow" type="button" data-follow-user="'+esc(handle)+'" aria-pressed="'+(item.followed?'true':'false')+'">'+(item.followed?'Following':'Follow')+'</button></article>';}).join(''):'<div class="rz-empty">No creator suggestions yet.</div>')+'</div></section>';
  else if(state.discoverCategory==="hashtags")categoryContent='<section><div class="rz-discover-section-head"><h3>Popular hashtags</h3></div><div class="rz-discover-hashtag-grid">'+(trendingTags.length?trendingTags.map(function(h){return '<button class="rz-card rz-discover-hashtag" type="button" data-hashtag="'+esc(h.tag)+'"><strong>#'+esc(h.tag)+'</strong><span>'+Number(h.posts||0)+' posts</span></button>';}).join(''):'<div class="rz-empty">No trending hashtags yet. Publish with a hashtag to start a conversation.</div>')+'</div></section>';
  else categoryContent='<section class="rz-discover-feed-section"><div class="rz-discover-section-head"><div><span class="rz-kicker">EXPLORE</span><h3>'+(state.discoverCategory==="music"?'Music posts':state.discoverCategory==="videos"?'Videos':state.discoverCategory==="photos"?'Photos':'Posts from RIZORA')+'</h3></div><button class="rz-btn" type="button" id="createFromDiscover">Create post</button></div>'+(state.discoverCategory==="for-you"?'<div class="rz-actions rz-feed-tabs">'+[{id:"for-you",label:"For You"},{id:"following",label:"Following"},{id:"trending",label:"Trending"}].map(function(tab){return '<button type="button" class="rz-btn '+(state.feedTab===tab.id?'primary':'')+'" data-tab="'+tab.id+'" aria-pressed="'+(state.feedTab===tab.id?'true':'false')+'">'+tab.label+'</button>';}).join('')+'</div>':'')+feedMarkup+(state.feedHasMore?'<button type="button" id="loadMoreDiscover" class="rz-btn rz-discover-load-more">Load more posts</button>':'')+'</section>';
  var trendCards=trendingPosts.slice(0,8).map(function(item){var type=String(item.messageType||"").toLowerCase(),media="";if(type==="image"&&item.mediaUrl)media='<img src="'+esc(normalizeMediaUrl(item.mediaUrl))+'" alt="" loading="lazy">';else media='<div class="rz-discover-trend-art">'+(type==="video"?"Video":type==="audio"?"Audio":"Creator")+'</div>';return '<button type="button" class="rz-discover-trend-card" data-open-post="'+esc(item.id)+'">'+media+'<span><strong>'+esc((item.author&&item.author.displayName)||'Creator')+'</strong><small>'+esc(textPreview(item.text||'A post from the community'))+'</small></span></button>';}).join('');
  var trendingMarkup=trendingPosts.length?'<section class="rz-discover-trending"><div class="rz-discover-section-head"><h3>Trending now</h3></div><div class="rz-discover-trend-rail">'+trendCards+'</div></section>':'';
  var discoverySpacesMarkup='<section class="rz-discover-extensions" aria-label="More ways to discover"><div class="rz-discover-section-head"><div><span class="rz-kicker">RIZORA COMMUNITY</span><h3>Find your people and your next opportunity</h3></div></div><div class="rz-discover-extension-grid"><button type="button" data-discover-route="communities"><span aria-hidden="true">◈</span><strong>Creator Circles</strong><small>Join communities and build together</small></button><button type="button" data-discover-route="channels"><span aria-hidden="true">#</span><strong>Topic Channels</strong><small>Follow hashtag conversations</small></button><button type="button" data-discover-route="creators"><span aria-hidden="true">◎</span><strong>Creators to Know</strong><small>Meet creators worth following</small></button><button type="button" data-discover-route="opportunities"><span aria-hidden="true">↗</span><strong>Events &amp; Opportunities</strong><small>Find ways to participate and grow</small></button></div></section>';
  var firstWinMarkup=state.firstPublish&&state.firstPublish.isFirst?'<section class="rz-card rz-first-post-win" role="status"><div class="rz-kicker">FIRST WIN UNLOCKED</div><h3>Your first post is live on RIZORA.</h3><p class="rz-muted">You have published your first creator post. Share it with your community, then discover creators and ideas to help you keep moving.</p><div class="rz-command-actions"><button class="rz-btn primary" type="button" data-open-post="'+esc(state.firstPublish.post&&state.firstPublish.post.id||"")+'">View your first post</button><button class="rz-btn" type="button" data-dismiss-first-win>Continue exploring</button></div></section>':'';
  var feedTopicOptions=[["music","Music"],["comedy","Comedy"],["education","Education"],["business","Business"],["fashion","Fashion"],["gaming","Gaming"],["sports","Sports"],["faith","Faith"],["technology","Technology"],["design","Design & Art"],["lifestyle","Lifestyle"],["food","Food"],["travel","Travel"],["beauty","Beauty"],["dance","Dance"]];
  var selectedTopics=Array.isArray(state.feedPreferences)?state.feedPreferences:[];
  var feedTopicMarkup='<details class="rz-feed-topic-controls"><summary><span><strong>Personalise your feed</strong><small>Choose topics for your For You feed</small></span><span class="rz-badge">'+selectedTopics.length+' selected</span></summary><div class="rz-feed-topic-grid">'+feedTopicOptions.map(function(item){return '<label class="rz-feed-topic-option"><input type="checkbox" data-feed-topic="'+item[0]+'" '+(selectedTopics.indexOf(item[0])>=0?'checked':'')+'><span>'+item[1]+'</span></label>';}).join('')+'</div><div class="rz-feed-topic-footer"><span class="rz-mini">No selections means all topics stay in your feed. Your Following and Trending tabs are unchanged.</span><button type="button" class="rz-text-action" id="clearFeedTopics">Clear topics</button></div></details>';
  return firstWinMarkup+card("DISCOVER","<h2>Discover</h2>"+feedTopicMarkup+"<div class='rz-discover-search-row'><input id='q' class='rz-input' value='"+esc(state.query||"") +"' placeholder='Search songs, users, posts or hashtags' aria-label='Search RIZORA'><button id='doSearch' class='rz-btn primary' type='button'>Search</button><button id='clearDiscoverSearch' class='rz-text-action' type='button' "+(query?'':'hidden')+">Clear</button></div>"+
    (query?"<div class='rz-discover-search-results'>"+resultParts.join("")+"</div>":recentMarkup+bannerMarkup+discoverySpacesMarkup+tagRail+trendingMarkup)+categoryTabs+categoryContent);
}

function showDiscoverBanner(index){
  state.discoverBannerIndex=Math.max(0,Math.min(2,Number(index)||0));
  document.querySelectorAll("[data-discover-slide]").forEach(function(slide){slide.hidden=Number(slide.getAttribute("data-discover-slide"))!==state.discoverBannerIndex;});
  document.querySelectorAll("[data-discover-banner]").forEach(function(dot){var active=Number(dot.getAttribute("data-discover-banner"))===state.discoverBannerIndex;dot.setAttribute("aria-pressed",active?"true":"false");});
}

async function runDiscoverSearch(remember){
  var input=$("q");if(!input)return;
  var query=String(input.value||"").trim(),hadFocus=document.activeElement===input,caret=input.selectionStart,sequence=++state.searchSequence;
  state.query=query;state.activeHashtag="";state.hashtagDetail=null;
  if(remember&&query){try{var recent=JSON.parse(localStorage.getItem("rizora_recent_searches")||"[]");if(!Array.isArray(recent))recent=[];recent=[query].concat(recent.filter(function(item){return String(item).toLowerCase()!==query.toLowerCase();})).slice(0,8);localStorage.setItem("rizora_recent_searches",JSON.stringify(recent));}catch(_){}}
  if(!query){state.search=null;view();wire();if(hadFocus){var emptyInput=$("q");if(emptyInput){emptyInput.focus();try{emptyInput.setSelectionRange(caret,caret);}catch(_){}}}return;}
  try{var result=await api("/api/v2/search?q="+encodeURIComponent(query));if(sequence!==state.searchSequence)return;state.search=result;view();wire();if(hadFocus){var next=$("q");if(next){next.focus();try{next.setSelectionRange(caret,caret);}catch(_){}}}}
  catch(error){if(sequence===state.searchSequence)toast(error.message||"Search could not be completed.");}
}

async function openDiscoverHashtag(value){
  var tag=String(value||"").replace(/^#/,'').trim().toLowerCase();if(!tag)return;
  var needsShell=state.view!=="discover";if(needsShell)navigateView("discover",{skipLoad:true});else state.view="discover";
  state.activeHashtag=tag;state.focusedPostId="";state.focusedPost=null;state.hashtagDetail=null;state.query="";state.search=null;state.searchSequence+=1;
  try{state.hashtagDetail=await api("/api/v2/hashtags/"+encodeURIComponent(tag));view();wire();}
  catch(error){state.activeHashtag="";toast(error.message||"Hashtag posts could not be loaded.");view();wire();}
}

async function loadMoreDiscover(){
  var button=$("loadMoreDiscover");if(!button||button.disabled||!state.feedHasMore)return;
  button.disabled=true;button.textContent="Loading…";
  try{var category=state.discoverCategory==="for-you"?"all":state.discoverCategory;var page=await api("/api/v2/feed?tab="+encodeURIComponent(state.feedTab)+"&category="+encodeURIComponent(category)+"&offset="+Number(state.feedOffset||0)+"&limit=20");state.feed=state.feed.concat(page.posts||[]);state.feedOffset=Number(page.nextOffset||state.feed.length);state.feedHasMore=page.hasMore===true;view();wire();}
  catch(error){toast(error.message||"More posts could not be loaded.");button.disabled=false;button.textContent="Load more posts";}
}

function view(){
  var c=$("content");
  if(!c)return;
  c.setAttribute("data-rizora-view",state.view);
  if(state.view==="home")c.innerHTML=creatorCommandCenter();
  if(state.view==="create")c.innerHTML=postComposerView();
  if(state.view==="grow")c.innerHTML=card("GROW","<h2>Build momentum</h2><p class='rz-muted'>7-minute cooldown.</p><div class='rz-feed'>"+state.tasks.map(task).join("")+state.socialTasks.map(socialTask).join("")+"</div>");
  if(state.view==="studio")c.innerHTML=creatorStudioView();
  if(state.view==="ai")c.innerHTML=aiWorkspaceView();

  if(state.view==="discover")c.innerHTML=discoverView();
  if(state.view==="live")c.innerHTML=liveView();
  if(state.view==="notifications"){var notificationItems=state.notifications.map(function(n){var label=n.type==="activity"?"YOUR ACTIVITY":"RIZORA UPDATE";return '<article class="rz-card rz-notification-item"><span class="rz-kicker">'+label+'</span><strong>'+esc(n.title)+"</strong><div>"+esc(n.message)+"</div></article>";}).join("");c.innerHTML=card("ALERTS","<h2>Notifications</h2><p class='rz-muted'>Social updates and your recent activity appear here.</p><button id='readAll' class='rz-btn'>Mark read</button><div class='rz-feed'>"+(notificationItems||"<div class='rz-empty'>You are all caught up. New activity will appear here.</div>")+"</div>");}
  if(state.view==="profile")c.innerHTML=profileView();
  if(state.view==="safety")c.innerHTML=card("SAFETY","<h2>"+Number(state.user.warningCount||0)+"/3 warnings</h2><p class='rz-muted'>No 18+ / sexually explicit content. Three warnings are enforced on the backend.</p>"+((state.safety&&state.safety.warnings)||[]).map(function(w){return '<div class="rz-card"><strong>Warning '+w.number+"</strong><div>"+esc(w.reason)+"</div></div>";}).join(""));
  if(state.view==="boosts")c.innerHTML=boostsView();
  if(state.view==="official")c.innerHTML=officialView();
  if(state.view==="admin")c.innerHTML=adminView();
  if(state.view==="stories")c.innerHTML=storiesView();
  if(state.view==="camera")c.innerHTML=chatCameraView();
  if(state.view==="communities")c.innerHTML=communitiesView();
  if(state.view==="messages")c.innerHTML=messagesView();
  if(state.view==="opportunities")c.innerHTML=opportunitiesView();
  if(state.view==="analytics")c.innerHTML=analyticsView();
  wire();
}

function storiesView(){
  var groups=(state.stories||[]).map(function(g){
    var isMine=state.user&&g.user&&String(g.user.id)===String(state.user.id);
    return '<div class="rz-card"><div class="rz-post-head">'+avatar(g.user)+'<div><strong>'+esc(g.user.displayName)+'</strong><div class="rz-mini rz-profile-handle">@'+esc(g.user.publicUsername||g.user.username)+verified(g.user)+'</div></div></div>'+g.stories.map(function(story){
      return '<div class="rz-card rz-story-item"><div class="rz-post-body">'+esc(story.text||"")+'</div>'+renderMedia(story.mediaUrl)+'<div class="rz-story-meta"><span class="rz-mini">Expires '+esc(new Date(story.expiresAt).toLocaleString())+'</span>'+(isMine?'<button type="button" class="rz-btn" data-delete-story="'+esc(story.id)+'">Delete</button>':"")+'</div></div>';
    }).join("")+'</div>';
  }).join("");
  return card("STORIES","<h2>Creator stories</h2><p class='rz-muted'>Stories expire automatically 24 hours after publishing.</p><form id='storyForm'><textarea id='storyText' class='rz-textarea' placeholder='Add a story' maxlength='1400'></textarea><input id='storyMedia' type='hidden'><div class='rz-media-picker'><input id='storyMediaFile' class='rz-media-file' type='file' accept='image/*,video/*,audio/*'><div id='storyMediaStatus' class='rz-media-status'></div></div><button class='rz-btn primary'>Publish story</button><div id='storyError' class='rz-error'></div></form><div class='rz-feed'>"+(groups||"<div class='rz-empty'>No active stories yet.</div>")+"</div>");
}
function communitiesView(){
  return card("COMMUNITY HQ",'<div id="rzCommunityHQMount"><div class="rz-empty">Connecting your RIZORA community workspace…</div></div>');
}
function chatCameraView(){
  return card("CAMERA",'<section class="rz-chat-camera" aria-label="Capture and share a moment">'+
    '<header class="rz-chat-camera-header"><div class="rz-chat-brand"><img src="/rizora-mark.webp" alt="RIZORA logo"><span><strong>RIZORA</strong><small>CHAT CAMERA</small></span></div><h2>Capture a moment</h2><p class="rz-muted">Take a photo or video, then choose where it belongs. Nothing is shared until you publish it.</p></header>'+
    '<label class="rz-chat-camera-pick" for="rzChatCameraFile"><span aria-hidden="true">＋</span><strong>Open camera or choose media</strong><small>Use your camera on mobile, or select a file from your device.</small><input id="rzChatCameraFile" type="file" accept="image/*,video/*" capture="environment"></label>'+
    '<div id="rzChatCameraPreview" class="rz-chat-camera-preview" aria-live="polite"><div class="rz-chat-camera-placeholder"><span aria-hidden="true">◎</span><strong>Your preview appears here</strong><small>Choose a photo or video to begin.</small></div></div>'+
    '<label class="rz-chat-camera-caption-label" for="rzChatCameraCaption">Add a caption</label><textarea id="rzChatCameraCaption" class="rz-textarea" rows="3" maxlength="2000" placeholder="Add context to this moment…"></textarea>'+
    '<div class="rz-chat-camera-actions"><button type="button" class="rz-btn primary" id="rzChatCaptureStory">Share to Stories</button><button type="button" class="rz-btn" id="rzChatCapturePost">Create a Post</button></div>'+
    '<p id="rzChatCameraStatus" class="rz-mini" role="status" aria-live="polite"></p></section>');
}
function messagesView(){
  var rows=(state.conversations||[]).filter(function(c){return c&&c.isGroup!==true&&c.type!=="group";}).map(function(c){
    var unread=Number(c.unread||0),name=String(c.user&&c.user.displayName||c.user&&c.user.username||"Creator");
    return '<button type="button" class="rz-conversation-row" data-chat="'+esc(c.otherUserId)+'" aria-label="'+esc(name)+', '+(unread?unread+' unread messages':'open conversation')+'">'+
      avatar(c.user)+
      '<span class="rz-conversation-copy"><strong>'+esc(name)+'</strong><span class="rz-conversation-preview">'+esc(c.lastText||"Start a conversation")+'</span></span>'+
      '<span class="rz-conversation-meta"><time>'+esc(chatTime(c.lastAt,true))+'</time>'+(unread?'<b class="rz-conversation-unread">'+(unread>99?'99+':unread)+'</b>':'')+'</span></button>';
  }).join("");
  return card("MESSAGES",
    '<section class="rz-chatroom-shell" aria-label="RIZORA conversations">'+
      '<header class="rz-chatroom-header"><div><div class="rz-chat-brand"><img src="/rizora-mark.webp" alt="RIZORA logo"><span><strong>RIZORA</strong><small>CHAT</small></span></div><div class="rz-kicker">TALK. SHARE. CREATE.</div><h2>Chats</h2><p class="rz-muted">Your people. Your moments. Your next move.</p></div>'+
      '<button type="button" id="rzToggleNewChat" class="rz-btn primary" aria-expanded="false">＋ New chat</button></header>'+
      '<nav class="rz-chat-nav" aria-label="Chat sections"><button type="button" data-chat-nav="messages" class="active" aria-current="page">Chats</button><button type="button" data-chat-nav="stories">Stories</button><button type="button" data-chat-nav="camera">Camera</button><button type="button" data-chat-nav="live">Live Rooms</button><button type="button" data-chat-nav="discover">Discover</button></nav>'+
      '<div class="rz-chat-shortcuts" aria-label="Creator spaces"><button type="button" data-chat-route="communities"><strong>Creator Circles</strong><small>Communities to build together</small></button><button type="button" data-chat-route="channels"><strong>Topic Channels</strong><small>Hashtag-based conversations</small></button><button type="button" data-chat-route="opportunities"><strong>Events &amp; Opportunities</strong><small>Find your next move</small></button></div>'+
      '<form id="rzChatStartForm" class="rz-chat-start" hidden><label class="rz-sr-only" for="messageUser">Creator username</label><input id="messageUser" class="rz-input" autocomplete="off" placeholder="Enter a creator username" aria-label="Creator username"><button id="openMessage" type="submit" class="rz-btn primary">Open chat</button></form>'+
      '<div class="rz-chat-list-heading"><strong>Your conversations</strong><input id="rzChatSearch" class="rz-input" type="search" autocomplete="off" placeholder="Search conversations" aria-label="Search conversations"></div>'+
      '<div class="rz-feed rz-conversation-list" aria-label="Your conversations">'+(rows||"<div class=\'rz-empty\'>No conversations yet. Start a new chat with a creator.</div>")+'</div>'+
    '</section><div id="chatBox"></div>');
}
function chatTime(value,dateOnly){var date=new Date(value);if(!value||!Number.isFinite(date.getTime()))return "";var today=new Date();var sameDay=date.getFullYear()===today.getFullYear()&&date.getMonth()===today.getMonth()&&date.getDate()===today.getDate();try{return sameDay&&!dateOnly?new Intl.DateTimeFormat([],{hour:"numeric",minute:"2-digit"}).format(date):sameDay?"Today":new Intl.DateTimeFormat([],{month:"short",day:"numeric"}).format(date);}catch(_){return date.toLocaleDateString();}}
function opportunitiesView(){
  var body="<h2>Creator opportunities</h2><p class='rz-muted'>Platform, growth and community opportunities.</p><div class='rz-feed'>";
  body+=(state.opportunities||[]).map(function(o){return '<div class="rz-card"><div class="rz-kicker">'+esc(o.type)+'</div><h3>'+esc(o.title)+'</h3><p class="rz-muted">'+esc(o.description)+'</p><button class="rz-btn" '+(o.applied?"disabled":"")+' data-opportunity="'+esc(o.id)+'">'+(o.applied?"Applied":"Apply")+"</button></div>";}).join("")||"<div class='rz-empty'>No opportunities yet.</div>";
  return card("OPPORTUNITIES",body+"</div>");
}
function analyticsView(){
  var a=state.analytics||{};
  return '<div class="rz-grid"><div class="rz-card rz-span-12"><div class="rz-kicker">ANALYTICS</div><h2>Creator dashboard</h2><p class="rz-muted">Live activity from your RIZORA account.</p></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">POSTS</div><div class="rz-stat">'+Number(a.posts||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">FOLLOWERS</div><div class="rz-stat">'+Number(a.followers||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">LIKES</div><div class="rz-stat">'+Number(a.likes||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">COMMENTS</div><div class="rz-stat">'+Number(a.comments||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">SAVES</div><div class="rz-stat">'+Number(a.saves||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">REPOSTS</div><div class="rz-stat">'+Number(a.reposts||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">STORIES</div><div class="rz-stat">'+Number(a.stories||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">POINTS</div><div class="rz-stat">'+Number(a.points||0)+'</div></div>'+
  '<div class="rz-card rz-span-4"><div class="rz-kicker">WARNINGS</div><div class="rz-stat">'+Number(a.warningCount||0)+'/3</div></div></div>';
}
function wireStories(){
  var form=$("storyForm");if(form)form.onsubmit=async function(e){e.preventDefault();try{await api("/api/v2/stories",{method:"POST",body:JSON.stringify({text:$("storyText").value,mediaUrl:$("storyMedia").value})});toast("Story published for 24 hours.");load();}catch(err){$("storyError").textContent=err.message;}};
  bindMediaPicker("storyMediaFile","storyMediaStatus","storyMedia");
  document.querySelectorAll("[data-delete-story]").forEach(function(button){button.onclick=async function(){var id=button.getAttribute("data-delete-story");if(!window.confirm("Delete this Story?"))return;button.disabled=true;try{await api("/api/v2/stories/"+encodeURIComponent(id),{method:"DELETE"});toast("Story deleted.");load();}catch(error){button.disabled=false;toast(error.message||"Story could not be deleted.");}};});
}
function wireCommunities(){
  if(window.RIZORA_COMMUNITY_HQ&&typeof window.RIZORA_COMMUNITY_HQ.mount==="function"){
    window.RIZORA_COMMUNITY_HQ.mount("#rzCommunityHQMount");
    return;
  }
  var mount=document.getElementById("rzCommunityHQMount");
  if(mount)mount.innerHTML='<div class="rz-empty">Community HQ is loading. Refresh if this message remains.</div>';
}
function wireMessages(){
  var form=$("rzChatStartForm"),toggle=$("rzToggleNewChat"),username=$("messageUser");
  document.querySelectorAll("[data-chat-nav]").forEach(function(button){button.onclick=function(){var destination=button.getAttribute("data-chat-nav");if(destination==="discover"){state.query="";state.search=null;}navigateView(destination);};});
  document.querySelectorAll("[data-chat-route]").forEach(function(button){button.onclick=function(){var destination=button.getAttribute("data-chat-route");if(destination==="channels"){state.query="";state.search=null;state.discoverCategory="hashtags";navigateView("discover");return;}navigateView(destination);};});
  var search=$("rzChatSearch");if(search)search.oninput=function(){var q=String(search.value||"").trim().toLowerCase();document.querySelectorAll(".rz-conversation-row").forEach(function(row){row.hidden=!!q&&!row.textContent.toLowerCase().includes(q);});};
  if(toggle&&form)toggle.onclick=function(){form.hidden=!form.hidden;toggle.setAttribute("aria-expanded",form.hidden?"false":"true");if(!form.hidden&&username)username.focus();};
  if(form)form.onsubmit=function(event){event.preventDefault();var target=String(username&&username.value||"").trim().replace(/^@/,"");if(target)openChat(target);};
  document.querySelectorAll("[data-chat]").forEach(function(b){b.onclick=function(){openChat(b.getAttribute("data-chat"));};});
}
function wireChatCamera(){
  var fileInput=$("rzChatCameraFile"),preview=$("rzChatCameraPreview"),status=$("rzChatCameraStatus"),caption=$("rzChatCameraCaption");
  if(fileInput)fileInput.onchange=function(){var file=fileInput.files&&fileInput.files[0];if(!file)return;if(!/^image\//i.test(file.type)&&!/^video\//i.test(file.type)){if(status)status.textContent="Choose an image or video file.";return;}if(state.chatCapturePreviewUrl)try{URL.revokeObjectURL(state.chatCapturePreviewUrl);}catch(_){}state.chatCaptureFile=file;state.chatCapturePreviewUrl=URL.createObjectURL(file);if(preview){var url=state.chatCapturePreviewUrl,visual=/^video\//i.test(file.type)?'<video src="'+esc(url)+'" controls playsinline preload="metadata"></video>':'<img src="'+esc(url)+'" alt="Selected moment preview">';preview.innerHTML=visual;}if(status)status.textContent=file.name+" is ready. Choose where to share it.";};
  function continueTo(destination){var file=state.chatCaptureFile;if(!file){if(status)status.textContent="Choose a photo or video first.";if(fileInput)fileInput.click();return;}var text=String(caption&&caption.value||"").trim();navigateView(destination,{skipLoad:true});var input=destination==="stories"?$("storyMediaFile"):$("postMediaFile"),captionInput=destination==="stories"?$("storyText"):$("postText");if(captionInput)captionInput.value=text;if(!input){toast("The publishing screen could not open. Try again.");return;}try{var transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));toast(destination==="stories"?"Moment added to your Story draft. Review and publish when ready.":"Moment added to your Post draft. Review and publish when ready.");}catch(error){toast("Your browser could not transfer the selected media. Choose it again on the publishing screen.");}}
  var story=$("rzChatCaptureStory"),postButton=$("rzChatCapturePost");if(story)story.onclick=function(){continueTo("stories");};if(postButton)postButton.onclick=function(){continueTo("create");};
}
function chatMessageMediaMarkup(message){
  var url=String(message&&message.mediaUrl||"").trim(),type=String(message&&(message.messageType||message.type)||"").toLowerCase(),mime=String(message&&message.mimeType||"").toLowerCase();
  if(!url||message&&message.isViewOnce)return "";
  if(!/^(?:https?:\/\/|\/)/i.test(url))return "";
  if(type==="image"||mime.indexOf("image/")===0)return '<figure class="rz-chat-media rz-chat-image"><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(url)+'" alt="Image attachment" loading="lazy" decoding="async"></a></figure>';
  if(type==="video"||mime.indexOf("video/")===0)return '<div class="rz-chat-media rz-chat-video"><video controls playsinline preload="metadata" src="'+esc(url)+'"></video></div>';
  if(type==="voice"||type==="audio"||mime.indexOf("audio/")===0)return '<div class="rz-chat-media rz-chat-audio"><audio controls preload="metadata" src="'+esc(url)+'"></audio></div>';
  return '<a class="rz-chat-media-file" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" download>Download attachment</a>';
}
async function openChat(target){
  try{
    var d=await api("/api/v2/messages/"+encodeURIComponent(target));
    var isGroup=d.isGroup===true;
    var conversationUser=d.user||{id:d.group&&d.group.id||target,username:"",publicUsername:"",displayName:d.group&&d.group.name||"Group",avatarUrl:"/rizora-mark.webp"};
    var messagesById=Object.create(null);
    d.messages.forEach(function(message){messagesById[String(message.id)]=message;});
    var messageHtml=d.messages.map(function(m){
      var mediaMarkup=chatMessageMediaMarkup(m);
      var own=m.fromUserId===state.user.id,when=chatTime(m.createdAt,false),receipt=own?(window.RizoraPresence?window.RizoraPresence.renderTicks(m,true):'<span class="rz-ticks '+(m.read?'read':m.deliveredAt?'delivered':'sent')+'">'+(m.read||m.deliveredAt?'✓✓':'✓')+'</span>'):'';
      var quoted=m.replyTo?messagesById[String(m.replyTo)]:null;
      var quotedText=quoted?(String(quoted.text||"").trim()||({image:"Photo",video:"Video",voice:"Voice message",file:"Attachment"}[quoted.messageType]||"Message")):"";
      var quoteName=quoted?(quoted.fromUserId===state.user.id?"You":(isGroup&&quoted.sender&&quoted.sender.displayName||conversationUser.displayName||"Creator")):"";
      var quoteMarkup=quoted?'<div class="rz-chat-reply-quote"><strong>'+esc(quoteName)+'</strong><span>'+esc(quotedText.slice(0,140))+'</span></div>':"";
      var replyButton='<button type="button" class="rz-chat-reply-btn" data-rz-chat-reply="'+esc(m.id)+'" aria-label="Reply to this message">Reply</button>';
      var viewOnceMarkup="";
      if(m.isViewOnce===true){
        if(m.viewOnceAvailable===true){
          viewOnceMarkup='<div class="rz-view-once-card"><strong>Photo / video snap · View once</strong><button type="button" class="rz-btn primary rz-view-once-open" data-rz-view-once-open="'+esc(m.id)+'">Open snap</button><small>Only the recipient can open this snap. Screen capture may still be possible.</small></div>';
        }else if(m.viewOnceOpened||m.viewOnceClosed){
          viewOnceMarkup='<div class="rz-view-once-card rz-view-once-ended"><strong>Opened snap</strong><span>This snap can no longer be opened.</span></div>';
        }else if(m.viewOnceSent){
          viewOnceMarkup='<div class="rz-view-once-card rz-view-once-sent"><strong>Snap sent · View once</strong><span>It is available to the recipient until opened or it expires.</span></div>';
        }else{
          viewOnceMarkup='<div class="rz-view-once-card rz-view-once-ended"><strong>Snap unavailable</strong></div>';
        }
      }
      var senderName=isGroup&&m.sender&&m.sender.displayName||conversationUser.displayName||"Creator";
      return '<article class="rz-message-bubble '+(own?'rz-message-own':'rz-message-theirs')+(isGroup?' rz-message-group':'')+'" data-msg-id="'+esc(m.id)+'" aria-label="'+(own?'You':esc(senderName))+' at '+esc(when)+'">'+quoteMarkup+viewOnceMarkup+(m.messageType==="voice"?'<span class="rz-message-kind">Voice message</span>':"")+(m.text?'<div class="rz-message-text">'+esc(m.text)+'</div>':"")+mediaMarkup+'<div class="rz-message-meta"><time>'+esc(when)+'</time>'+replyButton+receipt+'</div></article>';
    }).join("");
    var streakCount=Number(d.streak&&d.streak.count||0),streakMarkup=streakCount?'<span class="rz-chat-streak" title="Both of you exchanged messages on '+streakCount+' consecutive days">🔥 '+streakCount+' day'+(streakCount===1?'':'s')+'</span>':'';
    var presence=isGroup?{text:"Group conversation",className:"",isOnline:false,isTyping:false}:(window.RizoraPresence?window.RizoraPresence.formatPresence(conversationUser.lastActiveAt,d.otherUserIsTyping===true):{text:"Offline",className:"",isOnline:false,isTyping:false});
    var presenceMarkup=presence.isTyping?'typing<span class="rz-typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>':esc(presence.text);
    var alertPermissionMarkup=typeof window.Notification!=="undefined"&&window.Notification.permission==="default"&&window.RizoraSnapNotifications?'<button id="rzEnableSnapAlerts" type="button" class="rz-snap-enable-alerts">Enable alerts</button>':"";
    $("chatBox").innerHTML='<section class="rz-card rz-chat-thread" aria-label="Chat with '+esc(conversationUser.displayName)+'"><header class="rz-chat-title"><button type="button" id="rzChatBack" class="rz-chat-back" aria-label="Back to conversations">←</button><div class="rz-presence-wrap">'+avatar(conversationUser)+'<span id="rzChatHeaderPresenceDot" class="rz-presence-dot '+(presence.isOnline?'online':'')+'"></span></div><div class="rz-chat-person"><h3>'+esc(conversationUser.displayName)+'</h3><div class="rz-mini">@'+esc(conversationUser.publicUsername||conversationUser.username||"")+'</div><div id="rzChatStatusSubtitle" class="rz-chat-status '+esc(presence.className)+'">'+presenceMarkup+'</div></div>'+streakMarkup+alertPermissionMarkup+'<div class="rz-chat-thread-actions"><button type="button" id="rzChatNoirCompanion" class="rz-btn">Prepare for NOIR</button><button type="button" id="rzChatStudioDrop" class="rz-btn">Studio Drop</button></div></header><div class="rz-chat-history" role="log" aria-live="polite" aria-relevant="additions text">'+(messageHtml||'<div class="rz-chat-empty">Say hello and start your conversation.</div>')+'</div><form id="messageForm" data-chat-target="'+esc(target)+'" class="rz-chat-composer"><div id="rzChatReplyPreview" class="rz-chat-reply-preview" hidden><div class="rz-chat-reply-preview-copy"><strong id="rzChatReplyAuthor"></strong><span id="rzChatReplyText"></span></div><button type="button" id="rzChatReplyCancel" class="rz-chat-reply-cancel" aria-label="Cancel reply">×</button></div><div class="rz-chat-attachment-row"><label class="rz-chat-attach" for="rzChatAttachment"><input id="rzChatAttachment" type="file" accept="image/*,video/mp4,video/webm,audio/*,application/pdf" aria-label="Attach a file from this device"><span aria-hidden="true">＋</span><strong>Attach</strong></label><small id="rzChatAttachmentStatus" role="status" aria-live="polite">Photos, videos, audio or files</small></div><textarea id="messageText" class="rz-input" rows="1" maxlength="2000" placeholder="Write a message" aria-label="Write a message"></textarea><button type="submit" class="rz-btn primary">Send</button></form></section>';
    var history=$("chatBox").querySelector(".rz-chat-history"),messageForm=$("messageForm"),replyPreview=$("rzChatReplyPreview"),replyAuthor=$("rzChatReplyAuthor"),replyText=$("rzChatReplyText");
    var noirCompanion=$("rzChatNoirCompanion"),studioDrop=$("rzChatStudioDrop");
    function selectedChatText(limit){return (d.messages||[]).filter(function(item){return String(item.text||"").trim();}).slice(-limit).map(function(item){var mine=String(item.fromUserId)===String(state.user&&state.user.id),speaker=mine?"Me":String(d.user&&d.user.displayName||d.user&&d.user.username||"Creator");return speaker+": "+String(item.text||"").trim().slice(0,420);}).join("\n");}
    if(noirCompanion)noirCompanion.onclick=function(){var selected=selectedChatText(8);if(!selected){toast("There are no recent text messages to share with NOIR.");return;}state.aiPrefill="I chose to share only the recent text messages below with you. Help me understand the exchange or draft a considerate reply. Do not assume anything beyond this selected text, and do not send a reply for me.\n\n"+selected;navigateView("ai",{skipLoad:true});var input=$("aiInput");if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);}toast("Selected chat text is ready in NOIR. Review it before sending.");};
    if(studioDrop)studioDrop.onclick=function(){var selected=selectedChatText(4);if(!selected){toast("There are no recent text messages to use in Studio.");return;}var prompt="Use this selected creator conversation as context for a new creative direction. Do not invent commitments. Extract the idea and propose one practical music or content starting point.\n\n"+selected;state.studioPrefill=prompt;navigateView("studio",{skipLoad:true});var idea=$("rzStudioIdeaInput");if(idea){idea.value=prompt;state.studioPrefill="";idea.focus();toast("Selected conversation added to the Studio idea prompt. Review it before using it.");}else{toast("Music Studio opened. Paste the selected conversation into an idea prompt when ready.");}};
    if(!isGroup&&window.RizoraPresence){window.RizoraPresence.startChatSync(target);window.RizoraPresence.bindTypingListener($("messageText"),target);}
    document.body.classList.add("has-open-chat");var chatBack=$("rzChatBack");if(chatBack)chatBack.onclick=function(){ $("chatBox").innerHTML="";document.body.classList.remove("has-open-chat");if(window.RizoraPresence&&window.RizoraPresence.stopChatSync)window.RizoraPresence.stopChatSync();};
    var alertButton=$("rzEnableSnapAlerts");
    if(alertButton)alertButton.onclick=async function(){
      alertButton.disabled=true;
      try{
        var permission=await window.RizoraSnapNotifications.requestSystemPermission();
        if(permission==="granted"){alertButton.remove();toast("RIZORA notifications enabled.");}
        else{alertButton.disabled=false;toast("Notification permission was not granted.");}
      }catch(_){alertButton.disabled=false;toast("Notifications could not be enabled in this browser.");}
    };
    if(history)history.scrollTop=history.scrollHeight;
    function clearReplyTarget(){
      messageForm.removeAttribute("data-rz-reply-to");
      if(replyPreview)replyPreview.hidden=true;
      if(replyAuthor)replyAuthor.textContent="";
      if(replyText)replyText.textContent="";
    }
    if(replyPreview){
      $("rzChatReplyCancel").onclick=clearReplyTarget;
      history.querySelectorAll("[data-rz-chat-reply]").forEach(function(button){
        button.onclick=function(){
          var selected=messagesById[String(button.getAttribute("data-rz-chat-reply")||"")];
          if(!selected)return;
          messageForm.setAttribute("data-rz-reply-to",String(selected.id));
          if(replyAuthor)replyAuthor.textContent=selected.fromUserId===state.user.id?"Replying to you":"Replying to "+String(isGroup&&selected.sender&&selected.sender.displayName||d.user&&d.user.displayName||"Creator");
          var summary=String(selected.text||"").trim()||({image:"Photo",video:"Video",voice:"Voice message",file:"Attachment"}[selected.messageType]||"Message");
          if(replyText)replyText.textContent=summary.slice(0,140);
          replyPreview.hidden=false;
          $("messageText").focus();
        };
      });
    }
    history.querySelectorAll("[data-rz-view-once-open]").forEach(function(button){
      button.onclick=async function(){
        if(button.disabled)return;
        button.disabled=true;
        var messageId=String(button.getAttribute("data-rz-view-once-open")||"");
        var card=button.closest(".rz-view-once-card");
        try{
          var opened=await api("/api/v2/messages/"+encodeURIComponent(target)+"/"+encodeURIComponent(messageId)+"/open",{method:"POST",body:JSON.stringify({})});
          var parsed=new URL(String(opened.url||""),location.origin);
          if(parsed.origin!==location.origin||parsed.pathname.indexOf("/api/v2/media/")!==0)throw new Error("The secure snap URL was invalid.");
          var media=document.createElement(opened.messageType==="image"?"img":"video");
          media.className="rz-view-once-media";
          media.src=parsed.pathname+parsed.search;
          media.alt=opened.messageType==="image"?"View-once photo":"";
          if(opened.messageType==="video"){media.controls=true;media.playsInline=true;media.preload="auto";}
          var close=document.createElement("button");
          close.type="button";close.className="rz-btn rz-view-once-close";close.textContent="Close snap";
          var status=document.createElement("small");status.className="rz-view-once-countdown";status.textContent="This snap closes automatically after a short viewing window.";
          if(card){card.replaceChildren(media,status,close);}
          var closed=false,timer=null;
          function closeSnap(){
            if(closed)return;closed=true;
            if(timer)clearTimeout(timer);
            document.removeEventListener("visibilitychange",onVisibility);
            window.removeEventListener("pagehide",closeSnap);
            try{if(media.tagName==="VIDEO")media.pause();media.removeAttribute("src");if(media.tagName==="VIDEO")media.load();}catch(_){}
            if(card){card.textContent="Opened snap · viewing session closed.";card.classList.add("rz-view-once-ended");}
            api("/api/v2/messages/"+encodeURIComponent(target)+"/"+encodeURIComponent(messageId)+"/close",{method:"POST",body:JSON.stringify({})}).catch(function(){});
          }
          function onVisibility(){if(document.visibilityState==="hidden")closeSnap();}
          close.onclick=closeSnap;
          document.addEventListener("visibilitychange",onVisibility);
          window.addEventListener("pagehide",closeSnap);
          timer=setTimeout(closeSnap,65000);
          if(media.tagName==="VIDEO"){media.onended=closeSnap;media.play().catch(function(){});}
        }catch(error){
          button.disabled=false;
          if(window.RIZORA_TOAST)window.RIZORA_TOAST(error.message||"This snap could not be opened.");
          else toast(error.message||"This snap could not be opened.");
        }
      };
    });
    messageForm.onsubmit=async function(e){
      e.preventDefault();
      var text=$("messageText").value.trim(),fileInput=$("rzChatAttachment"),file=fileInput&&fileInput.files&&fileInput.files[0],status=$("rzChatAttachmentStatus"),sendButton=messageForm.querySelector('button[type="submit"]');
      if(!text&&!file)return;
      if(sendButton)sendButton.disabled=true;
      try{
        var media=null;
        if(file){
          if(typeof window.RIZORA_UPLOAD_FILE!=="function")throw new Error("RIZORA device uploads are not ready. Refresh and try again.");
          if(status)status.textContent="Uploading attachment securely…";
          media=await window.RIZORA_UPLOAD_FILE(file,status,{purpose:"private"});
        }
        var payload={text:text,replyTo:messageForm.getAttribute("data-rz-reply-to")||null};
        if(media){payload.mediaId=media.id;payload.messageType=file.type.indexOf("image/")===0?"image":file.type.indexOf("video/")===0?"video":file.type.indexOf("audio/")===0?"voice":"file";}
        await api("/api/v2/messages/"+encodeURIComponent(target),{method:"POST",body:JSON.stringify(payload)});
        if(fileInput)fileInput.value="";
        $("messageText").value="";
        openChat(target);
      }catch(err){if(status)status.textContent=err.message||"Message could not be sent.";toast(err.message||"Message could not be sent.");}
      finally{if(sendButton)sendButton.disabled=false;}
    };if(window.RIZORA_VOICE_WIRE)window.RIZORA_VOICE_WIRE();
  }catch(err){toast(err.message);}
}
window.RIZORA_OPEN_CHAT=openChat;
window.RIZORA_OPEN_MESSAGES=function(){navigateView("messages");};

function boostsView(){
  var rows=(state.boosts||[]).map(function(b){
    return '<div class="rz-card rz-task"><strong>'+esc(b.username)+' · '+esc(b.platform)+' · '+esc(b.action)+'</strong><div class="rz-mini">'+Number(b.remaining||0)+' completions left</div><span class="rz-points">+'+Number(b.reward||0)+' pts</span><div class="rz-actions"><button class="rz-btn primary" data-boost="'+esc(b.id)+'">Complete boost</button><a class="rz-btn" href="'+esc(b.url)+'" target="_blank" rel="noopener">Open</a></div></div>';
  }).join("");
  if(!rows)rows="<div class='rz-empty'>No active boosts yet.</div>";
  return card("BOOSTS","<h2>Creator Boost Network</h2><p class='rz-muted'>Fund creator actions with RIZORA points.</p>"+
    "<form id='boostForm'><input id='boostUsername' class='rz-input' placeholder='Creator username' required><select id='boostPlatform' class='rz-input'><option>tiktok</option><option>instagram</option><option>x</option><option>youtube</option><option>facebook</option></select><select id='boostAction' class='rz-input'><option>follow</option><option>like</option><option>subscribe</option><option>view</option></select><input id='boostUrl' class='rz-input' placeholder='https://...' required><input id='boostReward' class='rz-input' type='number' min='1' max='100' value='5'><input id='boostQuantity' class='rz-input' type='number' min='1' max='500' value='10'><button class='rz-btn primary'>Create boost</button><div id='boostError' class='rz-error'></div></form>"+
    "<div class='rz-feed'>"+rows+"</div>");
}
function officialView(){
  var rows=(state.official||[]).map(function(p){
    var linksData=p.links||p||{},links="";
    if(linksData.website)links+='<a class="rz-btn" href="/info">INFO</a>';
    if(linksData.tiktok)links+='<a class="rz-btn" href="'+esc(linksData.tiktok)+'" target="_blank" rel="noopener noreferrer">TikTok</a>';
    if(linksData.instagram)links+='<a class="rz-btn" href="'+esc(linksData.instagram)+'" target="_blank" rel="noopener noreferrer">Instagram</a>';
    if(linksData.x)links+='<a class="rz-btn" href="'+esc(linksData.x)+'" target="_blank" rel="noopener noreferrer">X</a>';
    return '<div class="rz-card"><div class="rz-post-head">'+avatar(p)+'<div><strong>'+esc(p.displayName||p.username)+'</strong><div class="rz-mini rz-profile-handle">@'+esc(p.publicUsername||p.username)+verified(p)+'</div></div></div><div class="rz-actions">'+links+"</div></div>";
  }).join("");
  if(!rows)rows="<div class='rz-empty'>Official identities are loading.</div>";
  return card("OFFICIAL","<h2>Verified RIZORA identities</h2><p class='rz-muted'>Official platform and verified creator profiles.</p><div class='rz-feed'>"+rows+"</div>");
}
function adminView(){
  var productOperator=!!(state.user&&(state.user.role==="super_admin"||(String(state.user.username||"").toLowerCase()==="favour"&&state.user.role==="admin"&&state.user.restrictedAdmin===true)));
  if(!productOperator){
    return card("ACCESS","<h2>Product operations</h2><p class='rz-muted'>This workspace is available to authorised RIZORA administrators.</p>");
  }
  setTimeout(function(){
    if(window.RizoraOwnerCommandCenter&&typeof window.RizoraOwnerCommandCenter.mount==="function"){
      window.RizoraOwnerCommandCenter.mount("#rzAdminRootMount");
    }
  },0);
  return '<div id="rzAdminRootMount" aria-live="polite"><div class="rz-cmd-empty">Loading owner command center…</div></div>';
}


function wireBoosts(){
  $("boostForm").onsubmit=async function(e){
    e.preventDefault();
    try{
      await api("/api/boosts/create",{method:"POST",body:JSON.stringify({username:$("boostUsername").value,platform:$("boostPlatform").value,action:$("boostAction").value,url:$("boostUrl").value,reward:Number($("boostReward").value),maxCompletions:Number($("boostQuantity").value)})});
      toast("Boost created.");load();
    }catch(err){$("boostError").textContent=err.message;}
  };
  document.querySelectorAll("[data-boost]").forEach(function(b){
    b.onclick=function(){
      api("/api/boosts/complete",{method:"POST",body:JSON.stringify({boostId:b.getAttribute("data-boost")})}).then(load).catch(function(e){toast(e.message);});
    };
  });
}
function wireAdmin(){
  if($("adminRefresh"))$("adminRefresh").onclick=load;
  var updateForm=$("rzPlatformUpdateForm");if(updateForm)updateForm.onsubmit=async function(event){event.preventDefault();var status=$("rzPlatformUpdateStatus"),file=$("rzPlatformUpdateFile")&&$("rzPlatformUpdateFile").files[0],button=updateForm.querySelector('button[type="submit"]'),media=null;if(button)button.disabled=true;try{if(file){if(typeof window.RIZORA_UPLOAD_FILE!=="function")throw new Error("Secure media upload is still loading. Try again.");media=await window.RIZORA_UPLOAD_FILE(file,status);}var result=await api("/api/v2/admin/updates",{method:"POST",body:JSON.stringify({title:updateForm.elements.title.value,message:updateForm.elements.message.value,mediaId:media&&media.id||""})});if(status)status.textContent="Update published and added to user notifications.";toast("RIZORA update published.");load();}catch(error){if(status)status.textContent=error.message||"Update could not be published.";if(button)button.disabled=false;}};
  document.querySelectorAll("[data-social-review]").forEach(function(button){button.onclick=async function(){var id=button.getAttribute("data-social-review"),decision=button.getAttribute("data-decision");button.disabled=true;try{await api("/api/social/tasks/review",{method:"POST",body:JSON.stringify({completionId:id,decision:decision})});toast(decision==="approve"?"Mission proof approved and points credited.":"Proof declined. Creator can submit clearer evidence.");load();}catch(error){button.disabled=false;toast(error.message||"Review could not be saved.");}};});
  document.querySelectorAll("[data-recover]").forEach(function(b){
    b.onclick=async function(){
      try{
        await api("/api/v2/admin/users/"+encodeURIComponent(b.getAttribute("data-recover"))+"/recover",{method:"POST",body:JSON.stringify({resetWarnings:false})});
        toast("Account restored.");load();
      }catch(e){toast(e.message);}
    };
  });
  document.querySelectorAll("[data-badge-user]").forEach(function(button){button.onclick=async function(){var row=button.closest(".rz-admin-user"),select=row&&row.querySelector("[data-badge-select]");button.disabled=true;try{await api("/api/v2/admin/users/"+encodeURIComponent(button.getAttribute("data-badge-user"))+"/badge",{method:"POST",body:JSON.stringify({type:select?select.value:""})});toast("Profile badge updated.");load();}catch(error){toast(error.message||"Badge could not be assigned.");button.disabled=false;}};});
  document.querySelectorAll("[data-grant]").forEach(function(b){
    b.onclick=async function(){
      try{
        await api("/api/superadmin/verification/action",{method:"POST",body:JSON.stringify({requestId:b.getAttribute("data-grant"),action:"approve"})});
        toast("Verification granted.");load();
      }catch(e){toast(e.message);}
    };
  });
}


function wireOpportunities(){
  document.querySelectorAll("[data-opportunity]").forEach(function(b){b.onclick=function(){api("/api/v2/opportunities/"+b.getAttribute("data-opportunity")+"/apply",{method:"POST",body:"{}"}).then(function(){toast("Application submitted.");load();}).catch(function(e){toast(e.message);});};});
}
function wirePeopleTagComposer(){
  var editor=$("postMediaEditor"),preview=editor&&editor.querySelector("[data-media-preview]"),search=$("postTagSearch"),results=$("postTagResults"),status=$("postTagStatus"),queue=$("postTagQueue");
  if(!editor||!preview||!search||!results||!status||!queue)return;
  if(!Array.isArray(state.composerPeopleTags))state.composerPeopleTags=[];
  var timer=null,sequence=0,drag=null;
  function setStatus(message){status.textContent=message||"";}
  function renderQueue(){
    queue.innerHTML=(state.composerPeopleTags||[]).map(function(tag,index){return '<div class="rz-tag-queue-item"><span>@'+esc(tag.username||"creator")+'</span><button type="button" class="rz-text-action" data-remove-composer-tag="'+index+'">Remove</button></div>';}).join("")||'<p class="rz-mini">No people tagged yet.</p>';
    syncComposerPeopleTags(editor);
    queue.querySelectorAll("[data-remove-composer-tag]").forEach(function(button){button.onclick=function(){state.composerPeopleTags.splice(Number(button.getAttribute("data-remove-composer-tag")),1);renderQueue();};});
  }
  function positionFor(event,media){var rect=media.getBoundingClientRect();return{x:Math.round(Math.max(0,Math.min(100,(event.clientX-rect.left)/rect.width*100))*10)/10,y:Math.round(Math.max(0,Math.min(100,(event.clientY-rect.top)/rect.height*100))*10)/10};}
  search.oninput=function(){var q=String(search.value||"").trim().replace(/^@/,"");if(timer)clearTimeout(timer);if(q.length<1){results.innerHTML="";return;}var request=++sequence;timer=setTimeout(async function(){try{var data=await api("/api/v2/tagging/search?q="+encodeURIComponent(q));if(request!==sequence)return;results.innerHTML=(data.users||[]).map(function(person){var username=person.publicUsername||person.username;return '<button type="button" class="rz-tag-search-result" data-tag-user="'+esc(person.id)+'" data-tag-username="'+esc(username)+'" data-tag-name="'+esc(person.displayName||username)+'"><span>'+avatar(person)+'</span><span><strong>'+esc(person.displayName||username)+'</strong><small>@'+esc(username)+'</small></span></button>';}).join("")||'<p class="rz-mini">No creators you can tag matched that search.</p>';results.querySelectorAll("[data-tag-user]").forEach(function(button){button.onclick=function(){state.pendingPeopleTag={userId:button.getAttribute("data-tag-user"),username:button.getAttribute("data-tag-username"),displayName:button.getAttribute("data-tag-name")};setStatus("Tap the photo or video to place @"+state.pendingPeopleTag.username+".");search.value="";results.innerHTML="";var details=$("postTagPeople");if(details)details.open=true;};});}catch(error){results.innerHTML='<p class="rz-error">'+esc(error.message||"Creator search is unavailable.")+'</p>';}} ,180);};
  preview.addEventListener("pointerdown",function(event){var marker=event.target.closest("[data-composer-tag-index]");if(!marker)return;event.preventDefault();event.stopPropagation();var index=Number(marker.getAttribute("data-composer-tag-index")),media=marker.closest(".rz-post-media");if(!media)return;drag={index:index,marker:marker,media:media,moved:false,pointerId:event.pointerId};if(marker.setPointerCapture)marker.setPointerCapture(event.pointerId);});
  preview.addEventListener("pointermove",function(event){if(!drag||drag.pointerId!==event.pointerId)return;var point=positionFor(event,drag.media),tag=state.composerPeopleTags[drag.index];if(!tag)return;if(Math.abs(point.x-Number(tag.x))>1||Math.abs(point.y-Number(tag.y))>1)drag.moved=true;tag.x=point.x;tag.y=point.y;drag.marker.style.left=point.x+"%";drag.marker.style.top=point.y+"%";});
  preview.addEventListener("pointerup",function(event){if(!drag||drag.pointerId!==event.pointerId)return;var finished=drag;drag=null;if(!finished.moved)state.composerPeopleTags.splice(finished.index,1);renderQueue();});
  preview.addEventListener("pointercancel",function(){drag=null;});
  preview.addEventListener("click",function(event){if(event.target.closest("[data-composer-tag-index]"))return;if(!state.pendingPeopleTag)return;var visual=event.target.closest(".rz-post-media img, .rz-post-media video");if(!visual)return;var media=visual.closest(".rz-post-media"),point=positionFor(event,media),pending=state.pendingPeopleTag,existing=(state.composerPeopleTags||[]).find(function(tag){return tag.userId===pending.userId;});if(existing){existing.x=point.x;existing.y=point.y;}else{state.composerPeopleTags.push({userId:pending.userId,username:pending.username,x:point.x,y:point.y});}state.pendingPeopleTag=null;event.preventDefault();event.stopPropagation();setStatus("Tag placed. You can drag it to move it.");renderQueue();});
  renderQueue();
}
function postTime(value){var date=new Date(value);if(!value||!Number.isFinite(date.getTime()))return "";var minutes=Math.max(0,Math.floor((Date.now()-date.getTime())/60000));if(minutes<1)return "now";if(minutes<60)return minutes+"m ago";var hours=Math.floor(minutes/60);if(hours<24)return hours+"h ago";var days=Math.floor(hours/24);if(days<7)return days+"d ago";return chatTime(value,true);}
function post(p){
  var pollHtml="";
  if(p.poll){
    var total=(p.poll.options||[]).reduce(function(sum,o){return sum+Number(o.votes||0);},0);
    pollHtml='<div class="rz-card" style="margin:12px 0"><strong>'+esc(p.poll.question||"Poll")+'</strong>'+
      (p.poll.options||[]).map(function(o){
        var pct=total?Math.round(Number(o.votes||0)*100/total):0;
        return '<button class="rz-poll-option" data-poll-vote="'+esc(p.id)+'" data-poll-option="'+esc(o.id)+'" style="display:block;width:100%;text-align:left;margin-top:7px;padding:10px;border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.03);color:inherit">'+
          '<strong>'+esc(o.label)+'</strong><span class="rz-mini"> · '+pct+'% · '+Number(o.votes||0)+' vote(s)</span></button>';
      }).join("")+'</div>';
  }
  var authorHandle=String(p.author&& (p.author.publicUsername||p.author.username)||"creator"),authorUrl="/creator/"+encodeURIComponent(authorHandle)+"/";
  var collabHtml=(p.collaborators||[]).length
    ? '<div class="rz-mini" style="margin-top:7px">With '+(p.collaborators||[]).map(function(x){return '@'+esc(x.publicUsername||x.username);}).join(", ")+'</div>'
    : "";
  return '<article class="rz-card"><div class="rz-post-head">'+avatar(p.author)+'<div><a class="rz-post-author" href="'+authorUrl+'"><strong>'+esc(p.author.displayName||p.author.username||"Creator")+'</strong></a><div class="rz-mini rz-profile-handle"><a class="rz-post-author-handle" href="'+authorUrl+'">@'+esc(authorHandle)+"</a>"+verified(p.author)+"</div>"+'<time class="rz-mini" datetime="'+esc(p.createdAt||"")+'">'+esc(postTime(p.createdAt))+'</time>'+collabHtml+"</div></div><div class='rz-post-body'>"+esc(p.text||"")+"</div>"+(p.aiAssisted?'<span class="rz-badge">AI-assisted</span>':"")+renderMedia(p.mediaUrl,p.mediaStyle,false,p.peopleTags)+pollHtml+"<div class='rz-tags'>"+(p.hashtags||[]).map(function(t){return '<button type="button" class="rz-tag" data-hashtag="'+esc(t)+'">#'+esc(t)+"</button>";}).join("")+"</div><div class='rz-post-actions'><button type='button' class='rz-post-action' data-like='"+p.id+"' aria-label='Like post' title='Like'><span class='rz-post-heart-emoji' aria-hidden='true'>❤️</span><span>"+Number((p.metrics||{}).likes||0)+"</span></button><button type='button' class='rz-post-action' data-comment='"+p.id+"' aria-label='Comment on post' title='Comment'><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M20 11.5a7.7 7.7 0 0 1-8 7.5 8.6 8.6 0 0 1-3.6-.8L4 19l1.1-3.3A7.2 7.2 0 0 1 4 11.5 7.7 7.7 0 0 1 12 4a7.7 7.7 0 0 1 8 7.5Z'/></svg><span>"+Number((p.metrics||{}).comments||0)+"</span></button><button type='button' class='rz-post-action' data-save='"+p.id+"' aria-label='Save post' title='Save'><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8V21l-6-4-6 4V4.8Z'/></svg><span>"+Number((p.metrics||{}).saves||0)+"</span></button><button type='button' class='rz-post-action' data-share-post='"+p.id+"' aria-label='Share post' title='Share'><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M15 7 20 12l-5 5'/><path d='M20 12H9a5 5 0 0 0-5 5v2'/><path d='M9 4h3'/></svg><span>Share</span></button>"+(state.user&&String(state.user.id)===String(p.userId)?'<button type="button" class="rz-post-action rz-post-edit" data-edit-post="'+esc(p.id)+'">Edit</button>':(state.user?'<button type="button" class="rz-post-action" data-report-post="'+esc(p.id)+'" aria-label="Report content">Report</button>':""))+"</div></article>";
}
async function openEditPost(postId){
  var old=document.getElementById("rzEditPostModal");if(old)old.remove();
  var pools=[state.feed,state.profilePosts,state.discover&&state.discover.posts,state.hashtagDetail&&state.hashtagDetail.posts,state.search&&state.search.posts];
  var item=null;pools.forEach(function(pool){(Array.isArray(pool)?pool:[]).forEach(function(postItem){if(String(postItem.id)===String(postId))item=postItem;});});
  if(!item||!state.user||String(item.userId)!==String(state.user.id)){toast("Only the author can edit this post.");return;}
  var wrap=document.createElement("div");wrap.id="rzEditPostModal";wrap.className="rz-overlay";
  wrap.innerHTML='<section class="rz-modal rz-edit-post-dialog" role="dialog" aria-modal="true" aria-labelledby="rzEditPostHeading" tabindex="-1"><div class="rz-section-title"><div><div class="rz-kicker">EDIT POST</div><h2 id="rzEditPostHeading">Update your post</h2></div><button type="button" class="rz-btn" id="rzEditPostClose" aria-label="Close edit post">Close</button></div><form id="rzEditPostForm"><label class="rz-label" for="rzEditPostText">Caption</label><textarea id="rzEditPostText" class="rz-textarea" maxlength="4000">'+esc(item.text||"")+'</textarea><input id="rzEditPostMedia" type="hidden" value="'+esc(item.mediaUrl||"")+'">'+(item.mediaUrl?'<div class="rz-edit-current-media">'+renderMedia(item.mediaUrl)+'</div>':"")+'<div class="rz-media-picker"><label class="rz-label" for="rzEditPostMediaFile">Replace media</label><input id="rzEditPostMediaFile" class="rz-media-file" type="file" accept="image/*,video/*,audio/*"><div id="rzEditPostMediaStatus" class="rz-media-status" role="status" aria-live="polite"></div></div>'+postMediaEditor(item.mediaUrl,item.mediaStyle,"rzEditPostMediaEditor")+'<div class="rz-actions"><button type="button" class="rz-btn" id="rzEditPostRemoveMedia">Remove media</button><button type="button" class="rz-btn" id="rzEditPostCancel">Cancel</button><button type="submit" class="rz-btn primary">Save changes</button></div><div id="rzEditPostError" class="rz-error" role="alert"></div></form></section>';
  document.body.appendChild(wrap);
  var close=function(){wrap.remove();};
  wrap.querySelector("#rzEditPostClose").onclick=close;
  wrap.querySelector("#rzEditPostCancel").onclick=close;
  wrap.onclick=function(event){if(event.target===wrap)close();};
  wrap.querySelector("#rzEditPostRemoveMedia").onclick=function(){var media=wrap.querySelector("#rzEditPostMedia");if(media){media.value="";media.dispatchEvent(new Event("change"));}var status=wrap.querySelector("#rzEditPostMediaStatus");if(status)status.textContent="Attached media will be removed when you save.";};
  bindMediaPicker("rzEditPostMediaFile","rzEditPostMediaStatus","rzEditPostMedia");
  wirePostMediaEditor("rzEditPostMediaEditor","rzEditPostMedia");
  var dialog=wrap.querySelector(".rz-edit-post-dialog");if(dialog)dialog.focus();
  wrap.querySelector("#rzEditPostForm").onsubmit=async function(event){
    event.preventDefault();var error=wrap.querySelector("#rzEditPostError");error.textContent="";
    try{await api("/api/v2/posts/"+encodeURIComponent(postId),{method:"PATCH",body:JSON.stringify({text:wrap.querySelector("#rzEditPostText").value,mediaUrl:wrap.querySelector("#rzEditPostMedia").value,mediaStyle:JSON.parse(wrap.querySelector("[data-media-style-value]").value||"{}")})});close();toast("Post updated.");await load();}
    catch(saveError){error.textContent=saveError.message||"Post could not be updated.";}
  };
}
window.RIZORA_EDIT_POST=openEditPost;

async function openComments(postId,sortMode){
  var old=$("rzCommentsModal");if(old)old.remove();
  try{
    var activeSort=sortMode==="top"?"top":"newest",d=await api("/api/v2/posts/"+encodeURIComponent(postId)+"/comments?sort="+activeSort),comments=d.comments||[];
    var wrap=document.createElement("div");wrap.id="rzCommentsModal";wrap.className="rz-comments-overlay";
    function commentHtml(c,depth){
      var pad=Math.min(Number(depth||0),3)*18;
      var audio="";
      if(c.mediaUrl){
        audio='<audio controls preload="metadata" style="width:100%;margin-top:8px" data-rz-media-src="'+esc(c.mediaUrl)+'"></audio>';
      }
      var commentActions='<div class="rz-comment-actions"><button type="button" class="rz-comment-link" data-comment-action="like" data-comment-id="'+esc(c.id)+'" aria-pressed="'+(c.liked?"true":"false")+'">'+(c.liked?"Liked":"Like")+' · '+Number(c.likes||0)+'</button><button type="button" class="rz-comment-link" data-comment-reply="'+esc(c.id)+'" data-comment-user="'+esc(c.author&&(c.author.publicUsername||c.author.username)||"creator")+'">Reply</button>'+(d.viewerIsPostOwner&&depth===0?'<button type="button" class="rz-comment-link" data-comment-action="'+(c.pinned?"unpin":"pin")+'" data-comment-id="'+esc(c.id)+'">'+(c.pinned?"Unpin":"Pin")+'</button>':"")+(c.canDelete?'<button type="button" class="rz-comment-link" data-comment-action="delete" data-comment-id="'+esc(c.id)+'">Delete</button>':"")+(state.user&&c.author&&String(c.author.id)!==String(state.user.id)?'<button type="button" class="rz-comment-link" data-report-comment="'+esc(c.id)+'">Report</button>':"")+'</div>';
      return '<article class="rz-comment-row'+(c.pinned?" is-pinned":"")+'" style="--rz-comment-depth:'+pad+'px">'+(c.pinned?'<div class="rz-comment-pinned">Pinned</div>':"")+'<div class="rz-comment-byline"><strong>'+esc(c.author&&c.author.displayName||c.author&&c.author.username||"Creator")+'</strong> <span class="rz-mini">@'+esc(c.author&&(c.author.publicUsername||c.author.username)||"")+'</span> <time class="rz-mini">'+esc(postTime(c.createdAt))+'</time></div>'+(c.text?'<div class="rz-comment-text">'+esc(c.text)+'</div>':"")+(c.messageType==="voice"?'<div class="rz-mini">Voice comment</div>':"")+audio+commentActions+(c.replies||[]).map(function(r){return commentHtml(r,Number(depth||0)+1);}).join("")+'</article>';
    }
    wrap.innerHTML='<section class="rz-comments-sheet" role="dialog" aria-modal="true" aria-labelledby="rzCommentsHeading"><header class="rz-comments-header"><div><div class="rz-kicker">COMMENTS</div><h2 id="rzCommentsHeading">'+Number(d.total||0)+' comments</h2></div><div class="rz-comments-tools"><label class="rz-mini" for="rzCommentSort">Sort</label><select id="rzCommentSort" class="rz-comment-sort"><option value="top"'+(activeSort==="top"?" selected":"")+'>Top</option><option value="newest"'+(activeSort==="newest"?" selected":"")+'>Newest</option></select><button type="button" id="rzCommentsClose" class="rz-comment-link">Close</button></div></header><div class="rz-comments-list">'+(comments.length?comments.map(function(c){return commentHtml(c,0);}).join(""):'<div class="rz-comments-empty">No comments yet. Be the first to comment.</div>')+'</div><form id="rzCommentForm" class="rz-comment-form" data-post-id="'+esc(postId)+'"><textarea id="rzCommentText" class="rz-textarea" maxlength="1000" placeholder="Write a comment..."></textarea><div class="rz-comment-submit-row"><div id="rzCommentStatus" class="rz-error" role="alert"></div><button type="submit" class="rz-btn primary">Comment</button></div></form></section>';
    document.body.appendChild(wrap);
    wrap.querySelector("#rzCommentsClose").onclick=function(){wrap.remove();};
    wrap.onclick=function(e){if(e.target===wrap)wrap.remove();};
    wrap.querySelector("#rzCommentSort").onchange=function(event){openComments(postId,event.target.value);};
    wrap.querySelector("#rzCommentForm").onsubmit=async function(e){
      e.preventDefault();var text=wrap.querySelector("#rzCommentText").value.trim();if(!text)return;
      try{var parentId=wrap.querySelector("#rzCommentForm").getAttribute("data-comment-parent")||null;await api("/api/v2/posts/"+encodeURIComponent(postId)+"/comment",{method:"POST",body:JSON.stringify({text:text,parentId:parentId})});await openComments(postId,activeSort);}catch(err){wrap.querySelector("#rzCommentStatus").textContent=err.message;}
    };
    wrap.querySelectorAll("[data-report-comment]").forEach(function(button){button.onclick=function(){if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.report)window.RIZORA_CONTROL_CENTER.report("comment",button.getAttribute("data-report-comment"),"comment");else wrap.querySelector("#rzCommentStatus").textContent="Reporting is temporarily unavailable.";};});
    wrap.querySelectorAll("[data-comment-action]").forEach(function(button){button.onclick=async function(){var action=button.getAttribute("data-comment-action"),commentId=button.getAttribute("data-comment-id");if(action==="delete"&&!window.confirm("Delete this comment and its replies?"))return;button.disabled=true;try{await api("/api/v2/posts/"+encodeURIComponent(postId)+"/comments/"+encodeURIComponent(commentId)+"/action",{method:"POST",body:JSON.stringify({action:action})});await openComments(postId,activeSort);load();}catch(error){button.disabled=false;wrap.querySelector("#rzCommentStatus").textContent=error.message||"Comment action could not be completed.";}};});
     if(window.RIZORA_VOICE_WIRE)window.RIZORA_VOICE_WIRE();
    wrap.querySelectorAll("[data-comment-reply]").forEach(function(btn){btn.onclick=function(){
      var form=wrap.querySelector("#rzCommentForm"),parentId=btn.getAttribute("data-comment-reply"),username=btn.getAttribute("data-comment-user")||"creator";
      if(!form)return;
      if(form.getAttribute("data-comment-parent")===parentId){
        form.removeAttribute("data-comment-parent");
        wrap.querySelector("#rzCommentText").placeholder="Write a comment...";
        btn.classList.remove("primary");
        return;
      }
      form.setAttribute("data-comment-parent",parentId);
      wrap.querySelector("#rzCommentText").placeholder="Reply to @"+username+"...";
      wrap.querySelector("#rzCommentText").focus();
      wrap.querySelectorAll("[data-comment-reply]").forEach(function(x){x.classList.remove("primary");});
      btn.classList.add("primary");
    };});
  }catch(err){toast(err.message);}
}
window.RIZORA_REOPEN_COMMENTS=openComments;

function task(t){
  var locked=t.locked===true;
  var destination={rizora_create:["create","Create a post"],rizora_profile:["profile","Complete profile"],rizora_explore:["discover","Explore Discover"],rizora_invite:["referrals","Open referrals"]}[t.id],actions=destination?'<button type="button" class="rz-btn" data-task-open="'+destination[0]+'">'+destination[1]+'</button>':'';
  if(t.id==="rizora_share")actions+='<button type="button" class="rz-btn" data-task-share="'+esc(t.id)+'">Share RIZORA</button>';
  else if(/^https:\/\//i.test(String(t.url||"")))actions+='<a class="rz-btn" href="'+esc(t.url)+'" target="_blank" rel="noopener noreferrer">Open mission ↗</a>';
  return '<div class="rz-card rz-task"><strong>'+esc(t.title)+"</strong><div>"+esc(t.description||"")+"</div><span class='rz-points'>+"+Number(t.points||t.reward||0)+" pts</span>"+(locked?"<div class='rz-mini'>Locked until your 7-minute task cooldown ends.</div>":"")+"<div class='rz-actions'>"+actions+"<button class='rz-btn primary' data-task='"+esc(t.id)+"'"+(locked?" disabled":"")+">"+(locked?"Locked":"Start task")+"</button></div></div>";
}
function socialTask(t){
  var locked=Number(t.cooldownMs||0)>0||t.completed===true;
  var pending=t.completionStatus==="pending",approved=t.completionStatus==="approved",rejected=t.completionStatus==="rejected";
  var status=pending?"Your screenshot is in the review queue.":approved?"Approved · points added.":rejected?"Proof declined. Upload a clearer screenshot to try again.":Number(t.cooldownMs||0)>0?"Available again when the cooldown ends.":"Open the mission, complete it, then upload a screenshot for review.";
  var url=/^https?:\/\//i.test(String(t.url||""))?esc(t.url):"";
  var proofControls=locked?"":'<label class="rz-proof-upload">Screenshot proof<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-social-proof-file="'+esc(t.id)+'"><span>PNG, JPG or WebP</span></label><input type="hidden" data-social-proof-id><small class="rz-media-status" data-social-proof-status role="status" aria-live="polite"></small>';
  return '<article class="rz-card rz-task rz-social-task"><div class="rz-social-task-heading"><strong>'+esc(t.title)+'</strong><span class="rz-points">+'+Number(t.reward||0)+' pts</span></div><div>'+esc(t.description||"")+'</div>'+(url?'<a class="rz-btn rz-mission-link" href="'+url+'" target="_blank" rel="noopener noreferrer">Open mission ↗</a>':"")+'<div class="rz-social-task-status">'+esc(status)+'</div>'+proofControls+'<button class="rz-btn primary" data-social="'+esc(t.id)+'"'+(locked?" disabled":" disabled")+'>'+(pending?"Under review":approved?"Approved":Number(t.cooldownMs||0)>0?"On cooldown":"Submit proof")+'</button></article>';
}
function wire(){
  document.querySelectorAll("[data-dismiss-first-win]").forEach(function(button){button.onclick=function(){state.firstPublish=null;view();wire();};});
  document.querySelectorAll("[data-creator-lane]").forEach(function(button){button.onclick=async function(){
    var lane=button.getAttribute("data-creator-lane");button.disabled=true;
    try{var result=await api("/api/v2/activation",{method:"PATCH",body:JSON.stringify({creatorLane:lane})});state.activation=result.activation||state.activation;view();wire();}
    catch(error){toast(error.message||"Creator category could not be saved.");button.disabled=false;}
  };});
  document.querySelectorAll("[data-edit-post]").forEach(function(button){var actions=button.parentElement;if(!actions)return;var id=button.getAttribute("data-edit-post"),item=null;[state.feed,state.profilePosts,state.discover&&state.discover.posts,state.hashtagDetail&&state.hashtagDetail.posts,state.search&&state.search.posts].forEach(function(pool){(Array.isArray(pool)?pool:[]).forEach(function(postItem){if(String(postItem.id)===String(id))item=postItem;});});var createdAt=item&&new Date(item.createdAt||0).getTime(),editable=Number.isFinite(createdAt)&&Date.now()-createdAt<=48*60*60*1000;if(!editable){button.remove();}else{button.setAttribute("aria-label","Edit post (available for 48 hours after publishing)");button.onclick=function(){openEditPost(id);};}if(!actions.querySelector("[data-delete-post]")){var remove=document.createElement("button");remove.type="button";remove.className="rz-post-action rz-post-delete";remove.setAttribute("data-delete-post",id);remove.textContent="Delete";actions.appendChild(remove);}});
  document.querySelectorAll("[data-delete-post]").forEach(function(button){button.onclick=async function(){var id=button.getAttribute("data-delete-post");if(!window.confirm("Delete this post? You can do this at any time."))return;button.disabled=true;try{var result=await api("/api/v2/posts/"+encodeURIComponent(id),{method:"DELETE"});if(result&&result.stats){state.analytics=Object.assign({},state.analytics||{},result.stats);state.user=Object.assign({},state.user||{},result.stats);window.RIZORA_CURRENT_USER=state.user;}toast("Post deleted. Your creator counts have been updated.");await load();}catch(error){button.disabled=false;toast(error.message||"Post could not be deleted.");}};});
  document.querySelectorAll(".rz-tags [data-hashtag]").forEach(function(button){button.onclick=function(){openDiscoverHashtag(button.getAttribute("data-hashtag"));};});
  document.querySelectorAll("[data-profile-workflow]").forEach(function(button){button.onclick=function(){var action=button.getAttribute("data-profile-workflow"),opened=false;try{if(action==="series"&&window.RIZORA_SERIES&&window.RIZORA_SERIES.open){window.RIZORA_SERIES.open();opened=true;}else if(action==="ads"&&window.RIZORA_BUSINESS&&window.RIZORA_BUSINESS.ads){window.RIZORA_BUSINESS.ads();opened=true;}else if(action==="membership"&&window.RIZORA_BUSINESS&&window.RIZORA_BUSINESS.freeMembership){window.RIZORA_BUSINESS.freeMembership();opened=true;}else if(action==="gift"&&window.RIZORA_BUSINESS&&window.RIZORA_BUSINESS.membershipGift){window.RIZORA_BUSINESS.membershipGift();opened=true;}else if(action==="events"&&window.RIZORA_EVENTS&&window.RIZORA_EVENTS.open){window.RIZORA_EVENTS.open();opened=true;}else if(action==="feeds"&&window.RIZORA_LABS&&window.RIZORA_LABS.feeds){window.RIZORA_LABS.feeds();opened=true;}}catch(error){toast(error.message||"Creator tool could not open.");return;}if(!opened)toast("This creator tool is loading. Try again in a moment.");};});
  document.querySelectorAll("[data-onboarding-follow]").forEach(function(b){b.onclick=function(){var username=b.getAttribute("data-onboarding-follow");api("/api/v2/onboarding/follow",{method:"POST",body:JSON.stringify({username:username})}).then(function(d){toast("Followed @"+d.username+" · +"+d.awarded+" pts");load();}).catch(function(e){toast(e.message);});};});
  document.querySelectorAll("[data-publish-trial]").forEach(function(button){button.onclick=async function(){
    var id=button.getAttribute("data-publish-trial");button.disabled=true;
    try{await api("/api/v2/posts/"+encodeURIComponent(id)+"/trial/publish",{method:"POST"});toast("Trial Post published to your profile.");load();}
    catch(error){button.disabled=false;toast(error.message||"Trial Post could not be published.");}
  };});
  document.querySelectorAll("[data-go]").forEach(function(b){b.onclick=function(){navigateView(b.getAttribute("data-go"));};});
  document.querySelectorAll("[data-open-music]").forEach(function(b){b.onclick=function(){if(window.RIZORA_STUDIO_PAGE&&window.RIZORA_STUDIO_PAGE.open){window.RIZORA_STUDIO_PAGE.open(b.getAttribute("data-studio-feature")||"beats");return;}if(window.RIZORA_GOTO){window.RIZORA_GOTO("studio");window.setTimeout(function(){if(window.RIZORA_STUDIO_PAGE&&window.RIZORA_STUDIO_PAGE.open)window.RIZORA_STUDIO_PAGE.open(b.getAttribute("data-studio-feature")||"beats");else if(window.RIZORA_MUSIC&&window.RIZORA_MUSIC.open)window.RIZORA_MUSIC.open();},300);return;}if(window.RIZORA_MUSIC&&window.RIZORA_MUSIC.open){window.RIZORA_MUSIC.open();}else{toast("Music Studio is unavailable. Refresh RIZORA and try again.");}};});
  document.querySelectorAll("[data-feature-slide]").forEach(function(button){button.onclick=function(){var rail=document.querySelector(".rz-feature-showcase-rail");if(!rail)return;var direction=button.getAttribute("data-feature-slide")==="next"?1:-1;rail.scrollBy({left:direction*Math.max(rail.clientWidth*.82,260),behavior:"smooth"});};});
  document.querySelectorAll(".rz-template-card").forEach(function(card){card.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();card.click();}});});
  if(state.view==="studio"&&window.RIZORA_STUDIO_PAGE&&typeof window.RIZORA_STUDIO_PAGE.wire==="function")window.RIZORA_STUDIO_PAGE.wire($("content"));
  if(state.view==="create"){
    var openDiscover=$("openDiscoverFeed");if(openDiscover)openDiscover.onclick=function(){state.discoverCategory="for-you";state.feedTab="for-you";state.feedOffset=0;state.feed=[];state.activeHashtag="";state.hashtagDetail=null;state.focusedPostId="";state.focusedPost=null;state.query="";state.search=null;navigateView("discover");};
    $("postForm").onsubmit=async function(e){
      e.preventDefault();
      var text=$("postText").value.trim(),mediaUrl=$("postMedia").value.trim(),peopleTags=(state.composerPeopleTags||[]).map(function(tag){return {userId:tag.userId,x:tag.x,y:tag.y};}),aiAssisted=$("postAiAssisted")&&$("postAiAssisted").checked,trialPost=$("postTrial")&&$("postTrial").checked,mediaStyle=JSON.parse($("postMediaEditor").querySelector("[data-media-style-value]").value||"{}"),schedule=$("postSchedule").value.trim(),pollQuestion=$("postPollQuestion").value.trim(),pollOptions=[$("postPollOption1").value.trim(),$("postPollOption2").value.trim(),$("postPollOption3").value.trim(),$("postPollOption4").value.trim()].filter(Boolean),collab=$("postCollab").value.trim().replace(/^@/,"");
      $("postError").textContent="";$("postStatus").textContent="";
      var publishAttempted=false,wasFirstPublish=false;
      try{
        if(trialPost&&(schedule||pollQuestion||collab))throw new Error("Trial Posts cannot be scheduled, combined with polls, or sent as collaboration invites yet. Publish the Trial Post on its own.");
        var created;
        if(schedule){
          if(pollQuestion)throw new Error("Publish the poll now or schedule it as a normal post.");
          var scheduled=await api("/api/v2/schedules",{method:"POST",body:JSON.stringify({text:text,mediaUrl:mediaUrl,mediaStyle:mediaStyle,peopleTags:peopleTags,scheduledFor:new Date(schedule).toISOString()})});
          $("postStatus").textContent="Scheduled for "+new Date(scheduled.schedule.scheduledFor).toLocaleString();
          clearComposerDraft();
        }else if(pollQuestion){
          if(pollOptions.length<2)throw new Error("Add at least two poll options.");
          if(!state.activation){try{var before=await api("/api/v2/activation?anonymousId="+encodeURIComponent(getActivationAnonymousId()));state.activation=before.activation||null;}catch(_){}}
          wasFirstPublish=!(state.activation&&state.activation.activated===true);
          publishAttempted=true;trackActivationEvent("post_publish_started","create");
          var poll=await api("/api/v2/polls",{method:"POST",body:JSON.stringify({text:text,mediaUrl:mediaUrl,mediaStyle:mediaStyle,peopleTags:peopleTags,question:pollQuestion,options:pollOptions.map(function(label){return{label:label};})})});
          created=poll.post;$("postStatus").textContent="Poll published.";
          if(collab&&created){try{await api("/api/v2/posts/"+encodeURIComponent(created.id)+"/collaborators/invite",{method:"POST",body:JSON.stringify({username:collab})});}catch(inviteError){toast("Post published, but the collaboration invitation could not be sent.");}}
        }else{
          if(!state.activation){try{var beforePost=await api("/api/v2/activation?anonymousId="+encodeURIComponent(getActivationAnonymousId()));state.activation=beforePost.activation||null;}catch(_){}}
          wasFirstPublish=!(state.activation&&state.activation.activated===true);
          publishAttempted=true;trackActivationEvent("post_publish_started","create");
          var response=await api("/api/v2/posts",{method:"POST",body:JSON.stringify({text:text,mediaUrl:mediaUrl,mediaStyle:mediaStyle,peopleTags:peopleTags,aiAssisted:aiAssisted,trial:trialPost})});
          created=response.post||response;
          if(collab&&created){try{await api("/api/v2/posts/"+encodeURIComponent(created.id)+"/collaborators/invite",{method:"POST",body:JSON.stringify({username:collab})});}catch(inviteError){toast("Post published, but the collaboration invitation could not be sent.");}}
          $("postStatus").textContent=trialPost?"Trial Post started. Only non-followers can see it for the next 24 hours.":(collab?"Published · collaboration invite sent.":"Published.");
        }
        if(created){
          clearComposerDraft();
          if(!trialPost){
            state.firstPublish={post:created,isFirst:wasFirstPublish===true};
            state.activation=Object.assign({},state.activation||{},{activated:true,firstPostId:state.activation&&state.activation.firstPostId||created.id,firstPostAt:state.activation&&state.activation.firstPostAt||created.createdAt||new Date().toISOString(),publishCount:Number(state.activation&&state.activation.publishCount||0)+1});
            state.feed=[created].concat((state.feed||[]).filter(function(item){return String(item.id)!==String(created.id);}));
          }
        }
        $("postText").value="";$("postMedia").value="";if($("postTrial"))$("postTrial").checked=false;$("postPollQuestion").value="";
        ["1","2","3","4"].forEach(function(n){$("postPollOption"+n).value="";});
        $("postSchedule").value="";$("postCollab").value="";
        if(created){
          state.composerPeopleTags=[];state.pendingPeopleTag=null;state.view=trialPost?"create":"discover";state.query="";state.search=null;state.discoverCategory="for-you";state.feedTab="for-you";state.activeHashtag="";state.focusedPostId="";state.focusedPost=null;
        }
        load();
      }catch(error){
        if(publishAttempted)trackActivationEvent("post_publish_failed","create");
        $("postError").textContent=error.message;
        cacheComposerDraft();
      }
    };bindMediaPicker("postMediaFile","postMediaStatus","postMedia");initializeComposerDraft();wirePostMediaEditor("postMediaEditor","postMedia");wirePeopleTagComposer();$("saveDraft").onclick=function(){persistComposerDraft(true);};$("clearPostOptions").onclick=function(){$("postPollQuestion").value="";["1","2","3","4"].forEach(function(n){$("postPollOption"+n).value="";});$("postSchedule").value="";$("postCollab").value="";if($("postTrial"))$("postTrial").checked=false;queueComposerDraftSave();};
  }
  if(state.view==="discover"){
    document.querySelectorAll("[data-feed-topic]").forEach(function(input){input.onchange=async function(){
      var selected=Array.from(document.querySelectorAll("[data-feed-topic]:checked")).map(function(item){return item.getAttribute("data-feed-topic");});
      var previous=Array.isArray(state.feedPreferences)?state.feedPreferences.slice():[];
      state.feedPreferences=selected;
      document.querySelectorAll("[data-feed-topic]").forEach(function(item){item.disabled=true;});
      try{
        var saved=await api("/api/v2/feed/preferences",{method:"PATCH",body:JSON.stringify({topics:selected})});
        state.feedPreferences=Array.isArray(saved.topics)?saved.topics:selected;
        state.feedOffset=0;state.feed=[];
        toast("Your For You feed topics were updated.");
        load();
      }catch(error){
        state.feedPreferences=previous;
        toast(error.message||"Feed preferences could not be saved.");
        renderView();wire();
      }
    };});
    var clearFeedTopics=$("clearFeedTopics");if(clearFeedTopics)clearFeedTopics.onclick=async function(){
      clearFeedTopics.disabled=true;
      try{await api("/api/v2/feed/preferences",{method:"PATCH",body:JSON.stringify({topics:[]})});state.feedPreferences=[];state.feedOffset=0;state.feed=[];toast("Your feed is showing all topics again.");load();}
      catch(error){clearFeedTopics.disabled=false;toast(error.message||"Feed topics could not be cleared.");}
    };
    document.querySelectorAll("[data-discover-category]").forEach(function(b){b.onclick=function(){state.discoverCategory=b.getAttribute("data-discover-category");state.focusedPostId="";state.focusedPost=null;state.activeHashtag="";state.hashtagDetail=null;state.feedTab="for-you";state.feedOffset=0;state.feed=[];load();};});
    document.querySelectorAll("[data-discover-route]").forEach(function(button){button.onclick=function(){var destination=button.getAttribute("data-discover-route");if(destination==="channels"||destination==="creators"){state.discoverCategory=destination==="channels"?"hashtags":"creators";state.query="";state.search=null;state.focusedPostId="";state.focusedPost=null;state.activeHashtag="";state.hashtagDetail=null;load();return;}if(destination==="communities"||destination==="opportunities")navigateView(destination);};});
    document.querySelectorAll("[data-tab]").forEach(function(b){b.onclick=function(){state.feedTab=b.getAttribute("data-tab");state.feedOffset=0;state.feed=[];load();};});
    document.querySelectorAll("[data-discover-banner]").forEach(function(b){b.onclick=function(){showDiscoverBanner(Number(b.getAttribute("data-discover-banner")));};});
    var banner=document.querySelector(".rz-discover-banner"),bannerStartX=null;if(banner){banner.onpointerdown=function(event){bannerStartX=event.clientX;};banner.onpointerup=function(event){if(bannerStartX===null)return;var delta=event.clientX-bannerStartX;bannerStartX=null;if(Math.abs(delta)>42)showDiscoverBanner((state.discoverBannerIndex+(delta<0?1:2))%3);};banner.onpointercancel=function(){bannerStartX=null;};}
    if(state.discoverBannerTimer)clearInterval(state.discoverBannerTimer);
    state.discoverBannerTimer=setInterval(function(){if(state.view==="discover"&&!state.activeHashtag)showDiscoverBanner((state.discoverBannerIndex+1)%3);},3000);
    document.querySelectorAll("[data-hashtag]").forEach(function(b){b.onclick=function(){openDiscoverHashtag(b.getAttribute("data-hashtag"));};});
    document.querySelectorAll("[data-recent-search]").forEach(function(b){b.onclick=function(){var input=$("q");if(input){input.value=b.getAttribute("data-recent-search");runDiscoverSearch(true);}};});
    document.querySelectorAll("[data-follow-user]").forEach(function(b){b.onclick=async function(){b.disabled=true;try{await api("/api/v2/users/"+encodeURIComponent(b.getAttribute("data-follow-user"))+"/follow",{method:"POST",body:"{}"});await load();}catch(error){toast(error.message||"Follow could not be updated.");b.disabled=false;}};});
    document.querySelectorAll("[data-hashtag-follow]").forEach(function(b){b.onclick=async function(){b.disabled=true;try{var result=await api("/api/v2/hashtags/"+encodeURIComponent(b.getAttribute("data-hashtag-follow"))+"/follow",{method:"POST",body:"{}"});if(state.hashtagDetail)state.hashtagDetail.viewerFollowing=result.following;b.textContent=result.following?"Following hashtag":"Follow hashtag";b.setAttribute("aria-pressed",result.following?"true":"false");}catch(error){toast(error.message||"Hashtag follow could not be updated.");}finally{b.disabled=false;}};});
    var searchInput=$("q");
    if(searchInput){searchInput.oninput=function(){if(state.discoverSearchTimer)clearTimeout(state.discoverSearchTimer);state.discoverSearchTimer=setTimeout(function(){runDiscoverSearch(false);},240);};searchInput.onkeydown=function(event){if(event.key==="Enter"){event.preventDefault();if(state.discoverSearchTimer)clearTimeout(state.discoverSearchTimer);runDiscoverSearch(true);}};}
    var clearSearch=$("clearDiscoverSearch");if(clearSearch)clearSearch.onclick=function(){state.query="";state.search=null;state.focusedPostId="";state.focusedPost=null;state.activeHashtag="";state.hashtagDetail=null;state.searchSequence+=1;view();wire();var input=$("q");if(input)input.focus();};
    var clearRecent=$("clearRecentSearches");if(clearRecent)clearRecent.onclick=function(){try{localStorage.removeItem("rizora_recent_searches");}catch(_){}view();wire();};
    var searchButton=$("doSearch");if(searchButton)searchButton.onclick=function(){runDiscoverSearch(true);};
    var createButton=$("createFromDiscover");if(createButton)createButton.onclick=function(){state.focusedPostId="";state.focusedPost=null;navigateView("create");};
    var backHashtag=$("backFromHashtag");if(backHashtag)backHashtag.onclick=function(){state.activeHashtag="";state.hashtagDetail=null;view();wire();};
    var backFromPost=$("backFromDiscoverPost");if(backFromPost)backFromPost.onclick=function(){state.focusedPostId="";state.focusedPost=null;view();wire();};
    document.querySelectorAll("[data-open-post]").forEach(function(b){b.onclick=function(){var id=b.getAttribute("data-open-post"),pools=[state.feed,state.discover&&state.discover.posts,state.hashtagDetail&&state.hashtagDetail.posts,state.search&&state.search.posts];state.focusedPostId=id;state.focusedPost=null;pools.forEach(function(pool){(Array.isArray(pool)?pool:[]).forEach(function(item){if(String(item.id)===String(id))state.focusedPost=item;});});state.discoverCategory="for-you";state.feedTab="trending";state.activeHashtag="";state.hashtagDetail=null;state.query="";state.search=null;load();};});
    var loadMore=$("loadMoreDiscover");if(loadMore)loadMore.onclick=loadMoreDiscover;
    document.querySelectorAll("[data-like]").forEach(function(b){b.onclick=function(){api("/api/v2/posts/"+b.getAttribute("data-like")+"/like",{method:"POST"}).then(load).catch(function(e){toast(e.message);});}});
    document.querySelectorAll("[data-comment]").forEach(function(b){b.onclick=function(){openComments(b.getAttribute("data-comment"));};});
    document.querySelectorAll("[data-report-post]").forEach(function(b){b.onclick=function(){var p=(state.feed||[]).find(function(item){return String(item.id)===String(b.getAttribute("data-report-post"));});if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.report)window.RIZORA_CONTROL_CENTER.report("post",b.getAttribute("data-report-post"),p&&p.author&&p.author.username||"post");else toast("Reporting is temporarily unavailable.");};});
    document.querySelectorAll("[data-save]").forEach(function(b){b.onclick=function(){api("/api/v2/posts/"+b.getAttribute("data-save")+"/save",{method:"POST"}).then(load).catch(function(e){toast(e.message);});}});
    document.querySelectorAll("[data-poll-vote]").forEach(function(b){b.onclick=function(){api("/api/v2/polls/"+encodeURIComponent(b.getAttribute("data-poll-vote"))+"/vote",{method:"POST",body:JSON.stringify({optionId:b.getAttribute("data-poll-option")})}).then(load).catch(function(e){toast(e.message);});}});
    document.querySelectorAll("[data-share-post]").forEach(function(b){b.onclick=async function(){var target=window.prompt("Send this post to which RIZORA username?");if(!target)return;try{await api("/api/v2/messages/share",{method:"POST",body:JSON.stringify({recipientUsername:target,postId:b.getAttribute("data-share-post")})});toast("Post shared in DMs.");}catch(e){toast(e.message);}};});
  }
  if(state.view==="grow"){
  document.querySelectorAll("[data-task]").forEach(function(b){
    b.onclick=async function(){
      var id=b.getAttribute("data-task");
      if(b.disabled)return;
      b.disabled=true;
      try{
        await api("/api/tasks/start",{method:"POST",body:JSON.stringify({taskId:id})});
        var remaining=20;
        b.textContent="Started · 0:20";
        var timer=setInterval(function(){
          remaining-=1;
          if(remaining>0){b.textContent="Started · 0:"+String(remaining).padStart(2,"0");return;}
          clearInterval(timer);
          b.textContent="Claiming...";
          api("/api/tasks/complete",{method:"POST",body:JSON.stringify({taskId:id})})
            .then(function(d){
              var reward=Number(d.reward||d.points||0);
              if(window.RIZORA_POPUP)window.RIZORA_POPUP("Task complete",reward>0?"You received +"+reward+" points.":"Task completed successfully.","success");
              return load();
            })
            .catch(function(e){b.disabled=false;b.textContent="Start task";toast(e.message);});
        },1000);
      }catch(e){
        b.disabled=false;
        b.textContent="Start task";
        toast(e.message);
      }
    };
  });
  document.querySelectorAll("[data-task-open]").forEach(function(button){button.onclick=function(){var destination=button.getAttribute("data-task-open");if(destination==="referrals"){if(window.RIZORA_SUITE&&window.RIZORA_SUITE.open)window.RIZORA_SUITE.open();else toast("Referrals are loading.");return;}navigateView(destination);};});
  document.querySelectorAll("[data-task-share]").forEach(function(button){button.onclick=async function(){if(!navigator.share||!state.referralLink){toast("Open Creator Suite → Referrals to copy or share your personal invite link.");return;}button.disabled=true;try{var link=state.referralLink;await navigator.share({title:"Join me on RIZORA",text:"Create and grow with me on RIZORA.",url:link});await api("/api/tasks/start",{method:"POST",body:JSON.stringify({taskId:button.getAttribute("data-task-share")})});await api("/api/tasks/share",{method:"POST",body:JSON.stringify({taskId:button.getAttribute("data-task-share")})});button.textContent="Shared · verifying…";window.setTimeout(async function(){try{var result=await api("/api/tasks/complete",{method:"POST",body:JSON.stringify({taskId:button.getAttribute("data-task-share")})});toast("RIZORA shared · +"+Number(result.reward||result.points||0)+" points.");load();}catch(error){button.disabled=false;button.textContent="Share RIZORA";toast(error.message||"The reward could not be verified.");}},20000);}catch(error){button.disabled=false;if(error&&error.name!=="AbortError")toast(error.message||"RIZORA could not be shared.");}};});
  document.querySelectorAll("[data-social-proof-file]").forEach(function(input){
    input.onchange=async function(){
      var file=input.files&&input.files[0],cardEl=input.closest(".rz-social-task"),status=cardEl&&cardEl.querySelector("[data-social-proof-status]"),proof=cardEl&&cardEl.querySelector("[data-social-proof-id]"),submit=cardEl&&cardEl.querySelector("[data-social]");
      if(!file||!cardEl||!proof||!submit)return;
      submit.disabled=true;
      try{
        if(typeof window.RIZORA_UPLOAD_FILE!=="function")throw new Error("Secure media upload is still loading. Try again.");
        if(status){status.hidden=false;status.textContent="Uploading screenshot…";}
        var media=await window.RIZORA_UPLOAD_FILE(file,status);
        proof.value=media.id;
        submit.disabled=false;
        if(status)status.textContent="Screenshot uploaded. Submit it when you are ready.";
      }catch(error){proof.value="";if(status){status.hidden=false;status.textContent=error.message||"Screenshot upload failed.";}}
    };
  });
  document.querySelectorAll("[data-social]").forEach(function(b){
    b.onclick=function(){
      if(b.disabled)return;
      var cardEl=b.closest(".rz-social-task"),proof=cardEl&&cardEl.querySelector("[data-social-proof-id]"),status=cardEl&&cardEl.querySelector("[data-social-proof-status]");
      if(!proof||!proof.value){if(status){status.hidden=false;status.textContent="Upload a screenshot first.";}return;}
      b.disabled=true;b.textContent="Submitting…";
      api("/api/social/tasks/complete",{method:"POST",body:JSON.stringify({taskId:b.getAttribute("data-social"),proofMediaId:proof.value})})
        .then(function(){toast("Proof submitted. Points will be added after review.");return load();})
        .catch(function(e){b.disabled=false;b.textContent="Complete";toast(e.message);});
    };
  });
}
  if(state.view==="studio"){
    var ideaButton=$("rzStudioIdeaSubmit"),ideaInput=$("rzStudioIdeaInput"),ideaType=$("rzStudioIdeaType"),ideaStatus=$("rzStudioIdeaStatus"),ideaResult=$("rzStudioIdeaResult");
    var ideaReport=$("rzStudioIdeaReport");if(ideaReport)ideaReport.onclick=function(){if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.report)window.RIZORA_CONTROL_CENTER.report("ai_output","studio-"+Date.now(),"NOIR ® Studio response",ideaResult&&ideaResult.textContent||"");else toast("AI reporting is unavailable.");};
    if(ideaButton)ideaButton.onclick=async function(){var prompt=String(ideaInput&&ideaInput.value||"").trim();if(prompt.length<8){ideaStatus.textContent="Give RIZORA a little more to work with.";ideaInput.focus();return;}ideaButton.disabled=true;ideaButton.textContent="Thinking…";ideaStatus.textContent="RIZORA is shaping a first draft…";ideaResult.className="rz-studio-result-empty";ideaResult.textContent="Working on your idea…";try{var result=await api("/api/ai/chat",{method:"POST",timeoutMs:50000,body:JSON.stringify({message:"Help me create a "+ideaType.value+" from this idea. Keep my own point of view. Give me one useful, specific first draft and a short next step. Idea: "+prompt,history:[]})});ideaResult.className="rz-studio-result";ideaResult.textContent=result.reply||"No draft came back. Try again.";var ideaReport=$("rzStudioIdeaReport");if(ideaReport)ideaReport.hidden=!result.reply;ideaStatus.textContent="Draft ready. Edit it, or ask NOIR ® to take it further.";}catch(error){ideaResult.className="rz-studio-result-empty";ideaResult.textContent=error.message||"RIZORA could not reach the AI service. Try again.";ideaStatus.textContent="";}finally{ideaButton.disabled=false;ideaButton.textContent="Shape this idea";}};
  }
  if(state.view==="ai"){
    document.querySelectorAll("[data-ai-report]").forEach(function(b){b.onclick=function(){var i=Number(b.getAttribute("data-ai-report")),m=state.aiMessages[i],reportId="noir-"+String(state.aiCurrentId||"session")+"-"+i+"-"+String(m&&m.text||"").length;if(!m||m.role!=="ai")return;if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.report)window.RIZORA_CONTROL_CENTER.report("ai_output",reportId,"NOIR ® response",m.text||"");else toast("AI reporting is unavailable.");};});
    document.querySelectorAll("[data-ai-speak]").forEach(function(b){b.onclick=function(){var i=Number(b.getAttribute("data-ai-speak")),m=state.aiMessages[i];if(!m||m.role!=="ai")return;if(window.RIZORA_AI_SPEAK)window.RIZORA_AI_SPEAK(m.text,b);else toast("AI voice playback is still loading.");};});
    var aiForm=$("aiForm"),aiInput=$("aiInput"),newChat=$("rzAiNewChat"),visualOpen=$("rzAiVisualOpen");
    if(window.RIZORA_AUDIO_STUDIO&&window.RIZORA_AUDIO_STUDIO.mountNoirTools)window.RIZORA_AUDIO_STUDIO.mountNoirTools();
    wireNoirAttachments(aiForm,aiInput);
    if(newChat)newChat.onclick=function(){saveNoirRecent();state.aiRequestId++;state.aiBusy=false;state.aiMessages=[];state.aiCurrentId="";state.aiAttachmentContent="";state.aiAttachmentName="";state.aiImageData="";state.aiImageMime="";state.aiImageName="";state.aiImagePreviewUrl="";state.aiVoiceNoteName="";state.aiVoiceNoteUrl="";state.aiVoiceNoteId="";state.aiVoiceTranscript="";state.aiVideoAttachmentName="";state.aiVideoAttachmentUrl="";state.aiVideoAttachmentId="";renderView();var next=$("aiInput");if(next)next.focus();};
    document.querySelectorAll("[data-ai-recent]").forEach(function(button){button.onclick=function(){var chat=noirRecentChats().find(function(item){return item.id===button.getAttribute("data-ai-recent");});if(!chat)return;state.aiCurrentId=chat.id;state.aiMessages=Array.isArray(chat.messages)?chat.messages.slice(-40):[];state.aiBusy=false;renderView();};});
    if(visualOpen)visualOpen.onclick=function(){var details=document.querySelector(".rz-ai-media-details");if(details){details.open=true;details.scrollIntoView({behavior:"smooth",block:"center"});}else toast("Visual tools are loading.");};
    document.querySelectorAll("[data-ai-starter]").forEach(function(button){button.onclick=function(){var input=$("aiInput");if(input){input.value=button.getAttribute("data-ai-starter")||"";var form=$("aiForm");if(form&&form.requestSubmit)form.requestSubmit();}};});
    if(aiInput)aiInput.onkeydown=function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();if(aiForm&&aiForm.requestSubmit)aiForm.requestSubmit();}};
    if(aiForm)aiForm.onsubmit=async function(e){
      e.preventDefault();
      var q=String(aiInput&&aiInput.value||"").trim();
      var docContent=String(state.aiAttachmentContent||"").slice(0,2600);
      var docName=String(state.aiAttachmentName||"");
      var imageData=String(state.aiImageData||"");
      var imageMime=String(state.aiImageMime||"image/jpeg");
      var imageName=String(state.aiImageName||"");
      var voiceName=String(state.aiVoiceNoteName||"");
      var voiceTranscript=String(state.aiVoiceTranscript||"").slice(0,3500);
      var voiceUrl=String(state.aiVoiceNoteUrl||""),voiceId=String(state.aiVoiceNoteId||""),videoName=String(state.aiVideoAttachmentName||""),videoUrl=String(state.aiVideoAttachmentUrl||""),videoId=String(state.aiVideoAttachmentId||"");
      if((!q&&!docContent&&!imageData&&!voiceTranscript)||state.aiBusy)return;
      if(!q)q=imageData?"Please analyse the attached image and describe the important visible details.":voiceTranscript?"Please respond to the spoken request in this voice note.":"Please review the attached document and summarize its key points.";
      if((docContent||imageData||voiceTranscript)&&q.length>1600)q=q.slice(0,1600);
      var messageToSend=docContent?q+"\n\nAttached text document ("+docName+"):\n"+docContent:q;
      if(voiceTranscript)messageToSend+="\n\nThe creator sent a voice note. Respond to the intent and request in the spoken words. Transcript:\n"+voiceTranscript;
      if(videoName)messageToSend+="\\n\\nThe creator attached a private RIZORA video asset called "+videoName+". The secure media reference is "+videoUrl+". Do not claim to have watched or analysed it unless video analysis is available.";
      var displayMessage=q+(voiceName?"\nVoice note attached: "+voiceName:"")+(docContent?"\nAttached text: "+docName:"")+(videoName?"\nVideo attached: "+videoName:""),imagePreviewDataUrl=imageData?String(state.aiImagePreviewUrl||""):"";
      var history=state.aiMessages.filter(function(m){return m.role==="you"||m.role==="ai";}).slice(-8);
      state.aiMessages.push({role:"you",text:displayMessage,imagePreviewDataUrl:imagePreviewDataUrl,imageName:imageName,audioUrl:voiceUrl,audioName:voiceName,audioMediaId:voiceId,videoUrl:videoUrl,videoName:videoName,videoMediaId:videoId});
      saveNoirRecent();state.aiBusy=true;
      var requestId=++state.aiRequestId;renderView();
      try{
        var endpoint=imageData?"/api/ai/vision":"/api/ai/chat";
        var payload={message:messageToSend,history:history,audioMediaId:voiceId||undefined,videoMediaId:videoId||undefined};
        if(imageData)payload.image={mimeType:imageMime,data:imageData};
        var d=await api(endpoint,{method:"POST",timeoutMs:60000,body:JSON.stringify(payload)});
        if(requestId!==state.aiRequestId)return;
        state.aiMessages.push({role:"ai",text:window.RizoraLinks&&window.RizoraLinks.sanitizeText?window.RizoraLinks.sanitizeText(d.reply||"NOIR ® returned no text."):d.reply||"NOIR ® returned no text."});
        state.aiAttachmentContent="";state.aiAttachmentName="";
        state.aiImageData="";state.aiImageMime="";state.aiImageName="";state.aiImagePreviewUrl="";state.aiVoiceNoteName="";state.aiVoiceNoteUrl="";state.aiVoiceNoteId="";state.aiVoiceTranscript="";state.aiVideoAttachmentName="";state.aiVideoAttachmentUrl="";state.aiVideoAttachmentId="";
      }catch(err){
        if(requestId!==state.aiRequestId)return;
        state.aiMessages.push({role:"error",text:window.RizoraLinks&&window.RizoraLinks.sanitizeText?window.RizoraLinks.sanitizeText(err.message||"RIZORA could not respond. Try again."):err.message||"RIZORA could not respond. Try again."});
      }finally{
        if(requestId===state.aiRequestId){
          state.aiBusy=false;saveNoirRecent();renderView();
          var thread=$("rzAiThread");if(thread)thread.scrollTop=thread.scrollHeight;
          var nextInput=$("aiInput");if(nextInput)nextInput.focus();
        }
      }
    };
    if(window.RIZORA_VOICE_WIRE)window.RIZORA_VOICE_WIRE();
  }
  if(state.view==="discover"){var runDiscoverSearch=async function(){state.query=$("q").value.trim();try{state.search=state.query?await api("/api/v2/search?q="+encodeURIComponent(state.query)):null;view();wire();}catch(error){toast(error.message||"Search could not be completed.");}};$("doSearch").onclick=runDiscoverSearch;$("q").onkeydown=function(event){if(event.key==="Enter"){event.preventDefault();runDiscoverSearch();}};}
  if(state.view==="live"){
    var refreshLive=function(){load();};
    ["rzLiveRefresh","rzLiveRefreshTop","rzLiveRetry"].forEach(function(id){var b=$(id);if(b)b.onclick=refreshLive;});
    var liveStartForm=$("rzLiveStartForm");if(liveStartForm)liveStartForm.onsubmit=async function(event){event.preventDefault();var button=liveStartForm.querySelector("button[type=submit]"),title=String(liveStartForm.elements.title.value||"RIZORA Live").trim(),description=String(liveStartForm.elements.description.value||"").trim(),category=String(liveStartForm.elements.category.value||"general"),tags=String(liveStartForm.elements.tags.value||"").split(",").map(function(tag){return tag.trim().replace(/^#/,"");}).filter(Boolean).slice(0,10);if(button){button.disabled=true;button.textContent="Creating your room…";}try{var result=await api("/api/v2/live/start",{method:"POST",timeoutMs:35000,body:JSON.stringify({title:title||"RIZORA Live",description:description,category:category,tags:tags})});toast("Your room is ready. Opening your control room…");if(window.RIZORA_LIVE_MEDIA&&result.live)await window.RIZORA_LIVE_MEDIA.open(result.live.id,"host",result.live.title||title);load();}catch(error){toast(error.message||"The room could not be created.");}finally{if(button){button.disabled=false;button.innerHTML="Create room & go live <span aria-hidden=\"true\">↗</span>";}}};
    document.querySelectorAll("[data-live-open]").forEach(function(b){b.onclick=function(){if(window.RIZORA_LIVE_MEDIA)window.RIZORA_LIVE_MEDIA.open(b.getAttribute("data-live-open"),"host",b.getAttribute("data-live-title")||"RIZORA Live Space");};});
    document.querySelectorAll("[data-live-join]").forEach(function(b){b.onclick=function(){var liveId=b.getAttribute("data-live-join"),roomTitle=b.getAttribute("data-live-title")||"RIZORA Live Space";b.disabled=true;api("/api/v2/live/join",{method:"POST",body:JSON.stringify({liveId:liveId})}).then(function(){toast("Connecting to "+roomTitle+"…");if(window.RIZORA_LIVE_MEDIA)window.RIZORA_LIVE_MEDIA.open(liveId,"viewer",roomTitle);load();}).catch(function(e){toast(e.message);}).finally(function(){b.disabled=false;});};});
    document.querySelectorAll("[data-live-invite-form]").forEach(function(form){form.onsubmit=function(event){event.preventDefault();var button=form.querySelector("button[type=submit]"),username=String(form.elements.username.value||"").trim();if(button)button.disabled=true;api("/api/v2/live/invite",{method:"POST",body:JSON.stringify({liveId:form.getAttribute("data-live-id"),username:username})}).then(function(){toast("Live Space invitation sent.");form.reset();}).catch(function(e){toast(e.message);}).finally(function(){if(button)button.disabled=false;});};});
    document.querySelectorAll("[data-live-invite-action]").forEach(function(b){b.onclick=function(){var action=b.getAttribute("data-live-invite-action"),roomTitle=b.getAttribute("data-invite-title")||"RIZORA Live Space";b.disabled=true;api("/api/v2/live/invitation/respond",{method:"POST",body:JSON.stringify({inviteId:b.getAttribute("data-invite-id"),action:action})}).then(function(result){toast(action==="accept"?"Connecting you to "+roomTitle+"…":"Invitation declined.");if(action==="accept"&&window.RIZORA_LIVE_MEDIA)window.RIZORA_LIVE_MEDIA.open(result.liveId,"guest",roomTitle);load();}).catch(function(e){toast(e.message);}).finally(function(){b.disabled=false;});};});
    document.querySelectorAll("[data-live-end]").forEach(function(b){b.onclick=function(){if(!window.confirm("End this Live Space? Everyone in the broadcast will be disconnected."))return;b.disabled=true;var finish=window.RIZORA_LIVE_MEDIA&&window.RIZORA_LIVE_MEDIA.end?window.RIZORA_LIVE_MEDIA.end(b.getAttribute("data-live-end")):api("/api/v2/live/end",{method:"POST"});Promise.resolve(finish).then(function(){toast("Live Space ended.");load();}).catch(function(e){toast(e.message);}).finally(function(){b.disabled=false;});};});
  }
  if(state.view==="notifications")$("readAll").onclick=function(){api("/api/v2/notifications/read",{method:"POST"}).then(load);};
  if(state.view==="stories")wireStories();
  if(state.view==="communities")wireCommunities();
  if(state.view==="messages")wireMessages();
  if(state.view==="camera")wireChatCamera();
  if(state.view==="studio"&&state.studioPrefill){var studioPrefillInput=$("rzStudioIdeaInput");if(studioPrefillInput){studioPrefillInput.value=state.studioPrefill;state.studioPrefill="";}}
  if(state.view==="opportunities")wireOpportunities();
  if(state.view==="boosts")wireBoosts();
  if(state.view==="admin")wireAdmin();
  if(state.view==="profile"){document.querySelectorAll("[data-profile-tab]").forEach(function(button){button.onclick=function(){state.profileTab=button.getAttribute("data-profile-tab");load();};});var editor=$("rzProfileEditor"),edit=$("editProfile"),closeEditor=$("closeProfileEditor");if(edit&&editor)edit.onclick=function(){editor.style.display="block";};var profileSettings=$("profileSettings");if(profileSettings)profileSettings.onclick=function(){if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.preferences){window.RIZORA_CONTROL_CENTER.preferences();}else{toast("Profile settings are loading.");}};var profileMore=$("rzProfileMore");if(profileMore)profileMore.onclick=function(){openRizoraAccountMenu(profileMore);};if(closeEditor&&editor)closeEditor.onclick=function(){editor.style.display="none";};$("profileForm").onsubmit=async function(e){e.preventDefault();var links=String($("pfLinks").value||"").split(/\r?\n/).map(function(row){var split=row.indexOf("|");return split<0?{label:"",url:row.trim()}:{label:row.slice(0,split).trim(),url:row.slice(split+1).trim()};}).filter(function(item){return item.url;});try{await api("/api/v2/profile",{method:"PATCH",body:JSON.stringify({avatarUrl:$("pfAvatar").value,bannerUrl:$("pfBanner").value,bio:$("pfBio").value,category:$("pfCategory").value,location:$("pfLocation").value,links:links})});toast("Profile updated.");load();}catch(err){toast(err.message);}};bindMediaPicker("pfAvatarFile","pfAvatarStatus","pfAvatar");bindMediaPicker("pfBannerFile","pfBannerStatus","pfBanner");function previewProfileImage(fileId,imageId){var file=$(fileId),image=$(imageId);if(!file||!image)return;file.addEventListener("change",function(){var selected=file.files&&file.files[0];if(!selected||!/^image\//.test(selected.type))return;var objectUrl=URL.createObjectURL(selected);image.onload=function(){URL.revokeObjectURL(objectUrl);};image.src=objectUrl;});}previewProfileImage("pfAvatarFile","pfAvatarPreview");previewProfileImage("pfBannerFile","pfBannerPreview");function bindProfileReset(buttonId,inputId,imageId,statusId,defaultUrl,label){var button=$(buttonId),input=$(inputId),image=$(imageId),field=$(inputId==="pfAvatarFile"?"pfAvatar":"pfBanner"),status=$(statusId);if(!button||!field||!image)return;button.onclick=function(){field.value=defaultUrl;if(input)input.value="";image.src=defaultUrl;if(status)status.textContent=label+" reset to default. Save profile to apply.";};}bindProfileReset("pfAvatarReset","pfAvatarFile","pfAvatarPreview","pfAvatarStatus","/assets/rizora-default-avatar.svg","Profile photo");bindProfileReset("pfBannerReset","pfBannerFile","pfBannerPreview","pfBannerStatus","/assets/rizora-creator-banner.svg","Profile banner");var verifyBtn=$("verify");if(verifyBtn)verifyBtn.onclick=verification;var premiumHint=$("rzOpenPremiumFromProfile");if(premiumHint)premiumHint.onclick=function(){if(window.RIZORA_SUITE&&window.RIZORA_SUITE.open){window.RIZORA_SUITE.open();}else{toast("Premium is available from Creator Suite.");}};var dismissPremiumSuggestion=$("rzDismissPremiumSuggestion");if(dismissPremiumSuggestion)dismissPremiumSuggestion.onclick=function(){try{sessionStorage.setItem("rz_premium_suggestion_dismissed","1");}catch(_){ }var hint=$("rzPremiumVerificationHint");if(hint)hint.remove();};}
}
function renderView(){view();wire();}
var workspaceLoadSequence=0;
async function load(options){
  options=options||{};
  var refreshAccount=options.refreshAccount!==false;
  var run=++workspaceLoadSequence;
  if(state.view!=="messages"&&window.RizoraPresence)window.RizoraPresence.stopChatSync();
  try{
    if(!state.user){
      var me=await api("/api/auth/me",{timeoutMs:20000});
      state.user=me.user;
      refreshAccount=true;
    }
    if(refreshAccount){
      var x=await api("/api/v2/me",{timeoutMs:20000});
      if(run!==workspaceLoadSequence)return false;
      state.user=x.user||state.user;
      state.profile=x.profile||state.profile||{};
    }else{
      if(run!==workspaceLoadSequence)return false;
      state.profile=state.profile||{};
    }
    if(!state.initialRouteConsumed){
      state.initialRouteConsumed=true;
      var requestedView="";
      try{requestedView=new URLSearchParams(location.search||"").get("open")||"";}catch(_){}
      var allowedViews=["home","studio","discover","live","notifications","messages","grow","ai","profile","create","camera","admin","official","stories","communities","boosts","opportunities","analytics","safety"];
      if(allowedViews.indexOf(requestedView)>=0)state.view=(requestedView==="admin"&&isFavourDesignAccount())?"home":requestedView;
    }
    window.RIZORA_CURRENT_USER=state.user;
    state.points=Number(state.user&&state.user.points||0);
    if(window.RizoraPresence)window.RizoraPresence.startHeartbeat();
  }catch(e){
    if(run!==workspaceLoadSequence)return false;
    if(e&&e.status===401){
      state.user=null;
      window.RIZORA_CURRENT_USER=null;
      auth();
    }else{
      console.warn("RIZORA account refresh failed",e);
      toast("RIZORA is reconnecting. Your workspace remains open.");
      renderView();
    }
    return false;
  }

  var viewForLoad=state.view;
  // Draw the authenticated view as soon as the account/session check completes.
  // Secondary panels load concurrently and never hold the app shell behind a request waterfall.
  renderView();
  var jobs=[];
  function request(path,apply,fallback){
    var job=api(path,{timeoutMs:20000}).then(function(result){
      if(run===workspaceLoadSequence&&typeof apply==="function")apply(result);
    }).catch(function(error){
      if(run!==workspaceLoadSequence)return;
      if(typeof fallback==="function")fallback(error);
    });
    jobs.push(job);
  }

  request("/api/v2/activation?anonymousId="+encodeURIComponent(getActivationAnonymousId()),function(result){
    state.activation=result&&result.activation?result.activation:null;
  },function(){state.activation=state.activation||null;});

  if(viewForLoad==="home"||viewForLoad==="admin"){
    request("/api/v2/updates",function(result){state.updates=Array.isArray(result.updates)?result.updates:[];},function(){state.updates=[];});
  }
  if(viewForLoad==="home"){
    request("/api/v2/onboarding",function(result){state.onboarding=Array.isArray(result.tasks)?result.tasks:[];},function(){state.onboarding=[];});
    request("/api/v2/feed?tab="+encodeURIComponent(state.feedTab)+"&limit=20",function(result){state.feed=Array.isArray(result.posts)?result.posts:[];},function(){state.feed=[];});
  }
  if(viewForLoad==="discover"){
    request("/api/v2/discover",function(result){state.discover=result||{posts:[],creators:[],trendingHashtags:[]};},function(){state.discover={posts:[],creators:[],trendingHashtags:[]};});
    if(state.activeHashtag){
      request("/api/v2/hashtags/"+encodeURIComponent(state.activeHashtag),function(result){state.hashtagDetail=result;},function(){state.hashtagDetail={tag:state.activeHashtag,count:0,posts:[]};});
    }else if(state.discoverCategory!=="creators"&&state.discoverCategory!=="hashtags"){
      var category=state.discoverCategory==="for-you"?"all":state.discoverCategory;
      request("/api/v2/feed?tab="+encodeURIComponent(state.feedTab)+"&category="+encodeURIComponent(category)+"&offset=0&limit=20",function(result){
        state.feed=Array.isArray(result.posts)?result.posts:[];
        state.feedOffset=Number(result.nextOffset||state.feed.length);
        state.feedHasMore=result.hasMore===true;
      },function(){state.feed=[];state.feedHasMore=false;});
    }else{
      state.feed=[];
      state.feedOffset=0;
      state.feedHasMore=false;
    }
  }
  if(viewForLoad==="discover"){
    request("/api/v2/feed/preferences",function(result){state.feedPreferences=Array.isArray(result.topics)?result.topics:[];},function(){state.feedPreferences=[];});
  }
  if(viewForLoad==="grow"){
    request("/api/tasks",function(result){state.tasks=Array.isArray(result.tasks)?result.tasks:[];},function(){state.tasks=[];});
    request("/api/social/tasks",function(result){state.socialTasks=Array.isArray(result.tasks)?result.tasks:[];},function(){state.socialTasks=[];});
    request("/api/referrals/me",function(result){state.referralLink=result.referralLink||"";},function(){state.referralLink="";});
  }
  request("/api/v2/notifications",function(result){
    state.notifications=Array.isArray(result.notifications)?result.notifications:[];
    state.unreadNotificationCount=state.notifications.filter(function(item){return item.read!==true;}).length;
  },function(){state.notifications=[];state.unreadNotificationCount=0;});

  if(viewForLoad==="profile"){
    request("/api/verification/me",function(result){state.verification=result;},function(){state.verification=null;});
    request("/api/v2/safety/me",function(result){state.safety=result;},function(){state.safety=null;});
    request("/api/v2/profile/posts?tab="+encodeURIComponent(state.profileTab==="notifications"?"posts":(state.profileTab||"posts")),function(result){state.profilePosts=Array.isArray(result.posts)?result.posts:[];},function(){state.profilePosts=[];});
  }
  if(viewForLoad==="safety"){
    request("/api/v2/safety/me",function(result){state.safety=result;},function(){state.safety=null;});
  }
  if(viewForLoad==="stories"){
    request("/api/v2/stories",function(result){state.stories=Array.isArray(result.stories)?result.stories:[];},function(){state.stories=[];});
  }
  if(viewForLoad==="create"){
    request("/api/v2/trial-posts",function(result){state.trialPosts=Array.isArray(result.posts)?result.posts:[];},function(){state.trialPosts=[];});
  }
  if(viewForLoad==="communities")state.communities=[];
  if(viewForLoad==="messages"){
    request("/api/v2/messages",function(result){state.conversations=Array.isArray(result.conversations)?result.conversations:[];},function(){state.conversations=[];});
  }
  if(viewForLoad==="opportunities"){
    request("/api/v2/opportunities",function(result){state.opportunities=Array.isArray(result.opportunities)?result.opportunities:[];},function(){state.opportunities=[];});
  }
  if(viewForLoad==="analytics"){
    request("/api/v2/analytics/overview",function(result){state.analytics=result;},function(){state.analytics=null;});
  }
  if(viewForLoad==="boosts"){
    request("/api/boosts",function(result){state.boosts=Array.isArray(result.boosts)?result.boosts:[];},function(){state.boosts=[];});
  }
  if(viewForLoad==="live"){
    request("/api/v2/live/discover",function(result){state.live=Array.isArray(result.lives)?result.lives:[];state.liveError="";},function(error){state.live=[];state.liveError=error.message||"Unable to load live rooms.";});
    request("/api/v2/live/invitations",function(result){state.liveInvites=Array.isArray(result.invitations)?result.invitations:[];},function(){state.liveInvites=[];});
  }
  if(viewForLoad==="official"){
    request("/api/official/profiles",function(result){state.official=Array.isArray(result.profiles)?result.profiles:[];},function(){state.official=[];});
  }
  if(viewForLoad==="admin"&&state.user&&state.user.role==="super_admin"){
    request("/api/superadmin/dashboard",function(result){state.admin=result;},function(){state.admin=null;});
    request("/api/superadmin/verification",function(result){state.adminVerification=Array.isArray(result.requests)?result.requests:[];},function(){state.adminVerification=[];});
    request("/api/social/tasks/review-queue",function(result){state.adminSocialReviews=Array.isArray(result.reviews)?result.reviews:[];},function(){state.adminSocialReviews=[];});
  }

  await Promise.all(jobs);
  if(run===workspaceLoadSequence){
    var currentContent=$("content");
    var restoredScrollTop=currentContent?currentContent.scrollTop:0;
    renderView();
    var nextContent=$("content");
    if(nextContent)nextContent.scrollTop=restoredScrollTop;
  }
  return true;
}
async function refreshUnreadNotifications(){
  if(!state.user)return;
  try{
    var result=await api("/api/v2/notifications"),next=Array.isArray(result.notifications)?result.notifications:[];
    if(state.snapNotificationBaseline&&window.RizoraSnapNotifications){
      next.forEach(function(item){
        if(!item||item.type!=="message"||item.read===true||!item.id||state.snapSeenNotificationIds.indexOf(String(item.id))>=0)return;
        if(item.isViewOnce===true)window.RizoraSnapNotifications.notifyNewSnap(item.senderDisplayName||item.senderUsername||"RIZORA Creator",item.isVideoSnap===true,item.senderAvatarUrl||"",item.senderUsername||item.senderId||"");
        else window.RizoraSnapNotifications.notifyNewMessage(item.senderDisplayName||item.senderUsername||"RIZORA Creator",item.senderAvatarUrl||"",item.senderUsername||item.senderId||"",item.message||"Sent you a message");
      });
    }
    state.snapSeenNotificationIds=next.map(function(item){return String(item.id||"");}).filter(Boolean).slice(0,200);
    state.snapNotificationBaseline=true;
    state.notifications=next;state.unreadNotificationCount=state.notifications.filter(function(item){return item.read!==true;}).length;
    var count=state.unreadNotificationCount;
    [[document.getElementById("rzTopNotifications"),"Notifications"],[document.querySelector('.rz-mobile-nav [data-nav="notifications"]'),"Notifications"]].forEach(function(entry){var button=entry[0];if(!button)return;button.setAttribute("aria-label",entry[1]+(count?" ("+count+" unread)":""));var badge=button.querySelector(".rz-notification-count");if(count){if(!badge){badge=document.createElement("span");badge.className="rz-notification-count";badge.setAttribute("aria-hidden","true");var target=button.closest(".rz-mobile-nav")?button.querySelector("span"):button;(target||button).appendChild(badge);}badge.textContent=count>99?"99+":String(count);}else if(badge)badge.remove();});
  }catch(_){}
}
async function verification(){
  var overlay=document.createElement("div");overlay.className="rz-overlay";
  overlay.innerHTML='<div class="rz-modal"><h2>Creator verification</h2><p class="rz-muted">Status: '+esc(state.verification&&state.verification.status||"not_submitted")+'</p><textarea id="verifyReason" class="rz-textarea" placeholder="Why should we verify you?"></textarea><input id="verifyUrl" class="rz-input" placeholder="Public proof URL"><button id="sendVerify" class="rz-btn primary">Submit</button><button id="closeVerify" class="rz-btn">Close</button></div>';
  document.body.appendChild(overlay);$("closeVerify").onclick=function(){overlay.remove();};$("sendVerify").onclick=async function(){try{await api("/api/verification/apply",{method:"POST",body:JSON.stringify({reason:$("verifyReason").value,proofUrl:$("verifyUrl").value})});overlay.remove();if(window.RIZORA_POPUP)window.RIZORA_POPUP("Verification submitted","Your creator verification request is now under review.","success");else toast("Verification submitted.");load();}catch(err){toast(err.message);}};
}
boot();
async function boot(){
  if(navigator.serviceWorker)navigator.serviceWorker.register("/service-worker.js").catch(function(){});
  var routePath=String(location.pathname||"/").replace(new RegExp("/+$"),"").toLowerCase();
  var requestedView="";
  try{requestedView=new URLSearchParams(location.search||"").get("open")||"";}catch(_){}
  var studioRoute=routePath.indexOf("/studio")===0?routePath.split("/")[2]||"beats":"";
  var allowedViews=["home","studio","discover","live","notifications","messages","grow","ai","profile","create","camera","admin","official","stories","communities","boosts","opportunities","analytics","safety"];
  if(routePath.indexOf("/studio")===0)requestedView="studio";
  var hasPrivateEntry=allowedViews.indexOf(requestedView)>=0;
  if(routePath==="/signup"){state.authMode="signup";auth();return;}
  if(routePath==="/login"){state.authMode="login";auth();return;}
  // Restore an existing first-party session on a normal homepage visit, search URL or refresh.
  landing();
  try{
    var m=await api("/api/auth/me");
    if(m&&m.user){
      state.user=m.user;
      state.view=hasPrivateEntry?requestedView:"home";
      var appUrl=location.pathname+location.search;
      if(routePath.indexOf("/studio")!==0){var params=new URLSearchParams(location.search||"");params.set("open",state.view);appUrl=location.pathname+"?"+params.toString();}
      try{history.replaceState({rizoraApp:true,view:state.view},"",appUrl);}catch(_){}
      // Show the authenticated workspace immediately; hydrate its data in the background.
      shell();
      load().then(function(loaded){
        if(loaded===true&&state.view==="studio"&&window.RIZORA_STUDIO_PAGE&&window.RIZORA_STUDIO_PAGE.showFeature){
          window.RIZORA_STUDIO_PAGE.showFeature(studioRoute||"beats");
        }
      }).catch(function(error){
        console.warn("RIZORA restored-session workspace refresh failed",error);
        if(state.user)toast("Your workspace is open. Some details are still loading.");
      });
    }else if(hasPrivateEntry){
      location.replace("/login?next="+encodeURIComponent(location.pathname+location.search));
    }
  }catch(e){
    if(hasPrivateEntry&&e&&e.status===401)location.replace("/login?next="+encodeURIComponent(location.pathname+location.search));
    // A guest remains on the public landing; failed session checks never clear a valid login.
  }
}
setInterval(function(){refreshUnreadNotifications();},15000);
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")refreshUnreadNotifications();});
})();











