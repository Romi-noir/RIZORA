"use strict";

const assert = require("node:assert/strict");
const { handleRizoraGrowth } = require("../rizora-v2-growth");

function fixture() {
  return {
    users: [
      {id:"user-a",username:"alpha",publicUsername:"alpha",displayName:"Alpha",status:"active"},
      {id:"user-b",username:"bravo",publicUsername:"bravo",displayName:"Bravo",status:"active"},
      {id:"user-c",username:"charlie",publicUsername:"charlie",displayName:"Charlie",status:"active"}
    ],
    creatorProfiles: {},
    notifications: [],
    rzV2: {
      schedules: [],
      messages: [
        {id:"dm-a-b",from:"user-a",to:"user-b",text:"Hello Bravo",groupId:null,read:false,readBy:["user-a"],createdAt:"2026-12-28T10:00:00.000Z"},
        {id:"dm-b-a",fromUserId:"user-b",toUserId:"user-a",text:"Hello Alpha",groupId:null,read:false,readBy:["user-b"],createdAt:"2026-12-28T10:01:00.000Z"},
        {id:"group-msg",from:"user-b",to:null,groupId:"group-1",text:"Welcome to the group",readBy:["user-b"],createdAt:"2026-12-28T10:02:00.000Z"}
      ],
      conversations: [
        {id:"direct-a-b",members:["user-a","user-b"]},
        {id:"group-1",groupId:"group-1",members:["user-a","user-b","user-c"]}
      ],
      groups: [
        {id:"group-1",name:"Creators Hub",owner:"user-a",members:["user-a","user-b","user-c"],createdAt:"2026-12-28T09:00:00.000Z"}
      ],
      blocks: [],
      media: [
        {id:"voice-a",ownerId:"user-a",url:"/api/v2/media/voice-a",mimeType:"audio/webm",bytes:2048,provider:"supabase"}
      ]
    }
  };
}

function makeContext(db, userId, method, url, payload) {
  let response = null, saves = 0, sequence = 0;
  const req = {
    method,
    url,
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (payload !== undefined) yield Buffer.from(JSON.stringify(payload));
    }
  };
  const res = {};
  const ctx = {
    db, req, res,
    getCurrentUser() { return db.users.find(user => user.id === userId) || null; },
    saveDB() { saves += 1; },
    uid(prefix) { sequence += 1; return prefix + sequence; },
    cleanString(value, max) { return String(value == null ? "" : value).trim().slice(0, max || 200); },
    sendJSON(_res, status, data) { response = {status, data}; },
    sendError(_res, status, message) { response = {status, error:message}; },
    isSuperAdmin() { return false; },
    audit() {},
    now: Date.parse("2026-12-28T12:00:00.000Z")
  };
  return {ctx, result:() => response, saves:() => saves};
}

async function call(db, userId, method, url, payload) {
  const callState = makeContext(db,userId,method,url,payload);
  const handled = await handleRizoraGrowth(callState.ctx);
  assert.equal(handled,true,"inbox endpoint should be handled by the growth route");
  assert.ok(callState.result(),"the endpoint must return a response");
  return { ...callState.result(), saves:callState.saves() };
}

(async function run() {
  const db = fixture();

  const inbox = await call(db,"user-a","GET","/api/v2/messages");
  assert.equal(inbox.status,200);
  assert.equal(inbox.data.conversations.length,2);
  const direct = inbox.data.conversations.find(item => item.type === "direct");
  const group = inbox.data.conversations.find(item => item.type === "group");
  assert.equal(direct.user.username,"bravo");
  assert.equal(direct.unread,1);
  assert.equal(group.group.name,"Creators Hub");
  assert.equal(group.unread,1);

  const directThread = await call(db,"user-a","GET","/api/v2/messages/user-b");
  assert.equal(directThread.status,200);
  assert.equal(directThread.data.isGroup,false);
  assert.equal(directThread.data.messages.length,2);
  assert.ok(db.rzV2.messages.find(item => item.id === "dm-b-a").readBy.includes("user-a"));

  const groupThread = await call(db,"user-a","GET","/api/v2/messages/group-1");
  assert.equal(groupThread.status,200);
  assert.equal(groupThread.data.isGroup,true);
  assert.equal(groupThread.data.group.memberProfiles.length,3);
  assert.equal(groupThread.data.messages[0].sender.username,"bravo");

  const sentDirect = await call(db,"user-a","POST","/api/v2/messages/bravo",{text:"A direct reply",replyTo:"dm-b-a"});
  assert.equal(sentDirect.status,201);
  assert.equal(sentDirect.data.message.fromUserId,"user-a");
  assert.equal(sentDirect.data.message.replyTo,"dm-b-a");
  assert.equal(sentDirect.data.streak.count,0);
  const repeatedDirect = await call(db,"user-a","POST","/api/v2/messages/bravo",{text:"Still one-sided"});
  assert.equal(repeatedDirect.status,201);
  assert.equal(repeatedDirect.data.streak.count,0);
  const mutualDirect = await call(db,"user-b","POST","/api/v2/messages/alpha",{text:"Now I have replied"});
  assert.equal(mutualDirect.status,201);
  assert.equal(mutualDirect.data.streak.count,1);
  const streakThread = await call(db,"user-a","GET","/api/v2/messages/user-b");
  assert.equal(streakThread.data.streak.count,1);

  const voiceSent = await call(db,"user-a","POST","/api/v2/messages/bravo",{mediaId:"voice-a",messageType:"voice"});
  assert.equal(voiceSent.status,201);
  assert.equal(voiceSent.data.message.messageType,"voice");
  assert.equal(voiceSent.data.message.mediaUrl,"/api/v2/media/voice-a");
  const voiceThread = await call(db,"user-b","GET","/api/v2/messages/alpha");
  assert.ok(voiceThread.data.messages.some(message => message.messageType==="voice" && message.mediaUrl==="/api/v2/media/voice-a"));
  const stolenVoice = await call(db,"user-b","POST","/api/v2/messages/alpha",{mediaId:"voice-a",messageType:"voice"});
  assert.equal(stolenVoice.status,404);

  const sentGroup = await call(db,"user-b","POST","/api/v2/messages/group-1",{text:"Group reply"});
  assert.equal(sentGroup.status,201);
  assert.equal(db.rzV2.messages.at(-1).groupId,"group-1");

  const typing = await call(db,"user-a","POST","/api/v2/messages/group-1/typing",{active:true});
  assert.equal(typing.status,200);
  assert.equal(typing.data.success,true);

  const created = await call(db,"user-a","POST","/api/v2/messages/groups",{name:"Abuja Creators",members:["bravo","charlie"]});
  assert.equal(created.status,201,JSON.stringify(created));
  assert.equal(created.data.group.members.length,3);
  assert.equal(db.rzV2.groups.length,2);

  const denied = await call(db,"user-a","GET","/api/v2/messages/not-a-member");
  assert.equal(denied.status,404);

  db.rzV2.blocks.push({userId:"user-a",targetUserId:"user-c"});
  const blocked = await call(db,"user-a","GET","/api/v2/messages/charlie");
  assert.equal(blocked.status,404);

  const inactiveDb = fixture();
  inactiveDb.users[0].postingRestricted = true;
  const restricted = await call(inactiveDb,"user-a","GET","/api/v2/messages");
  assert.equal(restricted.status,403);

  console.log("RIZORA inbox integration: direct messages, groups, replies, unread state, typing and membership security: PASS");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
