"use strict";

const { getLiveKitConfig, isLiveKitConfigured, liveKitRoomName, createLiveKitRoom, createParticipantToken, deleteLiveKitRoom } = require("./rizora-livekit");

function ensureLive(db){
  db.liveSessions = db.liveSessions || [];
  db.creatorCoins = db.creatorCoins || [];
  db.walletTransactions = db.walletTransactions || [];
  db.gifts = db.gifts || [];
  db.liveViewers = db.liveViewers || [];
  db.liveReports = db.liveReports || [];
  db.liveBlocks = db.liveBlocks || [];
  db.liveInvites = db.liveInvites || [];
}

function cleanupLiveSessions(db){

  const now = Date.now();

  db.liveSessions.forEach(
    live=>{

      if(
        live.active &&
        now - new Date(live.startedAt).getTime() > 6 * 60 * 60 * 1000
      ){
        live.active=false;
        live.endedAt=new Date().toISOString();
        live.autoClosed=true;
      }

    }
  );

}


function uid(prefix){
  return prefix + "_" + Date.now() + "_" + Math.random().toString(36).slice(2,8);
}

function safeString(v,max){
  return String(v || "").trim().slice(0,max || 200);
}

async function readLiveBody(req) {
  let raw = "";
  try {
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        const error = new Error("Request body too large.");
        error.status = 413;
        throw error;
      }
    }
  } catch (error) {
    if (error && error.status) throw error;
    throw new Error("Unable to read the live request body.");
  }
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch (_) { throw new Error("Invalid live request JSON."); }
}

function coinAccount(db,userId){
  let account=db.creatorCoins.find(x=>x.userId===userId);

  if(!account){
    account={
      userId,
      coins:0,
      updatedAt:new Date().toISOString()
    };

    db.creatorCoins.push(account);
  }

  return account;
}

function addCoins(db,userId,amount,type){

  const value = Number(amount);

  if(
    !userId ||
    !Number.isFinite(value) ||
    value <= 0
  ){
    return null;
  }

  const account=coinAccount(db,userId);

  account.coins = Math.max(
    0,
    Number(account.coins || 0) + value
  );

  account.updatedAt=new Date().toISOString();

  const transaction = {
    id:uid("wallet"),
    userId,
    amount:value,
    type,
    createdAt:new Date().toISOString()
  };

  db.walletTransactions.push(transaction);

  return account;
}

function removeCoins(db,userId,amount,type){

  const value = Number(amount);

  if(
    !userId ||
    !Number.isFinite(value) ||
    value <= 0
  ){
    return null;
  }

  const account=coinAccount(db,userId);

  if(
    Number(account.coins || 0) < value
  ){
    return null;
  }

  account.coins -= value;
  account.updatedAt=new Date().toISOString();

  const transaction = {
    id:uid("wallet"),
    userId,
    amount:-value,
    type,
    createdAt:new Date().toISOString()
  };

  db.walletTransactions.push(transaction);

  return account;
}


