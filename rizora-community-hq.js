"use strict";

function ensureState(db,uid){
  let changed=false;
  if(!db.communityHQ||typeof db.communityHQ!=="object"){db.communityHQ={};changed=true;}
  const h=db.communityHQ;
  if(!h.settings){h.settings={gcPlatform:"whatsapp",gcName:"Royal Saents Developers",gcInviteUrl:"https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn",whatsappInviteUrl:"",welcomeMessage:"Welcome to the Royal Saents Developers GC. Coordinate here, then use RIZORA Community HQ to claim tasks, submit work, report issues and track approved credits.",rules:["Be respectful and helpful.","No spam, fake referrals or engagement manipulation.","Submit honest evidence for tasks.","Keep private account information out of group chats."],spotlightCost:0,spotlightEnabled:false,spotlightDurationDays:7,updatedAt:null};changed=true;}
  if(!h.settings.gcInviteUrl && !h.settings.gcPlatform && (!h.settings.gcName || h.settings.gcName==="RIZORA Community")){h.settings.gcPlatform="whatsapp";h.settings.gcName="Royal Saents Developers";h.settings.gcInviteUrl="https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn";changed=true;}
  if(!Number.isFinite(Number(h.settings.spotlightCost))){h.settings.spotlightCost=0;changed=true;}
  if(typeof h.settings.spotlightEnabled!=="boolean"){h.settings.spotlightEnabled=false;changed=true;}
  if(!Number.isFinite(Number(h.settings.spotlightDurationDays))){h.settings.spotlightDurationDays=7;changed=true;}
  for(const key of ["tasks","claims","events","spotlights"])if(!Array.isArray(h[key])){h[key]=[];changed=true;}
  if(!h.seeded){
    const now=new Date().toISOString();
    h.tasks=[
      {id:uid("community_task_"),title:"Run a mobile RIZORA QA pass",description:"Use RIZORA on a phone or tablet. Record the page, device/browser, steps, expected result and actual result. Attach a screenshot or recording when useful.",category:"qa",reward:35,status:"active",maxClaims:100,completedCount:0,createdBy:null,createdAt:now,dueAt:""},
      {id:uid("community_task_"),title:"Reproduce and document a real product bug",description:"Find a genuine issue, write exact reproduction steps, describe expected behaviour and attach evidence. Duplicate or vague reports are not eligible.",category:"developer",reward:60,status:"active",maxClaims:100,completedCount:0,createdBy:null,createdAt:now,dueAt:""},
      {id:uid("community_task_"),title:"Create a useful RIZORA walkthrough",description:"Make a clear tutorial showing one real RIZORA workflow. Submit the published link and explain who it helps.",category:"creator",reward:25,status:"active",maxClaims:100,completedCount:0,createdBy:null,createdAt:now,dueAt:""},
      {id:uid("community_task_"),title:"Help a new creator complete onboarding",description:"Help someone understand their profile, first post or creator tools. Submit the steps and non-sensitive confirmation; never share private member details.",category:"ambassador",reward:30,status:"active",maxClaims:100,completedCount:0,createdBy:null,createdAt:now,dueAt:""}
    ];
    h.seeded=true;changed=true;
  }
  return {h,changed};
}

function safeHttps(value,clean){
  const raw=clean(value,1200);if(!raw)return "";
  try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password?u.href:"";}catch(_){return "";}
}

