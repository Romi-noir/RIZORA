(function(){
"use strict";
var API=String(window.RIZORA_API_BASE||window.location.origin).replace(/\/+$/,"");
var state={tracks:[],jobs:[],queue:[],playlists:[],query:"",kind:"",pattern:{kick:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],snare:[0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],hat:[1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],bass:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],melody:[1,0,0,1,0,0,1,0,0,1,0,0,1,0,0,0]},current:null,playing:false,recording:false,recorder:null,recorded:[],stemPlayers:[],stemMute:{},stemSolo:"",nowPlaying:false,jobTimer:null,contentObserver:null,renderTimer:null,brandKits:[],activeKitId:"",teleprompterFrame:0,teleprompterLastFrame:0,teleprompterRunning:false,teleprompterReturnFocus:null};
var TRACKS=["kick","snare","hat","bass","melody"];
var LABELS={kick:"Kick",snare:"Snare",hat:"Hi-hat",bass:"Bass",melody:"Melody"};
var audio=new Audio();audio.preload="auto";audio.volume=0.9;
var nextAudio=null;
function esc(value){return String(value==null?"":value).replace(/[&<>"']/g,function(ch){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch];});}
function authHeaders(headers){var result=Object.assign({"Accept":"application/json"},headers||{});return window.RIZORA_AUTH_HEADERS?window.RIZORA_AUTH_HEADERS(result):result;}
async function api(path,options){
 options=options||{};var method=String(options.method||"GET").toUpperCase(),headers=authHeaders(options.headers||{});
 if(options.json!==false&&options.body!==undefined&&!headers["Content-Type"]&&!headers["content-type"])headers["Content-Type"]="application/json";
 if(["POST","PUT","PATCH","DELETE"].indexOf(method)>=0&&window.RIZORA_CSRF_HEADERS)headers=await window.RIZORA_CSRF_HEADERS(headers);
 var response=await fetch(API+path,{method:method,headers:headers,body:options.body,credentials:"include",cache:"no-store"});
 var data={};try{data=await response.json();}catch(_){}
 if(!response.ok)throw new Error(data.error||data.message||"RIZORA audio request failed.");
 return data;
}
function toast(message){if(window.RIZORA_TOAST)window.RIZORA_TOAST(message);else if(document.getElementById("toast"))document.getElementById("toast").textContent=message;}
function fmtTime(value){var seconds=Math.max(0,Math.floor(Number(value)||0));return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");}
function currentRoot(){return document.querySelector('[data-rizora-view="audio-studio"]')||document.getElementById("content");}
function patternsMarkup(){
 return '<div class="rza-sequencer" role="group" aria-label="Sixteen-step beat sequencer"><div class="rza-sequencer-label"><span>TRACK</span>'+Array.from({length:16},(_,i)=>'<span>'+String(i+1).padStart(2,"0")+'</span>').join("")+'</div>'+TRACKS.map(function(track){return '<div class="rza-sequencer-row"><strong>'+LABELS[track]+'</strong>'+state.pattern[track].map(function(on,step){return '<button type="button" class="rza-step '+(on?"active":"")+'" data-step-track="'+track+'" data-step-index="'+step+'" aria-pressed="'+(on?"true":"false")+'" aria-label="'+LABELS[track]+' step '+(step+1)+'"></button>';}).join("")+'</div>';}).join("")+'</div>';
}

function teleprompterMarkup(){
 return '<div id="rzaTeleprompter" class="rza-teleprompter" hidden><section class="rza-teleprompter-sheet" role="dialog" aria-modal="true" aria-labelledby="rzaTeleprompterTitle"><header class="rza-teleprompter-header"><div><div class="rza-kicker">VOICEOVER WORKSPACE</div><h2 id="rzaTeleprompterTitle">Teleprompter</h2></div><button type="button" id="rzaTeleprompterClose" class="rza-close" aria-label="Close teleprompter">×</button></header><div id="rzaTeleprompterText" class="rza-teleprompter-text" tabindex="0" aria-live="off">Write a voiceover script to begin.</div><div class="rza-teleprompter-controls"><label>Scroll speed <output id="rzaTeleprompterSpeedValue">42 px/s</output><input type="range" id="rzaTeleprompterSpeed" min="10" max="120" value="42"></label><label>Text size <output id="rzaTeleprompterSizeValue">32 px</output><input type="range" id="rzaTeleprompterSize" min="22" max="54" value="32"></label></div><div class="rza-teleprompter-actions"><button type="button" id="rzaTeleprompterReset" class="rza-btn">Reset</button><button type="button" id="rzaTeleprompterPlay" class="rza-btn rza-primary">Start scrolling</button><button type="button" id="rzaTeleprompterRecord" class="rza-btn">Start recording + scroll</button></div><p class="rza-teleprompter-hint">Press Esc to close. You can pause, reset or change the reading speed at any time.</p></section></div>';
}

function html(){
 return '<section class="rzaudio" aria-label="RIZORA self-hosted audio studio">'+
 '<header class="rza-header"><div><div class="rza-kicker">RIZORA AUDIO ENGINE</div><h2>Audio Studio</h2><p>Create beats, shape instrumentals, record voiceovers and mix your sound into the RIZORA library.</p></div><div class="rza-header-actions"><span class="rza-engine-state"><i></i> RIZORA audio worker</span><button type="button" class="rza-btn" id="rzaRefresh">Refresh library</button></div></header>'+
 '<div class="rza-grid"><main class="rza-main">'+
 '<section class="rza-card" aria-labelledby="rzaBeatHeading"><div class="rza-section-head"><div><div class="rza-kicker">STEP SEQUENCER</div><h3 id="rzaBeatHeading">Build a beat</h3><p>Set the tempo, key and swing, then switch each step on or off.</p></div><span class="rza-status">CPU synth ready</span></div>'+
 '<div class="rza-controls"><label>BPM<input id="rzaBpm" type="number" min="60" max="180" value="112" inputmode="numeric"></label><label>Key<select id="rzaKey"><option>C minor</option><option>C major</option><option>D minor</option><option>D major</option><option>E minor</option><option>F minor</option><option>F major</option><option>G minor</option><option>A minor</option><option>B minor</option></select></label><label>Swing <output id="rzaSwingValue">0%</output><input id="rzaSwing" type="range" min="0" max="48" value="0"></label><label>Length<select id="rzaDuration"><option value="16">16 seconds</option><option value="30" selected>30 seconds</option><option value="45">45 seconds</option><option value="60">60 seconds</option></select></label></div>'+
 patternsMarkup()+
 '<div class="rza-actions"><label class="rza-check"><input type="checkbox" id="rzaIncludeStems" checked> Export separate stems</label><button type="button" class="rza-btn" id="rzaResetPattern">Reset pattern</button><button type="button" class="rza-btn rza-primary" id="rzaGenerateBeat">Generate beat</button><button type="button" class="rza-btn" id="rzaGenerateMusic">Create instrumental</button></div><div id="rzaBeatStatus" class="rza-inline-status" aria-live="polite"></div></section>'+
 '<section class="rza-card" aria-labelledby="rzaVoiceHeading"><div class="rza-section-head"><div><div class="rza-kicker">VOICEOVER</div><h3 id="rzaVoiceHeading">Record or write your voice</h3><p>Record with your microphone or generate speech using RIZORA’s local voice engine.</p></div></div>'+
 '<label class="rza-field">Voiceover script<textarea id="rzaVoiceText" rows="4" maxlength="5000" placeholder="Write your intro, narration or spoken message…"></textarea></label><div class="rza-controls rza-voice-controls"><label>Voice<select id="rzaVoice"><option value="male">English · Male</option><option value="female">English · Female</option></select></label><label>Speaking speed<input id="rzaVoiceSpeed" type="range" min="105" max="225" value="155"></label><div class="rza-record-actions"><button type="button" class="rza-btn" id="rzaOpenTeleprompter">Open teleprompter</button><button type="button" class="rza-btn" id="rzaRecord">● Record voiceover</button><button type="button" class="rza-btn" id="rzaStopRecord" disabled>Stop recording</button><button type="button" class="rza-btn rza-primary" id="rzaGenerateVoice">Generate voiceover</button></div></div><div id="rzaVoiceStatus" class="rza-inline-status" aria-live="polite"></div><audio id="rzaRecordedPreview" controls hidden></audio></section>'+
 '<section class="rza-card" aria-labelledby="rzaMixHeading"><div class="rza-section-head"><div><div class="rza-kicker">VOCAL OVER BEAT</div><h3 id="rzaMixHeading">Mixdown</h3><p>Combine a saved beat and voiceover with level, pan, EQ and compression controls.</p></div></div>'+
 '<div class="rza-controls rza-mix-selects"><label>Beat<select id="rzaMixBeat"><option value="">Choose a beat</option></select></label><label>Voiceover<select id="rzaMixVoice"><option value="">Choose a voiceover</option></select></label></div>'+
 '<div class="rza-controls rza-mix-faders"><label>Beat gain <output id="rzaBeatGainValue">82%</output><input type="range" id="rzaBeatGain" min="0" max="150" value="82"></label><label>Vocal gain <output id="rzaVocalGainValue">100%</output><input type="range" id="rzaVocalGain" min="0" max="200" value="100"></label><label>Pan <output id="rzaPanValue">Center</output><input type="range" id="rzaPan" min="-100" max="100" value="0"></label></div>'+
 '<div class="rza-controls rza-mix-faders"><label>Low EQ <output id="rzaLowValue">0 dB</output><input type="range" id="rzaLow" min="-12" max="12" value="0"></label><label>Mid EQ <output id="rzaMidValue">0 dB</output><input type="range" id="rzaMid" min="-12" max="12" value="0"></label><label>High EQ <output id="rzaHighValue">0 dB</output><input type="range" id="rzaHigh" min="-12" max="12" value="0"></label><label>Compression <output id="rzaCompressionValue">2:1</output><input type="range" id="rzaCompression" min="1" max="12" value="2"></label></div>'+
 '<div class="rza-actions"><button type="button" class="rza-btn rza-primary" id="rzaMixdown">Render mixdown</button></div><div id="rzaMixStatus" class="rza-inline-status" aria-live="polite"></div></section>'+

 '<section class="rza-card" aria-labelledby="rzaBrandKitHeading"><div class="rza-section-head"><div><div class="rza-kicker">CREATOR BRAND KIT</div><h3 id="rzaBrandKitHeading">Your visual identity</h3><p>Save your colours, typeface and caption treatment, then reuse the kit in your creative workflow.</p></div><span class="rza-status">Saved to your account</span></div><form id="rzaBrandKitForm" class="rza-kit-form"><label>Kit name<input id="rzaBrandKitName" maxlength="64" value="My creator kit" required></label><label>Primary colour<input id="rzaBrandKitPrimary" type="color" value="#251D30"></label><label>Secondary colour<input id="rzaBrandKitSecondary" type="color" value="#756487"></label><label>Accent colour<input id="rzaBrandKitAccent" type="color" value="#C6B4DE"></label><label>Font family<select id="rzaBrandKitFont"><option>Inter</option><option>DM Sans</option><option>Manrope</option><option>Space Grotesk</option><option>Plus Jakarta Sans</option><option>Montserrat</option><option>Lora</option></select></label><label>Caption style<select id="rzaBrandKitCaption"><option value="clean">Clean</option><option value="bold">Bold</option><option value="editorial">Editorial</option><option value="outline">Outlined</option><option value="boxed">Boxed</option></select></label><button type="submit" class="rza-btn rza-primary">Save Brand Kit</button></form><div id="rzaBrandKitPreview" class="rza-kit-preview" aria-live="polite"><span class="rza-kit-preview-label">CAPTION PREVIEW</span><strong>Your story, in your style.</strong><small>Inter · Clean</small></div><div id="rzaBrandKitsList" class="rza-brand-kits-list"><div class="rza-empty">Loading your saved Brand Kits…</div></div><div id="rzaBrandKitStatus" class="rza-inline-status" aria-live="polite"></div></section>'+
 '<section class="rza-card" aria-labelledby="rzaLibraryHeading"><div class="rza-section-head"><div><div class="rza-kicker">YOUR SOUND LIBRARY</div><h3 id="rzaLibraryHeading">Tracks and uploads</h3><p>Songs, beats, voiceovers, stems and mixes saved to your RIZORA account.</p></div><span id="rzaTrackCount" class="rza-status">Loading library…</span></div>'+
 '<div class="rza-library-tools"><label class="rza-search"><span class="rza-sr">Search audio library</span><input type="search" id="rzaSearch" placeholder="Search titles, tags, BPM, key…"></label><select id="rzaKind"><option value="">All audio</option><option value="song">Songs</option><option value="beat">Beats</option><option value="voiceover">Voiceovers</option><option value="mixdown">Mixdowns</option><option value="recording">Recordings</option></select></div>'+
 '<label class="rza-upload" id="rzaUploadDrop"><span class="rza-upload-icon">↑</span><strong>Drop audio files here or browse</strong><small>MP3, WAV, FLAC, AAC, OGG · up to 120 MB · files stay private until you publish them.</small><input type="file" id="rzaAudioFile" accept="audio/mpeg,audio/wav,audio/x-wav,audio/flac,audio/ogg,audio/aac,audio/mp4,audio/webm" multiple></label>'+
 '<div class="rza-upload-meta"><label>Title<input id="rzaUploadTitle" maxlength="120" placeholder="Track title"></label><label>Tags<input id="rzaUploadTags" maxlength="220" placeholder="afrobeats, demo, instrumental"></label><label>Beat licence<select id="rzaUploadLicense"><option value="all-rights-reserved">All rights reserved</option><option value="royalty-free">Royalty-free</option><option value="non-exclusive">Non-exclusive</option><option value="exclusive">Exclusive</option><option value="creative-commons-by">Creative Commons BY</option><option value="creative-commons-by-sa">Creative Commons BY-SA</option><option value="public-domain">Public domain</option></select></label></div>'+
 '<div id="rzaUploadStatus" class="rza-inline-status" aria-live="polite"></div><div id="rzaLibraryList" class="rza-library-list"><div class="rza-loading">Loading your RIZORA audio library…</div></div></section>'+
 '<section class="rza-card" aria-labelledby="rzaJobsHeading"><div class="rza-section-head"><div><div class="rza-kicker">RENDER QUEUE</div><h3 id="rzaJobsHeading">Generation jobs</h3><p>Watch jobs move from queued to processing, then into your library.</p></div></div><div id="rzaJobsList" class="rza-jobs-list"><div class="rza-empty">No audio jobs yet.</div></div></section>'+
 '</main><aside class="rza-rail"><section class="rza-card rza-player-card"><div class="rza-kicker">NOW PLAYING</div><div id="rzaNowPlayingCard" class="rza-now-playing-empty">Choose a track to start listening.</div><div class="rza-transport"><button type="button" id="rzaPrevious" aria-label="Previous track">|◀</button><button type="button" id="rzaPlayPause" aria-label="Play or pause">▶</button><button type="button" id="rzaNext" aria-label="Next track">▶|</button></div><div class="rza-seek"><input id="rzaSeek" type="range" min="0" max="1000" value="0" aria-label="Seek through audio"><div><span id="rzaElapsed">0:00</span><span id="rzaDuration">0:00</span></div></div><label class="rza-volume">Volume<input type="range" id="rzaVolume" min="0" max="100" value="90"></label><button type="button" id="rzaExpandPlayer" class="rza-link-button">Open now playing ↗</button></section>'+
 '<section class="rza-card"><div class="rza-kicker">UP NEXT</div><h3>Queue</h3><div id="rzaQueueList" class="rza-queue-list"><div class="rza-empty">Your queue is empty.</div></div><button type="button" class="rza-btn" id="rzaClearQueue">Clear queue</button></section>'+
 '<section class="rza-card"><div class="rza-kicker">PLAYLISTS</div><h3>Your playlists</h3><form id="rzaPlaylistForm" class="rza-playlist-form"><input id="rzaPlaylistName" maxlength="80" placeholder="New playlist name" aria-label="New playlist name"><button class="rza-btn" type="submit">Create</button></form><div id="rzaPlaylistList" class="rza-queue-list"><div class="rza-empty">No playlists yet.</div></div></section>'+
 '<section class="rza-card rza-offline-card"><div class="rza-kicker">LISTEN ANYWHERE</div><h3>Offline audio</h3><p>Save a track to this device’s installed RIZORA app cache for playback without a connection.</p><small>Offline files stay on this device and do not change your library.</small></section></aside></div>'+
 '<div id="rzaStemPanel" class="rza-card rza-stem-panel" hidden></div><div id="rzaStudioError" class="rza-error" role="alert" hidden></div>'+teleprompterMarkup()+'</section>';
}
function miniPlayerMarkup(){
 return '<aside id="rzAudioMiniPlayer" class="rza-mini-player" hidden aria-label="RIZORA audio mini player"><div class="rza-mini-track"><span class="rza-mini-art">♫</span><span><strong id="rzaMiniTitle">Not playing</strong><small id="rzaMiniArtist">RIZORA Audio</small></span></div><div class="rza-mini-controls"><button type="button" id="rzaMiniPrevious" aria-label="Previous track">|◀</button><button type="button" id="rzaMiniPlay" aria-label="Play or pause">▶</button><button type="button" id="rzaMiniNext" aria-label="Next track">▶|</button></div><button type="button" id="rzaMiniExpand" class="rza-link-button">Now playing</button></aside><div id="rzaNowPlayingOverlay" class="rza-now-playing-overlay" hidden><section class="rza-now-playing-sheet" role="dialog" aria-modal="true" aria-label="Now playing"><button type="button" id="rzaNowClose" class="rza-close" aria-label="Close now playing">×</button><div class="rza-now-art">♫</div><div class="rza-kicker">RIZORA AUDIO</div><h2 id="rzaNowTitle">Not playing</h2><p id="rzaNowArtist">RIZORA Creator</p><div class="rza-now-transport"><button type="button" id="rzaNowPrevious">|◀</button><button type="button" id="rzaNowPlay">▶</button><button type="button" id="rzaNowNext">▶|</button></div><input type="range" id="rzaNowSeek" min="0" max="1000" value="0" aria-label="Seek through audio"><div class="rza-seek-labels"><span id="rzaNowElapsed">0:00</span><span id="rzaNowDuration">0:00</span></div><div id="rzaNowStems" class="rza-now-stems"></div></section></div>';
}
function renderLibrary(){
 var root=document.getElementById("rzaLibraryList");if(!root)return;
 if(!state.tracks.length){root.innerHTML='<div class="rza-empty"><strong>Your library is ready.</strong><span>Generate a beat, record a voiceover or upload your first track.</span></div>';return;}
 root.innerHTML=state.tracks.map(function(track){
  return '<article class="rza-track" data-track-id="'+esc(track.id)+'"><button type="button" class="rza-track-play" data-track-play="'+esc(track.id)+'" aria-label="Play '+esc(track.title)+'">▶</button><div class="rza-track-main"><strong>'+esc(track.title)+'</strong><small>'+esc(track.kind)+' · '+esc(track.bpm?track.bpm+" BPM":"No BPM")+' · '+esc(track.musicalKey||"Key not set")+'</small><div class="rza-tags">'+(track.tags||[]).slice(0,5).map(x=>'<span>'+esc(x)+'</span>').join("")+'</div></div><div class="rza-track-actions"><button type="button" data-track-like="'+esc(track.id)+'" aria-pressed="'+(track.liked?"true":"false")+'" title="Like">♥</button><button type="button" data-track-queue="'+esc(track.id)+'" title="Add to queue">＋</button><button type="button" data-track-offline="'+esc(track.id)+'" title="Save offline">↓</button><button type="button" data-track-publish="'+esc(track.id)+'" title="'+(track.isPublic?"Make private":"Publish to RIZORA library")+'">'+(track.isPublic?"Public":"Publish")+'</button></div></article>';
 }).join("");
 root.querySelectorAll("[data-track-play]").forEach(b=>b.addEventListener("click",()=>playTrack(trackById(b.dataset.trackPlay))));
 root.querySelectorAll("[data-track-like]").forEach(b=>b.addEventListener("click",()=>likeTrack(b.dataset.trackLike,b)));
 root.querySelectorAll("[data-track-queue]").forEach(b=>b.addEventListener("click",()=>addQueue(trackById(b.dataset.trackQueue))));
 root.querySelectorAll("[data-track-offline]").forEach(b=>b.addEventListener("click",()=>saveOffline(b.dataset.trackOffline,b)));
 root.querySelectorAll("[data-track-publish]").forEach(b=>b.addEventListener("click",()=>publishTrack(b.dataset.trackPublish,b)));
 document.getElementById("rzaTrackCount").textContent=state.tracks.length+" tracks";
 renderMixSelectors();renderQueue();
}
function trackById(id){return state.tracks.find(t=>String(t.id)===String(id))||null;}
function renderMixSelectors(){
 ["rzaMixBeat","rzaMixVoice"].forEach(id=>{var select=document.getElementById(id);if(!select)return;var previous=select.value,wants=id==="rzaMixBeat"?"beat":"voiceover";select.innerHTML='<option value="">Choose a '+wants+'</option>'+state.tracks.filter(t=>t.kind===wants||wants==="beat"&&t.kind==="song").map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+'</option>').join("");if(previous)select.value=previous;});
}
function renderQueue(){
 var root=document.getElementById("rzaQueueList");if(!root)return;
 root.innerHTML=state.queue.length?state.queue.map(function(track,index){return '<div class="rza-queue-row"><span>'+String(index+1).padStart(2,"0")+'</span><button type="button" data-queue-play="'+esc(track.id)+'">'+esc(track.title)+'</button><button type="button" data-queue-remove="'+esc(track.id)+'" aria-label="Remove from queue">×</button></div>';}).join(""):'<div class="rza-empty">Your queue is empty.</div>';
 root.querySelectorAll("[data-queue-play]").forEach(b=>b.addEventListener("click",()=>playTrack(trackById(b.dataset.queuePlay))));
 root.querySelectorAll("[data-queue-remove]").forEach(b=>b.addEventListener("click",()=>removeQueue(b.dataset.queueRemove)));
}
function renderPlaylists(){
 var root=document.getElementById("rzaPlaylistList");if(!root)return;
 root.innerHTML=state.playlists.length?state.playlists.map(p=>'<div class="rza-queue-row"><span>♫</span><span>'+esc(p.title)+'</span></div>').join(""):'<div class="rza-empty">No playlists yet.</div>';
}
async function loadLibrary(){
 var root=document.getElementById("rzaLibraryList");if(root)root.innerHTML='<div class="rza-loading">Loading your RIZORA audio library…</div>';
 try{
  var query=document.getElementById("rzaSearch")?.value||"",kind=document.getElementById("rzaKind")?.value||"";
  var params=new URLSearchParams({limit:"80"});if(query)params.set("q",query);if(kind)params.set("kind",kind);
  var results=await api("/api/audio/library?"+params.toString());state.tracks=results.tracks||[];renderLibrary();
  var [queue,playlists,jobs]=await Promise.all([api("/api/audio/queue"),api("/api/audio/playlists"),api("/api/audio/jobs")]);
  state.queue=queue.queue||[];state.playlists=playlists.playlists||[];state.jobs=jobs.jobs||[];renderQueue();renderPlaylists();renderJobs();await loadBrandKits();
 }catch(error){if(root)root.innerHTML='<div class="rza-error" role="alert">'+esc(error.message)+'</div>';showError(error.message);}
}

function renderBrandKits(){
 var root=document.getElementById("rzaBrandKitsList");if(!root)return;
 if(!state.brandKits.length){root.innerHTML='<div class="rza-empty">No Brand Kits saved yet. Create one above to keep your visual style close.</div>';return;}
 root.innerHTML=state.brandKits.map(function(kit){
  return '<article class="rza-brand-kit" style="--kit-primary:'+esc(kit.primaryColor)+';--kit-secondary:'+esc(kit.secondaryColor)+';--kit-accent:'+esc(kit.accentColor)+'"><div class="rza-brand-kit-swatches"><i></i><i></i><i></i></div><div class="rza-brand-kit-copy"><strong>'+esc(kit.name)+'</strong><small>'+esc(kit.fontFamily)+' · '+esc(kit.captionStyle)+'</small></div><div class="rza-brand-kit-actions"><button type="button" class="rza-btn" data-kit-use="'+esc(kit.id)+'">Use kit</button><button type="button" class="rza-btn" data-kit-delete="'+esc(kit.id)+'" aria-label="Delete '+esc(kit.name)+'">Delete</button></div></article>';
 }).join("");
 root.querySelectorAll("[data-kit-use]").forEach(function(button){button.onclick=function(){applyBrandKit(button.dataset.kitUse);};});
 root.querySelectorAll("[data-kit-delete]").forEach(function(button){button.onclick=async function(){
  if(!window.confirm("Delete this Brand Kit?"))return;
  try{await api("/api/audio/brand-kits/"+encodeURIComponent(button.dataset.kitDelete),{method:"DELETE"});state.brandKits=state.brandKits.filter(function(kit){return kit.id!==button.dataset.kitDelete;});if(state.activeKitId===button.dataset.kitDelete){state.activeKitId="";window.RIZORA_ACTIVE_BRAND_KIT=null;}renderBrandKits();var status=document.getElementById("rzaBrandKitStatus");if(status)status.textContent="Brand Kit deleted.";}catch(error){showError(error.message);}
 };});
}
async function loadBrandKits(){
 try{var result=await api("/api/audio/brand-kits");state.brandKits=result.kits||[];renderBrandKits();if(state.activeKitId&&state.brandKits.some(function(kit){return kit.id===state.activeKitId;}))applyBrandKit(state.activeKitId);}
 catch(error){var root=document.getElementById("rzaBrandKitsList");if(root)root.innerHTML='<div class="rza-error" role="alert">'+esc(error.message)+'</div>';}
}
function applyBrandKit(id){
 var kit=state.brandKits.find(function(item){return String(item.id)===String(id);});if(!kit)return;
 state.activeKitId=kit.id;window.RIZORA_ACTIVE_BRAND_KIT=Object.assign({},kit);window.RIZORA_BRAND_KITS=state.brandKits.slice();
 var preview=document.getElementById("rzaBrandKitPreview");
 if(preview){preview.style.setProperty("--kit-primary",kit.primaryColor);preview.style.setProperty("--kit-secondary",kit.secondaryColor);preview.style.setProperty("--kit-accent",kit.accentColor);preview.style.fontFamily='"'+kit.fontFamily+'",sans-serif';preview.dataset.captionStyle=kit.captionStyle;var sample=preview.querySelector("strong"),meta=preview.querySelector("small");if(sample){sample.textContent="Your story, in your style.";sample.style.fontFamily=preview.style.fontFamily;}if(meta)meta.textContent=kit.fontFamily+" · "+kit.captionStyle;}
 var status=document.getElementById("rzaBrandKitStatus");if(status)status.textContent=kit.name+" is now the active Brand Kit for your creator tools.";
 renderBrandKits();
}
function bindBrandKitControls(){
 var form=document.getElementById("rzaBrandKitForm");if(!form||form.dataset.bound==="true")return;form.dataset.bound="true";
 form.onsubmit=async function(event){
  event.preventDefault();
  var status=document.getElementById("rzaBrandKitStatus"),button=form.querySelector('button[type="submit"]');
  var payload={name:document.getElementById("rzaBrandKitName").value.trim(),primaryColor:document.getElementById("rzaBrandKitPrimary").value,secondaryColor:document.getElementById("rzaBrandKitSecondary").value,accentColor:document.getElementById("rzaBrandKitAccent").value,fontFamily:document.getElementById("rzaBrandKitFont").value,captionStyle:document.getElementById("rzaBrandKitCaption").value};
  if(!payload.name){status.textContent="Give your Brand Kit a name.";return;}
  buttonState(button,true,"Saving…");
  try{var result=await api("/api/audio/brand-kits",{method:"POST",body:JSON.stringify(payload)});state.brandKits.unshift(result.kit);renderBrandKits();applyBrandKit(result.kit.id);status.textContent="Brand Kit saved to your RIZORA account.";}
  catch(error){status.textContent=error.message;}
  finally{buttonState(button,false,"Save Brand Kit");}
 };
}

function showError(message){var box=document.getElementById("rzaStudioError");if(box){box.textContent=message;box.hidden=false;}}
function hideError(){var box=document.getElementById("rzaStudioError");if(box){box.hidden=true;box.textContent="";}}
async function makeJob(kind,payload,statusId){
 hideError();var status=statusId?document.getElementById(statusId):null;
 if(status)status.textContent="Adding your job to the RIZORA render queue…";
 try{
  var result=await api("/api/audio/jobs",{method:"POST",body:JSON.stringify(Object.assign({kind:kind},payload||{}))});
  if(status)status.textContent="Queued · job "+result.job.id.slice(0,8);
  await refreshJobs();
  pollJobs();
  return result.job;
 }catch(error){if(status)status.textContent=error.message;showError(error.message);throw error;}
}
async function refreshJobs(){
 var result=await api("/api/audio/jobs");state.jobs=result.jobs||[];renderJobs();
 if(state.jobs.some(job=>job.status==="queued"||job.status==="processing"))pollJobs();else if(state.jobTimer){clearInterval(state.jobTimer);state.jobTimer=null;}
}
function pollJobs(){
 if(state.jobTimer)return;
 state.jobTimer=setInterval(async function(){
  try{var result=await api("/api/audio/jobs");state.jobs=result.jobs||[];renderJobs();var active=state.jobs.some(job=>job.status==="queued"||job.status==="processing");if(!active){clearInterval(state.jobTimer);state.jobTimer=null;await loadLibrary();}}
  catch(_){}
 },1800);
}
function renderJobs(){
 var root=document.getElementById("rzaJobsList");if(!root)return;
 root.innerHTML=state.jobs.length?state.jobs.slice(0,10).map(function(job){return '<article class="rza-job rza-job-'+esc(job.status)+'"><div class="rza-job-head"><strong>'+esc(job.kind)+' · '+esc(job.status)+'</strong><span>'+Number(job.progress||0)+'%</span></div><div class="rza-progress"><i style="width:'+Math.max(0,Math.min(100,Number(job.progress||0)))+'%"></i></div><small>'+esc(job.message||"")+'</small>'+(job.error?'<p class="rza-error-text">'+esc(job.error)+'</p>':"")+(job.trackId?'<button class="rza-link-button" type="button" data-job-play="'+esc(job.trackId)+'">Open result ↗</button>':"")+'</article>';}).join(""):'<div class="rza-empty">No generation jobs yet. Your renders will appear here.</div>';
 root.querySelectorAll("[data-job-play]").forEach(b=>b.addEventListener("click",()=>{var track=trackById(b.dataset.jobPlay);if(track)playTrack(track);}));
}
async function fetchTrack(id){
 var result=await api("/api/audio/tracks/"+encodeURIComponent(id));return result.track;
}
function clearStemPlayers(){
 state.stemPlayers.forEach(function(player){try{player.pause();player.src="";}catch(_){}});
 state.stemPlayers=[];state.stemMute={};state.stemSolo="";
}
async function showStems(track){
 var panel=document.getElementById("rzaStemPanel");if(!panel)return;
 if(!track.stems||!track.stems.length){panel.hidden=true;panel.innerHTML="";return;}
 panel.hidden=false;
 panel.innerHTML='<div class="rza-section-head"><div><div class="rza-kicker">SEPARATE STEMS</div><h3>Stem controls</h3><p>Mute or solo each part while the stems stay aligned.</p></div></div>'+track.stems.map(s=>'<div class="rza-stem-row"><strong>'+esc(s.type)+'</strong><button type="button" data-stem-mute="'+esc(s.id)+'" aria-pressed="false">Mute</button><button type="button" data-stem-solo="'+esc(s.id)+'" aria-pressed="false">Solo</button><input type="range" data-stem-gain="'+esc(s.id)+'" min="0" max="100" value="100" aria-label="'+esc(s.type)+' level"></div>').join("");
 state.stemPlayers=track.stems.map(function(stem){var player=new Audio(API+stem.streamUrl);player.preload="auto";player.volume=1;return {id:stem.id,type:stem.type,audio:player};});
 panel.querySelectorAll("[data-stem-mute]").forEach(b=>b.addEventListener("click",function(){var id=b.dataset.stemMute;state.stemMute[id]=!state.stemMute[id];b.setAttribute("aria-pressed",state.stemMute[id]?"true":"false");b.classList.toggle("active",state.stemMute[id]);applyStemMix();}));
 panel.querySelectorAll("[data-stem-solo]").forEach(b=>b.addEventListener("click",function(){state.stemSolo=state.stemSolo===b.dataset.stemSolo?"":b.dataset.stemSolo;panel.querySelectorAll("[data-stem-solo]").forEach(x=>{var active=x.dataset.stemSolo===state.stemSolo;x.setAttribute("aria-pressed",active?"true":"false");x.classList.toggle("active",active);});applyStemMix();}));
 panel.querySelectorAll("[data-stem-gain]").forEach(b=>b.addEventListener("input",function(){var p=state.stemPlayers.find(x=>x.id===b.dataset.stemGain);if(p)p.audio.volume=Number(b.value)/100;}));
}
function applyStemMix(){
 state.stemPlayers.forEach(function(player){var muted=state.stemMute[player.id]===true,soloed=!!state.stemSolo&&state.stemSolo!==player.id;player.audio.muted=muted||soloed;});
}
function syncStemPlayers(){
 if(!state.stemPlayers.length)return;
 state.stemPlayers.forEach(function(player){try{player.audio.currentTime=audio.currentTime;if(!audio.paused)player.audio.play().catch(()=>{});else player.audio.pause();}catch(_){}});
}
function stopStemPlayers(){state.stemPlayers.forEach(p=>p.audio.pause());}
async function playTrack(track){
 if(!track)return;
 try{
  clearStemPlayers();
  state.current=track;audio.src=API+track.streamUrl;audio.currentTime=0;audio.load();await audio.play();
  updatePlayer();try{var full=await fetchTrack(track.id);state.current=full;showStems(full);updatePlayer();}catch(_){}
  var card=document.getElementById("rzaNowPlayingCard");if(card)card.textContent=track.title+" · "+track.artist;
  api("/api/audio/history",{method:"POST",body:JSON.stringify({trackId:track.id,positionSeconds:0})}).catch(()=>{});
 }catch(error){showError(error.message||"Audio playback could not start.");}
}
function updatePlayer(){
 var track=state.current,playing=!audio.paused;
 var mini=document.getElementById("rzAudioMiniPlayer");if(mini)mini.hidden=!track;
 if(track){var title=document.getElementById("rzaMiniTitle"),artist=document.getElementById("rzaMiniArtist"),nowTitle=document.getElementById("rzaNowTitle"),nowArtist=document.getElementById("rzaNowArtist");if(title)title.textContent=track.title;if(artist)artist.textContent=track.artist||"RIZORA Creator";if(nowTitle)nowTitle.textContent=track.title;if(nowArtist)nowArtist.textContent=track.artist||"RIZORA Creator";}
 ["rzaPlayPause","rzaMiniPlay","rzaNowPlay"].forEach(id=>{var b=document.getElementById(id);if(b)b.textContent=playing?"Ⅱ":"▶";});
 var duration=Number(audio.duration)||Number(track&&track.durationSeconds)||0,elapsed=Number(audio.currentTime)||0;
 ["rzaSeek","rzaNowSeek"].forEach(id=>{var input=document.getElementById(id);if(input){input.max=1000;input.value=duration?Math.round(elapsed/duration*1000):0;}});
 ["rzaElapsed","rzaNowElapsed"].forEach(id=>{var el=document.getElementById(id);if(el)el.textContent=fmtTime(elapsed);});
 ["rzaDuration","rzaNowDuration"].forEach(id=>{var el=document.getElementById(id);if(el)el.textContent=fmtTime(duration);});
}
function playPause(){if(audio.paused){audio.play().then(()=>syncStemPlayers()).catch(error=>showError(error.message));}else{audio.pause();stopStemPlayers();}updatePlayer();}
function nextTrack(){
 var list=state.queue.length?state.queue:state.tracks;
 if(!list.length)return;
 var index=list.findIndex(t=>state.current&&t.id===state.current.id);
 var next=list[(index+1+list.length)%list.length];playTrack(next);
}
function previousTrack(){
 if(audio.currentTime>4){audio.currentTime=0;syncStemPlayers();return;}
 var list=state.queue.length?state.queue:state.tracks,index=list.findIndex(t=>state.current&&t.id===state.current.id),previous=list[(index-1+list.length)%list.length];
 if(previous)playTrack(previous);
}
async function addQueue(track){
 if(!track)return;
 if(!state.queue.some(x=>x.id===track.id))state.queue.push(track);
 await api("/api/audio/queue",{method:"PUT",body:JSON.stringify({trackIds:state.queue.map(x=>x.id)})});
 renderQueue();toast("Added to your audio queue.");
}
async function removeQueue(id){
 state.queue=state.queue.filter(x=>x.id!==id);await api("/api/audio/queue",{method:"PUT",body:JSON.stringify({trackIds:state.queue.map(x=>x.id)})});renderQueue();
}
async function likeTrack(id,button){
 try{var liked=button.getAttribute("aria-pressed")==="true";await api("/api/audio/tracks/"+id+"/like",{method:liked?"DELETE":"POST",json:false});button.setAttribute("aria-pressed",liked?"false":"true");button.classList.toggle("active",!liked);}
 catch(error){showError(error.message);}
}
async function publishTrack(id,button){
 try{var track=trackById(id),publish=!(track&&track.isPublic);await api("/api/audio/tracks/"+id,{method:"PATCH",body:JSON.stringify({isPublic:publish})});if(track)track.isPublic=publish;button.textContent=publish?"Public":"Publish";toast(publish?"Published to your RIZORA library.":"Track set to private.");}
 catch(error){showError(error.message);}
}
async function saveOffline(id,button){
 button.disabled=true;button.textContent="Saving…";
 try{
  if(!("serviceWorker" in navigator))throw new Error("Install RIZORA as an app to save audio offline.");
  var registration=await navigator.serviceWorker.ready,worker=navigator.serviceWorker.controller||registration.active;
  if(!worker)throw new Error("RIZORA's offline player is still starting. Reload the app and try again.");
  var url="/api/audio/tracks/"+encodeURIComponent(id)+"/stream",channel=new MessageChannel();
  await new Promise(function(resolve,reject){
   var timeout=setTimeout(function(){channel.port1.close();reject(new Error("The offline save did not finish. Check your connection and try again."));},45000);
   channel.port1.onmessage=function(event){clearTimeout(timeout);channel.port1.close();var result=event.data||{};if(result.ok)resolve(result);else reject(new Error(result.error||"This track could not be saved offline."));};
   worker.postMessage({type:"RIZORA_CACHE_AUDIO",url:url},[channel.port2]);
  });
  toast("Audio saved for offline playback on this device.");button.textContent="Saved";
 }catch(error){button.textContent="↓";showError(error.message);}
 finally{button.disabled=false;}
}
function updateSliderOutput(id,output,formatter){
 var input=document.getElementById(id),target=document.getElementById(output);if(!input||!target)return;
 var render=function(){target.textContent=formatter(Number(input.value));};input.addEventListener("input",render);render();
}
async function uploadFile(file){
 if(!file)return;
 var status=document.getElementById("rzaUploadStatus");status.textContent="Uploading "+file.name+"…";
 try{
  var headers=authHeaders({"Content-Type":file.type||"audio/wav","X-Audio-Filename":encodeURIComponent(file.name),"X-Audio-Title":encodeURIComponent(document.getElementById("rzaUploadTitle").value||file.name.replace(/\.[^.]+$/,"")),"X-Audio-Tags":encodeURIComponent(document.getElementById("rzaUploadTags").value||""),"X-Audio-License":document.getElementById("rzaUploadLicense").value});
  if(window.RIZORA_CSRF_HEADERS)headers=await window.RIZORA_CSRF_HEADERS(headers);
  var response=await fetch(API+"/api/audio/uploads",{method:"POST",headers:headers,body:file,credentials:"include"});
  var data={};try{data=await response.json();}catch(_){}
  if(!response.ok)throw new Error(data.error||"Upload failed.");
  status.textContent="Uploaded. Extracting audio tags and duration…";await loadLibrary();pollJobs();
 }catch(error){status.textContent=error.message;showError(error.message);}
}
async function startRecording(){
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder)throw new Error("Voice recording is not supported in this browser.");
 var stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 var mime=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/webm"].find(type=>MediaRecorder.isTypeSupported(type))||"";
 state.recorded=[];state.recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
 state.recorder.ondataavailable=function(event){if(event.data&&event.data.size)state.recorded.push(event.data);};
 state.recorder.onstop=function(){
  stream.getTracks().forEach(track=>track.stop());state.recording=false;
  var blob=new Blob(state.recorded,{type:state.recorder.mimeType||"audio/webm"}),url=URL.createObjectURL(blob);
  var preview=document.getElementById("rzaRecordedPreview");preview.src=url;preview.hidden=false;
  var file=new File([blob],"voiceover-recording.webm",{type:blob.type||"audio/webm"});
  uploadFile(file).then(()=>{document.getElementById("rzaVoiceStatus").textContent="Recording saved to your RIZORA library.";}).catch(()=>{});
  setRecordingButtons(false);
 };
 state.recorder.start(250);state.recording=true;setRecordingButtons(true);
}
function stopRecording(){if(state.recorder&&state.recording){state.recorder.stop();state.recording=false;}}
function setRecordingButtons(active){var start=document.getElementById("rzaRecord"),stop=document.getElementById("rzaStopRecord");if(start)start.disabled=active;if(stop)stop.disabled=!active;var status=document.getElementById("rzaVoiceStatus");if(status)status.textContent=active?"Recording… microphone is active.":"Recording stopped.";}
function resetPattern(){
 state.pattern={kick:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],snare:[0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],hat:[1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],bass:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],melody:[1,0,0,1,0,0,1,0,0,1,0,0,1,0,0,0]};
 var root=currentRoot(),grid=root&&root.querySelector(".rza-sequencer");if(grid)grid.outerHTML=patternsMarkup();bindSteps();
}
function bindSteps(){
 document.querySelectorAll("[data-step-track]").forEach(function(button){button.onclick=function(){var track=button.dataset.stepTrack,index=Number(button.dataset.stepIndex);state.pattern[track][index]=state.pattern[track][index]?0:1;button.classList.toggle("active",!!state.pattern[track][index]);button.setAttribute("aria-pressed",state.pattern[track][index]?"true":"false");};});
}