async function handleRizoraLive(ctx){

  const {
    req,
    res,
    db,
    saveDB,
    getCurrentUser,
    sendJSON,
    sendError,
    hasPremium
  }=ctx;


  ensureLive(db);

  cleanupLiveSessions(db);

  const url=new URL(req.url,"http://localhost");
  const path=url.pathname;
  const method=req.method;

  const user=getCurrentUser(db,req);


  if(path==="/api/v2/live/analytics" && method==="GET"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    const sessions =
      db.liveSessions.filter(
        x=>x.userId===user.id
      );

    const totalGiftRevenue =
      sessions.reduce(
        (sum,x)=>
          sum + Number(x.giftRevenue || 0),
        0
      );

    const peakViewers =
      sessions.reduce(
        (max,x)=>
          Math.max(
            max,
            Number(x.peakViewers || 0)
          ),
        0
      );

    const totalViewerJoins =
      sessions.reduce(
        (sum,x)=>
          sum + Number(x.totalViewerJoins || 0),
        0
      );

    return sendJSON(res,200,{
      success:true,
      sessions:sessions.length,
      peakViewers,
      totalViewerJoins,
      totalGiftRevenue
    });

  }

  if(path==="/api/v2/live/report" && method==="POST"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    let body="";

    for await(const chunk of req){
      body+=chunk;
    }

    const data=JSON.parse(body || "{}");

    const liveId=safeString(
      data.liveId,
      100
    );

    const reason=safeString(
      data.reason || "community violation",
      200
    );

    const live =
      db.liveSessions.find(
        x=>x.id===liveId
      );

    if(!live){
      return sendError(
        res,
        404,
        "Live session not found."
      );
    }

    db.liveReports.push({
      id:uid("report"),
      liveId,
      reporterId:user.id,
      reason,
      createdAt:new Date().toISOString()
    });

    live.reports =
      Number(live.reports || 0) + 1;

    saveDB(db);

    return sendJSON(res,200,{
      success:true
    });

  }

  if(path==="/api/v2/live/invitations" && method==="GET"){
    if(!user)return sendError(res,401,"Authentication required.");
    const invitations=db.liveInvites.filter(invite=>invite.invitedUserId===user.id&&invite.status==="pending").map(invite=>{
      const host=(db.users||[]).find(candidate=>candidate.id===invite.hostUserId);
      const live=db.liveSessions.find(item=>item.id===invite.liveId&&item.active);
      return live?{id:invite.id,liveId:live.id,title:live.title||"RIZORA Live Space",hostUsername:host&&host.username||invite.hostUsername||"creator",hostDisplayName:host&&host.displayName||invite.hostUsername||"creator",createdAt:invite.createdAt}:null;
    }).filter(Boolean).slice(0,30);
    return sendJSON(res,200,{success:true,invitations});
  }

  if(path==="/api/v2/live/invite" && method==="POST"){
    if(!user)return sendError(res,401,"Authentication required.");
    let data={};try{data=await readLiveBody(req);}catch(error){return sendError(res,error.status||400,error.message||"Invalid invitation.");}
    const liveId=safeString(data.liveId,100),handle=safeString(data.username,40).replace(/^@/,"").toLowerCase();
    const live=db.liveSessions.find(item=>item.id===liveId&&item.userId===user.id&&item.active);
    if(!live)return sendError(res,403,"Only the host can invite creators to this Live Space.");
    if(!/^[a-z0-9_.-]{3,30}$/i.test(handle))return sendError(res,400,"Enter a valid creator username.");
    const target=(db.users||[]).find(candidate=>candidate.status==="active"&&(String(candidate.username||"").toLowerCase()===handle||String(candidate.publicUsername||"").toLowerCase()===handle));
    if(!target)return sendError(res,404,"That RIZORA creator could not be found.");
    if(target.id===user.id)return sendError(res,400,"You cannot invite yourself.");
    const existing=db.liveInvites.find(invite=>invite.liveId===live.id&&invite.invitedUserId===target.id&&invite.status==="pending");
    if(existing)return sendError(res,409,"That creator already has a pending invitation.");
    const invite={id:uid("live_invite"),liveId:live.id,hostUserId:user.id,hostUsername:user.username,invitedUserId:target.id,status:"pending",createdAt:new Date().toISOString()};
    db.liveInvites.push(invite);
    db.notifications=db.notifications||[];
    db.notifications.unshift({id:uid("notif"),userId:target.id,title:"Live Space invitation",message:(user.displayName||user.username||"A creator")+" invited you to join "+(live.title||"their Live Space")+". Open Live to respond.",type:"live_invitation",read:false,createdAt:new Date().toISOString(),data:{liveInviteId:invite.id,liveId:live.id}});
    saveDB(db);
    return sendJSON(res,201,{success:true,invitation:{id:invite.id,liveId:live.id,username:target.username,status:invite.status}});
  }

  if(path==="/api/v2/live/invitation/respond" && method==="POST"){
    if(!user)return sendError(res,401,"Authentication required.");
    let data={};try{data=await readLiveBody(req);}catch(error){return sendError(res,error.status||400,error.message||"Invalid invitation response.");}
    const inviteId=safeString(data.inviteId,100),action=safeString(data.action,20).toLowerCase();
    if(action!=="accept"&&action!=="decline")return sendError(res,400,"Choose accept or decline.");
    const invite=db.liveInvites.find(item=>item.id===inviteId&&item.invitedUserId===user.id&&item.status==="pending");
    if(!invite)return sendError(res,404,"This invitation is no longer available.");
    const live=db.liveSessions.find(item=>item.id===invite.liveId&&item.active);
    if(!live){invite.status="expired";invite.respondedAt=new Date().toISOString();saveDB(db);return sendError(res,410,"This Live Space has ended.");}
    invite.status=action==="accept"?"accepted":"declined";
    invite.respondedAt=new Date().toISOString();
    if(action==="accept"){
      const existing=db.liveViewers.find(item=>item.liveId===live.id&&item.userId===user.id&&item.active);
      if(!existing)db.liveViewers.push({id:uid("viewer"),liveId:live.id,userId:user.id,joinedAt:new Date().toISOString(),active:true,role:"guest",invited:true});
      live.guests=Array.isArray(live.guests)?live.guests:[];
      if(!live.guests.some(guest=>guest.userId===user.id))live.guests.push({userId:user.id,username:user.username,joinedAt:new Date().toISOString()});
      live.totalViewerJoins=Number(live.totalViewerJoins||0)+(existing?0:1);
      live.viewers=db.liveViewers.filter(item=>item.liveId===live.id&&item.active).length;
      live.peakViewers=Math.max(Number(live.peakViewers||0),live.viewers);
    }
    db.notifications=db.notifications||[];
    db.notifications.unshift({id:uid("notif"),userId:invite.hostUserId,title:action==="accept"?"Live Space invitation accepted":"Live Space invitation declined",message:(user.displayName||user.username||"A creator")+(action==="accept"?" joined your Live Space.":" declined your invitation."),type:"live_invitation",read:false,createdAt:new Date().toISOString(),data:{liveId:live.id,inviteId:invite.id}});
    saveDB(db);
    return sendJSON(res,200,{success:true,status:invite.status,liveId:live.id});
  }

  if(path==="/api/v2/live/token" && method==="POST"){
    if(!user)return sendError(res,401,"Authentication required.");
    let data={};
    try{data=await readLiveBody(req);}catch(error){return sendError(res,error.status||400,error.message||"Invalid Live Space request.");}
    const liveId=safeString(data.liveId,100);
    const live=db.liveSessions.find(item=>item.id===liveId&&item.active);
    if(!live)return sendError(res,404,"This Live Space is no longer active.");
    const isHost=live.userId===user.id;
    const invite=db.liveInvites.find(item=>item.liveId===live.id&&item.invitedUserId===user.id&&item.status==="accepted");
    let membership=db.liveViewers.find(item=>item.liveId===live.id&&item.userId===user.id&&item.active);
    if(!isHost&&!invite&&!membership)return sendError(res,403,"Join this Live Space or accept its invitation before connecting.");
    if(invite&&!isHost){
      const prior=db.liveViewers.find(item=>item.liveId===live.id&&item.userId===user.id);
      const wasActive=!!(prior&&prior.active);
      if(prior){prior.active=true;prior.role="guest";prior.joinedAt=prior.joinedAt||new Date().toISOString();membership=prior;}
      else{membership={id:uid("viewer"),liveId:live.id,userId:user.id,joinedAt:new Date().toISOString(),active:true,role:"guest",invited:true};db.liveViewers.push(membership);}
      live.totalViewerJoins=Number(live.totalViewerJoins||0)+(wasActive?0:1);
      live.viewers=db.liveViewers.filter(item=>item.liveId===live.id&&item.active).length;
      live.peakViewers=Math.max(Number(live.peakViewers||0),live.viewers);
      saveDB(db);
    }
    const blocked=db.liveBlocks.some(item=>item.liveId===live.id&&item.viewerId===user.id);
    if(blocked)return sendError(res,403,"You cannot join this Live Space.");
    const role=isHost?"host":(invite||(membership&&membership.role==="guest"))?"guest":"viewer";
    let config;
    try{config=getLiveKitConfig();}catch(error){return sendJSON(res,error.status||503,{success:false,error:error.message,code:error.code||"LIVEKIT_NOT_CONFIGURED"});}
    try{
      const room=liveKitRoomName(live.id);
      const participant=createParticipantToken(config,{room,userId:user.id,displayName:user.displayName||user.username||"RIZORA creator",role});
      return sendJSON(res,200,{success:true,liveId:live.id,title:live.title||"RIZORA Live Space",serverUrl:config.wsUrl,roomName:room,identity:participant.identity,role:participant.role,token:participant.token,expiresAt:participant.expiresAt});
    }catch(error){
      return sendError(res,500,"RIZORA could not prepare the secure Live connection.");
    }
  }

  if(path==="/api/v2/live/discover" && method==="GET"){

    const lives =
      db.liveSessions
      .filter(
        x=>x.active
      )
      .map(
        x=>{

          const ageMinutes =
            Math.max(
              1,
              Math.floor(
                (Date.now()-new Date(x.startedAt).getTime())/60000
              )
            );

          const freshness =
            Math.max(
              0,
              100 - ageMinutes
            );

          const engagementScore =
            Math.floor(
              (
                Number(x.viewers || 0) * 5
              ) +
              (
                Number(x.peakViewers || 0) * 2
              ) +
              (
                Number(x.giftRevenue || 0) * 3
              ) +
              freshness -
              (
                Number(x.reports || 0) * 20
              )
            );

          x.engagementScore = engagementScore;

          return {
            id:x.id,
            username:x.username,
            title:x.title || "RIZORA Live",
            category:x.category || "general",
            tags:x.tags || [],
            thumbnail:x.thumbnail || "",
            viewers:Number(x.viewers || 0),
            giftRevenue:Number(x.giftRevenue || 0),
            engagementScore,
            isHost:Boolean(user&&x.userId===user.id)
          };

        }
      )
      .sort(
        (a,b)=>
          b.engagementScore-a.engagementScore
      )
      .slice(0,50);

    return sendJSON(res,200,{
      success:true,
      lives
    });

  }

  if(path==="/api/v2/live/status" && method==="GET"){

    const liveUsers =
      db.liveSessions
      .filter(
        x=>x.active
      )
      .map(
        x=>({
          userId:x.userId,
          username:x.username || "creator",
          title:x.title || "RIZORA Live",
          description:x.description || "",
          category:x.category || "general",
          viewers:Number(x.viewers || 0),
          thumbnail:x.thumbnail || ""
        })
      );

    return sendJSON(res,200,{
      success:true,
      online:true,
      liveCount:liveUsers.length,
      liveUsers
    });

  }


  if(path==="/api/v2/live/start" && method==="POST"){

    if(!user){
      return sendError(res,401,"Authentication required.");
    }

    let config;
    try{config=getLiveKitConfig();}catch(error){return sendJSON(res,error.status||503,{success:false,error:error.message,code:error.code||"LIVEKIT_NOT_CONFIGURED"});}

    let data = {};
    try {
      data = await readLiveBody(req);
    } catch (error) {
      return sendError(res, error.status || 400, error.message || "Invalid live request.");
    }

    const existingLive =
      db.liveSessions.find(
        x=>x.userId===user.id && x.active
      );

    if(existingLive){
      return sendError(
        res,
        400,
        "You already have an active live session."
      );
    }
    const live={
      id:uid("live"),
      userId:user.id,
      username:user.username,
      title:safeString(data.title || "RIZORA Live",100),
      description:safeString(data.description || "",280),
      category:safeString(data.category || "general",50),
      tags:Array.isArray(data.tags)
        ? data.tags.slice(0,10).map(x=>safeString(x,30))
        : [],
      thumbnail:safeString(data.thumbnail || "",300),
      startedAt:new Date().toISOString(),
      active:true,
      rewardClaimed:false,
      viewers:0,
      peakViewers:0,
      totalViewerJoins:0,
      giftRevenue:0,
      engagementScore:0,
      reports:0,
      blockedCount:0,
    };
    live.liveKitRoom=liveKitRoomName(live.id);
    try{await createLiveKitRoom(live.id,{config:config});}
    catch(error){return sendError(res,502,error.message||"RIZORA could not create the video broadcast room.");}

    db.liveSessions.push(live);

    saveDB(db);


    return sendJSON(res,200,{
      success:true,
      live
    });

  }



  if(path==="/api/v2/live/join" && method==="POST"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    let body="";

    for await(const chunk of req){
      body+=chunk;
    }

    const data=JSON.parse(body || "{}");

    const liveId=safeString(
      data.liveId,
      100
    );

    const live =
      db.liveSessions.find(
        x=>x.id===liveId && x.active
      );

    if(!live){
      return sendError(
        res,
        404,
        "Live session not found."
      );
    }

    const blocked=db.liveBlocks.some(item=>item.liveId===liveId&&item.viewerId===user.id);
    if(blocked)return sendError(res,403,"You cannot join this Live Space.");
    const existing=db.liveViewers.find(item=>item.liveId===liveId&&item.userId===user.id);
    if(existing&&existing.active)return sendJSON(res,200,{success:true,viewers:live.viewers||0,alreadyJoined:true});
    if(existing){existing.active=true;existing.joinedAt=new Date().toISOString();}
    else db.liveViewers.push({id:uid("viewer"),liveId,userId:user.id,joinedAt:new Date().toISOString(),active:true,role:"viewer"});

    live.totalViewerJoins =
      Number(live.totalViewerJoins || 0) + 1;

    live.viewers =
      db.liveViewers.filter(
        x=>
          x.liveId===liveId &&
          x.active
      ).length;

    live.peakViewers = Math.max(
      Number(live.peakViewers || 0),
      live.viewers
    );

    saveDB(db);

    return sendJSON(res,200,{
      success:true,
      viewers:live.viewers
    });

  }


  if(path==="/api/v2/live/leave" && method==="POST"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    let body="";

    for await(const chunk of req){
      body+=chunk;
    }

    const data=JSON.parse(body || "{}");

    const liveId=safeString(
      data.liveId,
      100
    );

    const viewer =
      db.liveViewers.find(
        x=>
          x.liveId===liveId &&
          x.userId===user.id &&
          x.active
      );

    if(viewer){
      viewer.active=false;
      viewer.leftAt=new Date().toISOString();
    }

    const live =
      db.liveSessions.find(
        x=>x.id===liveId
      );

    if(live){
      live.viewers =
        db.liveViewers.filter(
          x=>
            x.liveId===liveId &&
            x.active
        ).length;
    }

    saveDB(db);

    return sendJSON(res,200,{
      success:true,
      viewers:live?.viewers || 0
    });

  }


  if(path==="/api/v2/live/block" && method==="POST"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    let body="";

    for await(const chunk of req){
      body+=chunk;
    }

    const data=JSON.parse(body || "{}");

    const liveId=safeString(
      data.liveId,
      100
    );

    const viewerId=safeString(
      data.viewerId,
      100
    );

    const live =
      db.liveSessions.find(
        x=>
          x.id===liveId &&
          x.userId===user.id
      );

    if(!live){
      return sendError(
        res,
        403,
        "Only the host can block viewers."
      );
    }

    const alreadyBlocked =
      db.liveBlocks.find(
        x=>
          x.liveId===liveId &&
          x.viewerId===viewerId
      );

    if(alreadyBlocked){
      return sendError(
        res,
        400,
        "Viewer already blocked."
      );
    }

    db.liveBlocks.push({
      id:uid("block"),
      liveId,
      viewerId,
      blockedBy:user.id,
      createdAt:new Date().toISOString()
    });

    live.blockedCount =
      Number(live.blockedCount || 0) + 1;

    saveDB(db);

    return sendJSON(res,200,{
      success:true
    });

  }

  if(path==="/api/v2/live/moderation" && method==="GET"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    const liveId =
      safeString(
        url.searchParams.get("liveId"),
        100
      );

    const live =
      db.liveSessions.find(
        x=>
          x.id===liveId &&
          x.userId===user.id
      );

    if(!live){
      return sendError(
        res,
        403,
        "Only the host can access moderation."
      );
    }

    const reports =
      db.liveReports.filter(
        x=>x.liveId===liveId
      );

    const blocks =
      db.liveBlocks.filter(
        x=>x.liveId===liveId
      );

    return sendJSON(res,200,{
      success:true,
      live:{
        id:live.id,
        title:live.title,
        reports:live.reports,
        blockedCount:live.blockedCount
      },
      reports,
      blocks
    });

  }

  if(path==="/api/v2/live/end" && method==="POST"){

    if(!user){
      return sendError(res,401,"Authentication required.");
    }


    const live=db.liveSessions.find(x=>x.userId===user.id&&x.active);

    if(live&&isLiveKitConfigured()){
      try{await deleteLiveKitRoom(live.id);}catch(error){return sendError(res,502,error.message||"RIZORA could not close the live broadcast. Try again.");}
    }

    if(live){
      const minutes=Math.max(0,Math.floor((Date.now()-new Date(live.startedAt).getTime())/60000));
      live.active=false;
      live.endedAt=new Date().toISOString();
      if(minutes>=5&&!live.rewardClaimed){
        addCoins(db,user.id,minutes,"live_time_reward");
        live.rewardClaimed=true;
      }
      db.liveViewers.forEach(viewer=>{if(viewer.liveId===live.id&&viewer.active){viewer.active=false;viewer.leftAt=live.endedAt;}});
      db.liveInvites.forEach(invite=>{if(invite.liveId===live.id&&invite.status==="pending"){invite.status="expired";invite.respondedAt=live.endedAt;}});
      live.viewers=0;
    }


    saveDB(db);


    return sendJSON(res,200,{
      success:true
    });

  }



  if(path==="/api/v2/live/gift" && method==="POST"){

    if(!user){
      return sendError(res,401,"Authentication required.");
    }


    let body="";

    for await(const chunk of req){
      body+=chunk;
    }


    const data=JSON.parse(body || "{}");


    const creatorId=safeString(data.creatorId,100);
    const amount=Number(data.amount || 0);


    
    const creator =
      db.users &&
      db.users.find(
        x=>x.id===creatorId
      );

    if(
      !creatorId ||
      !Number.isFinite(amount) ||
      amount<=0 ||
      amount>100000
    ){
      return sendError(
        res,
        400,
        "Invalid gift."
      );
    }

    if(creatorId===user.id){
      return sendError(
        res,
        400,
        "You cannot gift yourself."
      );
    }

    if(!creator){
      return sendError(
        res,
        404,
        "Creator not found."
      );
    }




    const gift={
      id:uid("gift"),
      from:user.id,
      to:creatorId,
      amount,
      createdAt:new Date().toISOString()
    };
    const senderBalance =
      coinAccount(
        db,
        user.id
      );

    if(
      Number(senderBalance.coins || 0) < amount
    ){
      return sendError(
        res,
        400,
        "Insufficient coins."
      );
    }

    removeCoins(
      db,
      user.id,
      amount,
      "gift_sent"
    );

    db.gifts.push(gift);


    addCoins(
      db,
      creatorId,
      amount,
      "gift_received"
    );

    const activeLive =
      db.liveSessions.find(
        x=>
          x.userId===creatorId &&
          x.active
      );

    if(activeLive){
      activeLive.giftRevenue =
        Number(activeLive.giftRevenue || 0) + amount;
    }


    saveDB(db);


    return sendJSON(res,200,{
      success:true,
      gift
    });

  }



  if(path==="/api/v2/gifts" && method==="GET"){

    if(!user){
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    const sent =
      db.gifts
      .filter(
        x=>x.from===user.id
      )
      .map(
        x=>{
          const creator =
            db.users &&
            db.users.find(
              u=>u.id===x.to
            );

          return {
            username:
              creator?.username ||
              "creator",
            amount:Number(x.amount || 0),
            createdAt:x.createdAt
          };
        }
      );

    const received =
      db.gifts
      .filter(
        x=>x.to===user.id
      )
      .map(
        x=>{
          const sender =
            db.users &&
            db.users.find(
              u=>u.id===x.from
            );

          return {
            username:
              sender?.username ||
              "creator",
            amount:Number(x.amount || 0),
            createdAt:x.createdAt
          };
        }
      );

    return sendJSON(res,200,{
      success:true,
      sent,
      received
    });

  }


  if(path==="/api/v2/wallet" && method==="GET"){

    if(!user){
      return sendError(res,401,"Authentication required.");
    }


    const account=coinAccount(db,user.id);


    return sendJSON(res,200,{
      success:true,
      coins:account.coins,
      transactions:
        db.walletTransactions
        .filter(
          x=>x.userId===user.id
        )
        .map(
          x=>({
            id:x.id,
            amount:x.amount,
            type:x.type,
            createdAt:x.createdAt
          })
        )
    });

  }



  if(path==="/api/v2/live/leaderboard" && method==="GET"){

    const leaderboard =
      db.creatorCoins
      .slice()
      .sort(
        (a,b)=>b.coins-a.coins
      )
      .slice(0,50)
      .map(
        x=>{
          const creator =
            db.users &&
            db.users.find(
              u=>u.id===x.userId
            );

          return {
            username:
              creator?.username ||
              "creator",
            coins:Number(x.coins || 0)
          };
        }
      );


    return sendJSON(res,200,{
      success:true,
      leaderboard
    });

  }


  return false;
}


module.exports={
  handleRizoraLive
};















































