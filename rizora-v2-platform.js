"use strict";
const crypto = require("crypto");
const VIEW_ONCE_TTL_MS = 90 * 1000;
const { handleRizoraEnterprise } = require("./rizora-v2-enterprise");

function ensurePlatform(db) {
  db.rzV2 = db.rzV2 || {};
  db.rzV2.stories = db.rzV2.stories || [];
  db.rzV2.storyViews = db.rzV2.storyViews || [];
  db.rzV2.communities = db.rzV2.communities || [];
  db.rzV2.communityPosts = db.rzV2.communityPosts || [];
  db.rzV2.messages = db.rzV2.messages || [];
  db.rzV2.chatStreaks = db.rzV2.chatStreaks || {};
  db.rzV2.chatTyping = db.rzV2.chatTyping || {};
  db.rzV2.viewOnceTokens = db.rzV2.viewOnceTokens || {};
  db.rzV2.opportunities = db.rzV2.opportunities || [];
  db.rzV2.opportunityApplications = db.rzV2.opportunityApplications || [];
  if (!db.rzV2.seededOpportunities) {
    db.rzV2.opportunities.push(
      {id:"opp_creator_spotlight",title:"RIZORA Creator Spotlight",description:"Submit your strongest recent RIZORA post for a platform spotlight.",type:"platform",status:"open",createdAt:new Date().toISOString()},
      {id:"opp_profile_sprint",title:"Creator Profile Sprint",description:"Polish your PFP, bio, category and links for a stronger creator identity.",type:"growth",status:"open",createdAt:new Date().toISOString()},
      {id:"opp_community_host",title:"Community Host",description:"Propose a useful creator community and help keep it active.",type:"community",status:"open",createdAt:new Date().toISOString()}
    );
    db.rzV2.seededOpportunities = true;
  }
}
function explicitPlatformText(value) {
  var text=String(value||"").normalize("NFKC").toLowerCase();
  var patterns=[/\bporn(?:ography)?\b/i,/\bxxx\b/i,/\bnudes?\b/i,/\bsex\s*tape\b/i,/\bsex(?:ual)?\s*(?:work|service|services)\b/i,/\berotic\b/i,/\bnsfw\b/i,/\bonlyfans\b/i,/\bpornhub\b/i,/\bxvideos?\b/i,/\bxnxx\b/i,/\bblowjob\b/i,/\bescort\b/i];
  return patterns.some(function(pattern){return pattern.test(text);});
}
function activePlatformUser(user){return !!user&&user.status==="active"&&user.postingRestricted!==true;}
function currentProfile(db,user){
  var p=db.creatorProfiles[user.id]||{};
  return {id:user.id,username:user.username,displayName:user.displayName||user.username,publicUsername:user.publicUsername||user.username,avatarUrl:p.avatarUrl||user.avatarUrl||"",bio:p.bio||user.bio||"",verified:user.verified===true||user.verificationStatus==="verified"};
}
function notifyPlatform(db,userId,title,message,type,metadata){
  db.notifications=db.notifications||[];
  db.notifications.push(Object.assign({},metadata||{}, {
    id:"notif_"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
    userId:userId,title:title,message:message,type:type||"platform",read:false,createdAt:new Date().toISOString()
  }));
}
function chatStreakKey(a,b){return [String(a),String(b)].sort().join(":");}
function utcDayDistance(from,to){
  var a=Date.parse(String(from)+"T00:00:00Z"),b=Date.parse(String(to)+"T00:00:00Z");
  return Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)/86400000):Infinity;
}
function recordChatStreak(db,a,b){
  var today=new Date().toISOString().slice(0,10),key=chatStreakKey(a,b),state=db.rzV2.chatStreaks[key]||{count:0};
  if(state.activeDate!==today){state.activeDate=today;state.activeSenders=[];}
  state.activeSenders=Array.isArray(state.activeSenders)?state.activeSenders:[];
  if(!state.activeSenders.includes(a))state.activeSenders.push(a);
  if(state.activeSenders.includes(a)&&state.activeSenders.includes(b)&&state.lastCompletedDate!==today){
    state.count=utcDayDistance(state.lastCompletedDate,today)===1?Number(state.count||0)+1:1;
    state.lastCompletedDate=today;
  }
  db.rzV2.chatStreaks[key]=state;
  return chatStreakSnapshot(state,today);
}
function chatStreakSnapshot(state,today){
  var last=state&&state.lastCompletedDate||"",distance=last?utcDayDistance(last,today):Infinity;
  return {count:distance>=0&&distance<=1?Number(state.count||0):0,activeToday:last===today};
}
function cleanStories(db){
  var now=Date.now();
  db.rzV2.stories=db.rzV2.stories.filter(function(s){return new Date(s.expiresAt).getTime()>now;});
}
async function readBodyPlatform(req){
  var raw="";
  for await(var chunk of req){raw+=chunk.toString();if(raw.length>1100000)throw new Error("Request body too large.");}
  return raw?JSON.parse(raw):{};
}
async function handleRizoraPlatform(ctx){
  var db=ctx.db,res=ctx.res,req=ctx.req,user=ctx.getCurrentUser(db,req),path=new URL(req.url,"http://rizora.local").pathname,method=String(req.method||"GET").toUpperCase();
  ensurePlatform(db);cleanStories(db);

  // Broadcast channels are owned by the global channel service. Let that handler receive these paths
  // instead of the legacy platform channel implementation below.
  if(path==="/api/v2/channels" || path.indexOf("/api/v2/channels/")===0) return false;

  if(path==="/api/v2/stories"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var groups={};
    db.rzV2.stories.slice().sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt);}).forEach(function(s){groups[s.userId]=groups[s.userId]||[];groups[s.userId].push(s);});
    var list=Object.keys(groups).map(function(id){var owner=db.users.find(function(u){return u.id===id;});return owner?{user:currentProfile(db,owner),stories:groups[id]}:null;}).filter(Boolean);
    ctx.sendJSON(res,200,{success:true,stories:list});return true;
  }

  if(path==="/api/v2/stories"&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    if(!activePlatformUser(user)){ctx.sendError(res,403,"Your account cannot publish right now.");return true;}
    var sb=await readBodyPlatform(req),st=String(sb.text||"").trim().slice(0,1200),sm=String(sb.mediaUrl||"").trim().slice(0,1200);
    if(!st&&!sm){ctx.sendError(res,400,"Add text or media.");return true;}
    if(explicitPlatformText(st)||explicitPlatformText(sm)){ctx.sendError(res,422,"Adult or sexually explicit content is not allowed on RIZORA.");return true;}
    var story={id:"story_"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),userId:user.id,text:st,mediaUrl:sm,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};
    db.rzV2.stories.push(story);db.rzV2.stories=db.rzV2.stories.slice(-1000);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,story:story});return true;
  }

  var storyView=path.match(/^\/api\/v2\/stories\/([^/]+)\/view$/);
  if(storyView&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var targetStory=db.rzV2.stories.find(function(s){return s.id===storyView[1];});
    if(!targetStory){ctx.sendError(res,404,"Story not found.");return true;}
    ctx.sendJSON(res,200,{success:true,viewed:true});return true;
  }

  if(path==="/api/v2/communities"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    ctx.sendJSON(res,200,{success:true,communities:db.rzV2.communities.slice().reverse().map(function(c){return Object.assign({},c,{memberCount:c.members.length,joined:c.members.indexOf(user.id)>=0});}).slice(0,100)});return true;
  }

  if(path==="/api/v2/communities"&&method==="POST"){
    if(!user||!activePlatformUser(user)){ctx.sendError(res,403,"Your account cannot create a community right now.");return true;}
    var cb=await readBodyPlatform(req),cn=String(cb.name||"").trim().slice(0,80),cd=String(cb.description||"").trim().slice(0,500);
    if(!cn){ctx.sendError(res,400,"Community name is required.");return true;}
    if(explicitPlatformText(cn)||explicitPlatformText(cd)){ctx.sendError(res,422,"That community content is not allowed.");return true;}
    var community={id:"community_"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),name:cn,description:cd,ownerId:user.id,members:[user.id],createdAt:new Date().toISOString()};
    db.rzV2.communities.push(community);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,community:community});return true;
  }

  var join=path.match(/^\/api\/v2\/communities\/([^/]+)\/join$/);
  if(join&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var jc=db.rzV2.communities.find(function(c){return c.id===join[1];});if(!jc){ctx.sendError(res,404,"Community not found.");return true;}
    var ix=jc.members.indexOf(user.id);if(ix>=0)jc.members.splice(ix,1);else jc.members.push(user.id);
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,joined:jc.members.indexOf(user.id)>=0,memberCount:jc.members.length});return true;
  }

  var communityPost=path.match(/^\/api\/v2\/communities\/([^/]+)\/posts$/);
  if(communityPost&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var c1=db.rzV2.communities.find(function(c){return c.id===communityPost[1];});if(!c1){ctx.sendError(res,404,"Community not found.");return true;}
    ctx.sendJSON(res,200,{success:true,community:c1,posts:db.rzV2.communityPosts.filter(function(p){return p.communityId===c1.id;}).slice(-100).reverse()});return true;
  }
  if(communityPost&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var c2=db.rzV2.communities.find(function(c){return c.id===communityPost[1];});if(!c2){ctx.sendError(res,404,"Community not found.");return true;}
    if(c2.members.indexOf(user.id)<0){ctx.sendError(res,403,"Join this community first.");return true;}
    var cp=await readBodyPlatform(req),ct=String(cp.text||"").trim().slice(0,1200);if(!ct){ctx.sendError(res,400,"Post text is required.");return true;}
    if(explicitPlatformText(ct)){ctx.sendError(res,422,"Adult or sexually explicit content is not allowed.");return true;}
    var communityPostObj={id:"cpost_"+Date.now().toString(36),communityId:c2.id,userId:user.id,text:ct,createdAt:new Date().toISOString()};
    db.rzV2.communityPosts.push(communityPostObj);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,post:communityPostObj});return true;
  }

  if(path==="/api/v2/messages"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var now=new Date().toISOString(),deliveryChanged=false;
    db.rzV2.messages.forEach(function(message){
      if(message.toUserId===user.id&&!message.deliveredAt){message.deliveredAt=now;deliveryChanged=true;}
    });
    if(deliveryChanged)ctx.saveDB(db);
    var map={};
    db.rzV2.messages.filter(function(m){return m.fromUserId===user.id||m.toUserId===user.id;}).forEach(function(m){
      var other=m.fromUserId===user.id?m.toUserId:m.fromUserId;
      if(!map[other]||new Date(m.createdAt)>new Date(map[other].lastAt))map[other]={otherUserId:other,lastText:m.messageType==="voice"?"Voice message":m.messageType==="image"?"Image":m.messageType==="video"?"Video":m.messageType==="file"?"Attachment":m.text,lastAt:m.createdAt,unread:0};
      if(m.toUserId===user.id&&!m.read)map[other].unread++;
    });
    var conversations=Object.keys(map).map(function(id){var target=db.users.find(function(u){return u.id===id;});return target?Object.assign(map[id],{user:currentProfile(db,target)}):null;}).filter(Boolean).sort(function(a,b){return new Date(b.lastAt)-new Date(a.lastAt);});
    ctx.sendJSON(res,200,{success:true,conversations:conversations});return true;
  }

  if(path==="/api/v2/presence/heartbeat"&&method==="POST"){
    if(!user||!activePlatformUser(user)){ctx.sendError(res,401,"Authentication required.");return true;}
    user.lastActiveAt=new Date().toISOString();
    user.isOnline=true;
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,lastActiveAt:user.lastActiveAt});
    return true;
  }

  var presenceRoute=path.match(/^\/api\/v2\/presence\/([^/]+)$/);
  if(presenceRoute&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var presenceTarget=db.users.find(function(candidate){
      return candidate.id===presenceRoute[1]||String(candidate.username||"").toLowerCase()===presenceRoute[1].toLowerCase()||String(candidate.publicUsername||"").toLowerCase()===presenceRoute[1].toLowerCase();
    });
    if(!presenceTarget){ctx.sendError(res,404,"Creator not found.");return true;}
    var typingState=db.rzV2.chatTyping[presenceTarget.id]||null;
    var typingAge=typingState?Date.now()-Date.parse(typingState.updatedAt||""):Infinity;
    var otherUserIsTyping=!!(typingState&&typingState.active===true&&typingState.conversationId===user.id&&typingAge>=0&&typingAge<5000);
    var receipts=db.rzV2.messages.filter(function(message){return message.fromUserId===user.id&&message.toUserId===presenceTarget.id;}).slice(-200).map(function(message){return {id:message.id,delivered:!!(message.deliveredAt||message.read===true),read:message.read===true};});
    ctx.sendJSON(res,200,{success:true,lastActiveAt:presenceTarget.lastActiveAt||null,otherUserIsTyping:otherUserIsTyping,messages:receipts});
    return true;
  }

  var typingRoute=path.match(/^\/api\/v2\/messages\/([^/]+)\/typing$/);
  if(typingRoute&&method==="POST"){
    if(!user||!activePlatformUser(user)){ctx.sendError(res,403,"Authentication required.");return true;}
    var typingTarget=db.users.find(function(candidate){return candidate.id===typingRoute[1]||String(candidate.username||"").toLowerCase()===typingRoute[1].toLowerCase()||String(candidate.publicUsername||"").toLowerCase()===typingRoute[1].toLowerCase();});
    if(!typingTarget||typingTarget.id===user.id){ctx.sendError(res,404,"Creator not found.");return true;}
    var typingBody;
    try{typingBody=await readBodyPlatform(req);}catch(error){ctx.sendError(res,400,error.message);return true;}
    db.rzV2.chatTyping[user.id]={conversationId:typingTarget.id,active:typingBody.active===true,updatedAt:new Date().toISOString()};
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,active:typingBody.active===true});
    return true;
  }

  var viewOnceRoute=path.match(/^\/api\/v2\/messages\/([^/]+)\/([^/]+)\/(open|close)$/);
  if(viewOnceRoute&&method==="POST"){
    if(!user||!activePlatformUser(user)){ctx.sendError(res,403,"Your account cannot open view-once media right now.");return true;}
    var viewTarget,viewMessageId;
    try{viewTarget=decodeURIComponent(viewOnceRoute[1]);viewMessageId=decodeURIComponent(viewOnceRoute[2]);}
    catch(_){ctx.sendError(res,400,"Invalid view-once request.");return true;}
    var viewPeer=db.users.find(function(candidate){
      return candidate.id===viewTarget||
        String(candidate.username||"").toLowerCase()===viewTarget.toLowerCase()||
        String(candidate.publicUsername||"").toLowerCase()===viewTarget.toLowerCase();
    });
    if(!viewPeer){ctx.sendError(res,404,"Conversation not found.");return true;}
    var viewMessage=db.rzV2.messages.find(function(message){
      return message.id===viewMessageId&&message.fromUserId===viewPeer.id&&message.toUserId===user.id&&message.isViewOnce===true;
    });
    if(!viewMessage||!viewMessage.mediaId){ctx.sendError(res,404,"View-once snap not found.");return true;}
    if(viewOnceRoute[3]==="open"){
      if(viewMessage.viewOnceOpenedAt||viewMessage.viewOnceClosedAt){ctx.sendError(res,410,"This snap has already been opened.");return true;}
      var viewMedia=(db.rzV2.media||[]).find(function(media){return media.id===viewMessage.mediaId&&media.ownerId===viewPeer.id;});
      if(!viewMedia||viewMedia.provider!=="supabase"||!viewMedia.objectPath){ctx.sendError(res,410,"This snap is no longer available in private storage.");return true;}
      if(viewMessage.messageType!=="image"&&viewMessage.messageType!=="video"){ctx.sendError(res,415,"Only photo and video snaps can be viewed once.");return true;}
      var now=Date.now(),openedAt=new Date(now).toISOString(),expiresAt=new Date(now+VIEW_ONCE_TTL_MS).toISOString();
      Object.keys(db.rzV2.viewOnceTokens).forEach(function(key){
        var state=db.rzV2.viewOnceTokens[key],expiry=state&&Date.parse(state.expiresAt||"");
        if(!state||!Number.isFinite(expiry)||expiry<=now||state.closedAt)delete db.rzV2.viewOnceTokens[key];
      });
      var accessToken=crypto.randomBytes(32).toString("hex");
      viewMessage.viewOnceOpenedAt=openedAt;
      viewMessage.viewOnceTokenKey=accessToken;
      db.rzV2.viewOnceTokens[accessToken]={messageId:viewMessage.id,mediaId:viewMedia.id,viewerId:user.id,openedAt:openedAt,expiresAt:expiresAt,closedAt:null};
      ctx.saveDB(db);
      ctx.sendJSON(res,201,{success:true,url:viewMedia.url+"?viewOnceToken="+encodeURIComponent(accessToken),mimeType:viewMedia.mimeType,messageType:viewMessage.messageType,expiresAt:expiresAt});
      return true;
    }
    var tokenKey=viewMessage.viewOnceTokenKey||"",tokenState=tokenKey?db.rzV2.viewOnceTokens[tokenKey]:null;
    if(!tokenState||tokenState.viewerId!==user.id||tokenState.messageId!==viewMessage.id){ctx.sendError(res,410,"This snap viewing session has expired.");return true;}
    if(!tokenState.closedAt){
      tokenState.closedAt=new Date().toISOString();
      viewMessage.viewOnceClosedAt=tokenState.closedAt;
      ctx.saveDB(db);
    }
    ctx.sendJSON(res,200,{success:true,closed:true});
    return true;
  }

  var thread=path.match(/^\/api\/v2\/messages\/([^/]+)$/);
  if(thread&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var otherUser=db.users.find(function(u){
      return u.id===thread[1] ||
        String(u.username||"").toLowerCase()===thread[1].toLowerCase() ||
        String(u.publicUsername||"").toLowerCase()===thread[1].toLowerCase();
    });
    if(!otherUser){ctx.sendError(res,404,"Creator not found.");return true;}
    var readAt=new Date().toISOString(),readChanged=false;
    db.rzV2.messages.forEach(function(m){
      if(m.fromUserId===otherUser.id&&m.toUserId===user.id){
        if(!m.deliveredAt){m.deliveredAt=readAt;readChanged=true;}
        if(m.read!==true){m.read=true;m.readAt=readAt;readChanged=true;}
      }
    });
    if(readChanged)ctx.saveDB(db);
    var conversationKey=chatStreakKey(user.id,otherUser.id),streak=chatStreakSnapshot(db.rzV2.chatStreaks[conversationKey]||{},new Date().toISOString().slice(0,10));
    var threadMessages=db.rzV2.messages.filter(function(m){return (m.fromUserId===user.id&&m.toUserId===otherUser.id)||(m.fromUserId===otherUser.id&&m.toUserId===user.id);}).slice(-200).map(function(message){
      var safe=Object.assign({},message);
      if(message.isViewOnce===true){
        safe.mediaUrl="";
        safe.mediaId="";
        delete safe.viewOnceTokenKey;
        safe.viewOnceAvailable=message.toUserId===user.id&&!message.viewOnceOpenedAt&&!message.viewOnceClosedAt;
        safe.viewOnceSent=message.fromUserId===user.id;
        safe.viewOnceOpened=!!message.viewOnceOpenedAt;
        safe.viewOnceClosed=!!message.viewOnceClosedAt;
      }
      return safe;
    });
    ctx.sendJSON(res,200,{success:true,user:currentProfile(db,otherUser),messages:threadMessages,streak:streak});return true;
  }
  if(thread&&method==="POST"){
    if(!user||!activePlatformUser(user)){ctx.sendError(res,403,"Your account cannot send messages right now.");return true;}
    var recipient=db.users.find(function(u){
      return u.id===thread[1] ||
        String(u.username||"").toLowerCase()===thread[1].toLowerCase() ||
        String(u.publicUsername||"").toLowerCase()===thread[1].toLowerCase();
    });
    if(!recipient){ctx.sendError(res,404,"Creator not found.");return true;}
    var mb=await readBodyPlatform(req),mt=String(mb.text||"").trim().slice(0,2000),mediaId=String(mb.mediaId||"").trim().slice(0,160),attachedMedia=null;
    if(mediaId){attachedMedia=(db.rzV2.media||[]).find(function(m){return m.id===mediaId&&m.ownerId===user.id;})||null;if(!attachedMedia){ctx.sendError(res,404,"Message media not found.");return true;}}
    if(!mt&&!attachedMedia){ctx.sendError(res,400,"Message required.");return true;}
    if(mt&&explicitPlatformText(mt)){ctx.sendError(res,422,"Adult or sexually explicit content is not allowed.");return true;}
    var replyTo=String(mb.replyTo||"").trim().slice(0,120),replyMessage=null;
    if(replyTo){
      replyMessage=db.rzV2.messages.find(function(existing){
        return existing.id===replyTo&&(
          (existing.fromUserId===user.id&&existing.toUserId===recipient.id)||
          (existing.fromUserId===recipient.id&&existing.toUserId===user.id)
        );
      })||null;
      if(!replyMessage){ctx.sendError(res,404,"Reply target not found in this conversation.");return true;}
    }
    var messageType=attachedMedia?(String(attachedMedia.mimeType||"").indexOf("audio/")===0?"voice":String(attachedMedia.mimeType||"").indexOf("image/")===0?"image":String(attachedMedia.mimeType||"").indexOf("video/")===0?"video":"file"):"text";
    var isViewOnce=mb.isViewOnce===true;
    if(isViewOnce){
      if(!attachedMedia||(messageType!=="image"&&messageType!=="video")){ctx.sendError(res,400,"View-once messages require an attached photo or video.");return true;}
      if(attachedMedia.provider!=="supabase"||!attachedMedia.objectPath){ctx.sendError(res,422,"View-once media must be uploaded to private storage. Re-upload it and try again.");return true;}
      if(db.rzV2.messages.some(function(existing){return String(existing.mediaId||"")===attachedMedia.id||String(existing.mediaUrl||"")===String(attachedMedia.url||"");})){ctx.sendError(res,409,"This media has already been shared. Upload a fresh copy for a view-once snap.");return true;}
    }
    db.rzV2.messages.push({id:"msg_"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),fromUserId:user.id,toUserId:recipient.id,text:mt,mediaUrl:attachedMedia?attachedMedia.url:"",mediaId:attachedMedia?attachedMedia.id:"",mimeType:attachedMedia?attachedMedia.mimeType:"",messageType:messageType,replyTo:replyMessage?replyMessage.id:null,isViewOnce:isViewOnce,viewOnceOpenedAt:null,viewOnceClosedAt:null,viewOnceTokenKey:null,read:false,createdAt:new Date().toISOString()});
    var streak=recordChatStreak(db,user.id,recipient.id);
    var senderProfile=currentProfile(db,user);
    var preview=isViewOnce?(messageType==="video"?"Sent you a video Snap":"Sent you a photo Snap"):messageType==="voice"?"Sent you a voice message":messageType==="image"?"Sent you a photo":messageType==="video"?"Sent you a video":messageType==="file"?"Sent you an attachment":mt.slice(0,120);
    notifyPlatform(db,recipient.id,"New message",preview,"message",{senderId:user.id,senderUsername:user.publicUsername||user.username,senderDisplayName:senderProfile.displayName,senderAvatarUrl:senderProfile.avatarUrl,isViewOnce:isViewOnce===true,isVideoSnap:isViewOnce===true&&messageType==="video"});
    ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,streak:streak});return true;
  }

  if(path==="/api/v2/opportunities"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var applied={};db.rzV2.opportunityApplications.filter(function(a){return a.userId===user.id;}).forEach(function(a){applied[a.opportunityId]=true;});
    ctx.sendJSON(res,200,{success:true,opportunities:db.rzV2.opportunities.filter(function(o){return o.status==="open";}).map(function(o){return Object.assign({},o,{applied:!!applied[o.id]});})});return true;
  }

  var apply=path.match(/^\/api\/v2\/opportunities\/([^/]+)\/apply$/);
  if(apply&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var opp=db.rzV2.opportunities.find(function(o){return o.id===apply[1]&&o.status==="open";});if(!opp){ctx.sendError(res,404,"Opportunity not found.");return true;}
    if(db.rzV2.opportunityApplications.some(function(a){return a.opportunityId===opp.id&&a.userId===user.id;})){ctx.sendError(res,409,"You already applied.");return true;}
    var ab={};try{ab=await readBodyPlatform(req);}catch(e){}
    var note=String(ab.note||"").trim().slice(0,1200);if(explicitPlatformText(note)){ctx.sendError(res,422,"That application content is not allowed.");return true;}
    db.rzV2.opportunityApplications.push({id:"app_"+Date.now().toString(36),opportunityId:opp.id,userId:user.id,note:note,status:"submitted",createdAt:new Date().toISOString()});ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,status:"submitted"});return true;
  }

  if(path==="/api/v2/analytics/overview"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var own=db.rzV2.posts.filter(function(p){return p.userId===user.id&&p.deleted!==true&&p.visibility!=="private";}),likes=0,comments=0,saves=0,reposts=0;
    own.forEach(function(p){likes+=db.rzV2.likes.filter(function(x){return x.postId===p.id;}).length;comments+=db.rzV2.comments.filter(function(x){return x.postId===p.id;}).length;saves+=db.rzV2.saves.filter(function(x){return x.postId===p.id;}).length;reposts+=db.rzV2.reposts.filter(function(x){return x.postId===p.id;}).length;});
    var warning=db.rzV2.policy.warnings[user.id]||{count:0};
    ctx.sendJSON(res,200,{success:true,posts:own.length,followers:db.rzV2.follows.filter(function(f){return f.followingId===user.id;}).length,following:db.rzV2.follows.filter(function(f){return f.followerId===user.id;}).length,likes:likes,comments:comments,saves:saves,reposts:reposts,stories:db.rzV2.stories.filter(function(s){return s.userId===user.id;}).length,points:Number(user.points||0),warningCount:Number(warning.count||0)});return true;
  }
  if (await handleRizoraEnterprise(ctx)) return true;

  return false;
}
module.exports={handleRizoraPlatform};


