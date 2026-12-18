"use strict";
const assert=require("node:assert/strict");
const {handleRizoraLive}=require("../rizora-v2-live");
const previous={url:process.env.LIVEKIT_URL,key:process.env.LIVEKIT_API_KEY,secret:process.env.LIVEKIT_API_SECRET};
process.env.LIVEKIT_URL="wss://rizora-test.livekit.cloud";
process.env.LIVEKIT_API_KEY="test_key";
process.env.LIVEKIT_API_SECRET="test_secret_at_least_32_characters_long";
function makeReq(path,method,body){
  return {url:path,method,headers:{},async *[Symbol.asyncIterator](){if(body)yield Buffer.from(JSON.stringify(body));}};
}
async function call(path,method,user,body,db){
  const res={statusCode:200,body:null};
  const ctx={req:makeReq(path,method,body),res,db,saveDB(){},getCurrentUser(){return user;},
    sendJSON(_res,status,value){res.statusCode=status;res.body=value;return true;},
    sendError(_res,status,message){res.statusCode=status;res.body={error:message};return true;},
    hasPremium(){return false;}
  };
  const handled=await handleRizoraLive(ctx);
  assert.equal(handled,true,"Live handler must handle "+path);
  return res;
}
(async function(){
  try{
    const host={id:"user_host",username:"host",publicUsername:"host",displayName:"Host",plan:"free",followers:0,status:"active"};
    const cohost={id:"user_cohost",username:"cohost",publicUsername:"cohost",status:"active"};
    const viewer={id:"user_viewer",username:"viewer",status:"active"};
    const db={users:[host,cohost,viewer],liveSessions:[],liveViewers:[],liveInvites:[],notifications:[],creatorCoins:[],walletTransactions:[],gifts:[],liveReports:[],liveBlocks:[]};
    let result=await call("/api/v2/live/start","POST",host,{title:"Test Live Space"},db);
    assert.equal(result.statusCode,200,"Free creator with zero followers can start Live");
    const liveId=result.body.live.id;
    result=await call("/api/v2/live/token","POST",host,{liveId},db);
    assert.equal(result.statusCode,200,"Host receives a signed LiveKit token");
    const jwt=result.body.token.split(".");
    assert.equal(jwt.length,3);
    const claims=JSON.parse(Buffer.from(jwt[1],"base64url").toString("utf8"));
    assert.equal(claims.video.canPublish,true);
    assert.equal(claims.video.room,liveId);
    result=await call("/api/v2/live/invite","POST",host,{liveId,usernames:["cohost"]},db);
    assert.equal(result.statusCode,200);
    assert.equal(result.body.invited.length,1);
    const invite=db.liveInvites[0];
    result=await call("/api/v2/live/token","POST",cohost,{liveId},db);
    assert.equal(result.statusCode,200,"Unaccepted invitee can watch the public Live Space");
    const pendingCohostClaims=JSON.parse(Buffer.from(result.body.token.split(".")[1],"base64url").toString("utf8"));
    assert.equal(pendingCohostClaims.video.canPublish,false,"Pending invite does not grant publishing");
    assert.equal(pendingCohostClaims.video.canPublishData,false,"Pending invite does not grant data publishing");
    result=await call("/api/v2/live/invites/respond","POST",cohost,{inviteId:invite.id,accept:true},db);
    assert.equal(result.statusCode,200);
    result=await call("/api/v2/live/token","POST",cohost,{liveId},db);
    assert.equal(result.statusCode,200,"Accepted co-host receives a publishing token");
    const cohostClaims=JSON.parse(Buffer.from(result.body.token.split(".")[1],"base64url").toString("utf8"));
    assert.equal(cohostClaims.video.canPublish,true);
    result=await call("/api/v2/live/token","POST",viewer,{liveId},db);
    assert.equal(result.statusCode,200,"Ordinary viewers can watch the public Live Space");
    const viewerClaims=JSON.parse(Buffer.from(result.body.token.split(".")[1],"base64url").toString("utf8"));
    assert.equal(viewerClaims.video.canPublish,false,"Ordinary viewers cannot publish to the Live Space");
    assert.equal(viewerClaims.video.canPublishData,false,"Ordinary viewers cannot publish data to the Live Space");
    console.log("RIZORA LiveKit access, free-host eligibility, and Live Space invitation tests: PASS");
  }finally{
    if(previous.url===undefined)delete process.env.LIVEKIT_URL;else process.env.LIVEKIT_URL=previous.url;
    if(previous.key===undefined)delete process.env.LIVEKIT_API_KEY;else process.env.LIVEKIT_API_KEY=previous.key;
    if(previous.secret===undefined)delete process.env.LIVEKIT_API_SECRET;else process.env.LIVEKIT_API_SECRET=previous.secret;
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
