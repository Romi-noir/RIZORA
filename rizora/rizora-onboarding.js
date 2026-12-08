/* First-time setup: short swipe-style steps shown once after a creator first signs in. */
(function(){
  var KEY="rizora_onboarding_v1";
  try{if(localStorage.getItem(KEY))return;}catch(_){return;}
  var steps=[
    {t:"Welcome to RIZORA",s:"CREATOR GROWTH. Three quick questions and your space is ready.",intro:true},
    {k:"create",t:"What do you create?",s:"Pick everything that fits you.",o:["Music","Short videos","Podcasts","Art & design","Writing","Gaming","Comedy","Education","Fashion","Photography"]},
    {k:"platforms",t:"Where do you post?",s:"We'll shape tips and growth missions around these.",o:["TikTok","Instagram","YouTube","X","Audius","Audiomack","Apple Music","Snapchat","Facebook","Threads","Twitch","Boomplay"]},
    {k:"goal",t:"What's your main goal?",s:"Choose one. You can change it later in settings.",single:true,o:["Grow my audience","Land brand deals","Release my music","Build a community","Earn from my content"]},
    {t:"You're all set",s:"Your feed, NOIR ® and growth missions now follow your picks.",end:true}
  ];
  var picks={create:[],platforms:[],goal:[]},i=0,el;
  function inApp(){return !document.querySelector(".rz-public-shell,.rz-auth")&&document.querySelector(".rz-mobile-nav,.rz-top-brand,.rz-app-shell");}
  function save(skip){try{localStorage.setItem(KEY,JSON.stringify({done:true,skipped:!!skip,picks:picks,at:Date.now()}));}catch(_){}
    if(el){el.classList.add("is-leaving");setTimeout(function(){el&&el.remove();el=null;},280);}}
  function render(){
    var st=steps[i],dots=steps.map(function(_,n){return '<i class="'+(n===i?"on":"")+'"></i>';}).join("");
    var body=st.o?'<div class="rzo-chips" role="group" aria-label="'+st.t+'">'+st.o.map(function(x){var on=picks[st.k].indexOf(x)>-1;return '<button type="button" class="rzo-chip'+(on?" on":"")+'" aria-pressed="'+on+'">'+x+'</button>';}).join("")+"</div>":(st.intro||st.end?'<img class="rzo-logo" src="/rizora-logo.png" alt="">':"");
    var canNext=!st.k||picks[st.k].length>0;
    el.querySelector(".rzo-card").innerHTML='<div class="rzo-dots">'+dots+'</div>'+body+'<h2>'+st.t+'</h2><p>'+st.s+'</p><div class="rzo-actions">'+(st.end?"":'<button type="button" class="rzo-skip">Skip</button>')+'<button type="button" class="rzo-next"'+(canNext?"":" disabled")+'>'+(st.intro?"Get started":st.end?"Start creating":"Continue")+'</button></div>';
    el.querySelector(".rzo-card").classList.remove("rzo-in");void el.offsetWidth;el.querySelector(".rzo-card").classList.add("rzo-in");
  }
  function open(){
    el=document.createElement("div");el.className="rzo";el.setAttribute("role","dialog");el.setAttribute("aria-modal","true");el.setAttribute("aria-label","Set up your RIZORA");
    el.innerHTML='<div class="rzo-card"></div>';document.body.appendChild(el);
    el.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;var st=steps[i];
      if(b.classList.contains("rzo-skip"))return save(true);
      if(b.classList.contains("rzo-next")){if(st.end)return save(false);i++;return render();}
      if(b.classList.contains("rzo-chip")){var v=b.textContent,a=picks[st.k],p=a.indexOf(v);if(st.single)picks[st.k]=p>-1?[]:[v];else if(p>-1)a.splice(p,1);else a.push(v);render();}
    });
    render();
  }
  var tries=0,timer=setInterval(function(){if(inApp()){clearInterval(timer);setTimeout(open,700);}else if(++tries>600)clearInterval(timer);},1000);
})();
