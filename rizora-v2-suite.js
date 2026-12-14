(function(){
"use strict";
var API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,"");
function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
async function api(path,opt){return window.RIZORA_API_CALL(path,opt||{});}
function toast(s){var t=document.getElementById("rzSuiteToast");if(!t){t=document.createElement("div");t.id="rzSuiteToast";t.className="rz-suite-toast";document.body.appendChild(t);}t.textContent=String(s||"");t.classList.add("show");clearTimeout(window.__rzSuiteToast);window.__rzSuiteToast=setTimeout(function(){t.classList.remove("show");},2600);}
function card(title,body){return '<section class="rz-suite-card"><div class="rz-kicker">'+esc(title)+'</div>'+body+'</section>';}
function closeSuiteModal(){var old=document.getElementById("rzSuiteModal");if(old)old.remove();}
function modal(title,sub,body){
  closeSuiteModal();
  var m=document.createElement("div");
  m.id="rzSuiteModal";
  m.className="rz-suite-overlay";
  m.innerHTML='<div class="rz-suite-panel"><div class="rz-suite-head"><div><div class="rz-kicker">RIZORA CREATOR SUITE</div><h2>'+esc(title)+'</h2><p class="rz-muted">'+esc(sub||"")+'</p></div><button class="rz-btn" id="rzSuiteClose">Close</button></div><div id="rzSuiteBody">'+body+'</div></div>';
  document.body.appendChild(m);
  var closeBtn=m.querySelector("#rzSuiteClose");
  if(closeBtn)closeBtn.onclick=closeSuiteModal;
  m.addEventListener("click",function(e){if(e.target===m)closeSuiteModal();});
  return m;
}

function stat(v,k){return '<div class="rz-suite-stat"><strong>'+esc(v)+'</strong><span>'+esc(k)+'</span></div>';}
function premiumPrice(amount,fallback){var value=Number(amount);if(!Number.isFinite(value)||value<=0)value=fallback;return "NGN "+value.toLocaleString("en-NG");}

async function premium(){
 var premiumBody =
   '<div id="rzSuitePremiumStatus">'+
   card("PREMIUM","<div class='rz-empty'>Checking entitlement...</div>")+
   '</div>'+
   '<div class="rz-suite-grid rz-suite-grid-3">'+
     '<div>'+card("ADVANCED AI","<h3>Creator intelligence</h3><p class='rz-muted'>Strategy, ideas, hooks and growth planning powered by NOIR ®.</p><button class='rz-btn primary' data-suite-go='intelligence'>Open AI tools</button>")+'</div>'+
     '<div>'+card("ADVANCED ANALYTICS","<h3>Deeper creator insight</h3><p class='rz-muted'>Platform analytics combined with creator scoring and performance history.</p><button class='rz-btn primary' data-suite-go='analytics'>Open analytics</button>")+'</div>'+
     '<div>'+card("PRO CREATOR TOOLS","<h3>Portfolio + planning</h3><p class='rz-muted'>Portfolio identity, experiments and publishing plans remain available to creators.</p><button class='rz-btn primary' data-suite-go='portfolio'>Open tools</button>")+'</div>'+
   '</div>'+
   '<div class="rz-suite-grid rz-suite-grid-2">'+
     '<div id="rzSuitePremiumStats">'+card("LIVE","<div class='rz-empty'>Loading creator data...</div>")+'</div>'+
     '<div id="rzSuitePremiumActions">'+card("BILLING","<p class='rz-muted'>Loading billing options...</p>")+'</div>'+
   '</div>';
 var b=modal(
   "Premium Suite",
   "RIZORA Premium is connected to the live billing entitlement API when Paystack Premium is configured.",
   premiumBody
 );
 bindSuiteButtons(b);
 try{
   var x=await Promise.all([
     api("/api/v2/premium/status"),
     api("/api/v2/analytics/overview"),
     api("/api/creator/analytics"),
     api("/api/referrals/me")
   ]);
   var p=x[0]||{},a=x[1]||{},c=x[2]||{},r=x[3]||{};
   var ps=document.getElementById("rzSuitePremiumStatus");
   if(ps){
     ps.innerHTML=card(
       "PREMIUM STATUS",
       '<div class="rz-suite-stats">'+
         stat(p.active?"ACTIVE":"FREE","Plan")+
         stat(p.status||"free","Status")+
         (p.nextPaymentDate?stat(new Date(p.nextPaymentDate).toLocaleDateString(),"Next payment"):"")+
       '</div>'+
       '<p class="rz-muted">'+
         (p.active?
           "Your Premium entitlement is active. Advanced AI and Advanced Analytics are unlocked.":
           "Premium is not active on this account yet.")+
       '</p>'
     );
   }
   var s=document.getElementById("rzSuitePremiumStats");
   if(s){
     s.innerHTML=card(
       "LIVE METRICS",
       '<div class="rz-suite-stats">'+
         stat(a.posts||0,"Posts")+
         stat(a.followers||0,"Followers")+
         stat(a.likes||0,"Likes")+
         stat(a.points||0,"Points")+
         stat(c.averageScore||0,"Avg score")+
         stat(r.count||0,"Referrals")+
       '</div>'
     );
   }
   var actions=document.getElementById("rzSuitePremiumActions");
   if(actions){
     var bill="";
     var premiumReady=!!(p.plans&&p.plans.premium&&p.plans.premium.configured);
     var plusReady=!!(p.plans&&p.plans.premium_plus&&p.plans.premium_plus.configured);
     var isPlus=p.active&&String(p.plan||"").toLowerCase()==="premium_plus";
     var premiumLabel=p.active&&!isPlus?"CURRENT PLAN":"PREMIUM";
     var plusLabel=isPlus?"CURRENT PLAN":"PREMIUM+";
     var premiumAction=p.active&&!isPlus
       ? '<span class="rz-badge">Active</span>'
       : '<button id="rzPremiumSubscribe" class="rz-btn primary" '+(premiumReady&&!p.active?"":"disabled")+'>Get Premium</button>';
     var plusAction=isPlus
       ? '<span class="rz-badge">Active</span>'
       : '<button id="rzPremiumPlusSubscribe" class="rz-btn primary" '+(plusReady?"":"disabled")+'>Get Premium+</button>';
     var billingStatus="";
     if(p.active){
       billingStatus=card("BILLING",
         '<p class="rz-muted">Current plan: <b>'+esc((p.plan||"premium").replace("_"," "))+'</b> - Provider: '+esc(p.provider||"Paystack")+' - Status: '+esc(p.status||"active")+'</p>'+
         (p.canCancel?
           '<button id="rzPremiumCancel" class="rz-btn">Cancel renewal</button>':
           '<p class="rz-mini">Cancellation becomes available once the recurring subscription credentials are received.</p>')
       );
     }
     bill=card(
       p.active?"YOUR PREMIUM TIERS":"CHOOSE YOUR TIER",
       '<div class="rz-suite-grid rz-suite-grid-2">'+
         '<div class="rz-suite-card"><div class="rz-kicker">'+premiumLabel+'</div><h3>'+premiumPrice(p.plans&&p.plans.premium&&p.plans.premium.priceNaira,4000)+'</h3><p class="rz-muted">Advanced creator intelligence, analytics and Pro tools.</p>'+premiumAction+(!premiumReady&&!p.active?'<small class="rz-mini">Billing setup pending</small>':"")+'</div>'+
         '<div class="rz-suite-card"><div class="rz-kicker">'+plusLabel+'</div><h3>'+premiumPrice(p.plans&&p.plans.premium_plus&&p.plans.premium_plus.priceNaira,14000)+'</h3><p class="rz-muted">Everything in Premium, with the expanded premium tier for your creator workflow.</p>'+plusAction+(!plusReady&&!isPlus?'<small class="rz-mini">Billing setup pending</small>':"")+'</div>'+
       '</div>'+
       '<p class="rz-mini">Secure checkout is handled by Paystack. Premium and Premium+ remain visible after subscription so the upgrade path is never removed.</p>'+
       billingStatus
     );
     actions.innerHTML=bill;
     async function startPremium(plan){
       try{
         var d=await api("/api/v2/premium/subscribe",{method:"POST",body:JSON.stringify({plan:plan})});
         if(d.authorizationUrl) window.location.href=d.authorizationUrl;
         else toast("Premium checkout could not be started.");
       }catch(e){toast(e.message);}
     }
     var sub=document.getElementById("rzPremiumSubscribe");if(sub)sub.onclick=function(){startPremium("premium");};
     var plus=document.getElementById("rzPremiumPlusSubscribe");if(plus)plus.onclick=function(){startPremium("premium_plus");};
     var cancel=document.getElementById("rzPremiumCancel");
     if(cancel){
       cancel.onclick=async function(){
         if(!window.confirm("Stop automatic renewal for RIZORA Premium?"))return;
         try{
           await api("/api/v2/premium/cancel",{method:"POST",body:"{}"});
           toast("Premium renewal cancelled.");
           premium();
         }catch(e){toast(e.message);}
       };
     }
   }
 }catch(e){
   var errorBox=document.getElementById("rzSuitePremiumStatus");
   if(errorBox)errorBox.innerHTML=card("PREMIUM STATUS",'<p class="rz-error">'+esc(e.message)+'</p>');
 }
 return b;
}
async function analytics(){
 var b=modal("Advanced Analytics","Live platform metrics plus the original creator-scoring analytics.",'<div id="rzSuiteAnalytics">'+card("ANALYTICS","<div class='rz-empty'>Loading...</div>")+'</div>');
 try{
  var x=await Promise.all([api("/api/v2/analytics/overview"),api("/api/creator/analytics")]),a=x[0]||{},c=x[1]||{};
  var scoreRows=(c.scores||[]).slice().reverse().slice(0,10).map(function(x){return "<div><strong>"+esc(x.score)+"</strong> - "+esc(x.rating||"score")+" <span class=\'rz-mini\'>"+new Date(x.createdAt).toLocaleString()+"</span></div>";}).join("");document.getElementById("rzSuiteAnalytics").innerHTML=card("PLATFORM + CREATOR INTELLIGENCE",'<div class="rz-suite-stats">'+stat(a.posts||0,"Posts")+stat(a.followers||0,"Followers")+stat(a.following||0,"Following")+stat(a.likes||0,"Likes")+stat(a.comments||0,"Comments")+stat(a.saves||0,"Saves")+stat(a.reposts||0,"Reposts")+stat(c.ideasGenerated||0,"Ideas generated")+stat(c.averageScore||0,"Average score")+stat(c.bestScore||0,"Best score")+'</div><div class="rz-suite-list">'+(scoreRows||"<div class=\'rz-empty\'>No creator scores yet.</div>")+'</div>');
 }catch(e){document.getElementById("rzSuiteAnalytics").innerHTML='<div class="rz-error">'+esc(e.message)+'</div>';}
}
async function intelligence(){
 var body='<div class="rz-suite-grid rz-suite-grid-2"><form id="rzCreatorProfileForm">'+card("CREATOR PROFILE",'<div class="rz-field"><label class="rz-label">Niche</label><input class="rz-input" name="niche" maxlength="120" placeholder="Music, gaming, fashion..."></div><div class="rz-field"><label class="rz-label">Platforms</label><input class="rz-input" name="platforms" placeholder="Short-form video, photo sharing, video channels"></div><div class="rz-field"><label class="rz-label">Goals</label><input class="rz-input" name="goals" placeholder="Growth, music, brand deals"></div><div class="rz-field"><label class="rz-label">Bio</label><textarea class="rz-textarea" name="bio" maxlength="500"></textarea></div><button class="rz-btn primary">Save creator profile</button></form>')+'</div><div class="rz-suite-grid rz-suite-grid-2"><form id="rzAnalyzeForm">'+card("POST ANALYZER",'<textarea class="rz-textarea" name="text" placeholder="Paste your post/caption here..."></textarea><button class="rz-btn primary">Analyze</button><pre id="rzAnalyzeOut" class="rz-suite-pre"></pre></form>')+ '<form id="rzIdeasForm">'+card("IDEA GENERATOR",'<input class="rz-input" name="niche" placeholder="Your niche"><button class="rz-btn primary">Generate ideas</button><div id="rzIdeasOut" class="rz-suite-list"></div></form>')+'</div>';
 var b=modal("Creator Intelligence","Restore the original creator profile, analysis and idea-generation tools.",body);
 try{var p=await api("/api/creator/profile"),x=p.profile||{},f=document.getElementById("rzCreatorProfileForm");f.niche.value=x.niche||"";f.platforms.value=(x.platforms||[]).join(", ");f.goals.value=(x.goals||[]).join(", ");f.bio.value=x.bio||"";
 }catch(e){}
 document.getElementById("rzCreatorProfileForm").onsubmit=async function(e){e.preventDefault();var f=e.target;try{await api("/api/creator/profile",{method:"POST",body:JSON.stringify({niche:f.niche.value,platforms:f.platforms.value.split(",").map(x=>x.trim()).filter(Boolean),goals:f.goals.value.split(",").map(x=>x.trim()).filter(Boolean),bio:f.bio.value})});toast("Creator profile saved.");}catch(x){toast(x.message);}};
 document.getElementById("rzAnalyzeForm").onsubmit=async function(e){e.preventDefault();try{var d=await api("/api/creator/analyze",{method:"POST",body:JSON.stringify({text:e.target.text.value})});document.getElementById("rzAnalyzeOut").textContent=JSON.stringify(d,null,2);}catch(x){document.getElementById("rzAnalyzeOut").textContent=x.message;}};
 document.getElementById("rzIdeasForm").onsubmit=async function(e){e.preventDefault();try{var d=await api("/api/creator/ideas",{method:"POST",body:JSON.stringify({niche:e.target.niche.value})});document.getElementById("rzIdeasOut").innerHTML=(d.ideas||[]).map(x=>"<div class='rz-suite-list-row'>"+esc(typeof x==="string"?x:JSON.stringify(x))+"</div>").join("");}catch(x){toast(x.message);}};
 return b;
}
async function leaderboard(){
 var b=modal("Leaderboard","Points awarded across active RIZORA creators.",'<div id="rzSuiteLeaderboard" class="rz-suite-list">Loading...</div>');
 try{var d=await api("/api/leaderboard");document.getElementById("rzSuiteLeaderboard").innerHTML=(d.leaderboard||[]).map(function(x){return '<div class="rz-suite-rank"><strong>#'+x.rank+'</strong><span>'+esc(x.displayName||x.username)+'</span><span>'+Number(x.points||0)+' pts</span></div>';}).join("")||'<div class="rz-empty">No leaderboard data yet.</div>';}catch(e){document.getElementById("rzSuiteLeaderboard").textContent=e.message;}
}
async function referrals(){
 var b=modal("Referrals","Your referral code, link and referral points received.",'<div id="rzSuiteReferrals" class="rz-suite-list">Loading...</div>');
 try{var d=await api("/api/referrals/me"),link=String(d.referralLink||""),message="Join me on RIZORA, a home for creators to make, share and grow. Sign up with my link: "+link;document.getElementById("rzSuiteReferrals").innerHTML=card("YOUR REFERRAL",'<div class="rz-suite-stats">'+stat(d.count||0,"Referrals")+stat(d.points||0,"Referral points")+'</div><div class="rz-suite-copy"><strong>Code:</strong> '+esc(d.referralCode||"")+'</div><label class="rz-suite-copy">Your share link<textarea id="rzReferralLink" readonly rows="2">'+esc(link)+'</textarea></label><label class="rz-suite-copy">Message<textarea id="rzReferralMessage" readonly rows="3">'+esc(message)+'</textarea></label><div class="rz-actions"><button type="button" class="rz-btn" id="rzReferralCopyLink">Copy link</button><button type="button" class="rz-btn" id="rzReferralCopyMessage">Copy message</button><button type="button" class="rz-btn primary" id="rzReferralShare">Share</button></div><p class="rz-muted">Referral rewards are added after a new account signs up with your code.</p>');
  async function copyReferral(value){try{if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(value);else{var field=document.createElement("textarea");field.value=value;field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();document.execCommand("copy");field.remove();}toast("Copied to clipboard.");}catch(error){toast("Copy was blocked by this browser. Select the text to copy it.");}}
  document.getElementById("rzReferralCopyLink").onclick=function(){copyReferral(link);};document.getElementById("rzReferralCopyMessage").onclick=function(){copyReferral(message);};document.getElementById("rzReferralShare").onclick=async function(){try{if(navigator.share)await navigator.share({title:"Join me on RIZORA",text:message,url:link});else await copyReferral(message);}catch(error){if(error&&error.name!=="AbortError")toast("Share was not available. Copy the message instead.");}};
 }catch(e){document.getElementById("rzSuiteReferrals").textContent=e.message;}
}
async function history(){
 var b=modal("Activity History","Points, creator scores and account activity.",'<div id="rzSuiteHistory">Loading...</div>');
 try{var d=await api("/api/history");document.getElementById("rzSuiteHistory").innerHTML=card("RECENT ACTIVITY",(d.history||[]).slice(0,50).map(function(x){return '<div class="rz-suite-history-row"><strong>'+esc(x.type)+'</strong><span>'+esc(x.amount==null?"":x.amount)+'</span><time>'+new Date(x.createdAt).toLocaleString()+'</time></div>';}).join("")||'<div class="rz-empty">No activity history yet.</div>');}catch(e){document.getElementById("rzSuiteHistory").textContent=e.message;}
}
async function experiments(){
 var b=modal("Experiment Lab","Save and compare content hypotheses without leaving RIZORA.",card("NEW EXPERIMENT",'<form id="rzExperimentForm"><div class="rz-suite-grid rz-suite-grid-2"><input class="rz-input" name="name" placeholder="Experiment name" required><input class="rz-input" name="hookA" placeholder="Hook A"><input class="rz-input" name="hookB" placeholder="Hook B"><textarea class="rz-textarea" name="notes" placeholder="Notes"></textarea></div><button class="rz-btn primary">Save experiment</button></form>')+card("SAVED EXPERIMENTS",'<div id="rzExperimentList">Loading...</div>'));
 async function load(){try{var d=await api("/api/experiments");document.getElementById("rzExperimentList").innerHTML=(d.experiments||[]).map(x=>"<div class='rz-suite-history-row'><strong>"+esc(x.name)+"</strong><span>"+esc(x.hookA||"")+" / "+esc(x.hookB||"")+"</span><time>"+new Date(x.createdAt).toLocaleDateString()+"</time></div>").join("")||"<div class='rz-empty'>No experiments yet.</div>"}catch(e){}}
 document.getElementById("rzExperimentForm").onsubmit=async function(e){e.preventDefault();var f=e.target;try{await api("/api/experiments",{method:"POST",body:JSON.stringify({name:f.name.value,hookA:f.hookA.value,hookB:f.hookB.value,notes:f.notes.value})});f.reset();toast("Experiment saved.");load();}catch(x){toast(x.message);}};load();
}
async function settings(){
 modal("Settings & Security","Manage your RIZORA preferences and account access.",'<div id="rzSuiteSettings">Loading settings…</div>');
 var root=document.getElementById("rzSuiteSettings");
 try{
  var d=await api("/api/settings"),s=d.settings||{},basic={notifications:s.notifications!==false,compactMode:s.compactMode===true};
  root.innerHTML='<div class="rz-suite-grid rz-suite-grid-2">'+
   card("BASICS",'<label class="rz-suite-check"><input id="rzSetNotify" type="checkbox" '+(basic.notifications?"checked":"")+'><span>Notifications</span></label><p class="rz-muted">Turn RIZORA notifications on or off.</p>')+
   card("LAYOUT",'<label class="rz-suite-check"><input id="rzSetCompact" type="checkbox" '+(basic.compactMode?"checked":"")+'><span>Compact mode</span></label><p class="rz-muted">Fit more creator activity on screen.</p>')+
   card("FEED & PRIVACY",'<p class="rz-muted">Choose what reaches you and how your profile appears in discovery.</p><button class="rz-btn primary" id="rzOpenPreferences" type="button">Open preferences</button>')+
   card("PASSWORD & SIGN-IN",'<p class="rz-muted">Change your password, set up two-factor sign-in, or review active sessions.</p><button class="rz-btn primary" id="rzOpenSecurity" type="button">Open security</button>')+
   '</div>';
  function bindBasicSetting(id,key){
   var input=root.querySelector("#"+id);if(!input)return;
   input.onchange=async function(){
    var previous=basic[key];basic[key]=input.checked;input.disabled=true;
    try{await api("/api/settings",{method:"POST",body:JSON.stringify(basic)});toast("Settings saved.");}
    catch(x){basic[key]=previous;input.checked=previous;toast(x.message);}
    finally{input.disabled=false;}
   };
  }
  bindBasicSetting("rzSetNotify","notifications");bindBasicSetting("rzSetCompact","compactMode");
  async function openControl(name){
   closeSuiteModal();
   var control=window.RIZORA_CONTROL_CENTER&&window.RIZORA_CONTROL_CENTER[name];
   if(typeof control!=="function"){toast("That setting is unavailable right now.");return;}
   try{await control();}catch(error){toast(error&&error.message?error.message:"Settings could not be opened.");}
  }
  root.querySelector("#rzOpenPreferences").onclick=function(){openControl("preferences");};
  root.querySelector("#rzOpenSecurity").onclick=function(){openControl("security");};
 }catch(e){root.textContent=e.message;}
}
async function portfolio(){
 var b=modal("Pro Creator Tools","Portfolio identity plus creator planning.",card("PORTFOLIO",'<form id="rzPortfolioForm"><input class="rz-input" name="headline" placeholder="Portfolio headline"><textarea class="rz-textarea" name="bio" placeholder="Short creator bio"></textarea><input class="rz-input" name="category" placeholder="Category"><input class="rz-input" name="skills" placeholder="Skills, separated by commas"><input class="rz-input" name="links" placeholder="Public links, separated by commas"><button class="rz-btn primary">Save portfolio</button></form>')+card("CONTENT PLANNER",'<form id="rzPlanForm"><div class="rz-suite-grid rz-suite-grid-2"><input class="rz-input" name="title" placeholder="Planned content title" required><input class="rz-input" name="platform" placeholder="Distribution channel"><input class="rz-input" name="scheduledFor" type="datetime-local"><textarea class="rz-textarea" name="notes" placeholder="Notes"></textarea></div><button class="rz-btn primary">Add plan</button></form><div id="rzPlanList">Loading...</div>'));
 try{var p=await api("/api/v2/portfolio"),x=p.portfolio||{},f=document.getElementById("rzPortfolioForm");f.headline.value=x.headline||"";f.bio.value=x.bio||"";f.category.value=x.category||"";f.skills.value=(x.skills||[]).join(", ");f.links.value=(x.links||[]).join(", ");}catch(e){}
 document.getElementById("rzPortfolioForm").onsubmit=async function(e){e.preventDefault();var f=e.target;try{await api("/api/v2/portfolio",{method:"POST",body:JSON.stringify({headline:f.headline.value,bio:f.bio.value,category:f.category.value,skills:f.skills.value.split(",").map(x=>x.trim()).filter(Boolean),links:f.links.value.split(",").map(x=>x.trim()).filter(Boolean)})});toast("Portfolio saved.");}catch(x){toast(x.message);}};
 async function load(){try{var d=await api("/api/v2/plans");document.getElementById("rzPlanList").innerHTML=(d.plans||[]).map(function(x){return '<div class="rz-suite-history-row"><strong>'+esc(x.title)+'</strong><span>'+esc(x.platform||"general")+'</span><time>'+esc(x.scheduledFor||x.status)+'</time></div>';}).join("")||'<div class="rz-empty">No plans yet.</div>';}catch(e){}}
 document.getElementById("rzPlanForm").onsubmit=async function(e){e.preventDefault();var f=e.target;try{await api("/api/v2/plans",{method:"POST",body:JSON.stringify({title:f.title.value,platform:f.platform.value,scheduledFor:f.scheduledFor.value,notes:f.notes.value})});f.reset();toast("Plan added.");load();}catch(x){toast(x.message);}};load();
}
async function campaigns(){
 var body='<div id="rzCampaignOverview">Loading...</div><form id="rzLegacyCampaignForm">'+card("LAUNCH A CAMPAIGN",'<div class="rz-suite-grid rz-suite-grid-2"><input class="rz-input" name="title" placeholder="Campaign title" required><select class="rz-input" name="platform"><option value="tiktok">Short-form video</option><option value="instagram">Photo-sharing</option><option value="x">Social updates</option><option value="youtube">Video channels</option><option value="facebook">Community network</option><option value="website">Website</option></select><select class="rz-input" name="action"><option>follow</option><option>like</option><option>share</option><option>comment</option><option>subscribe</option><option>visit</option></select><input class="rz-input" name="url" placeholder="https://..." required><input class="rz-input" name="reward" type="number" min="5" max="100" value="5"><input class="rz-input" name="quantity" type="number" min="1" max="500" value="10"><textarea class="rz-textarea" name="description" placeholder="Campaign description"></textarea></div><button class="rz-btn primary">Launch funded campaign</button></form>')+'<div id="rzMineCampaigns"></div>';
 var b=modal("Creator Campaigns","The original growth-center campaign workflow, restored alongside Creator Boosts.",body);
 async function load(){try{var x=await Promise.all([api("/api/social/overview"),api("/api/social/mine")]);var o=x[0]||{},m=x[1]||{};document.getElementById("rzCampaignOverview").innerHTML=card("GROWTH CENTER",'<div class="rz-suite-stats">'+stat(o.points||0,"Points")+stat(o.completed||0,"Completed")+stat(o.earned||0,"Awarded")+stat(o.campaigns||0,"My campaigns")+'</div>');var rows=(m.campaigns||[]).map(function(item){return '<div class="rz-suite-history-row"><strong>'+esc(item.title)+'</strong><span>'+esc(item.status)+' - '+esc(item.completedCount||0)+' done</span><time>'+esc(item.platform)+'</time></div>';}).join("");document.getElementById("rzMineCampaigns").innerHTML=card("MY CAMPAIGNS",rows||'<div class="rz-empty">No campaigns created yet.</div>');}catch(e){document.getElementById("rzCampaignOverview").textContent=e.message;}}
 document.getElementById("rzLegacyCampaignForm").onsubmit=async function(e){e.preventDefault();var f=e.target;try{await api("/api/social/tasks/create",{method:"POST",body:JSON.stringify({title:f.title.value,description:f.description.value,platform:f.platform.value,action:f.action.value,url:f.url.value,reward:Number(f.reward.value),quantity:Number(f.quantity.value)})});f.reset();toast("Campaign created.");load();}catch(x){toast(x.message);}};load();
}
async function community(){
 var b=modal("RIZORA Community","Restore the original global community feed alongside modern Communities.",card("POST TO COMMUNITY",'<form id="rzGlobalCommunityForm"><textarea class="rz-textarea" name="text" maxlength="500" placeholder="Share something with the creator community..."></textarea><button class="rz-btn primary">Publish</button></form>')+card("COMMUNITY FEED",'<div id="rzGlobalCommunityList">Loading...</div>'));
 async function load(){try{var d=await api("/api/community");document.getElementById("rzGlobalCommunityList").innerHTML=(d.posts||[]).map(function(p){return '<div class="rz-suite-history-row"><strong>@'+esc(p.username)+'</strong><span>'+esc(p.text)+'</span><time>'+new Date(p.createdAt).toLocaleString()+'</time></div>';}).join("")||'<div class="rz-empty">No community posts yet.</div>';}catch(e){}}
 document.getElementById("rzGlobalCommunityForm").onsubmit=async function(e){e.preventDefault();try{await api("/api/community",{method:"POST",body:JSON.stringify({text:e.target.text.value})});e.target.reset();toast("Published.");load();}catch(x){toast(x.message);}};load();
}
function goSuiteView(id){if(window.RIZORA_GOTO)window.RIZORA_GOTO(id);}
function moreTools(){
 var b=modal("More tools","Secondary creator features stay here so your main menu stays clean.",'<div class="rz-suite-grid rz-suite-grid-3">'+[
  ["Leaderboard","leaderboard"],["Referrals","referrals"],["History","history"],["Portfolio + Planner","portfolio"],["Campaigns","campaigns"],["Community","community"],["Experiments","experiments"],["Settings","settings"],["Install RIZORA","install"],["Creator Assistant","assistant"],["Business Hub","business"],["Content Integrity","integrity"],["Creator Lab","lab"],["Help & Support","support"],["Channels","channels"],["Creator Profiles","creator"],["Report & Safety","report"],["Wallet","wallet"],["Super Admin","admin"],["Stories","stories"],["Communities","communities"],["Discover","discover"],["Messages","messages"],["Notifications","notifications"],["Safety","safety"],["Opportunities","opportunities"],["Official","official"],["Studio","studio"]
 ].map(function(x){return '<button class="rz-suite-launch" data-more-go="'+x[1]+'"><strong>'+esc(x[0])+'</strong></button>';}).join("")+'</div>');
 b.querySelectorAll("[data-more-go]").forEach(function(el){el.onclick=function(){var id=el.getAttribute("data-more-go");if(["leaderboard","referrals","history","portfolio","campaigns","community","settings","install"].indexOf(id)>=0){return id==="leaderboard"?leaderboard():id==="referrals"?referrals():id==="history"?history():id==="portfolio"?portfolio():id==="campaigns"?campaigns():id==="community"?community():id==="settings"?settings():install();}var secondary={assistant:function(){return window.RIZORA_NEXT&&window.RIZORA_NEXT.assistant&&window.RIZORA_NEXT.assistant();},business:function(){return window.RIZORA_NEXT&&window.RIZORA_NEXT.business&&window.RIZORA_NEXT.business();},integrity:function(){return window.RIZORA_NEXT&&window.RIZORA_NEXT.integrity&&window.RIZORA_NEXT.integrity();},lab:function(){return window.RIZORA_UPGRADES&&window.RIZORA_UPGRADES.open&&window.RIZORA_UPGRADES.open();},support:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.support&&window.RIZORA_ENTERPRISE.support();},channels:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.showChannels&&window.RIZORA_ENTERPRISE.showChannels();},creator:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.profiles&&window.RIZORA_ENTERPRISE.profiles();},report:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.report&&window.RIZORA_ENTERPRISE.report();},wallet:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.wallet&&window.RIZORA_ENTERPRISE.wallet();},admin:function(){return window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.admin&&window.RIZORA_ENTERPRISE.admin();}};var m=document.getElementById("rzSuiteModal");if(m)m.remove();if(secondary[id]){try{var result=secondary[id]();if(result===undefined)toast("That tool is unavailable right now.");return result;}catch(err){toast(err&&err.message?err.message:"Tool could not be opened.");return;}}goSuiteView(id);};});
}
function suiteMenu(){
 var b=modal("RIZORA Suite","Core actions first. Everything else stays one layer deeper.",'<div class="rz-suite-grid rz-suite-grid-3">'+[
  ["Premium","premium","Premium NGN4,000 - Premium+ NGN14,000"],["Verification","verification","Build trust around your creator identity."],["Official","official","RIZORA and RoMi official verified identities."],["Analytics","analytics","Track posts, followers, reach and performance."],["Creator Intelligence","intelligence","AI strategy, ideas and post analysis."],["Grow","grow","Missions, social tasks and growth loops."],["Boosts","boosts","Creator Boost Network and promotion."],["Messages","messages","Private creator conversations."],["Discover","discover","Find creators, posts and trends."],["Meet RoMi","romi","The creator behind RIZORA."],["More tools","more","Secondary tools and settings."]
 ].map(function(x){return '<button class="rz-suite-launch" data-suite-go="'+x[1]+'"><strong>'+esc(x[0])+'</strong><span>'+esc(x[2])+'</span></button>';}).join("")+'</div>');
 bindSuiteButtons(b);
}
async function install(){
 if(window.RIZORA_SUITE_PROMPT){try{window.RIZORA_SUITE_PROMPT.prompt();await window.RIZORA_SUITE_PROMPT.userChoice;}catch(_){ }window.RIZORA_SUITE_PROMPT=null;return;}
 var b=modal("Install RIZORA","RIZORA is a web-first installable PWA.",card("INSTALL",'<p class="rz-muted">Use your browser menu and choose <b>Install RIZORA</b> or <b>Add to Home Screen</b>. The official RIZORA logo is used for the app icon.</p>'));
}
function romi(){
 modal("Meet RoMi","The creator behind RIZORA.",'<div class="rz-suite-romi">'+
 '<img class="rz-suite-romi-avatar" src="/rizora-cover.png"><div><div class="rz-kicker">OFFICIAL CREATOR</div><h2>RoMi - @romi.noir</h2><p class="rz-muted">Artist. Developer. Creator. Builder. Creator of RIZORA.</p><div class="rz-actions"><a class="rz-btn" href="/creator/romi.noir/">Creator Profile</a><a class="rz-btn primary" href="https://rizora.com.ng/" target="_blank" rel="noopener noreferrer">RIZORA</a></div></div></div>');
}
function bindSuiteButtons(root){
 (root||document).querySelectorAll("[data-suite-go]").forEach(function(el){el.onclick=function(){var a=el.getAttribute("data-suite-go");if(a==="premium")return premium();if(a==="analytics")return analytics();if(a==="intelligence")return intelligence();if(a==="leaderboard")return leaderboard();if(a==="referrals")return referrals();if(a==="history")return history();if(a==="experiments")return experiments();if(a==="settings")return settings();if(a==="portfolio")return portfolio();if(a==="campaigns")return campaigns();if(a==="community")return community();if(a==="install")return install();if(a==="romi")return romi();if(a==="official"){var om=document.getElementById("rzSuiteModal");if(om)om.remove();return goSuiteView("official");}if(a==="more")return moreTools();if(a==="verification"){var mm=document.getElementById("rzSuiteModal");if(mm)mm.remove();goSuiteView("profile");setTimeout(function(){var vb=document.getElementById("verify");if(vb)vb.click();},220);}if(["flow","grow","boosts","messages","discover","stories","communities","studio","official","opportunities","notifications","safety"].indexOf(a)>=0){var m=document.getElementById("rzSuiteModal");if(m)m.remove();goSuiteView(a);}};});
}
function logout(){
  if(window.RIZORA_API_CALL)window.RIZORA_API_CALL("/api/auth/logout",{method:"POST"}).catch(function(){});else (async function(){var headers=window.RIZORA_AUTH_HEADERS?window.RIZORA_AUTH_HEADERS({"Content-Type":"application/json"}):{"Content-Type":"application/json"};if(window.RIZORA_CSRF_HEADERS)headers=await window.RIZORA_CSRF_HEADERS(headers);return fetch(API+"/api/auth/logout",{method:"POST",credentials:"include",headers:headers});})().catch(function(){});
  if(window.RIZORA_CLEAR_AUTH_TOKEN)window.RIZORA_CLEAR_AUTH_TOKEN();try{localStorage.removeItem("rizoraToken");localStorage.removeItem("rizora_token");}catch(_){}try{sessionStorage.removeItem("rz_premium_suggestion_dismissed");}catch(_){}
  location.reload();
}
function injectLogout(){
  var actions=document.querySelector(".rz-top-inner .rz-actions");
  if(actions&&!document.getElementById("rzSuiteLogout")){
    var b=document.createElement("button");b.id="rzSuiteLogout";b.className="rz-btn";b.textContent="Log out";b.onclick=logout;actions.appendChild(b);
  }
}
function injectMobileMenu(){
  if(window.innerWidth>980)return;
  if(document.getElementById("rzMobileSuiteButton"))return;
  var top=document.querySelector(".rz-top-inner");if(!top)return;
  var b=document.createElement("button");b.id="rzMobileSuiteButton";b.className="rz-btn rz-mobile-suite-button";b.textContent="Menu";b.onclick=function(){
    var m=modal("RIZORA Menu","Five core destinations. Secondary tools stay inside Suite.",'<div class="rz-suite-grid rz-suite-grid-2">'+[
      ["Home","home"],["Flow","flow"],["Grow","grow"],["AI","ai"],["Profile","profile"],["Creator Suite","suite"],["Notifications","notifications"],["Log out","logout"]
    ].map(function(x){return '<button class="rz-suite-launch" data-mobile-nav="'+x[1]+'"><strong>'+esc(x[0])+'</strong></button>';}).join("")+'</div>');
    m.querySelectorAll("[data-mobile-nav]").forEach(function(x){x.onclick=function(){var a=x.getAttribute("data-mobile-nav");if(a==="suite"){suiteMenu();return;}if(a==="logout"){logout();return;}var sm=document.getElementById("rzSuiteModal");if(sm)sm.remove();goSuiteView(a);};});
  };
  top.insertBefore(b,top.firstChild);
}
function injectSuite(){
  // RIZORA stays focused on Music, AI, Chat and Profile. Advanced tools are intentionally not injected into the primary shell.
  injectLogout();
}
function boot(){injectSuite();var mo=new MutationObserver(function(){injectSuite();});mo.observe(document.body,{childList:true,subtree:true});}
window.RIZORA_SUITE={install:install,open:suiteMenu};
setTimeout(boot,90);
})();

