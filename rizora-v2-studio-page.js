(function(){
  "use strict";
  var API=String(location.origin||"").replace(/\/+$/,"");
  var page={};
  var features=[['beats','Create Music','✦'],['player','Music Player','♫'],['production','Manual Production','▤'],['voice','Voice Tools','◉'],['releases','Releases','↗'],['collaboration','Collaboration','⇄'],['library','Library','▣'],['audio','Audio Engine','♫']];
  var defaults={Amapiano:110,Afrobeats:115,Drill:140,Trap:130,Funk:110,Gospel:90,Country:96,"R&B":88};
  var tracks={organic:{kind:"organic",audioUrl:"",coverUrl:"",coverSource:"",meta:null,ready:false},ai:{kind:"ai",audioUrl:"",coverUrl:"",coverSource:"",meta:null,ready:false}};
  var tonePromise=null,toneLoop=null,toneNodes=[],activeRoot=null,localPlayerUrl="";

  function esc(value){return String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function cleanPrompt(value){return String(value||"").trim().replace(/\s+/g," ");}
  function parsePrompt(value){
    var text=cleanPrompt(value),lower=text.toLowerCase(),genre="Afrobeats";
    [["Amapiano",/amapiano|piano house/],["Afro-funk",/afro[\s-]?funk|afrofunk/],["Country",/country|americana|folk/],["R&B",/r\s*&\s*b|rnb|soul/],["Afrobeats",/\bafro(?:beats?|[ -]?beats?)\b|\bafro\b/],["Drill",/drill/],["Trap",/trap/],["Funk",/funk/],["Gospel",/gospel|worship/]].some(function(item){if(item[1].test(lower)){genre=item[0];return true;}return false;});
    var bpmMatch=lower.match(/(?:^|\s)(\d{2,3})\s*bpm\b/),bpm=bpmMatch?Math.max(60,Math.min(200,Number(bpmMatch[1]))):(defaults[genre]||115);
    var instruments=["drums","kick","snare","808","bass","piano","keys","guitar","synth","strings","percussion","shaker","brass","flute","organ"].filter(function(item){return lower.indexOf(item)!==-1;});
    if(!instruments.length){instruments=genre==="Amapiano"?["log drum","piano","shaker"]:genre==="Country"?["guitar","drums","bass","keys"]:genre==="R&B"?["keys","bass","drums","synth"]:genre==="Gospel"?["piano","organ","drums"]:genre==="Drill"||genre==="Trap"?["808","hi-hat","snare"]:["kick","shaker","bass","synth"];}
    var vibe=["hype","dark","luxury","chill","romantic","melodic","street","spiritual","uplifting","sad","energetic","night","summer","cinematic"].filter(function(item){return lower.indexOf(item)!==-1;});
    return {prompt:text||"Afrobeats Lagos night",genre:genre,bpm:bpm,instruments:instruments,vibe:vibe.length?vibe.join(", "):"warm, rhythmic"};
  }
  function metaLine(meta){return meta.genre+" · "+meta.bpm+" BPM · "+meta.instruments.slice(0,3).join(", ");}
  function status(root,text,kind){var node=root.querySelector("#rzsStatus");if(node){node.textContent=text||"";node.className="rzs-status"+(kind?" "+kind:"");}}
  function card(kind,title,subtitle){
    var ai=kind==="ai";
    return '<article class="rzs-player rzs-player-'+kind+'" data-player="'+kind+'">'+
      '<div class="rzs-player-head"><div><span class="rzs-eyebrow">'+(ai?"NOIR ®":"RIZORA QUICK SKETCH")+'</span><h2>'+title+'</h2><p>'+subtitle+'</p></div><span class="rzs-player-badge">'+(ai?"MULTI-ENGINE":"LOCAL ENGINE")+'</span></div>'+
      '<div class="rzs-cover-box" data-cover-kind="'+kind+'"><div class="rzs-cover-art" id="rzsCover-'+kind+'"><div class="rzs-cover-placeholder"><span>♫</span><strong>RIZORA</strong><small>Generate or import cover art</small></div></div><div class="rzs-cover-tools"><button type="button" class="rzs-btn rzs-btn-soft" data-action="cover-ai" data-kind="'+kind+'">AI generate</button><button type="button" class="rzs-btn rzs-btn-soft" data-action="cover-import" data-kind="'+kind+'">Import</button><input id="rzsCoverFile-'+kind+'" type="file" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="rzs-btn rzs-btn-ghost" data-action="cover-download" data-kind="'+kind+'">Download JPG</button></div><div class="rzs-cover-status" data-cover-status="'+kind+'" role="status"></div></div>'+
      '<div class="rzs-track-info"><div class="rzs-track-title" data-track-title="'+kind+'">'+(ai?"Waiting for AI generation":"Ready in your browser")+'</div><div class="rzs-track-meta" data-track-meta="'+kind+'">Enter a prompt above to begin.</div><div class="rzs-meter" aria-hidden="true"><i data-meter="'+kind+'"></i></div><audio id="rzsAudio-'+kind+'" preload="metadata"></audio></div>'+
      '<div class="rzs-player-actions"><button type="button" class="rzs-btn rzs-btn-primary" data-action="play" data-kind="'+kind+'">▶ Play</button><button type="button" class="rzs-btn rzs-btn-ghost" data-action="stop" data-kind="'+kind+'">■ Stop</button><button type="button" class="rzs-btn rzs-btn-ghost" data-action="beat-download" data-kind="'+kind+'">↓ Download '+(ai?"Track":"WAV")+'</button></div>'+
      '<div class="rzs-card-foot"><span data-player-status="'+kind+'">'+(ai?"Choose a song or instrumental to start.":"A local starter groove is ready in your browser.")+'</span><button type="button" class="rzs-link" data-action="cover-regenerate" data-kind="'+kind+'">'+(ai?"Regenerate cover":"Refresh cover")+'</button></div>'+
    '</article>';
  }
  function featurePage(id,title,kicker,content){return '<section class="rzs-feature-page" data-rzs-panel="'+id+'" aria-labelledby="rzsPanel-'+id+'"><header class="rzs-feature-heading"><span class="rzs-eyebrow">'+kicker+'</span><h2 id="rzsPanel-'+id+'">'+title+'</h2></header>'+content+'</section>';}
  var promoCopy={
    player:[['MUSIC PLAYER','Your next listen starts here.','Search RIZORA releases, bring in audio from this device, and keep the queue close.'],['YOUR MUSIC, IN ONE ROOM','Keep the listening flow moving.','Use the library filters, track list and queue to move from discovery to playback.'],['A PLAYER THAT STARTS WITH YOU','Make this the first stop in Music Studio.','Return to your tracks and saved listening without opening another workspace.']],
    beats:[['CREATE MUSIC','Turn a music idea into a complete record.','Generate a full song with vocals, create an instrumental, or take control in Manual Production.'],['WRITE THE SOUND','Shape the music and performance.','Set a genre and tempo, direct the vocals, and add your own lyrics when you want.'],['BUILD IT YOURSELF','Produce every layer by hand.','Program drums, play notes, record vocals, import samples, mix and export a WAV master.']],
    production:[['PRODUCTION DESK','Arrange your tracks in one workspace.','Bring audio into the multitrack desk and shape a mix with the controls available there.'],['BUILD A SESSION','Keep the parts in view.','Use the timeline, track tools and mixer to work through your production.'],['MAKE ROOM FOR THE MIX','Move from layers to a finished draft.','Keep the production desk as a focused room for your current session.']],
    voice:[['VOICE TOOLS','Capture and refine your audio.','Open recording, processing and voice controls in a dedicated workspace.'],['RECORD A TAKE','Start with the sound you have.','Record or import audio, then use the available voice tools to shape it.'],['PREPARE YOUR VOCALS','Keep voice work together.','Recording, processing and stem actions live inside this feature room.']],
    releases:[['RELEASES','Get your music ready to share.','Prepare release details and artwork, then open the RIZORA release catalog.'],['KEEP RELEASE DETAILS CLOSE','Shape the presentation.','Review your release draft and preview settings in one dedicated room.'],['TAKE THE NEXT STEP','Move toward your audience.','External streaming delivery requires an authorized distributor connection.']],
    collaboration:[['COLLABORATION','Make the next track together.','Open the Deal Room or Creator Hub to find collaboration workflows.'],['FIND A CREATIVE PARTNER','Bring the right people into the process.','Keep briefs, offers and creator connections close to your studio work.'],['BUILD AS A TEAM','Move from idea to shared work.','Your Studio production sessions remain separate while you coordinate with creators.']],
    library:[['STUDIO LIBRARY','Keep your saved work together.','Return to local drafts, saved beats and studio material from one room.'],['PICK UP WHERE YOU LEFT OFF','Your ideas stay close.','Browse your saved Studio work and continue shaping a track.'],['A HOME FOR YOUR DRAFTS','Make space for work in progress.','Keep the pieces you create in Music Studio easy to find.']],
    audio:[['AUDIO ENGINE','Build and keep your sound in RIZORA.','Create beats, record voiceovers, mix tracks and manage your audio library.'],['YOUR SOUND, YOUR ROOM','Program every step.','Set tempo and swing, shape your pattern, then save the rendered audio and stems.'],['FROM IDEA TO LIBRARY','Record, render and play.','Use the local audio tools, queue, waveform player and offline saves in one place.']]
  };
  var promoTimer=null,promoFeature='',promoIndex=0;
  function setPromoText(promo,selector,value){var node=promo.querySelector(selector);if(node&&node.textContent!==value)node.textContent=value;}
  function paintFeaturePromo(root,id){
    var promo=root&&root.querySelector?root.querySelector('#rzsFeaturePromo'):null;if(!promo)return;
    var slides=promoCopy[id]||promoCopy.player,slide=slides[promoIndex%slides.length],feature=features.find(function(item){return item[0]===id;});
    setPromoText(promo,'[data-rzs-promo-icon]',feature?feature[2]:'♫');
    setPromoText(promo,'[data-rzs-promo-kicker]',slide[0]);
    setPromoText(promo,'[data-rzs-promo-title]',slide[1]);
    setPromoText(promo,'[data-rzs-promo-copy]',slide[2]);
    setPromoText(promo,'[data-rzs-promo-count]',(promoIndex+1)+' / '+slides.length);
    promo.querySelectorAll('[data-rzs-promo-dot]').forEach(function(dot,index){dot.classList.toggle('active',index===promoIndex);dot.setAttribute('aria-current',index===promoIndex?'true':'false');});
  }
  function setFeaturePromo(root,id){
    if(promoFeature!==id){promoFeature=id;promoIndex=0;}
    paintFeaturePromo(root,id);
    if(!promoTimer)promoTimer=window.setInterval(function(){
      var pageRoot=document.querySelector('.rzs-page'),active=pageRoot&&pageRoot.querySelector('[data-rzs-feature].active');
      if(!pageRoot||document.hidden||!active)return;
      var current=active.getAttribute('data-rzs-feature');
      if(current!==promoFeature){promoFeature=current;promoIndex=0;}else promoIndex=(promoIndex+1)%(promoCopy[current]||promoCopy.player).length;
      paintFeaturePromo(pageRoot,current);
    },6500);
  }
  function stepFeaturePromo(root,step){
    var pageRoot=root&&root.querySelector?root.querySelector('.rzs-page'):document.querySelector('.rzs-page'),active=pageRoot&&pageRoot.querySelector('[data-rzs-feature].active');
    if(!pageRoot||!active)return;
    var id=active.getAttribute('data-rzs-feature'),slides=promoCopy[id]||promoCopy.player;
    if(promoFeature!==id){promoFeature=id;promoIndex=0;}
    promoIndex=(promoIndex+step+slides.length)%slides.length;paintFeaturePromo(pageRoot,id);
  }
  page.html=function(){
    return '<section class="rzs-page" aria-label="RIZORA Music Studio">'+
      '<div class="rzs-page-top"><button type="button" class="rzs-back" id="rzsBack">← Workspace</button><span class="rzs-live-pill"><i></i> RIZORA STUDIO</span></div>'+
      '<nav class="rzs-feature-nav" aria-label="Music Studio workspaces">'+features.map(function(item,i){return '<button type="button" data-rzs-feature="'+item[0]+'" class="'+(item[0]==='beats'?'active':'')+'" aria-pressed="'+(item[0]==='beats'?'true':'false')+'"><span class="rzs-feature-symbol" aria-hidden="true">'+item[2]+'</span><span class="rzs-feature-label">'+item[1]+'</span></button>';}).join('')+'</nav>'+
      '<section class="rzs-feature-promo" id="rzsFeaturePromo" aria-label="Music Studio feature showcase"><div class="rzs-promo-main"><span class="rzs-promo-icon" data-rzs-promo-icon aria-hidden="true">♫</span><div class="rzs-promo-copy"><span class="rzs-promo-kicker" data-rzs-promo-kicker>STUDIO SPOTLIGHT</span><strong data-rzs-promo-title>Listen, create and shape your sound.</strong><p data-rzs-promo-copy>One focused workspace for your music player, beat maker, production tools and releases.</p></div></div><div class="rzs-promo-controls"><button type="button" data-rzs-promo-step="-1" aria-label="Previous feature highlight">‹</button><div class="rzs-promo-dots"><button type="button" data-rzs-promo-dot="0" aria-label="Show highlight 1"></button><button type="button" data-rzs-promo-dot="1" aria-label="Show highlight 2"></button><button type="button" data-rzs-promo-dot="2" aria-label="Show highlight 3"></button></div><span data-rzs-promo-count>1 / 3</span><button type="button" data-rzs-promo-step="1" aria-label="Next feature highlight">›</button></div></section>'+
      '<div class="rzs-feature-pages">'+
        featurePage('beats','Create music','SONG GENERATION / CREATOR MODE','<header class="rzs-hero"><div><span class="rzs-eyebrow">RIZORA MUSIC STUDIO</span><h1 id="rzsTitle">Make the sound<br><em>you hear.</em></h1><p>Create complete songs with vocals or instrumental tracks. Write your own lyrics, let the song engine draft them, or take full manual control in the production desk.</p><button type="button" class="rzs-btn rzs-btn-soft" data-rzs-open-manual-production>Open Manual Production →</button></div><div class="rzs-hero-mark" aria-hidden="true"><img src="/rizora-mark.webp" alt="RIZORA"><i></i></div></header><form class="rzs-prompt" id="rzsPromptForm"><label for="rzsPromptInput"><span class="rzs-eyebrow">MUSIC DIRECTION</span><strong>Describe your song, sound and performance.</strong></label><div class="rzs-prompt-row"><textarea id="rzsPromptInput" rows="3" maxlength="1200" placeholder="Nigerian Afrobeats, 115 BPM, confident male vocal, warm piano, log drums, streetwise hook and a big melodic chorus."></textarea><button type="submit" class="rzs-generate" id="rzsGenerate">Generate music →</button></div><div class="rzs-prompt-advanced"><label>What are you creating?<select id="rzsCreateType"><option value="song" selected>Complete song · with vocals</option><option value="instrumental">Instrumental · no vocals</option></select></label><label>Music engine<select id="rzsModelSelect"><option value="noir-song-pro" selected>NOIR Song Pro · full vocal song</option><option value="noir-lyrics">NOIR Lyrics · my written lyrics</option><option value="noir-fast">NOIR Fast · quick generation</option></select></label><label id="rzsDurationField">Length<select id="rzsDurationSelect"><option value="15000">15 seconds</option><option value="30000">30 seconds</option><option value="60000" selected>60 seconds</option><option value="90000">90 seconds</option><option value="120000">120 seconds</option></select></label></div><label class="rzs-lyrics-field" for="rzsLyricsInput"><span class="rzs-eyebrow">YOUR LYRICS · OPTIONAL</span><textarea id="rzsLyricsInput" rows="5" maxlength="3500" placeholder="[Verse] Write your verse here…&#10;&#10;[Chorus] Write your hook here…"></textarea></label><div class="rzs-prompt-hint" id="rzsLyricsHint">Leave lyrics blank with NOIR Song Pro selected and the engine will compose a song from your direction. Paste your own lyrics to guide the vocal performance.</div><div class="rzs-generation-cost-note" id="rzsGenerationCostNote" role="note">NOIR Song Pro: $0.15 per generated song. Prices are shown in USD by the connected model provider.</div><div class="rzs-prompt-hint">Choose NOIR Fast for a quick draft, NOIR Lyrics for structured lyrics, or NOIR Song Pro for a full vocal song. Generation uses the connected server models.</div><div class="rzs-prompt-meta" id="rzsPromptMeta" aria-live="polite">Genre · Afrobeats &nbsp; BPM · 115 &nbsp; Vibe · warm, rhythmic</div></form><div class="rzs-status" id="rzsStatus" role="status" aria-live="polite"></div><div class="rzs-players">'+card("organic","Quick Beat Sketch","A local starter groove you can take into Manual Production and build on.")+card("ai","NOIR ®","Generate complete songs with vocals, lyric-led songs or instrumentals.")+'</div><div id="rzsBeatsToolsMount" class="rzs-feature-mount rzs-beats-arrangement" aria-label="AI beat and vocal arrangement"><p class="rzs-feature-empty">Your voice take and generated or imported beat can be aligned and mixed here.</p></div><div class="rzs-bottom"><div><span class="rzs-eyebrow">YOUR WORKBENCH</span><h2>Take control of every layer.</h2><p>Open the multitrack desk to program drums, write notes, add instruments, record vocals, import samples, mix and export your own master.</p></div><div class="rzs-bottom-actions"><button type="button" class="rzs-btn rzs-btn-ghost" id="rzsSave">Save project notes</button><button type="button" class="rzs-btn rzs-btn-primary" data-rzs-open-manual-production>Open Manual Production →</button><button type="button" class="rzs-btn rzs-btn-ghost" id="rzsDownloadAll">↓ Download available audio + cover</button></div></div><p class="rzs-footnote">Manual Production runs in your browser. AI engines run securely through the RIZORA backend and may incur model usage charges.</p>')+
        featurePage('player','Music player','LISTEN / YOUR LIBRARY','<div id="rzsMusicPlayer" class="rzp-shell"><header class="rzp-top"><div><span class="rzp-brand">RIZORA / PLAYER</span><h3>Your music, in motion.</h3></div><label class="rzp-search">⌕ <input id="rzpSearch" type="search" placeholder="Search songs, artists or albums" aria-label="Search songs, artists or albums"></label></header><p class="rzp-search-caption">Search RIZORA releases and supported music previews from one bar.</p><div class="rzp-layout"><aside class="rzp-library"><div class="rzp-side-title"><strong>Your Library</strong><button type="button" data-rzp-view="all" class="active">All</button></div><button type="button" class="rzp-library-item active" data-rzp-view="all"><span>♫</span><span><b>RIZORA Catalog</b><small>Public releases</small></span></button><button type="button" class="rzp-library-item" data-rzp-view="liked"><span>♥</span><span><b>Liked Songs</b><small>Saved on this device</small></span></button><button type="button" class="rzp-library-item" data-rzp-view="albums"><span>▦</span><span><b>Albums</b><small>Browse artwork</small></span></button><label class="rzp-import">＋ Add audio from this device<input id="rzpLocalFile" type="file" accept="audio/*"></label></aside><main class="rzp-center"><div class="rzp-playlist-hero"><div class="rzp-playlist-art" aria-hidden="true">♫</div><div><span>RIZORA MUSIC</span><h4>All releases</h4><p>RIZORA releases, music you import, and playable external previews.</p></div></div><div class="rzp-center-heading"><div><span>YOUR LISTENING ROOM</span><h4>Track list</h4></div><button type="button" id="rzpRetry" class="rzp-refresh">Refresh</button></div><div id="rzpStatus" class="rzp-status" role="status" aria-live="polite"></div><div id="rzpTrackList" class="rzp-track-list"><div class="rzp-empty">Loading your RIZORA music player…</div></div></main><aside class="rzp-queue"><div class="rzp-side-title"><div><span>UP NEXT</span><strong>Queue</strong></div><span class="rzp-queue-mark">•••</span></div><div class="rzp-now"><div id="rzpNowArt" class="rzp-now-art"><span>♫</span></div><div><small>NOW PLAYING</small><strong id="rzpNowTitle">Choose a track</strong><span id="rzpNowArtist">Music Studio player</span></div><button type="button" id="rzpNowLike" class="rzp-heart" aria-label="Like current track" disabled>♡</button></div><div id="rzpQueueList" class="rzp-queue-list"><p class="rzp-empty">Your queue is clear. Add a track with ＋.</p></div></aside></div><footer class="rzp-dock"><div class="rzp-dock-track"><div id="rzpDockArt" class="rzp-dock-art"><span>♫</span></div><div><strong id="rzpDockTitle">Choose a track</strong><small id="rzpDockArtist">RIZORA Music</small></div></div><div class="rzp-transport"><div class="rzp-transport-buttons"><button type="button" id="rzpShuffle" aria-label="Shuffle">⤨</button><button type="button" id="rzpPrevious" aria-label="Previous track">|◀</button><button type="button" id="rzpPlayPause" class="rzp-play" aria-label="Play">▶</button><button type="button" id="rzpNext" aria-label="Next track">▶|</button><button type="button" id="rzpRepeat" aria-label="Repeat" aria-pressed="false">↻</button></div><div class="rzp-progress-row"><span id="rzpElapsed">0:00</span><input type="range" id="rzpProgress" min="0" max="100" value="0" aria-label="Track position"><span id="rzpDuration">0:00</span></div></div><label class="rzp-volume">◖ <input type="range" id="rzpVolume" min="0" max="1" step="0.01" value="0.75" aria-label="Volume"></label><div id="rzpDockMeta" class="rzp-dock-meta"></div></footer></div>')+
        featurePage('production','Manual Production','HANDS-ON MULTITRACK WORKSPACE','<div id="rzsProductionMount" class="rzs-feature-mount"><p class="rzs-feature-empty">Loading the local audio engine…</p></div>')+
        featurePage('voice','Voice tools','RECORD AND SHAPE YOUR AUDIO','<div id="rzsVoiceToolsMount" class="rzs-feature-mount"><p class="rzs-feature-empty">Loading recording and audio processing tools…</p></div>')+
        featurePage('releases','Releases','PREPARE YOUR MUSIC','<div class="rzs-feature-action-card"><p>Manage release artwork, audio previews, visibility and destination preferences in your RIZORA release catalog.</p><button type="button" class="rzs-btn rzs-btn-primary" data-rzs-open-releases>Open release catalog →</button><p class="rzs-feature-note">RIZORA can save a release draft. Delivery to external streaming services requires an authorized distributor connection.</p></div><div id="rzsPublishMount" class="rzs-feature-mount"></div>')+
        featurePage('collaboration','Collaboration','BUILD WITH OTHER CREATORS','<div class="rzs-feature-action-card"><p>Open the Deal Room to review creator briefs, offers and collaboration workflows. Your Manual Production sessions stay on this device.</p><button type="button" class="rzs-btn rzs-btn-primary" data-rzs-open-deals>Open Deal Room →</button><button type="button" class="rzs-btn" data-rzs-open-hub>Open Creator Hub</button></div>')+
        featurePage('library','Studio library','YOUR SAVED WORK','<div id="rzsLibraryMount" class="rzs-feature-mount"><p class="rzs-feature-empty">Your Studio library is loading…</p></div>')+
        featurePage('audio','Audio Engine','BEATS / VOICEOVER / MIXING','<div id="rzaAudioEngineMount" data-rizora-view="audio-studio">'+(window.RIZORA_AUDIO_STUDIO&&window.RIZORA_AUDIO_STUDIO.html?window.RIZORA_AUDIO_STUDIO.html():'<p class="rzs-feature-empty">Audio tools are loading…</p>')+'</div>')+
      '</div>'+
    '</section>';
  };
  function routeFeature(){var match=location.pathname.match(/^\/studio(?:\/([^/]+))?\/?$/);return match&&match[1]&&features.some(function(item){return item[0]===match[1];})?match[1]:'beats';}
  function ensureStudioScrollHost(root){
    var host=root&&root.nodeType===1?root:document.getElementById('content');
    if(host){host.classList.add('rz-studio-scroll-host');host.setAttribute('data-rz-studio-scroll-host','true');}
    return host;
  }
  function resetStudioScroll(root,id){
    var pageRoot=root&&root.querySelector?root.querySelector('.rzs-page'):document.querySelector('.rzs-page');
    if(!pageRoot)return;
    var activeId=id||routeFeature(),panel=pageRoot.querySelector('[data-rzs-panel="'+activeId+'"]');
    if(panel)panel.scrollTop=0;
  }
  function showFeature(root,id){var pageRoot=root&&root.querySelector?root.querySelector('.rzs-page'):document.querySelector('.rzs-page');if(!pageRoot)return;id=features.some(function(item){return item[0]===id;})?id:'beats';var selected=pageRoot.querySelector('[data-rzs-feature="'+id+'"]');if(!selected)return;pageRoot.querySelectorAll('[data-rzs-feature]').forEach(function(button){var active=button===selected;button.classList.toggle('active',active);button.setAttribute('aria-pressed',active?'true':'false');});pageRoot.querySelectorAll('[data-rzs-panel]').forEach(function(panel){panel.hidden=panel.getAttribute('data-rzs-panel')!==id;});setFeaturePromo(pageRoot,id);}
  function organizeFeaturePages(root){var pageRoot=root&&root.querySelector?root.querySelector('.rzs-page'):document.querySelector('.rzs-page');if(!pageRoot)return;var production=pageRoot.querySelector('#rzsProductionMount'),voice=pageRoot.querySelector('#rzsVoiceToolsMount'),beats=pageRoot.querySelector('#rzsBeatsToolsMount'),library=pageRoot.querySelector('#rzsLibraryMount'),publish=pageRoot.querySelector('#rzsPublishMount');
    var daw=pageRoot.querySelector('.rzda-studio');if(daw&&production&&daw.parentNode!==production){production.innerHTML='';production.appendChild(daw);}
    var toolbox=pageRoot.querySelector('#rzsToolbox');if(toolbox){var statusNode=toolbox.querySelector('#rzsToolStatus');if(statusNode&&beats)beats.insertBefore(statusNode,beats.firstChild);[['#rzsCapture',voice],['#rzsProcess',voice],['#rzsStems',voice],['#rzsMerge',beats],['#rzsLibrary',library],['#rzsPublish',publish]].forEach(function(entry){var node=toolbox.querySelector(entry[0]);if(node&&entry[1]&&node.parentNode!==entry[1])entry[1].appendChild(node);});var strip=toolbox.querySelector('.rzs-mobile-tool-strip'),bottom=toolbox.querySelector('.rzs-mobile-bottom');if(strip)strip.remove();if(bottom)bottom.remove();toolbox.remove();}
    [[voice,'#rzs-feature-empty-voice'],[library,'#rzs-feature-empty-library'],[publish,'#rzs-feature-empty-publish']].forEach(function(entry){if(entry[0]){var placeholder=entry[0].querySelector('.rzs-feature-empty');if(placeholder)placeholder.remove();}});
    var active=pageRoot.querySelector('[data-rzs-feature].active');showFeature(pageRoot,routeFeature()||active&&active.getAttribute('data-rzs-feature')||'beats');
  }
  function wireStudioFeatures(root){var pageRoot=root&&root.querySelector?root.querySelector('.rzs-page'):null;if(!pageRoot)return;organizeFeaturePages(root);if(window.RIZORA_PLAYER&&window.RIZORA_PLAYER.wire)window.RIZORA_PLAYER.wire(root);if(!pageRoot.__rzStudioFeaturesWired){pageRoot.__rzStudioFeaturesWired=true;pageRoot.addEventListener('click',function(event){var promoStep=event.target.closest('[data-rzs-promo-step]');if(promoStep){stepFeaturePromo(root,Number(promoStep.getAttribute('data-rzs-promo-step'))||1);return;}var promoDot=event.target.closest('[data-rzs-promo-dot]');if(promoDot){var activePromo=pageRoot.querySelector('[data-rzs-feature].active'),promoId=activePromo&&activePromo.getAttribute('data-rzs-feature');if(promoId){promoFeature=promoId;promoIndex=Number(promoDot.getAttribute('data-rzs-promo-dot'))||0;paintFeaturePromo(pageRoot,promoId);}return;}var tab=event.target.closest('[data-rzs-feature]');if(tab){var feature=tab.getAttribute('data-rzs-feature'),next=feature==='player'?'/studio':'/studio/'+feature;if(location.pathname!==next)history.pushState({rizoraStudio:true,feature:feature},'',next);showFeature(root,feature);resetStudioScroll(root,feature);return;}if(event.target.closest('[data-rzs-open-manual-production]')){var manualNext="/studio/production";if(location.pathname!==manualNext)history.pushState({rizoraStudio:true,feature:"production"},"",manualNext);showFeature(root,"production");resetStudioScroll(root,"production");return;}if(event.target.closest('[data-rzs-open-releases]')||event.target.closest('[data-rzs-open-music-catalog]')){if(window.RIZORA_MUSIC&&window.RIZORA_MUSIC.open)window.RIZORA_MUSIC.open();else status(pageRoot,'Music catalog is loading.','error');return;}if(event.target.closest('[data-rzs-open-deals]')){if(window.RIZORA_LABS&&window.RIZORA_LABS.deals)window.RIZORA_LABS.deals();else status(pageRoot,'Deal Room is loading.','error');return;}if(event.target.closest('[data-rzs-open-hub]')){if(window.RIZORA_HUB&&window.RIZORA_HUB.open)window.RIZORA_HUB.open();else status(pageRoot,'Creator Hub is loading.','error');}});}
    if(!window.__rzStudioRouteListener){window.__rzStudioRouteListener=true;window.addEventListener('popstate',function(){if(/^\/studio(?:\/|$)/.test(location.pathname)){window.setTimeout(function(){var feature=routeFeature(),pageRoot=document.querySelector('.rzs-page');showFeature(null,feature);resetStudioScroll(null,feature);},100);}});}

  }
  function stopTone(){}
  async function playQuickSketch(root){
    var track=tracks.organic;if(!track.ready||!track.meta)return;
    try{
      if(!track.wav)track.wav=wavBlob(track.meta);
      if(track.audioUrl&&track.audioUrl.indexOf("blob:")===0)URL.revokeObjectURL(track.audioUrl);
      track.audioUrl=URL.createObjectURL(track.wav);
      var audio=root.querySelector("#rzsAudio-organic");audio.src=track.audioUrl;audio.loop=true;audio.load();await audio.play();
      root.querySelector('[data-player-status="organic"]').textContent="Quick sketch playing · edit or replace the pattern in Manual Production.";
      root.querySelector('[data-meter="organic"]').classList.add("is-live");
    }catch(error){root.querySelector('[data-player-status="organic"]').textContent=error&&error.message?error.message:"Tap Play again to start the quick sketch."; }
  }
  function wavBlob(meta){
    var rate=44100,seconds=16,total=rate*seconds,data=new Float32Array(total),stepDur=60/meta.bpm/4;
    function add(start,length,fn,amp){var from=Math.max(0,Math.floor(start*rate)),to=Math.min(total,from+Math.floor(length*rate));for(var i=from;i<to;i++){var t=(i-from)/rate;data[i]+=fn(t)*amp*(1-t/Math.max(length,.001));}}
    for(var step=0;step<Math.floor(seconds/stepDur);step++){var time=step*stepDur;if(step%4===0)add(time,.32,function(t){return Math.sin(2*Math.PI*(90-55*t/.32)*t)*Math.exp(-12*t);},.92);if(step%8===4)add(time,.18,function(t){return (Math.sin(2*Math.PI*1800*t)+Math.sin(2*Math.PI*2400*t))*.5;},.42);if(step%2===0)add(time,.055,function(t){return Math.sin(2*Math.PI*7200*t)*Math.exp(-72*t);},.18);if(step%16===0)add(time,.2,function(t){return Math.sin(2*Math.PI*65*t)*Math.exp(-7*t);},.28);}
    var buffer=new ArrayBuffer(44+data.length*2),view=new DataView(buffer),write=function(offset,text){for(var i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};write(0,"RIFF");view.setUint32(4,36+data.length*2,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,data.length*2,true);for(var j=0;j<data.length;j++){var sample=Math.max(-1,Math.min(1,data[j]));view.setInt16(44+j*2,sample<0?sample*32768:sample*32767,true);}return new Blob([buffer],{type:"audio/wav"});
  }
  function downloadBlob(blob,name){var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1200);}
  function downloadTrack(root,kind){var track=tracks[kind];if(kind==="organic"){if(!track.ready||!track.meta){root.querySelector('[data-player-status="organic"]').textContent="Create a quick sketch first.";return;}if(!track.wav)track.wav=wavBlob(track.meta);downloadBlob(track.wav,"rizora-quick-sketch-"+track.meta.genre.toLowerCase()+".wav");return;}if(track.audioUrl){var a=document.createElement("a"),mime=String(track.media&&track.media.mimeType||"").toLowerCase(),extension=mime.indexOf("wav")!==-1?"wav":mime.indexOf("mpeg")!==-1?"mp3":mime.indexOf("mp4")!==-1?"m4a":mime.indexOf("ogg")!==-1?"ogg":"mp3";a.href=track.audioUrl;a.download="rizora-generated-track."+extension;document.body.appendChild(a);a.click();a.remove();}else{root.querySelector('[data-player-status="ai"]').textContent="Generate a track first.";}}
  async function downloadJpg(url,name){if(!url)return;try{var response=await fetch(url),blob=await response.blob(),source=URL.createObjectURL(blob),image=new Image();image.onload=function(){var canvas=document.createElement("canvas"),size=900;canvas.width=size;canvas.height=size;var scale=Math.max(size/image.width,size/image.height),w=image.width*scale,h=image.height*scale,ctx=canvas.getContext("2d");ctx.fillStyle="#07060b";ctx.fillRect(0,0,size,size);ctx.drawImage(image,(size-w)/2,(size-h)/2,w,h);canvas.toBlob(function(out){downloadBlob(out||blob,name||"rizora-cover.jpg","image/jpeg");URL.revokeObjectURL(source);},"image/jpeg",.92);};image.src=source;}catch(e){var a=document.createElement("a");a.href=url;a.download=name||"rizora-cover.jpg";a.click();}}
  function coverMarkup(root,kind,url){var box=root.querySelector("#rzsCover-"+kind);if(!box)return;if(url)box.innerHTML='<img src="'+esc(url)+'" alt="'+(kind==="ai"?"NOIR ®":"RIZORA Quick Sketch")+' cover art">';else box.innerHTML='<div class="rzs-cover-placeholder"><span>♫</span><strong>RIZORA</strong><small>Generate or import cover art</small></div>';}
  function setCover(root,kind,url,source){tracks[kind].coverUrl=url;tracks[kind].coverSource=source||"AI";coverMarkup(root,kind,url);var node=root.querySelector('[data-cover-status="'+kind+'"]');if(node)node.textContent=source==="device"?"Imported from your device.":source==="AI"?"AI cover ready.":"";}
  async function apiBlob(path,payload){
    var headers={"Content-Type":"application/json","Accept":"image/*,video/*,application/json"};
    if(window.RIZORA_AUTH_HEADERS)headers=window.RIZORA_AUTH_HEADERS(headers);
    if(window.RIZORA_CSRF_HEADERS)headers=await window.RIZORA_CSRF_HEADERS(headers);
    var timeoutMs=130000,controller=typeof AbortController!=="undefined"?new AbortController():null;
    var timer=controller?setTimeout(function(){controller.abort();},timeoutMs):null;
    var options={method:"POST",credentials:"include",headers:headers,body:JSON.stringify(payload)};
    if(controller)options.signal=controller.signal;
    try{
      var response=await fetch(path,options);
      if(response.status===403){
        var refreshed=String(response.headers&&response.headers.get("X-RIZORA-CSRF-Token")||"").trim();
        if(/^[a-f0-9]{64}$/i.test(refreshed)){
          window.RIZORA_CSRF_TOKEN=refreshed;
          options.headers["X-CSRF-Token"]=refreshed;
          response=await fetch(API+path,options);
        }
      }
      if(!response.ok){var data={};try{data=await response.json();}catch(e){}throw new Error(data.error||data.message||"AI media generation failed.");}
      var blob=await response.blob();
      if(!blob.size)throw new Error("The AI service returned an empty file.");
      return blob;
    }catch(error){
      if(error&&error.name==="AbortError")throw new Error("RIZORA media generation took too long. Try again.");
      if(error&&(/Failed to fetch|NetworkError|Load failed/i.test(String(error.message||""))||error.name==="TypeError"))throw new Error("RIZORA could not reach media generation. Check your connection and try again.");
      throw error;
    }finally{
      if(timer)clearTimeout(timer);
    }
  }
  async function generateAi(root,prompt,settings){
    settings=settings||{};
    var track=tracks.ai,node=root.querySelector('[data-player-status="ai"]'),title=root.querySelector('[data-track-title="ai"]'),meta=track.meta||parsePrompt(prompt);
    var instrumental=settings.instrumental===true,modelId=settings.modelId||(instrumental?"noir-fast":"noir-song-pro"),durationMs=Number(settings.durationMs)||60000;
    var lyrics=cleanPrompt(settings.lyrics||""),kindLabel=instrumental?"instrumental":"music arrangement";
    node.textContent="RIZORA is preparing your "+kindLabel+"…";title.textContent="Starting "+kindLabel+"…";root.querySelector('[data-meter="ai"]').classList.add("is-loading");
    try{
      var keyMatch=String(prompt||"").match(/\\bkey\\s*(?:of\\s*)?([A-G](?:#|b)?\\s*(?:minor|major))\\b/i);
      var submitted=await window.RIZORA_API_CALL("/api/audio/jobs",{method:"POST",timeoutMs:45000,body:JSON.stringify({
        kind:"music",title:"RIZORA "+(instrumental?"instrumental":"music")+" · "+meta.genre,
        prompt:prompt,lyrics:lyrics,modelId:modelId,genre:meta.genre,mood:meta.vibe,
        bpm:meta.bpm,musicalKey:keyMatch?keyMatch[1]:"C minor",swing:0,
        durationSeconds:Math.min(60,Math.max(8,Math.round(durationMs/1000))),
        includeStems:true,tags:["rizora","noir",meta.genre.toLowerCase()]
      })});
      if(!submitted||!submitted.job||!submitted.job.id)throw new Error("RIZORA could not add this music request to its render queue.");
      var jobId=String(submitted.job.id),completed=null;
      for(var attempt=0;attempt<180;attempt++){
        await new Promise(function(resolve){window.setTimeout(resolve,1500);});
        var progress=await window.RIZORA_API_CALL("/api/audio/jobs/"+encodeURIComponent(jobId),{method:"GET",timeoutMs:30000});
        var job=progress&&progress.job||{};
        if(job.status==="ready"&&job.trackId){completed=job;break;}
        if(job.status==="failed"||job.status==="cancelled")throw new Error(job.error||job.message||"RIZORA could not render this music request.");
        node.textContent=(job.message||"RIZORA is rendering your audio")+" · "+Math.max(0,Math.min(99,Number(job.progress)||0))+"%";
        title.textContent="RIZORA audio engine · "+(job.status==="queued"?"Queued":job.status==="processing"?"Rendering":"Preparing");
      }
      if(!completed)throw new Error("Your music render is still queued. Reopen Music Studio to check the saved job.");
      var saved=await window.RIZORA_API_CALL("/api/audio/tracks/"+encodeURIComponent(completed.trackId),{method:"GET",timeoutMs:30000});
      var savedTrack=saved&&saved.track||{},audioUrl=String(savedTrack.streamUrl||"");
      if(!audioUrl)throw new Error("The audio render completed but no playable RIZORA library track was returned.");
      track.audioUrl=(audioUrl.indexOf("https://")===0||audioUrl.indexOf("http://")===0)?audioUrl:API+audioUrl;
      track.ready=true;track.output={id:savedTrack.id,audioUrl:audioUrl,engineLabel:"RIZORA self-hosted audio engine",bpm:savedTrack.bpm,musicalKey:savedTrack.musicalKey,stems:savedTrack.stems||[]};
      track.media={url:track.audioUrl,mimeType:savedTrack.mimeType};track.lyrics=lyrics;track.modelId="self-hosted";
      var audio=root.querySelector("#rzsAudio-ai");audio.src=track.audioUrl;audio.load();
      title.textContent=instrumental?"Instrumental ready":"Music arrangement ready";
      node.textContent="RIZORA self-hosted engine · "+(instrumental?"instrumental":"instrumental backing")+" saved to your library. "+(instrumental?"":"Record vocals in Voice Tools to complete the song.");
      root.querySelector('[data-meter="ai"]').classList.remove("is-loading");root.querySelector('[data-meter="ai"]').classList.add("is-live");
      status(root,node.textContent,"success");
      return track.output;
    }catch(error){
      root.querySelector('[data-meter="ai"]').classList.remove("is-loading");title.textContent="Generation failed";
      node.textContent=error&&error.message?error.message:"RIZORA could not complete generation. Try again.";
      status(root,node.textContent,"error");return null;
    }
  }
  async function generateCover(root,kind,prompt){var node=root.querySelector('[data-cover-status="'+kind+'"]');node.textContent="NOIR ® is creating cover art…";try{var imagePrompt="Square album cover: "+prompt+", polished amapiano and Afrobeats cover design, cinematic light, rich color, no letters or watermarks",blob=await apiBlob("/api/ai/image",{prompt:imagePrompt});setCover(root,kind,URL.createObjectURL(blob),"AI");}catch(error){node.textContent=error.message||"AI image generation failed. Import artwork or try again.";}}
  function resetTrack(root,kind,meta){var old=tracks[kind];if(old.audioUrl&&old.audioUrl.indexOf("blob:")===0)URL.revokeObjectURL(old.audioUrl);tracks[kind]={kind:kind,audioUrl:"",coverUrl:"",coverSource:"",meta:meta,ready:kind==="organic",wav:null};root.querySelector('[data-track-meta="'+kind+'"]').textContent=metaLine(meta);root.querySelector('[data-track-title="'+kind+'"]').textContent=kind==="organic"?"Quick sketch ready":"Waiting for NOIR";root.querySelector('[data-player-status="'+kind+'"]').textContent=kind==="organic"?"Local starter groove · ready to play.":"Waiting for your generation request…";root.querySelector('[data-meter="'+kind+'"]').className=kind==="organic"?"is-live":"";coverMarkup(root,kind,"");}
  function saveLibrary(root){var prompt=cleanPrompt(root.querySelector("#rzsPromptInput").value);if(!prompt){status(root,"Give the studio a prompt before saving.","error");return;}var entry={id:"rzs_"+Date.now(),prompt:prompt,meta:tracks.organic.meta||parsePrompt(prompt),organicReady:tracks.organic.ready,aiReady:tracks.ai.ready,coverOrganic:!!tracks.organic.coverUrl,coverAi:!!tracks.ai.coverUrl,createdAt:new Date().toISOString()};try{var rows=JSON.parse(localStorage.getItem("rizora_studio_library")||"[]");rows.unshift(entry);localStorage.setItem("rizora_studio_library",JSON.stringify(rows.slice(0,50)));}catch(e){}status(root,"Saved to your RIZORA Studio library.","success");}
  function wire(root){
    if(!root)return;
    ensureStudioScrollHost(root);
    var currentPageRoot=root.querySelector(".rzs-page");
    if(!currentPageRoot)return;
    // The app keeps the outer #content node and replaces only its inner view.
    // Track the exact Studio page instance, not the permanent container, so a
    // rerender gets fresh handlers instead of inheriting a stale "wired" flag.
    if(root.__rzStudioWired&&root.__rzStudioWiredPage===currentPageRoot)return;
    var previousPageRoot=root.__rzStudioWiredPage;
    if(previousPageRoot&&previousPageRoot!==currentPageRoot&&previousPageRoot.__rzStudioPanelObserver){
      previousPageRoot.__rzStudioPanelObserver.disconnect();
    }
    root.__rzStudioWired=true;
    root.__rzStudioWiredPage=currentPageRoot;
    activeRoot=root;
    if(localPlayerUrl){URL.revokeObjectURL(localPlayerUrl);localPlayerUrl="";}
    root.querySelector("#rzsBack").onclick=function(){if(history.state&&(history.state.rizoraApp||history.state.rizoraStudio)&&history.length>1){history.back();return;}if(window.RIZORA_GOTO)window.RIZORA_GOTO("home");};
    root.querySelector("#rzsPromptInput").oninput=function(){var meta=parsePrompt(this.value);root.querySelector("#rzsPromptMeta").textContent="Genre · "+meta.genre+"   BPM · "+meta.bpm+"   Vibe · "+meta.vibe;};
    var createType=root.querySelector("#rzsCreateType"),modelSelect=root.querySelector("#rzsModelSelect"),durationField=root.querySelector("#rzsDurationField"),durationSelect=root.querySelector("#rzsDurationSelect"),lyricsInput=root.querySelector("#rzsLyricsInput"),generateButton=root.querySelector("#rzsGenerate");
    function updateGenerationControls(){
      var instrumental=createType&&createType.value==="instrumental";
      if(durationField)durationField.hidden=!!(modelSelect&&modelSelect.value==="noir-song-pro");
      if(generateButton)generateButton.textContent=instrumental?"Generate instrumental →":"Generate full song →";
      var hint=root.querySelector("#rzsLyricsHint");if(hint)hint.textContent=instrumental?"Instrumental mode creates music without a lead vocal. Lyrics are ignored for this request.":"NOIR Song Pro can draft lyrics from your direction. Choose NOIR Lyrics when you want to provide and control every lyric.";var cost=root.querySelector("#rzsGenerationCostNote");if(cost)cost.textContent=modelSelect&&modelSelect.value==="noir-song-pro"?"NOIR Song Pro: $0.15 per generated song.": "NOIR Fast and NOIR Lyrics: $0.0002 per second of generated audio. Charges are made by the connected model provider.";
    }
    if(createType)createType.onchange=function(){if(modelSelect)modelSelect.value=createType.value==="instrumental"?"noir-fast":"noir-song-pro";updateGenerationControls();};
    if(modelSelect)modelSelect.onchange=updateGenerationControls;
    updateGenerationControls();
    root.querySelector("#rzsPromptForm").onsubmit=async function(event){
      event.preventDefault();var prompt=cleanPrompt(root.querySelector("#rzsPromptInput").value);
      if(prompt.length<8){status(root,"Describe your music in at least 8 characters before generating.","error");return;}
      var meta=parsePrompt(prompt),button=root.querySelector("#rzsGenerate"),instrumental=createType&&createType.value==="instrumental",modelId=modelSelect&&modelSelect.value||(instrumental?"noir-fast":"noir-song-pro"),lyrics=cleanPrompt(lyricsInput&&lyricsInput.value||"");
      if(!instrumental&&modelId==="noir-lyrics"&&lyrics.length<8){status(root,"Add your lyrics first, or choose NOIR Song Pro to create a song from your prompt.","error");return;}
      button.disabled=true;button.textContent="Starting generation…";
      root.querySelector("#rzsPromptMeta").textContent="Genre · "+meta.genre+"   BPM · "+meta.bpm+"   Instruments · "+meta.instruments.slice(0,4).join(", ");
      resetTrack(root,"organic",meta);resetTrack(root,"ai",meta);
      status(root,(instrumental?"Instrumental":"Full song")+" request sent to NOIR. Your local Quick Beat Sketch is also ready.","");
      try{await generateAi(root,prompt,{instrumental:instrumental,modelId:modelId,durationMs:Number(durationSelect&&durationSelect.value)||60000,lyrics:lyrics});}
      finally{button.disabled=false;updateGenerationControls();}
    };
    root.querySelectorAll("[data-action]").forEach(function(button){button.onclick=async function(){var action=button.getAttribute("data-action"),kind=button.getAttribute("data-kind"),audio=root.querySelector("#rzsAudio-"+kind);if(action==="play"){if(kind==="organic")await playQuickSketch(root);else if(tracks.ai.audioUrl){audio.play().catch(function(){});root.querySelector('[data-player-status="ai"]').textContent="Playing your generated track.";}else root.querySelector('[data-player-status="ai"]').textContent="Generate a track first.";return;}if(action==="stop"){if(kind==="organic"){stopTone();audio.pause();audio.currentTime=0;root.querySelector('[data-meter="organic"]').classList.remove("is-live");}else{audio.pause();audio.currentTime=0;}root.querySelector('[data-player-status="'+kind+'"]').textContent="Stopped.";return;}if(action==="beat-download"){downloadTrack(root,kind);return;}if(action==="cover-import"){root.querySelector("#rzsCoverFile-"+kind).click();return;}if(action==="cover-download"){if(tracks[kind].coverUrl)await downloadJpg(tracks[kind].coverUrl,"rizora-"+kind+"-cover.jpg");else root.querySelector('[data-cover-status="'+kind+'"]').textContent="Generate or import a cover first.";return;}if(action==="cover-ai"||action==="cover-regenerate"){var prompt=cleanPrompt(root.querySelector("#rzsPromptInput").value);if(!prompt){root.querySelector('[data-cover-status="'+kind+'"]').textContent="Enter a music prompt first.";return;}button.disabled=true;await generateCover(root,kind,prompt);button.disabled=false;}};});
    root.querySelectorAll('input[type="file"][id^="rzsCoverFile-"]').forEach(function(input){input.onchange=function(){var kind=input.id.replace("rzsCoverFile-",""),file=input.files&&input.files[0];if(file)setCover(root,kind,URL.createObjectURL(file),"device");};});
    root.querySelector("#rzsSave").onclick=function(){saveLibrary(root);};
    root.querySelector("#rzsDownloadAll").onclick=async function(){if(tracks.organic.ready)downloadTrack(root,"organic");if(tracks.organic.coverUrl)await downloadJpg(tracks.organic.coverUrl,"rizora-quick-sketch-cover.jpg");if(tracks.ai.ready)downloadTrack(root,"ai");if(tracks.ai.coverUrl)await downloadJpg(tracks.ai.coverUrl,"rizora-song-cover.jpg");if(!tracks.organic.ready&&!tracks.ai.ready&&!tracks.organic.coverUrl&&!tracks.ai.coverUrl)status(root,"Generate audio or add cover art before downloading.","warning");};
    wireStudioFeatures(root);
    if(window.RIZORA_AUDIO_STUDIO&&typeof window.RIZORA_AUDIO_STUDIO.mount==='function')window.RIZORA_AUDIO_STUDIO.mount();
  }
  page.wire=wire;
  page.organize=organizeFeaturePages;
  page.showFeature=function(id){showFeature(null,id);};
  page.open=function(feature){feature=features.some(function(item){return item[0]===feature;})?feature:'beats';var next=feature==='player'?'/studio':'/studio/'+feature;if(location.pathname!==next)history.pushState({rizoraStudio:true,feature:feature},'',next);if(window.RIZORA_GOTO)window.RIZORA_GOTO("studio");if(feature)window.setTimeout(function(){var pageRoot=document.querySelector('.rzs-page');showFeature(null,feature);resetStudioScroll(null,feature);},250);};
  window.RIZORA_STUDIO_PAGE=page;
})();

