"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {handleRizoraCommunityHQ}=require("../rizora-community-hq");
const server=fs.readFileSync(path.join(__dirname,"..","server.js"),"utf8");
const communityBackend=fs.readFileSync(path.join(__dirname,"..","rizora-community-hq.js"),"utf8");
const communityUi=fs.readFileSync(path.join(__dirname,"..","rizora-community-hq-ui.js"),"utf8");
const vercelIgnore=fs.readFileSync(path.join(__dirname,"..",".vercelignore"),"utf8");
const core=fs.readFileSync(path.join(__dirname,"..","rizora-v2.js"),"utf8");
const index=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
const worker=fs.readFileSync(path.join(__dirname,"..","service-worker.js"),"utf8");

let sequence=0;
const db={users:[],referrals:[],pointsLedger:[],notifications:[],supportTickets:[],communityPosts:[]};
const member={id:"user_member",username:"member",displayName:"Member",status:"active",points:10,referralCode:"MEMBER1"};
const memberTwo={id:"user_member_two",username:"membertwo",displayName:"Member Two",status:"active",points:150,referralCode:"MEMBER2"};
const operator={id:"user_favour",username:"favour",displayName:"Favour",role:"admin",restrictedAdmin:true,status:"active",points:0};
db.users.push(member,memberTwo,operator);
const activated=[];
const saved=[];
function context(user,method,body){
  let response=null,status=0;
  const ctx={
    db,
    req:{url:"/api/community/hq",method},
    res:{},
    readBody:async()=>body||{},
    getCurrentUser:()=>user,
    isProductOperator:u=>!!u&&(u.username==="favour"&&u.status==="active"&&u.role==="admin"&&u.restrictedAdmin===true||u.role==="super_admin"),
    sendError(_res,code,message){status=code;response={error:message};},
    sendJSON(_res,code,payload){status=code;response=payload;},
    cleanString(value,max){return String(value==null?"":value).trim().slice(0,max);},
    uid(prefix){sequence++;return prefix+sequence;},
    getPublicBaseURL(){return "https://rizora.com.ng";},
    saveDB(){saved.push(true);},
    audit(_db,action,_actor,details){saved.push({action,details});},
    addLedger(target,userId,type,amount,details){target.pointsLedger.push({userId,type,amount,details});},
    activateReferralIfEligible(_db,u,reason){activated.push({userId:u.id,reason});}
  };
  return {run:()=>handleRizoraCommunityHQ(ctx),get status(){return status;},get response(){return response;}};
}
async function call(user,method,body){
  const item=context(user,method,body);
  const handled=await item.run();
  assert.equal(handled,true,"Community HQ handler should own this route.");
  return {status:item.status,body:item.response};
}