function syncTeleprompterText(){
 var source=document.getElementById("rzaVoiceText"),target=document.getElementById("rzaTeleprompterText");if(!target)return;
 var text=String(source&&source.value||"").trim();
 target.textContent=text||"Write a voiceover script to begin.";
}
function stopTeleprompter(){
 state.teleprompterRunning=false;
 if(state.teleprompterFrame)cancelAnimationFrame(state.teleprompterFrame);
 state.teleprompterFrame=0;state.teleprompterLastFrame=0;
 var button=document.getElementById("rzaTeleprompterPlay");if(button)button.textContent="Start scrolling";
}
function teleprompterTick(now){
 if(!state.teleprompterRunning)return;
 var target=document.getElementById("rzaTeleprompterText");if(!target){stopTeleprompter();return;}
 var delta=state.teleprompterLastFrame?Math.min(80,now-state.teleprompterLastFrame):0;
 state.teleprompterLastFrame=now;
 var speed=Number(document.getElementById("rzaTeleprompterSpeed")?.value||42);
 target.scrollTop+=delta*speed/1000;
 if(target.scrollTop+target.clientHeight>=target.scrollHeight-2){stopTeleprompter();return;}
 state.teleprompterFrame=requestAnimationFrame(teleprompterTick);
}
function startTeleprompter(){
 syncTeleprompterText();
 var target=document.getElementById("rzaTeleprompterText");if(!target)return;
 if(target.scrollHeight<=target.clientHeight+2){target.scrollTop=0;}
 state.teleprompterRunning=true;state.teleprompterLastFrame=0;
 var button=document.getElementById("rzaTeleprompterPlay");if(button)button.textContent="Pause scrolling";
 state.teleprompterFrame=requestAnimationFrame(teleprompterTick);
}
function openTeleprompter(){
 var overlay=document.getElementById("rzaTeleprompter");if(!overlay)return;
 state.teleprompterReturnFocus=document.activeElement;syncTeleprompterText();
 var target=document.getElementById("rzaTeleprompterText");if(target)target.scrollTop=0;
 overlay.hidden=false;document.body.classList.add("rza-teleprompter-open");
 var close=document.getElementById("rzaTeleprompterClose");if(close)close.focus();
}
function closeTeleprompter(){
 var overlay=document.getElementById("rzaTeleprompter");stopTeleprompter();
 if(overlay)overlay.hidden=true;
 document.body.classList.remove("rza-teleprompter-open");
 var prior=state.teleprompterReturnFocus;state.teleprompterReturnFocus=null;
 if(prior&&typeof prior.focus==="function")prior.focus();
}
function bindTeleprompter(){
 var byId=id=>document.getElementById(id);
 if(!byId("rzaTeleprompter"))return;
 byId("rzaOpenTeleprompter").onclick=openTeleprompter;
 byId("rzaTeleprompterClose").onclick=closeTeleprompter;
 byId("rzaTeleprompterPlay").onclick=function(){if(state.teleprompterRunning)stopTeleprompter();else startTeleprompter();};
 byId("rzaTeleprompterReset").onclick=function(){stopTeleprompter();var target=byId("rzaTeleprompterText");if(target)target.scrollTop=0;};
 byId("rzaTeleprompterRecord").onclick=async function(){
  try{if(!state.recording)await startRecording();startTeleprompter();}
  catch(error){showError(error.message);}
 };
 byId("rzaVoiceText").addEventListener("input",syncTeleprompterText);
 byId("rzaTeleprompterSpeed").addEventListener("input",function(){byId("rzaTeleprompterSpeedValue").textContent=this.value+" px/s";});
 byId("rzaTeleprompterSize").addEventListener("input",function(){byId("rzaTeleprompterSizeValue").textContent=this.value+" px";byId("rzaTeleprompterText").style.fontSize=this.value+"px";});
 byId("rzaTeleprompter").addEventListener("click",function(event){if(event.target===this)closeTeleprompter();});
 byId("rzaTeleprompter").addEventListener("keydown",function(event){
  if(event.key==="Escape"){event.preventDefault();closeTeleprompter();return;}
  if(event.key==="Tab"){var focusable=Array.from(this.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')).filter(function(node){return node.offsetParent!==null;});if(!focusable.length)return;var first=focusable[0],last=focusable[focusable.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
 });
 syncTeleprompterText();
}

function bindControls(){
 bindSteps();
 updateSliderOutput("rzaSwing","rzaSwingValue",x=>x+"%");
 updateSliderOutput("rzaBeatGain","rzaBeatGainValue",x=>x+"%");
 updateSliderOutput("rzaVocalGain","rzaVocalGainValue",x=>x+"%");
 updateSliderOutput("rzaPan","rzaPanValue",x=>x===0?"Center":(x<0?"L ":"R ")+Math.abs(x));
 updateSliderOutput("rzaLow","rzaLowValue",x=>x+" dB");
 updateSliderOutput("rzaMid","rzaMidValue",x=>x+" dB");
 updateSliderOutput("rzaHigh","rzaHighValue",x=>x+" dB");
 updateSliderOutput("rzaCompression","rzaCompressionValue",x=>x+":1");
 var byId=id=>document.getElementById(id);
 bindBrandKitControls();bindTeleprompter();
 byId("rzaResetPattern").onclick=resetPattern;
 byId("rzaGenerateBeat").onclick=()=>makeJob("beat",sequencerPayload(),"rzaBeatStatus");
 byId("rzaGenerateMusic").onclick=()=>makeJob("music",sequencerPayload(),"rzaBeatStatus");
 byId("rzaGenerateVoice").onclick=()=>makeJob("voiceover",{title:"NOIR voiceover",text:byId("rzaVoiceText").value,voice:byId("rzaVoice").value,speed:byId("rzaVoiceSpeed").value},"rzaVoiceStatus");
 byId("rzaRecord").onclick=()=>startRecording().catch(e=>showError(e.message));
 byId("rzaStopRecord").onclick=stopRecording;
 byId("rzaMixdown").onclick=()=>makeJob("mixdown",{title:"RIZORA mixdown",beatTrackId:byId("rzaMixBeat").value,voiceTrackId:byId("rzaMixVoice").value,beatGain:Number(byId("rzaBeatGain").value)/100,vocalGain:Number(byId("rzaVocalGain").value)/100,pan:Number(byId("rzaPan").value)/100,lowGain:Number(byId("rzaLow").value),midGain:Number(byId("rzaMid").value),highGain:Number(byId("rzaHigh").value),compression:Number(byId("rzaCompression").value)},"rzaMixStatus");
 byId("rzaRefresh").onclick=loadLibrary;
 byId("rzaSearch").addEventListener("input",debounce(loadLibrary,320));
 byId("rzaKind").onchange=loadLibrary;
 byId("rzaAudioFile").addEventListener("change",function(){Array.from(this.files||[]).forEach(uploadFile);this.value="";});
 var drop=byId("rzaUploadDrop");
 ["dragenter","dragover"].forEach(evt=>drop.addEventListener(evt,e=>{e.preventDefault();drop.classList.add("dragover");}));
 ["dragleave","drop"].forEach(evt=>drop.addEventListener(evt,e=>{e.preventDefault();drop.classList.remove("dragover");}));
 drop.addEventListener("drop",e=>Array.from(e.dataTransfer.files||[]).filter(f=>f.type.indexOf("audio/")===0).forEach(uploadFile));
 byId("rzaPlaylistForm").onsubmit=async function(e){e.preventDefault();var title=byId("rzaPlaylistName").value.trim();if(!title)return;try{await api("/api/audio/playlists",{method:"POST",body:JSON.stringify({title:title})});byId("rzaPlaylistName").value="";var p=await api("/api/audio/playlists");state.playlists=p.playlists||[];renderPlaylists();}catch(error){showError(error.message);}};
 byId("rzaClearQueue").onclick=async function(){state.queue=[];await api("/api/audio/queue",{method:"PUT",body:JSON.stringify({trackIds:[]})});renderQueue();};
 byId("rzaPlayPause").onclick=playPause;byId("rzaMiniPlay").onclick=playPause;byId("rzaNowPlay").onclick=playPause;
 byId("rzaPrevious").onclick=previousTrack;byId("rzaMiniPrevious").onclick=previousTrack;byId("rzaNowPrevious").onclick=previousTrack;
 byId("rzaNext").onclick=nextTrack;byId("rzaMiniNext").onclick=nextTrack;byId("rzaNowNext").onclick=nextTrack;
 byId("rzaExpandPlayer").onclick=()=>toggleNowPlaying(true);byId("rzaMiniExpand").onclick=()=>toggleNowPlaying(true);
 byId("rzaVolume").oninput=e=>audio.volume=Number(e.target.value)/100;
 ["rzaSeek","rzaNowSeek"].forEach(id=>byId(id).addEventListener("input",function(){var duration=audio.duration||state.current&&state.current.durationSeconds||0;if(duration){audio.currentTime=duration*Number(this.value)/1000;syncStemPlayers();}}));
 byId("rzaNowClose").onclick=()=>toggleNowPlaying(false);
 byId("rzaMiniPlayer").hidden=!state.current;
}
function sequencerPayload(){return {title:"RIZORA beat",bpm:Number(document.getElementById("rzaBpm").value),musicalKey:document.getElementById("rzaKey").value,swing:Number(document.getElementById("rzaSwing").value)/100,durationSeconds:Number(document.getElementById("rzaDuration").value),pattern:state.pattern,includeStems:document.getElementById("rzaIncludeStems").checked,tags:["self-hosted","sequencer"]};}
function debounce(fn,wait){var timer;return function(){clearTimeout(timer);timer=setTimeout(fn,wait);};}
function toggleNowPlaying(open){var overlay=document.getElementById("rzaNowPlayingOverlay");if(overlay)overlay.hidden=!open;state.nowPlaying=!!open;var stems=document.getElementById("rzaNowStems");if(stems){var panel=document.getElementById("rzaStemPanel");stems.innerHTML=panel&&!panel.hidden?panel.innerHTML:"";}}
function updatePlaybackTime(){updatePlayer();if(state.stemPlayers.length)syncStemPlayers();}
function ensureMiniPlayer(){
 if(document.getElementById("rzAudioMiniPlayer"))return;
 document.body.insertAdjacentHTML("beforeend",miniPlayerMarkup());
 var mini=document.getElementById("rzAudioMiniPlayer");mini.hidden=!state.current;
 document.getElementById("rzaMiniPlay").onclick=playPause;
 document.getElementById("rzaMiniPrevious").onclick=previousTrack;
 document.getElementById("rzaMiniNext").onclick=nextTrack;
 document.getElementById("rzaMiniExpand").onclick=()=>toggleNowPlaying(true);
 document.getElementById("rzaNowClose").onclick=()=>toggleNowPlaying(false);
 document.getElementById("rzaNowPlay").onclick=playPause;document.getElementById("rzaNowPrevious").onclick=previousTrack;document.getElementById("rzaNowNext").onclick=nextTrack;
 document.getElementById("rzaNowSeek").oninput=function(){var d=audio.duration||0;if(d)audio.currentTime=d*Number(this.value)/1000;};
}
function bindGlobalPlayer(){
 if(audio.__rzaBound)return;audio.__rzaBound=true;
 audio.addEventListener("timeupdate",updatePlaybackTime);audio.addEventListener("play",updatePlayer);audio.addEventListener("pause",updatePlayer);
 audio.addEventListener("loadedmetadata",updatePlayer);audio.addEventListener("ended",nextTrack);
 document.addEventListener("keydown",function(event){
  var target=event.target,typing=target&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  if(typing||!state.current||!document.getElementById("rzaTeleprompter")?.hidden)return;
  if(event.code==="Space"){event.preventDefault();playPause();}
  if(event.key==="ArrowRight"){audio.currentTime=Math.min(audio.duration||audio.currentTime+5,audio.currentTime+5);syncStemPlayers();}
  if(event.key==="ArrowLeft"){audio.currentTime=Math.max(0,audio.currentTime-5);syncStemPlayers();}
  if(event.key.toLowerCase()==="n")nextTrack();
  if(event.key.toLowerCase()==="j")previousTrack();
 });
}
function mount(){
 var root=currentRoot();if(!root||root.dataset.rzaMounted==="true")return;
 root.dataset.rzaMounted="true";
 bindGlobalPlayer();ensureMiniPlayer();
 bindControls();
 renderJobs();
 loadLibrary();
}
function mountNoirTools(){
 var dock=document.getElementById("rzNoirAudioTools");if(!dock||dock.dataset.bound==="true")return;
 dock.dataset.bound="true";
 dock.innerHTML='<section class="rza-noir-dock"><div class="rza-noir-dock-head"><div><div class="rza-kicker">NOIR × RIZORA AUDIO</div><strong>Make sound from your chat</strong><p>Generate a beat, an instrumental or a voiceover directly into your library.</p></div><span class="rza-status">Self-hosted</span></div><div class="rza-noir-kind" role="group" aria-label="Choose audio type"><button type="button" data-noir-kind="beat" class="active" aria-pressed="true">Beat</button><button type="button" data-noir-kind="music" aria-pressed="false">Instrumental</button><button type="button" data-noir-kind="voiceover" aria-pressed="false">Voiceover</button></div><label>Describe the sound<textarea id="rzaNoirAudioPrompt" rows="2" maxlength="1800" placeholder="A warm Afro-fusion groove with crisp drums and rounded bass…"></textarea></label><div class="rza-noir-quick"><label>BPM<input id="rzaNoirBpm" type="number" min="60" max="180" value="112"></label><label>Key<select id="rzaNoirKey"><option>C minor</option><option>A minor</option><option>D minor</option><option>G minor</option><option>C major</option><option>F major</option></select></label><button type="button" class="rza-btn rza-primary" id="rzaNoirGenerate">Generate audio</button></div><div id="rzaNoirJobStatus" class="rza-inline-status" aria-live="polite"></div><button type="button" class="rza-link-button" id="rzaNoirOpenStudio">Open Audio Studio ↗</button></section>';
 var selected="beat";
 dock.querySelectorAll("[data-noir-kind]").forEach(button=>button.onclick=function(){selected=button.dataset.noirKind;dock.querySelectorAll("[data-noir-kind]").forEach(x=>{var active=x===button;x.classList.toggle("active",active);x.setAttribute("aria-pressed",active?"true":"false");});});
 document.getElementById("rzaNoirGenerate").onclick=async function(){
  var status=document.getElementById("rzaNoirJobStatus"),prompt=document.getElementById("rzaNoirAudioPrompt").value.trim();if(!prompt){status.textContent="Describe the sound before generating.";return;}
  buttonState(this,true,"Queueing…");
  try{
   var payload={title:"NOIR "+(selected==="voiceover"?"voiceover":selected==="beat"?"beat":"instrumental"),prompt:prompt,bpm:Number(document.getElementById("rzaNoirBpm").value),musicalKey:document.getElementById("rzaNoirKey").value,tags:["noir","self-hosted"]};
   if(selected==="voiceover")payload.text=prompt;
   var result=await api("/api/audio/jobs",{method:"POST",body:JSON.stringify(Object.assign({kind:selected},payload))});
   status.textContent="Job "+result.job.id.slice(0,8)+" queued. NOIR will show the result here when the Render worker finishes.";
   pollNoirJob(result.job.id,status);
  }catch(error){status.textContent=error.message;}
  finally{buttonState(this,false,"Generate audio");}
 };
 document.getElementById("rzaNoirOpenStudio").onclick=function(){if(window.RIZORA_STUDIO_PAGE&&window.RIZORA_STUDIO_PAGE.open)window.RIZORA_STUDIO_PAGE.open("audio");else if(window.RIZORA_GOTO)window.RIZORA_GOTO("studio");};
}
function buttonState(button,disabled,label){button.disabled=disabled;button.textContent=label;}
async function pollNoirJob(id,status){
 var timer=setInterval(async function(){
  try{
   var result=await api("/api/audio/jobs/"+id),job=result.job;
   status.textContent=job.message+" · "+job.progress+"%";
   if(job.status==="ready"){clearInterval(timer);status.innerHTML='Audio saved to your library. <button type="button" class="rza-link-button" id="rzaNoirOpenResult">Open result ↗</button>';var b=document.getElementById("rzaNoirOpenResult");if(b)b.onclick=function(){window.RIZORA_GOTO&&window.RIZORA_GOTO("audio-studio");};}
   if(job.status==="failed"||job.status==="cancelled"){clearInterval(timer);status.textContent=job.error||job.message||"Audio job did not finish.";}
  }catch(error){status.textContent=error.message;clearInterval(timer);}
 },2000);
}
function observeApp(){
 bindGlobalPlayer();ensureMiniPlayer();
 var content=document.getElementById("content");
 if(content&&window.MutationObserver){
  state.contentObserver=new MutationObserver(function(){
   if(!document.getElementById("rzaTeleprompter")){stopTeleprompter();document.body.classList.remove("rza-teleprompter-open");}
   var dock=document.getElementById("rzNoirAudioTools");if(dock)mountNoirTools();
   var root=currentRoot();if(root&&root.dataset.rzaMounted!=="true"&&root.querySelector(".rzaudio"))mount();
  });
  state.contentObserver.observe(content,{childList:true,subtree:true});
 }
 if(document.getElementById("rzNoirAudioTools"))mountNoirTools();
}
function offlineUrl(track){return API+"/api/audio/tracks/"+encodeURIComponent(track.id)+"/stream?offline=1";}
audio.addEventListener("play",updatePlayer);
window.RIZORA_AUDIO_STUDIO={html:html,mount:mount,mountNoirTools:mountNoirTools,play:playTrack,job:makeJob,offlineUrl:offlineUrl,stop:function(){if(state.jobTimer){clearInterval(state.jobTimer);state.jobTimer=null;}stopStemPlayers();}};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",observeApp);else observeApp();
})();
