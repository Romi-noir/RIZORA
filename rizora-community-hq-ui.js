"use strict";
(function(){
  var root=null;
  var state={data:null,tab:"overview",busy:false,status:"",loading:false};
  function esc(value){return String(value==null?"":value).replace(/[&<>"']/g,function(ch){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch];});}
  function date(value){
    var d=new Date(value||"");
    return Number.isFinite(d.getTime())?d.toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"Date to be confirmed";
  }
  function moneyless(value){return Math.max(0,Number(value||0)).toLocaleString();}
  function api(payload){
    if(typeof window.RIZORA_API_CALL!=="function")return Promise.reject(new Error("RIZORA is still connecting. Refresh and try again."));
    return window.RIZORA_API_CALL("/api/community/hq",payload||{});
  }
  function get(path){return api({method:"GET"});}
  function post(payload){return api({method:"POST",body:JSON.stringify(payload)});}
  function say(message,error){
    state.status=message||"";
    if(!root)return;
    var el=root.querySelector("[data-hq-status]");
    if(el){el.textContent=state.status;el.classList.toggle("is-error",!!error);el.hidden=!state.status;}
  }
  function chip(label,kind){return '<span class="rch-chip '+(kind||"")+'">'+esc(label)+'</span>';}
  function button(action,label,kind,attrs){return '<button type="button" class="rch-button '+(kind||"")+'" data-action="'+esc(action)+'" '+(attrs||"")+'>'+esc(label)+'</button>';}
  function heading(kicker,title,copy){return '<div class="rch-heading"><div><div class="rch-kicker">'+esc(kicker)+'</div><h2>'+esc(title)+'</h2><p>'+esc(copy||"")+'</p></div></div>';}
  function empty(title,copy){return '<div class="rch-empty"><strong>'+esc(title)+'</strong><p>'+esc(copy||"")+'</p></div>';}
  function formField(label,name,placeholder,type,required,extra,value){
    return '<label class="rch-field"><span>'+esc(label)+'</span><input name="'+esc(name)+'" type="'+(type||"text")+'" placeholder="'+esc(placeholder||"")+'" '+(value!=null?'value="'+esc(value)+'"':"")+' '+(required?"required":"")+' '+(extra||"")+'></label>';
  }
  function textArea(label,name,placeholder,rows,required,value){
    return '<label class="rch-field rch-field-wide"><span>'+esc(label)+'</span><textarea name="'+esc(name)+'" rows="'+(rows||3)+'" placeholder="'+esc(placeholder||"")+'" '+(required?"required":"")+'>'+esc(value==null?"":value)+'</textarea></label>';
  }
  function memberGroups(){
    var d=state.data||{},settings=d.settings||{},gc=settings.gcInviteUrl,wa=settings.whatsappInviteUrl;
    return '<section class="rch-group-links">'+
      '<article class="rch-group-card"><div class="rch-group-icon">RS</div><div class="rch-kicker">DEVELOPER GROUP CHAT</div><h3>'+esc(settings.gcName||"Royal Saents Developers")+'</h3><p>Coordinate builds, QA, design and developer missions here. Claim work, submit evidence and receive approved credits inside RIZORA.</p>'+(gc?'<a class="rch-button rch-button-primary" href="'+esc(gc)+'" target="_blank" rel="noopener noreferrer">Open Developers GC ↗</a>':chip("Invite pending","muted"))+'<button type="button" class="rch-button" data-tab="developer">Open Developer Hub</button></article>'+
      '<article class="rch-group-card"><div class="rch-group-icon">WA</div><div class="rch-kicker">RIZORA WHATSAPP COMMUNITY</div><h3>Creators & community</h3><p>Welcome new users, share announcements and event reminders, then guide members back to RIZORA to activate their accounts and use its features.</p>'+(wa?'<a class="rch-button" href="'+esc(wa)+'" target="_blank" rel="noopener noreferrer">Join WhatsApp Community ↗</a>':chip("Separate invite not configured","muted"))+'</article>'+
    '</section>';
  }
  function pipeline(){
    var steps=[["01","Discover","Community posts, creator invites and social channels."],["02","Join","Enter the GC or WhatsApp onboarding channel."],["03","Activate","Create a RIZORA account and complete a first meaningful action."],["04","Contribute","Join a mission, test a feature, create or collaborate."],["05","Earn","Submit evidence and receive verified points after review."],["06","Grow","Invite new people who activate, then become a recognised contributor."]];
    return '<div class="rch-pipeline">'+steps.map(function(item,i){return '<article class="rch-pipeline-step"><span>'+item[0]+'</span><div><strong>'+item[1]+'</strong><small>'+item[2]+'</small></div>'+(i<steps.length-1?'<i>→</i>':'')+'</article>';}).join("")+'</div>';
  }
  function stats(){
    var x=(state.data&&state.data.stats)||{},u=(state.data&&state.data.user)||{};
    return '<div class="rch-stats">'+
      '<article><span>My points</span><strong>'+moneyless(u.points)+'</strong><small>Existing RIZORA points balance</small></article>'+
      '<article><span>Open missions</span><strong>'+moneyless(x.activeMissions)+'</strong><small>Tasks available to claim</small></article>'+
      '<article><span>Developer / QA tasks</span><strong>'+moneyless(x.developerTasks)+'</strong><small>Build, test and design</small></article>'+
      '<article><span>My approved tasks</span><strong>'+moneyless(x.completedTasks)+'</strong><small>Verified contributions</small></article>'+
    '</div>';
  }
  function overview(){
    var d=state.data||{},settings=d.settings||{},ref=d.referral||{};
    var spotlightCards=(d.activeSpotlights||[]).map(function(x){return '<article class="rch-spotlight-card"><div class="rch-kicker">COMMUNITY SPOTLIGHT</div><h3>'+esc(x.title)+'</h3><p>'+esc(x.message)+'</p><div class="rch-spotlight-owner">'+esc(x.displayName)+' · @'+esc(x.username)+'</div><a class="rch-button" href="'+esc(x.profileUrl)+'" target="_blank" rel="noopener noreferrer">View creator profile ↗</a><small>Featured until '+date(x.expiresAt)+'</small></article>';}).join("");
    return heading("ONE CONNECTED GROWTH PIPELINE","Community HQ","The group gives you support and collaboration. RIZORA records tasks, activity, referrals and verified rewards.")+
      stats()+memberGroups()+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">CREATOR VISIBILITY</div><h3>Community Spotlight</h3><p>Members can spend points to request a seven-day feature. Every request is reviewed before it appears.</p></div></div>'+(spotlightCards?'<div class="rch-spotlight-grid">'+spotlightCards+'</div>':empty("No active spotlights","Approved creator spotlights will appear here."))+'</section>'+

      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">HOW IT WORKS</div><h3>From community member to active contributor</h3></div>'+chip("App + GC + WhatsApp","purple")+'</div>'+pipeline()+'</section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">STAKEHOLDER BENEFITS</div><h3>Everyone has a reason to contribute</h3></div></div><div class="rch-stakeholder-grid">'+
        '<article><strong>Creators & members</strong><span>Creator tools, useful connections, support, visibility and growth opportunities.</span></article>'+
        '<article><strong>Developers</strong><span>Verified tasks, points, contribution history and portfolio evidence from accepted work.</span></article>'+
        '<article><strong>Designers & testers</strong><span>Product influence, QA/design tasks, recognition and a record of accepted improvements.</span></article>'+
        '<article><strong>Ambassadors & moderators</strong><span>Onboarding and community leadership opportunities, with referral points only after activation.</span></article>'+
        '<article><strong>Partners & brands</strong><span>Relevant creator campaigns and measurable engagement when opportunities are published.</span></article>'+
      '</div><p class="rch-muted">Cash rewards are not implied. Any paid bounty or partner deal must be separately funded and clearly published.</p></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">WEEKLY COMMUNITY RHYTHM</div><h3>A repeatable reason to return</h3></div></div><div class="rch-week-grid">'+
        '<article><b>MON</b><strong>Weekly mission</strong><small>Publish targets and tasks.</small></article><article><b>TUE</b><strong>Feature tutorial</strong><small>Help members activate tools.</small></article><article><b>WED</b><strong>Build & test</strong><small>Developer tasks and QA.</small></article><article><b>THU</b><strong>Feedback day</strong><small>Product ideas and support.</small></article><article><b>FRI</b><strong>Creator showcase</strong><small>Celebrate useful work.</small></article><article><b>SAT</b><strong>Community session</strong><small>Challenge, workshop or live.</small></article><article><b>SUN</b><strong>Weekly review</strong><small>Share outcomes and next goals.</small></article>'+
      '</div></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">YOUR NEXT STEP</div><h3>Take part inside RIZORA</h3><p>These are real actions that create a record in your account.</p></div></div><div class="rch-action-grid">'+
        '<button class="rch-action-card" data-tab="missions"><b>01</b><strong>Join a mission</strong><small>Claim a task and submit work for review.</small></button>'+
        '<button class="rch-action-card" data-tab="developer"><b>02</b><strong>Build & test</strong><small>Pick up a bug, QA or design task.</small></button>'+
        '<button class="rch-action-card" data-tab="invite"><b>03</b><strong>Invite & grow</strong><small>Track pending and activated referrals.</small></button>'+
        '<button class="rch-action-card" data-tab="events"><b>04</b><strong>Join an event</strong><small>RSVP for workshops and creator sessions.</small></button>'+
      '</div></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">COMMUNITY PRINCIPLES</div><h3>How we keep this useful</h3></div></div><ul class="rch-rules">'+(settings.rules||[]).map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="rch-muted">'+esc(settings.welcomeMessage||"Bring useful work, honest feedback and a spirit of collaboration.")+'</p></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">COMMUNITY BOARD</div><h3>Share a useful update</h3><p>Questions, progress, collaboration requests and showcases.</p></div>'+button("refresh","Refresh","")+'</div>'+
        boardForm()+
        '<div class="rch-board">'+(d.posts||[]).map(postCard).join("")+'</div>'+
      '</section>';
  }
  function boardForm(){
    return '<form data-form="communityPost" class="rch-inline-form"><input name="message" maxlength="500" required placeholder="Share a progress update, question or collaboration request…"><button class="rch-button rch-button-primary" type="submit">Post update</button></form>';
  }
  function postCard(p){
    return '<article class="rch-post"><div class="rch-post-head"><strong>'+esc(p.displayName||p.username||"Creator")+'</strong><small>@'+esc(p.username||"creator")+' · '+date(p.createdAt)+'</small></div><p>'+esc(p.text)+'</p></article>';
  }
  function taskCard(t){
    var c=t.currentClaim||{},status=c.status||"",offer=(state.data&&state.data.spotlightOffer)||{},rewardsEnabled=offer.enabled===true;
    var statusHtml=status?chip(status.replace(/_/g," "),status==="approved"?"success":status==="pending"?"pending":status==="rejected"?"warning":"muted"):chip(rewardsEnabled?"Available":"Paused","purple");
    var actions="";
    if((!status||status==="rejected")&&rewardsEnabled)actions=button("task-claim","Claim task","rch-button-primary",'data-task="'+esc(t.id)+'"');
    else if((!status||status==="rejected")&&!rewardsEnabled)actions='<p class="rch-muted">Missions are paused until the community manager publishes a points redemption benefit.</p>';
    else if(status==="claimed"){
      actions+='<form data-form="taskSubmit" class="rch-submit-form"><input type="hidden" name="claimId" value="'+esc(c.id)+'">'+textArea("What did you complete?","evidence","Steps taken, result, link to the work or QA notes…",3,true)+formField("Optional secure proof link","proofUrl","https://…","url",false)+'<button class="rch-button rch-button-primary" type="submit">Submit for review</button></form>';
    }else if(status==="pending")actions='<p class="rch-muted">Your evidence is waiting for a reviewer. You will be notified when it is approved or needs an update.</p>';
    else if(status==="approved")actions='<p class="rch-success-line">Approved. '+moneyless(c.reward||t.reward)+' points recorded.</p>';
    if(status==="rejected"&&c.reviewNote)actions+='<p class="rch-review-note">Reviewer note: '+esc(c.reviewNote)+'</p>';
    return '<article class="rch-task-card"><div class="rch-task-top">'+chip(String(t.category||"creator").toUpperCase(),"purple")+statusHtml+'</div><h3>'+esc(t.title)+'</h3><p>'+esc(t.description)+'</p><div class="rch-task-meta"><span><b>'+moneyless(t.reward)+'</b> points after approval</span><span>'+(t.dueAt?"Due "+date(t.dueAt):"No due date")+'</span><span>'+moneyless(t.completedCount)+' / '+moneyless(t.maxClaims)+' approved</span></div><div class="rch-task-actions">'+actions+'</div></article>';
  }
  function taskList(filter){
    var rows=(state.data&&state.data.tasks)||[];
    if(filter)rows=rows.filter(t=>filter.indexOf(t.category)>=0);
    return rows.length?'<div class="rch-task-grid">'+rows.map(taskCard).join("")+'</div>':empty("No tasks here yet","New community missions will appear here when they are published.");
  }
  function missions(){
    return heading("CONTRIBUTE & PROGRESS","Community missions","Claim a task, do the work and submit evidence. Points are added only after a reviewer approves your contribution.")+
      '<div class="rch-callout">Joining a group or clicking a button does not earn points. Useful, verifiable work does.</div>'+taskList();
  }
  function developer(){
    var settings=(state.data&&state.data.settings)||{},gc=settings.gcInviteUrl;
    return heading("BUILD THE PRODUCT","Developer Hub","The Royal Saents Developers GC coordinates people. This hub turns that coordination into assigned work, evidence, product fixes and a verified contribution record.")+
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">DEVELOPER WORKSPACE</div><h3>Coordinate in the GC. Deliver inside RIZORA.</h3><p>Use the group to discuss and agree on work; use RIZORA to claim a task, attach proof, receive review and track credits.</p></div></div>'+(gc?'<a class="rch-button rch-button-primary" href="'+esc(gc)+'" target="_blank" rel="noopener noreferrer">Open Royal Saents Developers GC ↗</a>':'<p class="rch-muted">Developer GC invite is not configured.</p>')+'</section>'+
      '<div class="rch-benefits"><article><strong>Developers</strong><span>Accepted bug fixes and approved implementation tasks earn points and contributor recognition.</span></article><article><strong>Designers</strong><span>Useful screen improvements and responsive prototypes earn points after review.</span></article><article><strong>Testers</strong><span>Reproducible QA reports help improve the product and build a track record.</span></article></div>'+
      taskList(["developer","design","qa"])+
      '<div class="rch-panel"><div class="rch-kicker">CONTRIBUTOR PATH</div><h3>Claim → Build → Submit → Review → Credit</h3><p>Task ownership, evidence, approval and points remain recorded inside RIZORA. Share only public PRs, screenshots or test results; never post credentials, private user data or production secrets in the group.</p></div>';
  }
  function events(){
    var rows=(state.data&&state.data.events)||[];
    return heading("LEARN & COLLABORATE","Events & opportunities","Join workshops, creator challenges, community sessions and partner activities.")+
      (rows.length?'<div class="rch-task-grid">'+rows.map(e=>{
        return '<article class="rch-event-card"><div class="rch-kicker">COMMUNITY EVENT</div><h3>'+esc(e.title)+'</h3><p>'+esc(e.description)+'</p><div class="rch-event-time">'+date(e.startsAt)+(e.endsAt?" – "+date(e.endsAt):"")+'</div><div class="rch-task-meta"><span>'+moneyless(e.rsvpCount)+' attending</span></div><div class="rch-task-actions">'+button("event-rsvp",e.rsvped?"Cancel RSVP":"I'm attending",e.rsvped?"":"rch-button-primary",'data-event="'+esc(e.id)+'" data-attending="'+(e.rsvped?"false":"true")+'')+(e.joinUrl?'<a class="rch-button" href="'+esc(e.joinUrl)+'" target="_blank" rel="noopener noreferrer">Open event link ↗</a>':'')+'</div></article>';
      }).join("")+'</div>':empty("No upcoming events","The community team will publish the next workshop or challenge here."))+
      (state.data&&state.data.isOperator?'<section class="rch-panel"><h3>Publish an event</h3><form data-form="eventCreate" class="rch-form-grid">'+formField("Event title","title","Community workshop", "text",true)+formField("Start time","startsAt","","datetime-local",true)+formField("End time (optional)","endsAt","","datetime-local",false)+formField("Join URL (optional)","joinUrl","https://…","url",false)+textArea("What will members gain?","description","Topic, audience, agenda and member benefits…",3,true)+'<button class="rch-button rch-button-primary" type="submit">Publish event</button></form></section>':'');
  }
  function invite(){
    var d=state.data||{},r=d.referral||{},refs=d.referrals||[];
    return heading("GROW WITH REAL PEOPLE","Invite & Grow","Your invite link records the source. Referrals qualify only after the new member completes a verified RIZORA action.")+
      '<section class="rch-referral-card"><div class="rch-kicker">YOUR COMMUNITY REFERRAL LINK</div><div class="rch-referral-code">'+esc(r.code||"Your referral code is loading")+'</div><div class="rch-copy-row"><input readonly value="'+esc(r.link||"")+'" aria-label="Your referral link"><button class="rch-button rch-button-primary" data-action="copy-referral" '+(!r.link?"disabled":"")+' type="button">Copy link</button></div><div class="rch-referral-stats"><span><b>'+moneyless(r.activated)+'</b><small>Activated referrals</small></span><span><b>'+moneyless(r.pending)+'</b><small>Awaiting first action</small></span></div><p>New sign-ups remain pending. The inviter and new member receive the current referral rewards only after the referred member completes a verified app task or approved contribution.</p></section>'+
      (refs.length?'<div class="rch-referral-list">'+refs.map(x=>'<article><strong>'+chip(x.status.replace(/_/g," "),x.status==="completed"?"success":"pending")+'</strong><span>'+date(x.createdAt)+'</span><span>'+(x.activatedAt?"Activated "+date(x.activatedAt):"Waiting for first verified action")+'</span><b>'+moneyless(x.reward)+' points paid</b></article>').join("")+'</div>':empty("No referrals yet","Share your link with people who will genuinely use RIZORA."))+
      '<section class="rch-panel"><h3>Keep referrals genuine</h3><p>Do not create duplicate accounts, spam invite links or ask people to perform fake engagement. A referral is counted as active only after a meaningful verified action.</p></section>';
  }
  function rewards(){
    var d=state.data||{},credits=d.credits||{},offer=d.spotlightOffer||{},requests=d.myRedemptions||[];
    var entries=(credits.ledger||[]).map(x=>'<article class="rch-ledger-row"><div><strong>'+esc(String(x.type||"activity").replace(/_/g," "))+'</strong><small>'+date(x.createdAt)+'</small></div><b class="'+(x.amount>=0?"rch-positive":"rch-negative")+'">'+(x.amount>0?"+":x.amount<0?"−":"")+moneyless(Math.abs(x.amount))+'</b></article>').join("");
    var history=requests.map(x=>'<article class="rch-ledger-row"><div><strong>'+esc(x.title)+'</strong><small>'+date(x.createdAt)+' · '+moneyless(x.pointsCost)+' points</small>'+(x.reviewNote?'<small>'+esc(x.reviewNote)+'</small>':'')+'</div>'+chip(x.status,x.status==="active"?"success":x.status==="rejected"?"warning":"pending")+'</article>').join("");
    var redemption=offer.enabled?
      '<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">REAL IN-APP REDEMPTION</div><h3>Request a seven-day Community Spotlight</h3><p>Spend points to feature your public RIZORA profile in Community HQ. Your request is reviewed before publication.</p></div>'+chip(moneyless(offer.cost)+" points","purple")+'</div><form data-form="spotlightRequest" class="rch-form-grid">'+
      formField("Spotlight title","title","Your creator name or project","text",true,'maxlength="120"')+
      formField("Public RIZORA profile URL","profileUrl","https://rizora.com.ng/creator/your-name","url",true)+
      textArea("What should the community know?","message","Introduce your work, what you create and what collaboration or support you are looking for…",3,true)+
      '<p class="rch-muted rch-field-wide">The '+moneyless(offer.cost)+' point cost is deducted when you submit. If the reviewer rejects your request, those points are returned to your RIZORA balance and ledger.</p>'+
      '<button class="rch-button rch-button-primary" type="submit">Request Spotlight · '+moneyless(offer.cost)+' points</button></form></section>':
      '<section class="rch-panel"><div class="rch-kicker">REDEMPTION NOT OPEN</div><h3>Community points are paused</h3><p class="rch-muted">The community manager must publish a real point redemption price before missions and referral rewards can start earning new points. Existing balances are unchanged.</p></section>';
    return heading("YOUR CONTRIBUTION RECORD","Rewards & points","See your RIZORA points balance, verified contribution history and published redemption options.")+
      '<section class="rch-referral-card"><div class="rch-kicker">RIZORA POINTS BALANCE</div><div class="rch-referral-code">'+moneyless(credits.balance)+'</div><p>'+moneyless(credits.earned)+' community-task points earned through approved contributions.</p></section>'+
      redemption+
      '<section class="rch-panel"><div class="rch-panel-title"><h3>My Spotlight requests</h3>'+chip(requests.length+" requests")+'</div>'+(history||empty("No Spotlight requests","When a redemption offer is published, you can spend points here."))+'</section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><h3>Recent points history</h3>'+chip((credits.ledger||[]).length+" entries")+'</div>'+(entries||empty("No points history yet","Complete a verified action or an approved mission after redemption is enabled."))+'</section>'+
      '<section class="rch-panel"><h3>What points mean</h3><p>Points are in-app credits, not cash. Community Spotlight is the first published redemption: a seven-day profile feature in Community HQ. Any new redemption option must be separately published with its point cost before members can use it.</p></section>';
  }
  function feedback(){
    var d=state.data||{},tickets=d.tickets||[];
    return heading("HELP RIZORA IMPROVE","Feedback & support","Ask for help, report a problem or propose a feature. Your message creates a support ticket in your RIZORA account.")+
      '<section class="rch-panel"><form data-form="feedback" class="rch-form-grid">'+formField("Subject","subject","Bug report, feature idea or help request","text",true)+textArea("Message","message","Explain the issue, what you expected and the steps to reproduce it…",4,true)+'<button class="rch-button rch-button-primary" type="submit">Send to support</button></form></section>'+
      '<section class="rch-panel"><h3>Your support tickets</h3>'+(tickets.length?tickets.map(t=>'<article class="rch-ledger-row"><div><strong>'+esc(t.subject)+'</strong><small>'+date(t.updatedAt)+'</small></div>'+chip(t.status,t.status==="resolved"?"success":"pending")+'</article>').join(""):empty("No support tickets","Messages submitted here will appear in your support history."))+'</section>';
  }
  function manage(){
    var d=state.data||{},settings=d.settings||{},pending=d.pendingClaims||[];
    var queue=pending.length?pending.map(c=>'<article class="rch-review-card"><div class="rch-review-head"><div><strong>'+esc(c.taskTitle)+'</strong><small>'+esc(c.member.displayName)+' (@'+esc(c.member.username)+') · '+date(c.submittedAt)+'</small></div>'+chip(c.category,"purple")+'</div><p>'+esc(c.evidence)+'</p>'+(c.proofUrl?'<a href="'+esc(c.proofUrl)+'" target="_blank" rel="noopener noreferrer">Open proof ↗</a>':'')+'<div class="rch-review-actions">'+button("review-approve","Approve · "+moneyless(c.reward)+" points","rch-button-primary",'data-claim="'+esc(c.id)+'"')+button("review-reject","Request changes","",'data-claim="'+esc(c.id)+'"')+'</div></article>').join(""):empty("No submissions waiting","Member evidence will appear here when a task is submitted.");
    var spotlightSetup='<section class="rch-panel"><div class="rch-panel-title"><div><div class="rch-kicker">PUBLISH A REAL REDEMPTION</div><h3>Community Spotlight price</h3></div>'+chip(settings.spotlightEnabled?"Enabled":"Paused",settings.spotlightEnabled?"success":"warning")+'</div><form data-form="spotlightSetup" class="rch-form-grid"><label class="rch-field"><span>Seven-day Spotlight point cost</span><input name="spotlightCost" type="number" min="0" max="10000" step="1" value="'+moneyless(settings.spotlightCost||0)+'" required></label><p class="rch-muted">Set 100–10,000 to publish this redemption. Set 0 to pause it. New community mission approvals and referral rewards stay paused until an active redemption price is published.</p><button class="rch-button rch-button-primary" type="submit">Publish redemption price</button></form></section>';
    var pendingSpotlights=d.pendingSpotlights||[];
    var spotlightReview='<section class="rch-panel"><div class="rch-panel-title"><h3>Community Spotlight requests</h3>'+chip(pendingSpotlights.length+" waiting",pendingSpotlights.length?"pending":"success")+'</div>'+(pendingSpotlights.length?'<div class="rch-review-grid">'+pendingSpotlights.map(x=>'<article class="rch-review-card"><div class="rch-review-head"><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.member.displayName)+' (@'+esc(x.member.username)+') · '+date(x.createdAt)+'</small></div>'+chip(moneyless(x.pointsCost)+" points","purple")+'</div><p>'+esc(x.message)+'</p><a href="'+esc(x.profileUrl)+'" target="_blank" rel="noopener noreferrer">Review RIZORA profile ↗</a><div class="rch-review-actions">'+button("spotlight-approve","Approve seven-day feature","rch-button-primary",'data-spotlight="'+esc(x.id)+'"')+button("spotlight-reject","Reject & refund","",'data-spotlight="'+esc(x.id)+'"')+'</div></article>').join("")+'</div>':empty("No Spotlight requests pending","Member redemption requests will appear here for review."))+'</section>';
    return heading("COMMUNITY MANAGER WORKSPACE","Manage Community HQ","Configure the real group destinations, publish tasks/events and review contributor evidence.")+
      spotlightSetup+spotlightReview+
      '<section class="rch-panel"><div class="rch-panel-title"><h3>Group connections</h3>'+chip("Operator only","purple")+'</div><form data-form="settings" class="rch-form-grid">'+
        '<label class="rch-field"><span>Developer GC platform</span><select name="gcPlatform"><option value="">Choose later</option>'+["whatsapp","telegram","discord","facebook","other"].map(x=>'<option value="'+x+'" '+(settings.gcPlatform===x?"selected":"")+'>'+x[0].toUpperCase()+x.slice(1)+'</option>').join("")+'</select></label>'+
        formField("Developer GC name","gcName","Royal Saents Developers","text",true,'maxlength="80"',settings.gcName||"Royal Saents Developers")+
        formField("Developer GC invite link","gcInviteUrl","https://chat.whatsapp.com/…","url",false,"",settings.gcInviteUrl||"")+formField("Separate WhatsApp community invite link","whatsappInviteUrl","https://chat.whatsapp.com/…","url",false,"",settings.whatsappInviteUrl||"")+
        textArea("Welcome message","welcomeMessage", "What should a new member expect and do first?",3,false,settings.welcomeMessage||"")+
        textArea("Community rules (one per line)","rules",(settings.rules||[]).join("\n"),4,false,(settings.rules||[]).join("\n"))+
        '<button class="rch-button rch-button-primary" type="submit">Save group settings</button></form>'+
        '<p class="rch-muted">The Developer GC and the separate WhatsApp community are different destinations. Use invite links controlled by the group administrators. RIZORA records app tasks and member activity; it does not automatically post to or moderate external WhatsApp groups.</p></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><h3>Publish a community task</h3>'+chip("Review required","pending")+'</div><form data-form="taskCreate" class="rch-form-grid">'+
        formField("Task title","title","Fix a mobile layout issue","text",true)+
        '<label class="rch-field"><span>Task category</span><select name="category"><option value="developer">Developer</option><option value="qa">QA / Testing</option><option value="design">Design</option><option value="creator">Creator</option><option value="ambassador">Ambassador</option><option value="moderator">Moderator</option></select></label>'+
        '<label class="rch-field"><span>Reward points after approval</span><input name="reward" type="number" min="5" max="1000" value="25" required></label>'+
        '<label class="rch-field"><span>Maximum claims</span><input name="maxClaims" type="number" min="1" max="500" value="30" required></label>'+
        formField("Optional due date","dueAt","","datetime-local",false)+
        textArea("Task instructions and acceptance criteria","description","What should be done, how should it be verified, and what counts as acceptable proof?",4,true)+
        '<button class="rch-button rch-button-primary" type="submit">Publish task</button></form>'+
        '<p class="rch-muted">Points are issued only after someone other than the contributor approves evidence. This task board does not promise cash payment.</p></section>'+
      '<section class="rch-panel"><div class="rch-panel-title"><h3>Review submissions</h3>'+chip(pending.length+" waiting",pending.length?"pending":"success")+'</div>'+queue+'</section>'+
      '<section class="rch-panel"><h3>Publish an event</h3><form data-form="eventCreate" class="rch-form-grid">'+formField("Event title","title","Creator workshop","text",true)+formField("Start time","startsAt","","datetime-local",true)+formField("End time (optional)","endsAt","","datetime-local",false)+formField("Join link (optional)","joinUrl","https://…","url",false)+textArea("Event details","description","Agenda, who should attend and what members will gain…",3,true)+'<button class="rch-button rch-button-primary" type="submit">Publish event</button></form></section>';
  }
  function tabContent(){
    switch(state.tab){
      case "missions":return missions();
      case "developer":return developer();
      case "events":return events();
      case "invite":return invite();
      case "rewards":return rewards();
      case "feedback":return feedback();
      case "manage":return (state.data&&state.data.isOperator)?manage():overview();
      default:return overview();
    }
  }
  function render(){
    if(!root)return;
    var d=state.data||{},tabs=[["overview","Overview"],["missions","Missions"],["developer","Developer Hub"],["events","Events"],["invite","Invite & Grow"],["rewards","Rewards"],["feedback","Feedback"]];
    if(d.isOperator)tabs.push(["manage","Manage"]);
    if(!tabs.some(x=>x[0]===state.tab))state.tab="overview";
    root.innerHTML='<div class="rch-shell"><header class="rch-hero"><div><div class="rch-kicker">RIZORA / COMMUNITY GROWTH SYSTEM</div><h1>Community HQ</h1><p>One pipeline for community, product activity, contribution and growth.</p></div><div class="rch-hero-side"><span>'+esc(d.user&&d.user.displayName||"Creator")+'</span><strong>'+moneyless(d.user&&d.user.points)+' pts</strong>'+button("refresh","Refresh","")+'</div></header>'+
      '<nav class="rch-tabs" aria-label="Community HQ sections">'+tabs.map(x=>'<button type="button" data-tab="'+x[0]+'" class="'+(state.tab===x[0]?"active":"")+'">'+x[1]+'</button>').join("")+'</nav>'+
      '<div class="rch-status" data-hq-status role="status" aria-live="polite" hidden></div>'+
      '<div class="rch-main">'+tabContent()+'</div>'+
      '<footer class="rch-footer">RIZORA Community → RIZORA Users → RIZORA Growth · Verified contributions only.</footer></div>';
  }
  function toForm(form){var out={};new FormData(form).forEach(function(v,k){out[k]=String(v||"").trim();});return out;}
  async function run(button,fn,message){
    if(state.busy)return;
    state.busy=true;if(button)button.disabled=true;
    try{await fn();await load();say(message||"Saved.");}
    catch(e){say(e.message||"The action could not be completed.",true);}
    finally{state.busy=false;if(button&&button.isConnected)button.disabled=false;}
  }
  async function load(){
    if(!root)return;
    state.loading=true;root.innerHTML='<div class="rch-loading">Loading Community HQ…</div>';
    try{state.data=await api({method:"GET"});render();}
    catch(e){root.innerHTML='<div class="rch-error"><strong>Community HQ could not load.</strong><p>'+esc(e.message||"Check your connection and refresh.")+'</p><button type="button" class="rch-button" data-action="refresh">Retry</button></div>';}
    finally{state.loading=false;}
  }
  function bind(){
    if(!root)return;
    root.addEventListener("click",async function(event){
      var tab=event.target.closest("[data-tab]");
      if(tab){state.tab=tab.getAttribute("data-tab");render();return;}
      var b=event.target.closest("[data-action]");
      if(!b)return;
      var action=b.getAttribute("data-action");
      if(action==="refresh"){load();return;}
      if(action==="copy-referral"){
        var link=(state.data&&state.data.referral&&state.data.referral.link)||"";
        try{await navigator.clipboard.writeText(link);say("Referral link copied.");}
        catch(_){var input=root.querySelector(".rch-copy-row input");if(input){input.select();document.execCommand("copy");say("Referral link copied.");}}
        return;
      }
      if(action==="task-claim"){run(b,()=>post({action:"task_claim",taskId:b.getAttribute("data-task")}),"Task claimed. Submit your evidence when complete.");return;}
      if(action==="event-rsvp"){run(b,()=>post({action:"event_rsvp",eventId:b.getAttribute("data-event"),attending:b.getAttribute("data-attending")==="true"}),"Your event RSVP was updated.");return;}
      if(action==="review-approve"||action==="review-reject"){
        var decision=action==="review-approve"?"approve":"reject";
        var note=decision==="reject"?window.prompt("What should the contributor change or add?"):"";
        if(decision==="reject"&&!note)return;
        run(b,()=>post({action:"task_review",claimId:b.getAttribute("data-claim"),decision,note}),decision==="approve"?"Contribution approved and points issued.":"Feedback sent to contributor.");return;
      }
      if(action==="spotlight-approve"||action==="spotlight-reject"){
        var spotlightDecision=action==="spotlight-approve"?"approve":"reject";
        var spotlightNote=spotlightDecision==="reject"?window.prompt("Reason for rejecting this Spotlight? The points will be refunded."):"";
        if(spotlightDecision==="reject"&&!spotlightNote)return;
        run(b,()=>post({action:"spotlight_review",spotlightId:b.getAttribute("data-spotlight"),decision:spotlightDecision,note:spotlightNote}),spotlightDecision==="approve"?"Community Spotlight published for seven days.":"Spotlight rejected and points refunded.");
        return;
      }
    });
    root.addEventListener("submit",function(event){
      var form=event.target.closest("form[data-form]");
      if(!form)return;
      event.preventDefault();
      var type=form.getAttribute("data-form"),values=toForm(form),btn=form.querySelector('button[type="submit"]');
      var payload=null,message="Saved.";
      if(type==="taskSubmit"){payload={action:"task_submit",claimId:values.claimId,evidence:values.evidence,proofUrl:values.proofUrl};message="Evidence submitted for review.";}
      if(type==="feedback"){payload=Object.assign({action:"feedback_submit"},values);message="Your support ticket was submitted.";}
      if(type==="communityPost"){payload={action:"community_post",message:values.message};message="Your community update was posted.";}
      if(type==="settings"){
        values.rules=values.rules;
        payload=Object.assign({action:"settings_update"},values);message="Group links and community rules saved.";
      }
      if(type==="taskCreate"){values.reward=Number(values.reward);values.maxClaims=Number(values.maxClaims);payload=Object.assign({action:"task_create"},values);message="Community task published.";}
      if(type==="eventCreate"){payload=Object.assign({action:"event_create"},values);message="Community event published.";}
      if(type==="spotlightSetup"){values.spotlightCost=Number(values.spotlightCost);payload=Object.assign({action:"spotlight_setup"},values);message=values.spotlightCost>=100?"Redemption price published. Community points are now enabled.":"Community redemption paused; new points are held.";}
      if(type==="spotlightRequest"){payload=Object.assign({action:"spotlight_request"},values);message="Spotlight requested. Points are deducted and the request is waiting for review.";}
      if(!payload)return;
      run(btn,()=>post(payload),message);
    },true);
  }
  function mount(selector){
    root=document.querySelector(selector||"#rzCommunityHQMount");
    if(!root)return false;
    if(!root.dataset.rchBound){root.dataset.rchBound="true";bind();}
    state.tab="overview";load();return true;
  }
  window.RIZORA_COMMUNITY_HQ={mount:mount,refresh:load};
})();