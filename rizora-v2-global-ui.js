"use strict";
(function(){
  var API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,"");
  var mounted=false, user=null, modal=null;

  function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  async function api(path,opt){return window.RIZORA_API_CALL(path,opt||{});}
  function close(){
    if(modal){modal.remove();modal=null;}
  }
  function shell(title,body){
    close();
    modal=document.createElement("div");
    modal.className="rz-global-modal";
    modal.innerHTML='<div class="rz-global-backdrop"></div><section class="rz-global-panel"><div class="rz-global-head"><div><div class="rz-kicker">CREATOR DESK</div><h2>'+esc(title)+'</h2></div><button id="rzGlobalClose" class="rz-btn">Close</button></div><div id="rzGlobalBody">'+body+'</div></section>';
    document.body.appendChild(modal);
    modal.querySelector(".rz-global-backdrop").onclick=close;
    modal.querySelector("#rzGlobalClose").onclick=close;
  }
  function notify(t){if(window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER.preferences){/* keep existing control surface intact */}var n=document.createElement("div");n.className="rz-global-toast";n.textContent=t;document.body.appendChild(n);setTimeout(function(){n.remove();},2200);}
  function tabs(active){
    return '<div class="rz-global-tabs"><button class="rz-btn '+(active==="assistant"?"primary":"")+'" data-global-tab="assistant">Assistant</button><button class="rz-btn '+(active==="channels"?"primary":"")+'" data-global-tab="channels">Broadcast</button><button class="rz-btn '+(active==="feeds"?"primary":"")+'" data-global-tab="feeds">Custom feeds</button></div>';
  }
  async function assistant(){
    try{
      var d=await api("/api/v2/assistant/brief"), b=d.brief, metrics=b.metrics;
      shell("Your next moves",tabs("assistant")+
        '<div class="rz-global-grid">'+
        '<div class="rz-global-stat"><span>Posts</span><strong>'+Number(metrics.posts||0)+'</strong></div>'+
        '<div class="rz-global-stat"><span>Followers</span><strong>'+Number(metrics.followers||0)+'</strong></div>'+
        '<div class="rz-global-stat"><span>Engagement / post</span><strong>'+Number(metrics.engagementPerPost||0)+'</strong></div>'+
        '<div class="rz-global-stat"><span>Saves</span><strong>'+Number(metrics.saves||0)+'</strong></div></div>'+
        '<div class="rz-global-card"><div class="rz-kicker">NEXT MOVE</div><h3>'+esc(b.nextMove.title)+'</h3><p>'+esc(b.nextMove.action)+'</p></div>'+
        '<div class="rz-global-card"><div class="rz-kicker">CREATOR BRIEF</div>'+b.actions.map(function(a){return '<button class="rz-global-action" data-global-action="'+esc(a.type)+'"><strong>'+esc(a.title)+'</strong><span>'+esc(a.action)+'</span></button>';}).join("")+'</div>');
      bindTabs();
      document.querySelectorAll("[data-global-action]").forEach(function(btn){btn.onclick=function(){var t=btn.getAttribute("data-global-action");var map={content:"studio",profile:"profile",community:"communities",growth:"grow",distribution:"series",safety:"safety"};var target=map[t]||"flow";close();var n=document.querySelector('[data-nav="'+target+'"]');if(n){n.click();return;}if(target==="safety"&&window.RIZORA_SUITE&&window.RIZORA_SUITE.open){window.RIZORA_SUITE.open();return;}if(window.RIZORA_HUB&&window.RIZORA_HUB.open){window.RIZORA_HUB.open();}};});
    }catch(e){notify(e.message);}
  }
  async function channels(){
    try{
      var d=await api("/api/v2/channels");
      var channelCards=(d.channels||[]).map(function(c){return '<div class="rz-global-card"><div class="rz-global-row"><div><h3>'+esc(c.name)+'</h3><p>'+esc(c.description||"")+'</p><span class="rz-mini">'+Number(c.memberCount||0)+' members - @'+esc((c.owner&& (c.owner.publicUsername||c.owner.username))||"creator")+'</span></div><button class="rz-btn" data-global-channel="'+esc(c.id)+'">'+(c.joined?"Open":"Join")+'</button></div></div>';}).join("");
      shell("Broadcast channels",tabs("channels")+
        '<div class="rz-global-card"><form id="rzChannelForm"><input id="rzChannelName" class="rz-input" placeholder="Channel name" maxlength="80" required><textarea id="rzChannelDesc" class="rz-textarea" placeholder="What will this channel be about?" maxlength="500"></textarea><button class="rz-btn primary">Create channel</button></form><p class="rz-mini">Up to 3 channels per creator.</p></div>'+
        '<div class="rz-global-list">'+(channelCards||'<div class="rz-empty">No creator channels yet.</div>')+'</div>');
      bindTabs();
      var f=document.getElementById("rzChannelForm");
      if(f)f.onsubmit=async function(e){e.preventDefault();try{await api("/api/v2/channels",{method:"POST",body:JSON.stringify({name:document.getElementById("rzChannelName").value,description:document.getElementById("rzChannelDesc").value})});notify("Channel created.");channels();}catch(err){notify(err.message);}};
      document.querySelectorAll("[data-global-channel]").forEach(function(btn){btn.onclick=function(){openChannel(btn.getAttribute("data-global-channel"));};});
    }catch(e){notify(e.message);}
  }
  async function openChannel(id){
    try{
      var d=await api("/api/v2/channels/"+encodeURIComponent(id));
      var c=d.channel;
      var messageCards=(d.messages||[]).map(function(m){return '<article class="rz-global-card"><div class="rz-global-row"><strong>@'+esc((m.user&&(m.user.publicUsername||m.user.username))||"creator")+'</strong><span class="rz-mini">'+esc(m.createdAt||"")+'</span></div><p>'+esc(m.text||"")+'</p><div class="rz-global-reactions"><button class="rz-btn" data-global-react="'+esc(m.id)+'">Likes '+Number((m.reactions||{}).heart||0)+'</button><button class="rz-btn" data-global-react-value="fire" data-global-react="'+esc(m.id)+'">Fire '+Number((m.reactions||{}).fire||0)+'</button></div></article>';}).join("");
      var canBroadcast=c.ownerId===user.id;
      shell(c.name,
        '<div class="rz-global-row"><div><span class="rz-mini">'+Number(c.memberCount||0)+' members</span><p>'+esc(c.description||"")+'</p></div><button id="rzChannelMembership" class="rz-btn">'+(c.joined?"Leave":"Join")+'</button></div>'+
        '<div id="rzChannelMessages" class="rz-global-list">'+(messageCards||'<div class="rz-empty">No messages yet.</div>')+'</div>'+
        (canBroadcast ? '<form id="rzChannelPost" class="rz-global-compose"><textarea id="rzChannelText" class="rz-textarea" placeholder="Share an update with your channel"></textarea><button class="rz-btn primary">Broadcast</button></form>' : '<div class="rz-global-card"><div class="rz-mini">Channel followers can read and react here. Only the owner can broadcast updates.</div></div>'));
      document.getElementById("rzChannelMembership").onclick=async function(){
        try{await api("/api/v2/channels/"+encodeURIComponent(id)+(c.joined?"/leave":"/join"),{method:"POST"});openChannel(id);}catch(e){notify(e.message);}
      };
      var pf=document.getElementById("rzChannelPost");
      if(pf) pf.onsubmit=async function(e){e.preventDefault();try{await api("/api/v2/channels/"+encodeURIComponent(id)+"/messages",{method:"POST",body:JSON.stringify({text:document.getElementById("rzChannelText").value})});openChannel(id);}catch(err){notify(err.message);}};
      document.querySelectorAll("[data-global-react]").forEach(function(btn){btn.onclick=async function(){try{await api("/api/v2/channels/"+encodeURIComponent(id)+"/messages/"+encodeURIComponent(btn.getAttribute("data-global-react"))+"/react",{method:"POST",body:JSON.stringify({reaction:btn.getAttribute("data-global-react-value")||"heart"})});openChannel(id);}catch(e){notify(e.message);}};});
    }catch(e){notify(e.message);}
  }
  async function feeds(){
    try{
      var d=await api("/api/v2/feeds");
      var feedCards=(d.feeds||[]).map(function(f){return '<div class="rz-global-card"><div class="rz-global-row"><div><h3>'+esc(f.name)+'</h3><div class="rz-mini">'+(f.hashtags||[]).map(function(t){return "#"+esc(t);}).join(" ")+'</div></div><div class="rz-actions"><button class="rz-btn" data-global-open-feed="'+esc(f.id)+'">Open</button><button class="rz-btn" data-global-delete-feed="'+esc(f.id)+'">Delete</button></div></div></div>';}).join("");
      shell("Custom feeds",tabs("feeds")+
        '<div class="rz-global-card"><form id="rzFeedForm"><input id="rzFeedName" class="rz-input" placeholder="Feed name" maxlength="80" required><input id="rzFeedTags" class="rz-input" placeholder="Hashtags, e.g. music,dev,football"><input id="rzFeedCreators" class="rz-input" placeholder="Creator username(s), comma separated"><button class="rz-btn primary">Save feed</button></form><p class="rz-mini">Make personal front pages around niches, creators or topics.</p></div>'+
        '<div class="rz-global-list">'+(feedCards||'<div class="rz-empty">No custom feeds yet.</div>')+'</div>');
      bindTabs();
      var f=document.getElementById("rzFeedForm");
      if(f)f.onsubmit=async function(e){e.preventDefault();try{await api("/api/v2/feeds",{method:"POST",body:JSON.stringify({name:document.getElementById("rzFeedName").value,hashtags:document.getElementById("rzFeedTags").value.split(",").map(function(x){return x.trim();}).filter(Boolean),creatorIds:document.getElementById("rzFeedCreators").value.split(",").map(function(x){return x.trim();}).filter(Boolean)})});notify("Feed saved.");feeds();}catch(err){notify(err.message);}};
      document.querySelectorAll("[data-global-delete-feed]").forEach(function(btn){btn.onclick=async function(){try{await api("/api/v2/feeds/"+encodeURIComponent(btn.getAttribute("data-global-delete-feed")),{method:"DELETE"});feeds();}catch(e){notify(e.message);}};});
      document.querySelectorAll("[data-global-open-feed]").forEach(function(btn){btn.onclick=function(){openFeed(btn.getAttribute("data-global-open-feed"));};});
    }catch(e){notify(e.message);}
  }
  async function openFeed(id){
    try{
      var d=await api("/api/v2/feeds/"+encodeURIComponent(id)+"/items");
      var postCards=(d.posts||[]).map(function(p){return '<article class="rz-global-card"><div class="rz-global-row"><strong>@'+esc((p.author&&(p.author.publicUsername||p.author.username))||"creator")+'</strong><span class="rz-mini">'+esc(p.createdAt||"")+'</span></div><p>'+esc(p.text||"")+'</p><div class="rz-mini">'+Number(p.likes||0)+' likes - '+Number(p.comments||0)+' comments</div></article>';}).join("");
      shell(d.feed.name,tabs("feeds")+'<div class="rz-global-list">'+(postCards||'<div class="rz-empty">No posts match this feed yet.</div>')+'</div>');
      bindTabs();
    }catch(e){notify(e.message);}
  }

  async function insights(prefill) {
    var q = String(prefill || "").trim();
    try {
      var d = await api("/api/v2/search-insights?q=" + encodeURIComponent(q));
      var x = d.insights || {};
      var trending = (x.trending || []).slice(0, 12);
      var creators = (x.creators || []).slice(0, 8);
      var prompts = (x.prompts || []).slice(0, 8);
      shell("Search Insights",
        '<div class="rz-global-tabs"><button class="rz-btn" data-global-tab="assistant">Assistant</button><button class="rz-btn" data-global-tab="channels">Broadcast</button><button class="rz-btn" data-global-tab="feeds">Custom feeds</button><button class="rz-btn primary" data-global-tab="insights">Search Insights</button></div>' +
        '<div class="rz-global-card"><form id="rzInsightSearch" class="rz-global-compose"><input id="rzInsightQuery" class="rz-input" value="' + esc(q) + '" maxlength="80" placeholder="Search a topic, niche or hashtag â€” e.g. afrobeats, coding, football"><button class="rz-btn primary">Explore creator signals</button></form><p class="rz-mini">Built from activity inside RIZORA. This is a discovery signal, not external search-volume data.</p></div>' +
        '<section class="rz-global-grid">' +
          '<div class="rz-global-stat"><span>Topic</span><strong>' + esc(q ? "#" + q : "RIZORA") + '</strong></div>' +
          '<div class="rz-global-stat"><span>Signals</span><strong>' + Number(trending.length) + '</strong></div>' +
          '<div class="rz-global-stat"><span>Creators</span><strong>' + Number(creators.length) + '</strong></div>' +
          '<div class="rz-global-stat"><span>Window</span><strong>7d</strong></div>' +
        '</section>' +
        '<div class="rz-global-list">' +
          '<section class="rz-global-card"><div class="rz-kicker">TRENDING TOPICS</div><h3>What is moving inside RIZORA</h3>' +
            (trending.length ? trending.map(function(t){
              return '<button class="rz-global-action" data-insight-tag="' + esc(t.tag) + '"><strong>#' + esc(t.tag) + '</strong><span>' +
                Number(t.recentPosts || 0) + ' recent post(s) - ' + Number(t.engagement || 0) + ' engagement - ' + (Number(t.growthPercent || 0) >= 0 ? "+" : "") + Number(t.growthPercent || 0) + '% vs previous 7d</span></button>';
            }).join("") : '<div class="rz-empty">No trend signals yet. Post with a clear topic or hashtag to start building the signal.</div>') +
          '</section>' +
          '<section class="rz-global-card"><div class="rz-kicker">CREATOR DISCOVERY</div><h3>Creators publishing around this topic</h3>' +
            (creators.length ? creators.map(function(c){
              return '<div class="rz-global-action"><strong>@' + esc((c.creator && (c.creator.publicUsername || c.creator.username)) || "creator") + '</strong><span>' +
                Number(c.posts || 0) + ' matching post(s) - ' + Number(c.engagement || 0) + ' engagement - ' + Number(c.signal || 0) + ' avg signal</span></div>';
            }).join("") : '<div class="rz-empty">No matching creators yet.</div>') +
          '</section>' +
          '<section class="rz-global-card"><div class="rz-kicker">CONTENT STARTERS</div><h3>Turn a signal into your next post</h3>' +
            (prompts.length ? prompts.map(function(p){
              return '<button class="rz-global-action" data-insight-prompt="' + esc(p.prompt) + '"><strong>#' + esc(p.tag) + '</strong><span>' + esc(p.prompt) + '</span></button>';
            }).join("") : '<div class="rz-empty">Publish around a topic to generate starters here.</div>') +
          '</section>' +
        '</div>');
      bindTabs();
      var form=document.getElementById("rzInsightSearch");
      if(form)form.onsubmit=function(e){e.preventDefault();insights(document.getElementById("rzInsightQuery").value);};
      document.querySelectorAll("[data-insight-tag]").forEach(function(btn){btn.onclick=function(){insights(btn.getAttribute("data-insight-tag"));};});
      document.querySelectorAll("[data-insight-prompt]").forEach(function(btn){btn.onclick=function(){if(window.RIZORA_GLOBAL&&window.RIZORA_GLOBAL.assistant)return window.RIZORA_GLOBAL.assistant(btn.getAttribute("data-insight-prompt"));};});
    } catch(e) {
      notify(e.message);
    }
  }

  function bindTabs(){
    document.querySelectorAll("[data-global-tab]").forEach(function(btn){btn.onclick=function(){var t=btn.getAttribute("data-global-tab");if(t==="assistant")assistant();if(t==="channels")channels();if(t==="feeds")feeds();if(t==="insights")insights();};});
  }
  async function mount(){
    if(document.getElementById("rzCreatorDeskTop")&&document.getElementById("rzCreatorDesk"))return;
    if(!user){try{var me=await api("/api/auth/me");user=me.user;}catch(_){return;}}
    var actions=document.querySelector(".rz-top-inner .rz-actions");
    if(actions&&!document.getElementById("rzCreatorDeskTop")){
      var topButton=document.createElement("button");
      topButton.type="button";topButton.id="rzCreatorDeskTop";topButton.className="rz-btn rz-global-top-button";
      topButton.textContent="Desk";topButton.title="Open RIZORA Creator Desk";topButton.setAttribute("aria-label","Open Creator Desk");
      topButton.onclick=assistant;actions.insertBefore(topButton,actions.firstChild);
    }
    if(!document.getElementById("rzCreatorDesk")){
      var b=document.createElement("button");
      b.id="rzCreatorDesk";b.className="rz-global-fab";b.textContent="Creator Desk";
      b.title="RIZORA Creator Desk";b.onclick=assistant;document.body.appendChild(b);
    }
  }
  function boot(){setTimeout(mount,700);setInterval(mount,2000);}
  window.RIZORA_GLOBAL={assistant:assistant,channels:channels,feeds:feeds,insights:insights};
  boot();
})();

