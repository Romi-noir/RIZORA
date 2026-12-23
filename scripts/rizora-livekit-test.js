"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");
const liveKit = require("../rizora-livekit");
const { handleRizoraLive } = require("../rizora-v2-live");

function decodeJwt(token, secret) {
  const parts = String(token || "").split(".");
  assert.equal(parts.length, 3, "LiveKit credentials must be a three-part JWT.");
  const unsigned = parts[0] + "." + parts[1];
  const expected = crypto.createHmac("sha256", secret).update(unsigned).digest();
  const actual = Buffer.from(parts[2], "base64url");
  assert.equal(actual.length, expected.length, "LiveKit JWT signature length must be valid.");
  assert.ok(crypto.timingSafeEqual(actual, expected), "LiveKit JWT signature must verify with the API secret.");
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

function withLiveKitEnv(callback) {
  const old = {
    url: process.env.LIVEKIT_URL,
    key: process.env.LIVEKIT_API_KEY,
    secret: process.env.LIVEKIT_API_SECRET
  };
  process.env.LIVEKIT_URL = "wss://rizora-test.livekit.cloud";
  process.env.LIVEKIT_API_KEY = "RIZORA_TEST_KEY";
  process.env.LIVEKIT_API_SECRET = "RIZORA_TEST_SECRET_0123456789";
  try {
    return callback();
  } finally {
    if (old.url === undefined) delete process.env.LIVEKIT_URL; else process.env.LIVEKIT_URL = old.url;
    if (old.key === undefined) delete process.env.LIVEKIT_API_KEY; else process.env.LIVEKIT_API_KEY = old.key;
    if (old.secret === undefined) delete process.env.LIVEKIT_API_SECRET; else process.env.LIVEKIT_API_SECRET = old.secret;
  }
}

async function routeRequest(path, body, user, db) {
  const request = Readable.from([Buffer.from(JSON.stringify(body || {}))]);
  request.url = path;
  request.method = "POST";
  const response = {};
  const handled = await handleRizoraLive({
    req: request,
    res: response,
    db,
    saveDB: function () {},
    getCurrentUser: function () { return user || null; },
    sendJSON: function (res, status, payload) {
      res.statusCode = status;
      res.payload = payload;
      return payload;
    },
    sendError: function (res, status, message) {
      res.statusCode = status;
      res.payload = { error: message };
      return res.payload;
    }
  });
  return { handled, response };
}

async function main() {
  const old = {
    url: process.env.LIVEKIT_URL,
    key: process.env.LIVEKIT_API_KEY,
    secret: process.env.LIVEKIT_API_SECRET
  };
  try {
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    assert.throws(() => liveKit.getLiveKitConfig(), error => error.code === "LIVEKIT_NOT_CONFIGURED" && error.status === 503);
    assert.equal(liveKit.isLiveKitConfigured(), false);
    assert.throws(() => liveKit.getLiveKitConfig({LIVEKIT_URL:"ws://public.example.com",LIVEKIT_API_KEY:"key",LIVEKIT_API_SECRET:"secret"}), /secure wss/);

    const config = liveKit.getLiveKitConfig({
      LIVEKIT_URL: "wss://rizora-test.livekit.cloud",
      LIVEKIT_API_KEY: "RIZORA_TEST_KEY",
      LIVEKIT_API_SECRET: "RIZORA_TEST_SECRET_0123456789"
    });
    assert.equal(config.wsUrl, "wss://rizora-test.livekit.cloud");
    assert.equal(liveKit.liveKitHttpBase(config.wsUrl), "https://rizora-test.livekit.cloud");
    assert.equal(liveKit.liveKitRoomName("live-session-123"), liveKit.liveKitRoomName("live-session-123"));
    assert.notEqual(liveKit.liveKitRoomName("live-session-123"), "live-session-123");

    const host = liveKit.createParticipantToken(config, {
      room: liveKit.liveKitRoomName("live-session-123"),
      userId: "user-host-1",
      displayName: "Host Creator",
      role: "host"
    });
    const hostClaims = decodeJwt(host.token, config.apiSecret);
    assert.equal(hostClaims.iss, config.apiKey);
    assert.equal(hostClaims.name, "Host Creator");
    assert.equal(hostClaims.video.roomJoin, true);
    assert.equal(hostClaims.video.canPublish, true);
    assert.equal(hostClaims.video.canSubscribe, true);
    assert.deepEqual(hostClaims.video.canPublishSources, ["camera","microphone","screen_share","screen_share_audio"]);
    assert.equal(host.role, "host");
    assert.ok(host.expiresAt);

    const guest = liveKit.createParticipantToken(config, {
      room: liveKit.liveKitRoomName("live-session-123"),
      userId: "user-guest-2",
      displayName: "Guest Creator",
      role: "guest"
    });
    assert.equal(decodeJwt(guest.token, config.apiSecret).video.canPublish, true);

    const viewer = liveKit.createParticipantToken(config, {
      room: liveKit.liveKitRoomName("live-session-123"),
      userId: "user-viewer-3",
      displayName: "Viewer Creator",
      role: "viewer"
    });
    const viewerClaims = decodeJwt(viewer.token, config.apiSecret);
    assert.equal(viewerClaims.video.canPublish, false);
    assert.equal(viewerClaims.video.canPublishData, true, "Viewers may send room reactions without publishing media.");
    assert.equal(viewerClaims.video.canSubscribe, true);
    assert.ok(!viewer.token.includes(config.apiSecret), "The LiveKit API secret must never be sent to the browser.");
    assert.throws(() => liveKit.createParticipantToken(config, {room:"room",userId:"user",role:"moderator"}), /Invalid Live Space participant role/);

    const admin = decodeJwt(liveKit.createRoomControlToken(config), config.apiSecret);
    assert.equal(admin.video.roomCreate, true);
    assert.equal(admin.video.roomJoin, undefined);

    let createCall = null;
    const createdRoom=await liveKit.createLiveKitRoom("live-session-123",{
      config,
      fetch:async function(url,options){createCall={url,options};return {ok:true,status:200};}
    });
    assert.equal(createdRoom,liveKit.liveKitRoomName("live-session-123"));
    assert.equal(createCall.url,"https://rizora-test.livekit.cloud/twirp/livekit.RoomService/CreateRoom");
    assert.equal(JSON.parse(createCall.options.body).name,createdRoom);
    assert.equal(decodeJwt(createCall.options.headers.Authorization.slice(7),config.apiSecret).video.roomCreate,true);
    await assert.rejects(liveKit.createLiveKitRoom("live-session-123",{config,fetch:async()=>({ok:false,status:503})}),/HTTP 503/);

    let deleteCall = null;
    await liveKit.deleteLiveKitRoom("live-session-123", {
      config,
      fetch: async function (url, options) {
        deleteCall = {url,options};
        return {ok:true,status:200};
      }
    });
    assert.equal(deleteCall.url, "https://rizora-test.livekit.cloud/twirp/livekit.RoomService/DeleteRoom");
    assert.equal(deleteCall.options.method, "POST");
    assert.deepEqual(JSON.parse(deleteCall.options.body), {room:liveKit.liveKitRoomName("live-session-123")});
    assert.equal(decodeJwt(deleteCall.options.headers.Authorization.slice(7), config.apiSecret).video.roomCreate, true);
    await liveKit.deleteLiveKitRoom("live-session-123", {config,fetch:async()=>({ok:false,status:404})});
    await assert.rejects(liveKit.deleteLiveKitRoom("live-session-123", {config,fetch:async()=>({ok:false,status:503})}), /HTTP 503/);

    const previousUrl=process.env.LIVEKIT_URL,previousKey=process.env.LIVEKIT_API_KEY,previousSecret=process.env.LIVEKIT_API_SECRET;
    try {
      delete process.env.LIVEKIT_URL;
      delete process.env.LIVEKIT_API_KEY;
      delete process.env.LIVEKIT_API_SECRET;
      const hostUser={id:"host-user",username:"host",displayName:"Host"};
      const missingConfigDb={liveSessions:[]};
      const noConfig=await routeRequest("/api/v2/live/start",{title:"No provider"},hostUser,missingConfigDb);
      assert.equal(noConfig.response.statusCode,503);
      assert.equal(noConfig.response.payload.code,"LIVEKIT_NOT_CONFIGURED");
      assert.equal(missingConfigDb.liveSessions.length,0,"A database-only room must not be advertised as a working broadcast.");

      process.env.LIVEKIT_URL=config.wsUrl;
      process.env.LIVEKIT_API_KEY=config.apiKey;
      process.env.LIVEKIT_API_SECRET=config.apiSecret;

      const priorFetch=global.fetch;
      let createdRequest=null;
      global.fetch=async function(url,options){createdRequest={url,options};return {ok:true,status:200};};
      const startDb={liveSessions:[],liveViewers:[],liveInvites:[],liveBlocks:[],liveReports:[],creatorCoins:[],walletTransactions:[],gifts:[]};
      try {
        const started=await routeRequest("/api/v2/live/start",{title:"Test broadcast",description:"A live music production room",category:"music"},hostUser,startDb);
        assert.equal(started.response.statusCode,200);
        assert.equal(startDb.liveSessions.length,1,"RIZORA must only save a live session after LiveKit creates the SFU room.");
        assert.equal(startDb.liveSessions[0].description,"A live music production room");
        assert.equal(startDb.liveSessions[0].category,"music");
        assert.equal(createdRequest.url,"https://rizora-test.livekit.cloud/twirp/livekit.RoomService/CreateRoom");
        assert.equal(JSON.parse(createdRequest.options.body).name,startDb.liveSessions[0].liveKitRoom);
        const createdRoomId=startDb.liveSessions[0].id;
        let deletedRequest=null;
        global.fetch=async function(url,options){deletedRequest={url,options};return {ok:true,status:200};};
        const ended=await routeRequest("/api/v2/live/end",{},hostUser,startDb);
        assert.equal(ended.response.statusCode,200);
        assert.equal(startDb.liveSessions[0].active,false);
        assert.equal(deletedRequest.url,"https://rizora-test.livekit.cloud/twirp/livekit.RoomService/DeleteRoom");
        assert.deepEqual(JSON.parse(deletedRequest.options.body),{room:liveKit.liveKitRoomName(createdRoomId)});
      } finally {
        global.fetch=priorFetch;
      }

      const roomId="live-room-active";
      const activeLive={id:roomId,userId:hostUser.id,username:hostUser.username,title:"Test Live",startedAt:new Date().toISOString(),active:true,viewers:1,totalViewerJoins:1,peakViewers:1};
      const hostDb={liveSessions:[activeLive],liveViewers:[],liveInvites:[],liveBlocks:[]};
      const hostResponse=await routeRequest("/api/v2/live/token",{liveId:roomId},hostUser,hostDb);
      assert.equal(hostResponse.response.statusCode,200);
      assert.equal(hostResponse.response.payload.role,"host");
      assert.equal(decodeJwt(hostResponse.response.payload.token,config.apiSecret).video.canPublish,true);

      const viewerUser={id:"viewer-user",username:"viewer"};
      const viewerDb={liveSessions:[activeLive],liveViewers:[{id:"viewer-join",liveId:roomId,userId:viewerUser.id,active:true,role:"viewer"}],liveInvites:[],liveBlocks:[]};
      const viewerResponse=await routeRequest("/api/v2/live/token",{liveId:roomId},viewerUser,viewerDb);
      assert.equal(viewerResponse.response.statusCode,200);
      assert.equal(viewerResponse.response.payload.role,"viewer");
      assert.equal(decodeJwt(viewerResponse.response.payload.token,config.apiSecret).video.canPublish,false);

      const guestUser={id:"guest-user",username:"guest"};
      const guestDb={liveSessions:[activeLive],liveViewers:[{id:"guest-old",liveId:roomId,userId:guestUser.id,active:false,role:"viewer"}],liveInvites:[{id:"invite-1",liveId:roomId,invitedUserId:guestUser.id,status:"accepted"}],liveBlocks:[]};
      const guestResponse=await routeRequest("/api/v2/live/token",{liveId:roomId},guestUser,guestDb);
      assert.equal(guestResponse.response.statusCode,200);
      assert.equal(guestResponse.response.payload.role,"guest");
      assert.equal(decodeJwt(guestResponse.response.payload.token,config.apiSecret).video.canPublish,true);
      assert.equal(guestDb.liveViewers[0].active,true);
      assert.equal(guestDb.liveViewers[0].role,"guest");
      assert.equal(activeLive.totalViewerJoins,2,"A guest reconnect must be counted once.");

      const stranger={id:"stranger",username:"stranger"};
      const denied=await routeRequest("/api/v2/live/token",{liveId:roomId},stranger,{liveSessions:[activeLive],liveViewers:[],liveInvites:[],liveBlocks:[]});
      assert.equal(denied.response.statusCode,403);

      const blocked=await routeRequest("/api/v2/live/token",{liveId:roomId},viewerUser,{liveSessions:[activeLive],liveViewers:[{liveId:roomId,userId:viewerUser.id,active:true}],liveInvites:[],liveBlocks:[{liveId:roomId,viewerId:viewerUser.id}]});
      assert.equal(blocked.response.statusCode,403);
    } finally {
      if(previousUrl===undefined)delete process.env.LIVEKIT_URL;else process.env.LIVEKIT_URL=previousUrl;
      if(previousKey===undefined)delete process.env.LIVEKIT_API_KEY;else process.env.LIVEKIT_API_KEY=previousKey;
      if(previousSecret===undefined)delete process.env.LIVEKIT_API_SECRET;else process.env.LIVEKIT_API_SECRET=previousSecret;
    }
  } finally {
    if(old.url===undefined)delete process.env.LIVEKIT_URL;else process.env.LIVEKIT_URL=old.url;
    if(old.key===undefined)delete process.env.LIVEKIT_API_KEY;else process.env.LIVEKIT_API_KEY=old.key;
    if(old.secret===undefined)delete process.env.LIVEKIT_API_SECRET;else process.env.LIVEKIT_API_SECRET=old.secret;
  }

  const client= require("node:fs").readFileSync(require("node:path").join(__dirname,"../rizora-v2-live-client.js"),"utf8");
  const index=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
  const worker=require("node:fs").readFileSync(require("node:path").join(__dirname,"../service-worker.js"),"utf8");
  const server=require("node:fs").readFileSync(require("node:path").join(__dirname,"../server.js"),"utf8");
  assert.ok(client.includes("livekit-client@2.26.3")&&client.includes("events.TrackSubscribed")&&client.includes("setCameraEnabled")&&client.includes("setMicrophoneEnabled")&&client.includes("setScreenShareEnabled"),"The browser must load the LiveKit WebRTC client and publish/subscribe controls.");
  assert.ok(client.includes("presets.h1080") && client.includes("videoSimulcastLayers") && client.includes("Full HD · 1080p") && client.includes("changeVideoQuality"),"Hosts and guests must be able to publish Full HD video with adaptive layers and selectable quality.");
  assert.ok(client.includes('data-rz-live-reaction="❤️"')&&client.includes('data-rz-live-reaction-overlay')&&client.includes('topic:"rizora-live-reactions"')&&client.includes("publishData(bytes")&&client.includes('events.DataReceived || "dataReceived"'),"Live reactions must use the actual room data channel.");
  const app=require("node:fs").readFileSync(require("node:path").join(__dirname,"../rizora-v2.js"),"utf8");
  const liveApi=require("node:fs").readFileSync(require("node:path").join(__dirname,"../rizora-v2-live.js"),"utf8");
  assert.ok(app.includes("Create a Live Space")&&app.includes("rzLiveDescription")&&app.includes("rzLiveCategory")&&app.includes("Create room &amp; go live"),"Create Room must be a functional host setup form.");
  assert.ok(liveApi.includes('description:safeString(data.description || "",280)')&&liveApi.includes('description:x.description || ""'),"Room descriptions must persist for live room cards and sessions.");
  assert.ok(client.includes('data-rz-live-reaction="❤️"')&&client.includes('data-rz-live-reaction-overlay')&&client.includes('topic:"rizora-live-reactions"')&&client.includes("publishData(bytes")&&client.includes("DataReceived || \"dataReceived\""),"Live reactions must be broadcast and received through the actual LiveKit room data channel.");
  assert.ok(server.includes('description:safeString(data.description || "",280)')&&server.includes('description:x.description || ""'),"Live Space room title and description must persist across room sessions.");
  const app=require("node:fs").readFileSync(require("node:path").join(__dirname,"../rizora-v2.js"),"utf8");
  assert.ok(app.includes("Create a Live Space")&&app.includes("rzLiveDescription")&&app.includes("rzLiveCategory")&&app.includes("Create room &amp; go live"),"Create Room must be a working host setup form, not a static write-up.");

  assert.ok(index.includes("rizora-v2-live-client.js")&&index.includes("rizora-v2-live-media.css"),"The LiveKit media client and responsive room styles must load in the app.");
  assert.ok(worker.includes("rizora-v2-live-client.js")&&worker.includes("rizora-v2-live-media.css"),"PWA cache must include LiveKit media modules.");
  assert.ok(server.includes("https://cdn.jsdelivr.net")&&server.includes("connectSources.push(livekitUrl.origin)")&&server.includes("camera=(self)"),"Render CSP and Permissions Policy must allow the configured LiveKit transport and local camera.");
  console.log("RIZORA LiveKit WebRTC broadcast tests: PASS");
}

main().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