(async()=>{
  let result=await call(member,"GET");
  assert.equal(result.status,200);
  assert.equal(result.body.tasks.length,4,"Initial community missions should be seeded.");
  assert.equal(result.body.isOperator,false);
  assert.equal(result.body.settings.gcPlatform,"whatsapp","The supplied Royal Saents Developers group should be the configured developer GC.");
  assert.equal(result.body.settings.gcName,"Royal Saents Developers");
  assert.equal(result.body.settings.gcInviteUrl,"https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn");
  assert.equal(result.body.settings.whatsappInviteUrl,"","The separate wider WhatsApp community must remain a distinct destination.");
  assert.equal(result.body.spotlightOffer.enabled,false,"Community redemption must start disabled.");
  assert.ok(result.body.referral.link.includes("source=community-hq"));

  const task=result.body.tasks.find(t=>t.category==="qa");
  result=await call(member,"POST",{action:"task_claim",taskId:task.id});
  assert.equal(result.status,409,"Mission claims must be paused until redemption is published.");

  result=await call(member,"POST",{action:"spotlight_request",title:"Member spotlight",message:"I create music and tutorials for new RIZORA creators.",profileUrl:"https://rizora.com.ng/creator/member"});
  assert.equal(result.status,409,"Members cannot redeem before an offer is published.");

  result=await call(member,"POST",{action:"spotlight_setup",spotlightCost:100});
  assert.equal(result.status,403,"Members cannot publish redemption pricing.");

  result=await call(member,"POST",{action:"settings_update",gcPlatform:"discord",gcInviteUrl:"https://discord.gg/example"});
  assert.equal(result.status,403,"Group management is operator-only.");

  result=await call(operator,"POST",{action:"settings_update",gcPlatform:"discord",gcName:"RIZORA Builders",gcInviteUrl:"https://discord.gg/example",whatsappInviteUrl:"https://chat.whatsapp.com/example",welcomeMessage:"Build and grow together.",rules:"Be kind\nNo spam"});
  assert.equal(result.status,200);
  assert.equal(result.body.settings.gcPlatform,"discord");
  assert.equal(result.body.settings.whatsappInviteUrl,"https://chat.whatsapp.com/example");
  assert.equal(result.body.settings.spotlightEnabled,false,"Saving group settings must not accidentally enable redemption.");

  result=await call(operator,"POST",{action:"settings_update",gcPlatform:"whatsapp",gcName:"Royal Saents Developers",gcInviteUrl:"https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn",whatsappInviteUrl:"",welcomeMessage:"Coordinate here and track work in RIZORA.",rules:"Be respectful"});
  assert.equal(result.status,200,"The supplied WhatsApp group invite must be accepted as the developer GC.");
  assert.equal(result.body.settings.gcPlatform,"whatsapp");
  assert.equal(result.body.settings.gcInviteUrl,"https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn");
  assert.equal(result.body.settings.whatsappInviteUrl,"");
  result=await call(operator,"POST",{action:"settings_update",gcPlatform:"whatsapp",gcName:"Royal Saents Developers",gcInviteUrl:"https://discord.gg/not-whatsapp"});
  assert.equal(result.status,400,"A WhatsApp developer GC must use the official WhatsApp invite host.");

  result=await call(operator,"POST",{action:"settings_update",gcPlatform:"discord",whatsappInviteUrl:"https://example.com/not-whatsapp"});
  assert.equal(result.status,400,"Non-WhatsApp URLs must not be accepted as WhatsApp invites.");

  result=await call(operator,"POST",{action:"spotlight_setup",spotlightCost:100});
  assert.equal(result.status,200);
  assert.equal(result.body.spotlightOffer.enabled,true);
  assert.equal(result.body.spotlightOffer.cost,100);
  assert.equal(result.body.spotlightOffer.durationDays,7);
  assert.equal(db.communityHQ.settings.spotlightDurationDays,7);

  result=await call(member,"GET");
  assert.equal(result.body.spotlightOffer.enabled,true);
  result=await call(member,"POST",{action:"task_claim",taskId:task.id});
  assert.equal(result.status,201);
  const claimId=result.body.claim.id;

  result=await call(member,"POST",{action:"task_submit",claimId,evidence:"Tested the mobile home page on Android Chrome. The navigation and profile card loaded correctly; screenshots and reproduction notes are attached."});
  assert.equal(result.status,200);
  assert.equal(result.body.claim.status,"pending");

  result=await call(member,"POST",{action:"task_review",claimId,decision:"approve"});
  assert.equal(result.status,403,"Members cannot approve task submissions.");

  result=await call(operator,"GET");
  assert.equal(result.status,200);
  assert.equal(result.body.isOperator,true);
  assert.equal(result.body.pendingClaims.length,1);
  assert.equal(Object.prototype.hasOwnProperty.call(result.body.pendingClaims[0].member,"email"),false,"Reviewer queue must not expose member email.");

  result=await call(operator,"POST",{action:"task_review",claimId,decision:"approve"});
  assert.equal(result.status,200);
  assert.equal(result.body.claim.status,"approved");
  assert.equal(result.body.claim.reward,35);
  assert.equal(member.points,45,"Approved contribution points should reach the member account.");
  assert.equal(db.pointsLedger.filter(x=>x.userId===member.id&&x.type==="community_task_reward").length,1);
  assert.equal(activated.length,1,"An approved contribution should run the referral activation hook.");

  result=await call(member,"POST",{action:"spotlight_request",title:"Member spotlight",message:"I create music and tutorials for new RIZORA creators.",profileUrl:"https://rizora.com.ng/creator/member"});
  assert.equal(result.status,409,"Members without enough credits must not spend into a negative balance.");

  member.points=200;
  result=await call(member,"POST",{action:"spotlight_request",title:"Member spotlight",message:"I create music and tutorials for new RIZORA creators.",profileUrl:"https://rizora.com.ng/creator/member"});
  assert.equal(result.status,201);
  const spotlightId=result.body.spotlight.id;
  assert.equal(member.points,100,"Submitting a valid redemption must deduct its published point cost.");
  result=await call(member,"POST",{action:"spotlight_request",title:"Second request",message:"I would like another feature request for the same profile.",profileUrl:"https://rizora.com.ng/creator/member"});
  assert.equal(result.status,409,"A member may only have one pending or active Spotlight at a time.");
  assert.equal(db.pointsLedger.filter(x=>x.userId===member.id&&x.type==="community_spotlight_redemption").length,1);

  result=await call(memberTwo,"POST",{action:"spotlight_request",title:"New creator feature",message:"I share practical guides and creator resources with the RIZORA community.",profileUrl:"https://www.rizora.com.ng/creator/membertwo"});
  assert.equal(result.status,201);
  const rejectedSpotlightId=result.body.spotlight.id;
  const memberTwoAfterSpend=memberTwo.points;
  assert.equal(memberTwoAfterSpend,50);

  result=await call(operator,"GET");
  assert.equal(result.body.pendingSpotlights.length,2);
  result=await call(member,"POST",{action:"spotlight_review",spotlightId,decision:"approve"});
  assert.equal(result.status,403,"Members cannot review Spotlight requests.");

  result=await call(operator,"POST",{action:"spotlight_review",spotlightId,decision:"approve"});
  assert.equal(result.status,200);
  assert.equal(result.body.spotlight.status,"active");
  assert.ok(Date.parse(result.body.spotlight.expiresAt)>Date.now());
  result=await call(member,"GET");
  assert.equal(result.body.activeSpotlights.length,1);
  assert.equal(result.body.myRedemptions.find(x=>x.id===spotlightId).status,"active");

  result=await call(operator,"POST",{action:"spotlight_review",spotlightId:rejectedSpotlightId,decision:"reject",note:"Please improve the profile introduction."});
  assert.equal(result.status,200);
  assert.equal(result.body.spotlight.refunded,100);
  assert.equal(memberTwo.points,150,"Rejected Spotlight requests must refund the deducted points.");
  assert.equal(db.pointsLedger.filter(x=>x.userId===memberTwo.id&&x.type==="community_spotlight_refund").length,1);

  result=await call(operator,"POST",{action:"spotlight_setup",spotlightCost:0});
  assert.equal(result.status,200);
  assert.equal(result.body.spotlightOffer.enabled,false);
  result=await call(memberTwo,"POST",{action:"task_claim",taskId:task.id});
  assert.equal(result.status,409,"Pausing redemption must pause new community missions.");

  result=await call(operator,"POST",{action:"task_create",title:"Build a feature test",description:"Write clear test cases for the Community HQ task lifecycle and submit a pull request with passing test output.",category:"developer",reward:80,maxClaims:10});
  assert.equal(result.status,201);
  assert.equal(db.communityHQ.tasks[0].title,"Build a feature test");

  const startsAt=new Date(Date.now()+86400000).toISOString();
  result=await call(operator,"POST",{action:"event_create",title:"RIZORA Builder Session",description:"A working session for developers, QA contributors and product designers to review open tasks and ship improvements.",startsAt,joinUrl:"https://example.com/session"});
  assert.equal(result.status,201);
  const eventId=result.body.event.id;
  result=await call(member,"POST",{action:"event_rsvp",eventId,attending:true});
  assert.equal(result.status,200);
  result=await call(member,"GET");
  assert.equal(result.body.events.find(x=>x.id===eventId).rsvped,true);

  result=await call(member,"POST",{action:"feedback_submit",subject:"Mobile discover issue",message:"Discover search results on mobile are not preserving the selected filter after returning from a creator profile."});
  assert.equal(result.status,201);
  assert.equal(db.supportTickets[0].source,"community_hq");
  result=await call(member,"POST",{action:"community_post",message:"I completed the first mobile QA pass and submitted the findings for review."});
  assert.equal(result.status,201);
  result=await call(member,"GET");
  assert.equal(result.body.posts.length,1);

  for(const marker of [
    'path!=="/api/community/hq"',
    'action==="task_claim"',
    'action==="task_submit"',
    'action==="task_review"',
    'action==="spotlight_request"',
    'action==="spotlight_setup"',
    'action==="spotlight_review"',
    'action==="settings_update"',
    'action==="event_create"',
    'action==="feedback_submit"',
    'function ensureState'
  ])assert.ok(communityBackend.includes(marker),"Community HQ handler contract missing: "+marker);
  for(const marker of [
    'status:"pending_activation"',
    'activationReadyAt',
    'activateReferralIfEligible(db,user,"verified_app_task")',
    'activateReferralIfEligible(db,creator,"approved_social_task")',
    'pendingReferralCount'
  ])assert.ok(server.includes(marker),"Referral activation contract missing: "+marker);
  assert.ok(server.includes("handleRizoraCommunityHQ")&&vercelIgnore.includes("rizora-community-hq.js"),"Community HQ server handler must be mounted and excluded from public static deployment.");
  assert.ok(core.includes('label:"Community HQ"'),"Community HQ should be reachable in desktop navigation.");
  assert.ok(core.includes("RIZORA_COMMUNITY_HQ.mount"),"Community page must mount the live HQ module.");
  assert.ok(core.includes("rizora_community_referral_code")&&core.includes("referralSource"),"Community referral attribution must survive app navigation and OTP signup.");
  assert.ok(index.includes("rizora-community-hq-ui.js"),"Index must load the Community HQ frontend.");
  assert.ok(index.includes("rizora-community-hq.css"),"Index must load Community HQ styling.");
  assert.ok(worker.includes("v99-system-white-wallpaper-live-invites")&&worker.includes("rizora-community-hq-ui.js"),"Offline shell must cache Community HQ assets.");
  assert.ok(communityUi.includes("data-form=\"spotlightRequest\"")&&communityUi.includes("data-form=\"spotlightSetup\""),"Member and operator Spotlight forms must be present.");
  assert.ok(communityUi.includes("spotlight-approve")&&communityUi.includes("spotlight-reject"),"Spotlight approval and refund controls must be wired.");
  assert.ok(communityBackend.includes("Royal Saents Developers")&&communityBackend.includes("https://chat.whatsapp.com/KXXTU2hLiPEFvhUMBHGNUn"),"The Royal Saents Developers GC must be seeded from the supplied invite.");
  assert.ok(communityUi.includes("DEVELOPER GROUP CHAT")&&communityUi.includes("RIZORA WHATSAPP COMMUNITY")&&communityUi.includes("Open Developer Hub"),"The developer GC and separate WhatsApp community must have distinct member actions.");
  assert.ok(communityUi.includes("settings.gcInviteUrl||\"\"")&&communityUi.includes("settings.whatsappInviteUrl||\"\"")&&communityUi.includes("settings.welcomeMessage||\"\""),"Operator settings must prefill existing group links, welcome copy and rules before saving.");
  console.log("RIZORA Community Growth and Credit Redemption workflow tests: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