function payload(ctx,user,h){
  const db=ctx.db,operator=ctx.isProductOperator(user),own=h.claims.filter(x=>x.userId===user.id);
  const tasks=h.tasks.filter(t=>{const claim=own.find(c=>c.taskId===t.id);const due=Date.parse(t.dueAt||"");return (t.status==="active"&&(!Number.isFinite(due)||due>Date.now()))||!!claim;}).map(t=>{
    const c=own.find(x=>x.taskId===t.id)||null;
    return {id:t.id,title:t.title,description:t.description,category:t.category,reward:Number(t.reward||0),status:t.status,dueAt:t.dueAt||"",completedCount:Number(t.completedCount||0),maxClaims:Number(t.maxClaims||0),currentClaim:c?{id:c.id,status:c.status,evidence:c.evidence||"",proofUrl:c.proofUrl||"",reviewNote:c.reviewNote||"",submittedAt:c.submittedAt||"",reward:Number(c.reward||0)}:null};
  });
  const events=h.events.filter(x=>x.status!=="cancelled").slice().sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)).slice(0,40).map(x=>({id:x.id,title:x.title,description:x.description,startsAt:x.startsAt,endsAt:x.endsAt||"",joinUrl:x.joinUrl||"",status:x.status,rsvpCount:(x.rsvps||[]).length,rsvped:(x.rsvps||[]).includes(user.id)}));
  const reviewQueue=operator?h.claims.filter(x=>x.status==="pending").slice(0,100).map(x=>{
    const t=h.tasks.find(y=>y.id===x.taskId)||{},u=db.users.find(y=>y.id===x.userId)||{};
    return {id:x.id,taskId:x.taskId,taskTitle:t.title||"Community task",category:t.category||"creator",reward:Number(t.reward||0),evidence:x.evidence||"",proofUrl:x.proofUrl||"",submittedAt:x.submittedAt||x.createdAt,member:{id:u.id||"",username:u.username||"creator",displayName:u.displayName||u.username||"Creator"}};
  }):[];
  const refs=(db.referrals||[]).filter(x=>x.referrerId===user.id).slice().sort((a,b)=>Date.parse(b.createdAt||"")-Date.parse(a.createdAt||"")).slice(0,50).map(x=>({id:x.id,status:x.status,createdAt:x.createdAt,activatedAt:x.activatedAt||null,reward:Number(x.reward||0),source:x.source||"direct"}));
  const ledger=(db.pointsLedger||[]).filter(x=>x.userId===user.id).slice().sort((a,b)=>Date.parse(b.createdAt||"")-Date.parse(a.createdAt||"")).slice(0,25).map(x=>({type:x.type,amount:Number(x.amount||0),details:x.details||{},createdAt:x.createdAt}));
  const approved=h.claims.filter(x=>x.status==="approved");
  const mine=approved.filter(x=>x.userId===user.id);
  const balance=Number(user.points||0);
  const tickets=(db.supportTickets||[]).filter(x=>x.userId===user.id).slice().sort((a,b)=>Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt)).slice(0,10).map(x=>({id:x.id,subject:x.subject,status:x.status,updatedAt:x.updatedAt||x.createdAt}));
  const leaderboard={};
  approved.forEach(c=>{const t=h.tasks.find(x=>x.id===c.taskId),u=db.users.find(x=>x.id===c.userId);if(!u)return;const v=leaderboard[u.id]||(leaderboard[u.id]={username:u.username||"creator",displayName:u.displayName||u.username||"Creator",credits:0,tasks:0});v.credits+=Number(c.reward||(t&&t.reward)||0);v.tasks++;});
  const code=user.referralCode||"",link=code?ctx.getPublicBaseURL(ctx.req)+"/?ref="+encodeURIComponent(code)+"&source=community-hq":"";
  const spotlightOffer={enabled:h.settings.spotlightEnabled===true&&Number(h.settings.spotlightCost)>=100,cost:Number(h.settings.spotlightCost||0),durationDays:7};
  const activeSpotlights=h.spotlights.filter(x=>x.status==="active"&&Date.parse(x.expiresAt||"")>Date.now()).map(x=>{
    const owner=db.users.find(u=>u.id===x.userId)||{};
    return {id:x.id,title:x.title,message:x.message,profileUrl:x.profileUrl,username:owner.username||"creator",displayName:owner.displayName||owner.username||"Creator",expiresAt:x.expiresAt};
  });
  const myRedemptions=h.spotlights.filter(x=>x.userId===user.id).slice().sort((a,b)=>Date.parse(b.createdAt||"")-Date.parse(a.createdAt||"")).slice(0,20).map(x=>({id:x.id,title:x.title,message:x.message,profileUrl:x.profileUrl,pointsCost:Number(x.pointsCost||0),status:x.status,createdAt:x.createdAt,expiresAt:x.expiresAt||null,reviewNote:x.reviewNote||""}));
  const pendingSpotlights=operator?h.spotlights.filter(x=>x.status==="pending").slice(0,100).map(x=>{
    const owner=db.users.find(u=>u.id===x.userId)||{};
    return {id:x.id,title:x.title,message:x.message,profileUrl:x.profileUrl,pointsCost:Number(x.pointsCost||0),createdAt:x.createdAt,member:{id:owner.id||"",username:owner.username||"creator",displayName:owner.displayName||owner.username||"Creator"}};
  }):[];
  return {
    success:true,isOperator:operator,
    spotlightOffer,activeSpotlights,myRedemptions,pendingSpotlights,
    user:{id:user.id,username:user.username,displayName:user.displayName||user.username,points:balance},
    settings:h.settings,
    stats:{activeUsers:(db.users||[]).filter(x=>x.status==="active").length,activeMissions:h.tasks.filter(x=>x.status==="active").length,developerTasks:h.tasks.filter(x=>x.status==="active"&&["developer","design","qa"].includes(x.category)).length,pendingReviews:operator?reviewQueue.length:own.filter(x=>x.status==="pending").length,completedTasks:mine.length,creditsEarned:mine.reduce((n,x)=>n+Number(x.reward||0),0)},
    tasks,events,pendingClaims:reviewQueue,referrals:refs,
    referral:{code,link,activated:refs.filter(x=>x.status==="completed").length,pending:refs.filter(x=>x.status==="pending_activation").length},
    credits:{balance,earned:mine.reduce((n,x)=>n+Number(x.reward||0),0),ledger},
    tickets,
    posts:(db.communityPosts||[]).slice().reverse().slice(0,12).map(x=>({id:x.id,username:x.username||"creator",displayName:x.displayName||x.username||"Creator",text:x.text||"",createdAt:x.createdAt||""})),
    leaderboard:Object.values(leaderboard).sort((a,b)=>b.credits-a.credits).slice(0,5)
  };
}

async function handleRizoraCommunityHQ(ctx){
  const req=ctx.req,res=ctx.res,db=ctx.db;
  if(!req||!res||!db)return false;
  const path=new URL(req.url,"http://rizora.local").pathname,method=String(req.method||"GET").toUpperCase();
  if(path!=="/api/community/hq")return false;
  const user=ctx.getCurrentUser(db,req);
  if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
  const state=ensureState(db,ctx.uid),h=state.h,operator=ctx.isProductOperator(user);
  if(method==="GET"){
    if(state.changed)ctx.saveDB(db);
    ctx.sendJSON(res,200,payload(ctx,user,h));return true;
  }
  if(method!=="POST"){ctx.sendError(res,405,"Method not allowed.");return true;}
  let body={};try{body=await ctx.readBody(req);}catch(e){ctx.sendError(res,400,e.message||"Invalid request.");return true;}
  const action=ctx.cleanString(body.action,40).toLowerCase(),now=new Date().toISOString();

  if(action==="task_claim"){
    if(!(h.settings.spotlightEnabled===true&&Number(h.settings.spotlightCost)>=100)){ctx.sendError(res,409,"Community missions are paused until a real points redemption benefit is published.");return true;}
    const task=h.tasks.find(x=>x.id===ctx.cleanString(body.taskId,140)&&x.status==="active");
    if(!task){ctx.sendError(res,404,"This community task is no longer available.");return true;}
    const due=Date.parse(task.dueAt||"");if(Number.isFinite(due)&&due<=Date.now()){task.status="expired";ctx.saveDB(db);ctx.sendError(res,409,"This task has expired.");return true;}
    if(task.createdBy===user.id){ctx.sendError(res,403,"You cannot claim a task you created.");return true;}
    if(h.claims.filter(x=>x.taskId===task.id&&["pending","approved"].includes(x.status)).length>=Number(task.maxClaims||100)){ctx.sendError(res,409,"This task has reached its claim limit.");return true;}
    let claim=h.claims.find(x=>x.taskId===task.id&&x.userId===user.id);
    if(claim&&claim.status==="approved"){ctx.sendError(res,409,"You have already completed this task.");return true;}
    if(claim&&["claimed","pending"].includes(claim.status)){ctx.sendJSON(res,200,{success:true,claim:{id:claim.id,status:claim.status}});return true;}
    if(claim){Object.assign(claim,{status:"claimed",evidence:"",proofUrl:"",reviewNote:"",submittedAt:"",claimedAt:now,updatedAt:now});}
    else{claim={id:ctx.uid("community_claim_"),taskId:task.id,userId:user.id,status:"claimed",evidence:"",proofUrl:"",reviewNote:"",createdAt:now,claimedAt:now,submittedAt:"",reviewedAt:"",reward:0};h.claims.push(claim);}
    ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,claim:{id:claim.id,status:claim.status}});return true;
  }

  if(action==="task_submit"){
    const claim=h.claims.find(x=>x.id===ctx.cleanString(body.claimId,140)&&x.userId===user.id&&x.status==="claimed");
    if(!claim){ctx.sendError(res,404,"Claim this task before submitting your work.");return true;}
    const evidence=ctx.cleanString(body.evidence,1800),proof=safeHttps(body.proofUrl,ctx.cleanString);
    if(evidence.length<20&&!proof){ctx.sendError(res,400,"Add at least 20 characters of evidence or a secure proof link.");return true;}
    if(body.proofUrl&&!proof){ctx.sendError(res,400,"Proof links must use HTTPS.");return true;}
    Object.assign(claim,{evidence,proofUrl:proof,status:"pending",submittedAt:now,updatedAt:now});
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,claim:{id:claim.id,status:claim.status}});return true;
  }

  if(action==="task_review"){
    if(!operator){ctx.sendError(res,403,"Community review permissions required.");return true;}
    const claim=h.claims.find(x=>x.id===ctx.cleanString(body.claimId,140)&&x.status==="pending");
    if(!claim){ctx.sendError(res,404,"Pending community task submission was not found.");return true;}
    if(claim.userId===user.id){ctx.sendError(res,403,"You cannot approve your own community contribution.");return true;}
    const decision=ctx.cleanString(body.decision,20).toLowerCase();
    if(!["approve","reject"].includes(decision)){ctx.sendError(res,400,"Choose approve or reject.");return true;}
    const task=h.tasks.find(x=>x.id===claim.taskId),member=db.users.find(x=>x.id===claim.userId);
    if(decision==="approve"){
      if(!(h.settings.spotlightEnabled===true&&Number(h.settings.spotlightCost)>=100)){ctx.sendError(res,409,"Community points are paused until a real redemption benefit is published.");return true;}
      if(!task||task.status!=="active"||!member||member.status!=="active"){ctx.sendError(res,409,"The task or contributor is no longer eligible.");return true;}
      const reward=Math.max(0,Math.min(1000,Math.floor(Number(task.reward||0))));
      if(reward<=0){ctx.sendError(res,409,"This task has no approved points reward.");return true;}
      Object.assign(claim,{status:"approved",reward,reviewedAt:now,reviewedBy:user.id,updatedAt:now});
      member.points=Number(member.points||0)+reward;task.completedCount=Number(task.completedCount||0)+1;
      ctx.addLedger(db,member.id,"community_task_reward",reward,{taskId:task.id,claimId:claim.id,category:task.category});
      if(task.completedCount>=Number(task.maxClaims||100))task.status="completed";
      ctx.activateReferralIfEligible(db,member,"approved_community_task");
      db.notifications||=[];db.notifications.unshift({id:ctx.uid("notif_"),userId:member.id,title:"Community contribution approved",message:"Your work on "+task.title+" was approved. "+reward+" RIZORA points have been added.",type:"activity",read:false,createdAt:now});
    }else{
      Object.assign(claim,{status:"rejected",reviewNote:ctx.cleanString(body.note,400)||"Please add clearer evidence and submit again.",reviewedAt:now,reviewedBy:user.id,updatedAt:now});
      db.notifications||=[];db.notifications.unshift({id:ctx.uid("notif_"),userId:member.id,title:"Community submission needs an update",message:claim.reviewNote,type:"activity",read:false,createdAt:now});
    }
    ctx.saveDB(db);ctx.audit(db,"community_task_"+decision,user,{claimId:claim.id,taskId:claim.taskId,memberId:claim.userId});
    ctx.sendJSON(res,200,{success:true,claim:{id:claim.id,status:claim.status,reward:decision==="approve"?Number(claim.reward||0):0}});return true;
  }

  if(action==="event_rsvp"){
    const event=h.events.find(x=>x.id===ctx.cleanString(body.eventId,140)&&x.status==="active");
    if(!event||Date.parse(event.startsAt||"")<Date.now()){ctx.sendError(res,404,"This event is no longer available.");return true;}
    event.rsvps=Array.isArray(event.rsvps)?event.rsvps:[];
    const yes=body.attending!==false;
    event.rsvps=yes?(event.rsvps.includes(user.id)?event.rsvps:event.rsvps.concat(user.id)):event.rsvps.filter(x=>x!==user.id);
    event.updatedAt=now;ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,rsvped:yes});return true;
  }

  if(action==="feedback_submit"){
    const subject=ctx.cleanString(body.subject,140),message=ctx.cleanString(body.message,3000);
    if(!subject||message.length<20){ctx.sendError(res,400,"Add a subject and at least 20 characters of feedback.");return true;}
    db.supportTickets||=[];
    const ticket={id:ctx.uid("ticket_"),userId:user.id,username:user.username||"",displayName:user.displayName||user.username||"",subject:"Community: "+subject,status:"open",priority:"normal",source:"community_hq",messages:[{id:ctx.uid("ticket_msg_"),senderId:user.id,senderRole:"user",senderName:user.displayName||user.username||"Creator",message,createdAt:now}],createdAt:now,updatedAt:now};
    db.supportTickets.push(ticket);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,ticket:{id:ticket.id,subject:ticket.subject,status:ticket.status}});return true;
  }

  if(action==="community_post"){
    const message=ctx.cleanString(body.message,500);
    if(message.length<5){ctx.sendError(res,400,"Write a community update of at least five characters.");return true;}
    db.communityPosts||=[];
    const recent=db.communityPosts.filter(x=>x.userId===user.id&&Date.now()-Date.parse(x.createdAt||"")<10*60*1000);
    if(recent.length>=5){ctx.sendError(res,429,"You have posted five updates in the last ten minutes. Please slow down.");return true;}
    const post={id:ctx.uid("community_"),userId:user.id,username:user.username||"",displayName:user.displayName||user.username||"Creator",text:message,createdAt:now};
    db.communityPosts.push(post);db.communityPosts=db.communityPosts.slice(-500);ctx.saveDB(db);
    ctx.sendJSON(res,201,{success:true,post:{id:post.id,text:post.text,createdAt:post.createdAt}});return true;
  }

  if(action==="spotlight_request"){
    const offerCost=Math.floor(Number(h.settings.spotlightCost||0));
    if(h.settings.spotlightEnabled!==true||offerCost<100){ctx.sendError(res,409,"Community Spotlight redemption is not available yet.");return true;}
    const title=ctx.cleanString(body.title,120),message=ctx.cleanString(body.message,600),profileUrl=safeHttps(body.profileUrl,ctx.cleanString);
    if(title.length<5||message.length<20){ctx.sendError(res,400,"Add a spotlight title and at least 20 characters describing your work.");return true;}
    if(!profileUrl){ctx.sendError(res,400,"Add your public RIZORA profile URL using HTTPS.");return true;}
    const profileHost=new URL(profileUrl).hostname.toLowerCase();
    if(!["rizora.com.ng","www.rizora.com.ng"].includes(profileHost)){ctx.sendError(res,400,"Spotlight links must point to a public RIZORA profile.");return true;}
    const already=h.spotlights.some(x=>x.userId===user.id&&(x.status==="pending"||(x.status==="active"&&Date.parse(x.expiresAt||"")>Date.now())));
    if(already){ctx.sendError(res,409,"You already have a pending or active Community Spotlight.");return true;}
    const balance=Math.max(0,Math.floor(Number(user.points||0)));
    if(balance<offerCost){ctx.sendError(res,409,"You need "+offerCost+" points. Your current balance is "+balance+".");return true;}
    user.points=balance-offerCost;
    const item={id:ctx.uid("community_spotlight_"),userId:user.id,title,message,profileUrl,pointsCost:offerCost,status:"pending",createdAt:now,reviewedAt:null,reviewedBy:null,publishedAt:null,expiresAt:null,reviewNote:""};
    h.spotlights.unshift(item);h.spotlights=h.spotlights.slice(0,500);
    ctx.addLedger(db,user.id,"community_spotlight_redemption",-offerCost,{spotlightId:item.id,durationDays:7});
    db.notifications||=[];db.notifications.unshift({id:ctx.uid("notif_"),userId:user.id,title:"Community Spotlight requested",message:"Your seven-day Community Spotlight request is waiting for review.",type:"activity",read:false,createdAt:now});
    ctx.saveDB(db);ctx.audit(db,"community_spotlight_requested",user,{spotlightId:item.id,pointsCost:offerCost});
    ctx.sendJSON(res,201,{success:true,spotlight:{id:item.id,status:item.status,pointsCost:offerCost}});return true;
  }

  if(!operator){ctx.sendError(res,403,"Community management permissions required.");return true;}
  if(action==="spotlight_setup"){
    const cost=Math.floor(Number(body.spotlightCost||0));
    if(!Number.isFinite(cost)||(cost!==0&&(cost<100||cost>10000))){ctx.sendError(res,400,"Set the seven-day Spotlight price between 100 and 10,000 points, or enter 0 to pause redemptions.");return true;}
    h.settings.spotlightCost=cost;
    h.settings.spotlightEnabled=cost>=100;
    h.settings.spotlightDurationDays=7;
    if(h.settings.spotlightEnabled){
      (db.referrals||[]).filter(x=>x.status==="pending_activation"&&x.activationReadyAt).forEach(x=>{
        const referred=db.users.find(u=>u.id===x.referredUserId);
        if(referred)ctx.activateReferralIfEligible(db,referred,x.activationType||"verified_app_action");
      });
    }
    h.settings.spotlightUpdatedAt=now;
    h.settings.spotlightUpdatedBy=user.id;
    ctx.saveDB(db);ctx.audit(db,"community_spotlight_offer_updated",user,{enabled:h.settings.spotlightEnabled,cost,durationDays:7});
    ctx.sendJSON(res,200,{success:true,spotlightOffer:{enabled:h.settings.spotlightEnabled,cost,durationDays:7}});return true;
  }
  if(action==="spotlight_review"){
    const item=h.spotlights.find(x=>x.id===ctx.cleanString(body.spotlightId,140)&&x.status==="pending");
    if(!item){ctx.sendError(res,404,"Pending Community Spotlight request was not found.");return true;}
    if(item.userId===user.id){ctx.sendError(res,403,"You cannot approve your own spotlight request.");return true;}
    const decision=ctx.cleanString(body.decision,20).toLowerCase();
    if(!["approve","reject"].includes(decision)){ctx.sendError(res,400,"Choose approve or reject.");return true;}
    const member=db.users.find(x=>x.id===item.userId);
    if(!member){ctx.sendError(res,404,"The requesting member no longer exists.");return true;}
    if(decision==="approve"){
      item.status="active";item.reviewedAt=now;item.reviewedBy=user.id;item.publishedAt=now;
      item.expiresAt=new Date(Date.now()+7*24*60*60*1000).toISOString();
      item.reviewNote="";
      db.notifications||=[];db.notifications.unshift({id:ctx.uid("notif_"),userId:member.id,title:"Your Community Spotlight is live",message:"Your profile is featured in Community HQ for seven days.",type:"activity",read:false,createdAt:now});
    }else{
      const refund=Math.max(0,Math.floor(Number(item.pointsCost||0)));
      member.points=Number(member.points||0)+refund;
      item.status="rejected";item.reviewedAt=now;item.reviewedBy=user.id;
      item.reviewNote=ctx.cleanString(body.note,400)||"Your spotlight request was not approved. Points have been refunded.";
      item.refundedAt=now;
      ctx.addLedger(db,member.id,"community_spotlight_refund",refund,{spotlightId:item.id});
      db.notifications||=[];db.notifications.unshift({id:ctx.uid("notif_"),userId:member.id,title:"Community Spotlight request refunded",message:item.reviewNote,type:"activity",read:false,createdAt:now});
    }
    ctx.saveDB(db);ctx.audit(db,"community_spotlight_"+decision,user,{spotlightId:item.id,memberId:member.id,pointsCost:item.pointsCost});
    ctx.sendJSON(res,200,{success:true,spotlight:{id:item.id,status:item.status,expiresAt:item.expiresAt||null,refunded:decision==="reject"?Number(item.pointsCost||0):0}});return true;
  }
  if(action==="settings_update"){
    const platform=ctx.cleanString(body.gcPlatform,30).toLowerCase();
    if(!["","whatsapp","telegram","discord","facebook","other"].includes(platform)){ctx.sendError(res,400,"Choose a supported group platform.");return true;}
    const gc=safeHttps(body.gcInviteUrl,ctx.cleanString),wa=safeHttps(body.whatsappInviteUrl,ctx.cleanString);
    if(body.gcInviteUrl&&!gc){ctx.sendError(res,400,"The GC invite must be a secure HTTPS link.");return true;}
    if(platform==="whatsapp"&&gc&&new URL(gc).hostname.toLowerCase()!=="chat.whatsapp.com"){ctx.sendError(res,400,"The Royal Saents Developers GC must use its official WhatsApp group invite link.");return true;}
    if(body.whatsappInviteUrl&&(!wa||new URL(wa).hostname.toLowerCase()!=="chat.whatsapp.com")){ctx.sendError(res,400,"Use the official WhatsApp group invite URL.");return true;}
    const rules=String(body.rules||"").split(/\r?\n/).map(x=>ctx.cleanString(x,180)).filter(Boolean).slice(0,10);
    h.settings={gcPlatform:platform,gcName:ctx.cleanString(body.gcName,80)||"RIZORA Community",gcInviteUrl:gc,whatsappInviteUrl:wa,welcomeMessage:ctx.cleanString(body.welcomeMessage,500)||"Create, learn, collaborate and grow together.",rules,spotlightCost:Number(h.settings.spotlightCost||0),spotlightEnabled:h.settings.spotlightEnabled===true,spotlightDurationDays:7,updatedAt:now,updatedBy:user.id};
    ctx.saveDB(db);ctx.audit(db,"community_hq_settings_updated",user,{gcPlatform:platform,gcConfigured:!!gc,whatsappConfigured:!!wa});
    ctx.sendJSON(res,200,{success:true,settings:h.settings});return true;
  }
  if(action==="task_create"){
    const title=ctx.cleanString(body.title,140),description=ctx.cleanString(body.description,1800),category=ctx.cleanString(body.category,30).toLowerCase();
    const reward=Math.floor(Number(body.reward||0)),maxClaims=Math.floor(Number(body.maxClaims||100)),due=body.dueAt?Date.parse(body.dueAt):NaN;
    if(!title||description.length<20){ctx.sendError(res,400,"Add a task title and at least 20 characters of instructions.");return true;}
    if(!["creator","developer","design","qa","ambassador","moderator"].includes(category)){ctx.sendError(res,400,"Choose a task category.");return true;}
    if(!Number.isFinite(reward)||reward<5||reward>1000){ctx.sendError(res,400,"Task rewards must be between 5 and 1,000 RIZORA points.");return true;}
    if(!Number.isFinite(maxClaims)||maxClaims<1||maxClaims>500){ctx.sendError(res,400,"The claim limit must be between 1 and 500.");return true;}
    if(body.dueAt&&!Number.isFinite(due)){ctx.sendError(res,400,"Choose a valid due date.");return true;}
    const task={id:ctx.uid("community_task_"),title,description,category,reward,status:"active",maxClaims,completedCount:0,createdBy:user.id,createdAt:now,dueAt:Number.isFinite(due)?new Date(due).toISOString():""};
    h.tasks.unshift(task);h.tasks=h.tasks.slice(0,300);ctx.saveDB(db);ctx.audit(db,"community_task_created",user,{taskId:task.id,category,reward});
    ctx.sendJSON(res,201,{success:true,task:{id:task.id,title:task.title}});return true;
  }
  if(action==="event_create"){
    const title=ctx.cleanString(body.title,140),description=ctx.cleanString(body.description,1200),starts=Date.parse(body.startsAt||""),join=safeHttps(body.joinUrl,ctx.cleanString),ends=body.endsAt?Date.parse(body.endsAt):NaN;
    if(!title||description.length<20||!Number.isFinite(starts)||starts<Date.now()-60000){ctx.sendError(res,400,"Add an event title, description and future start time.");return true;}
    if(body.joinUrl&&!join){ctx.sendError(res,400,"Event links must use HTTPS.");return true;}
    if(body.endsAt&&!Number.isFinite(ends)){ctx.sendError(res,400,"Choose a valid event end time.");return true;}
    const event={id:ctx.uid("community_event_"),title,description,startsAt:new Date(starts).toISOString(),endsAt:Number.isFinite(ends)?new Date(ends).toISOString():"",joinUrl:join,status:"active",rsvps:[],createdBy:user.id,createdAt:now};
    h.events.unshift(event);h.events=h.events.slice(0,100);ctx.saveDB(db);ctx.audit(db,"community_event_created",user,{eventId:event.id});
    ctx.sendJSON(res,201,{success:true,event:{id:event.id,title:event.title}});return true;
  }
  ctx.sendError(res,400,"Unknown Community HQ action.");
  return true;
}

module.exports={handleRizoraCommunityHQ};
