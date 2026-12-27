"use strict";

const assert = require("node:assert/strict");
const { handleRizoraMessaging } = require("../rizora-v2-messaging");
const { handleRizoraPlatform } = require("../rizora-v2-platform");

function fixture() {
  return {
    users: [
      { id: "user-a", status: "active" },
      { id: "user-b", status: "active" },
      { id: "user-c", status: "active" }
    ],
    rzV2: {
      messages: [
        { id: "ab-a", from: "user-a", to: "user-b", text: "A to B", groupId: null },
        { id: "ac-a", from: "user-a", to: "user-c", text: "A to C", groupId: null },
        { id: "ba", from: "user-b", to: "user-a", text: "B to A", groupId: null },
        { id: "bc", from: "user-b", to: "user-c", text: "B to C", groupId: null },
        { id: "group-message", from: "user-a", to: null, text: "Group only", groupId: "group-1" }
      ],
      conversations: [
        { id: "direct-ab", members: ["user-a", "user-b"] },
        { id: "direct-ac", members: ["user-a", "user-c"] },
        { id: "group-1", groupId: "group-1", members: ["user-a", "user-b", "user-c"] }
      ],
      groups: [
        { id: "group-1", owner: "user-a", members: ["user-a", "user-b", "user-c"] }
      ]
    }
  };
}

async function invoke(db, userId, method, url, body) {
  let result = null;
  const req = {
    method,
    url,
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body));
    }
  };
  const res = {};
  const handled = await handleRizoraMessaging({
    req,
    res,
    db,
    saveDB() {},
    getCurrentUser() { return { id: userId }; },
    sendJSON(_res, status, data) { result = { status, data }; },
    sendError(_res, status, message) { result = { status, error: message }; }
  });
  assert.equal(handled, true, "messaging handler should claim /api/messaging routes");
  assert.ok(result, "messaging handler should send a response");
  return result;
}

async function invokePlatform(db, userId, method, url, payload) {
  let result = null;
  let saves = 0;
  const req = {
    method,
    url,
    async *[Symbol.asyncIterator]() {
      if (payload !== undefined) yield Buffer.from(JSON.stringify(payload));
    }
  };
  const handled = await handleRizoraPlatform({
    req,
    res: {},
    db,
    getCurrentUser() { return db.users.find(user => user.id === userId) || null; },
    saveDB() { saves++; },
    sendJSON(_res, status, data) { result = { status, data }; },
    sendError(_res, status, message) { result = { status, error: message }; },
    uid(prefix) { return prefix + "test"; },
    cleanString(value, max) { return String(value || "").trim().slice(0, max); }
  });
  assert.equal(handled, true, "platform handler should claim a messaging route");
  assert.ok(result, "platform handler should return a response");
  return { ...result, saves };
}

function platformFixture() {
  return {
    users: [
      { id: "user-a", username: "alpha", publicUsername: "alpha", status: "active" },
      { id: "user-b", username: "bravo", publicUsername: "bravo", status: "active" },
      { id: "user-c", username: "charlie", publicUsername: "charlie", status: "active" }
    ],
    creatorProfiles: {},
    notifications: [],
    rzV2: {
      messages: [
        { id: "ab-own", fromUserId: "user-a", toUserId: "user-b", text: "Earlier message in this DM", messageType: "text", read: false, createdAt: "2026-12-08T10:00:00.000Z" },
        { id: "ac-private", fromUserId: "user-a", toUserId: "user-c", text: "Private to Charlie", messageType: "text", read: false, createdAt: "2026-12-08T10:01:00.000Z" },
        { id: "bc-private", fromUserId: "user-b", toUserId: "user-c", text: "Private to Charlie from Bravo", messageType: "text", read: false, createdAt: "2026-12-08T10:02:00.000Z" }
      ],
      chatStreaks: {},
      media: []
    }
  };
}

async function main() {
  const db = fixture();
  const direct = await invoke(db, "user-a", "GET", "/api/messaging/conversation/direct-ab");
  assert.equal(direct.status, 200);
  assert.deepEqual(
    direct.data.messages.map(message => message.id),
    ["ab-a", "ba"],
    "direct conversation must not reveal messages from another DM or group"
  );


  const blockedDb = fixture();
  blockedDb.rzV2.blocks = [{ id: "block-1", userId: "user-a", targetUserId: "user-b" }];
  const blockedRead = await invoke(blockedDb, "user-a", "GET", "/api/messaging/conversation/direct-ab");
  assert.equal(blockedRead.status, 404, "blocked direct conversations must not be readable");
  const blockedSend = await invoke(blockedDb, "user-a", "POST", "/api/messaging/message", { to: "user-b", text: "Should be blocked." });
  assert.equal(blockedSend.status, 403, "blocked users must not receive new direct messages");
  assert.equal(blockedDb.rzV2.messages.length, 5, "blocked message attempts must not be stored");
  const blockedReply = await invoke(blockedDb, "user-a", "POST", "/api/messaging/read", { messageId: "ab-a" });
  assert.equal(blockedReply.status, 404, "blocked users must not mutate read state in hidden direct messages");
  const blockedFromOtherSide = await invoke(blockedDb, "user-b", "POST", "/api/messaging/message", { to: "user-a", text: "Should also be blocked." });
  assert.equal(blockedFromOtherSide.status, 403, "block enforcement must work in both directions");

  const group = await invoke(db, "user-a", "GET", "/api/messaging/conversation/group-1");
  assert.equal(group.status, 200);
  assert.deepEqual(
    group.data.messages.map(message => message.id),
    ["group-message"],
    "group conversation must contain only messages sent to that group"
  );

  const removedMemberDb = fixture();
  removedMemberDb.rzV2.conversations.find(item => item.id === "group-1").members = ["user-b", "user-c"];
  removedMemberDb.rzV2.groups[0].members = ["user-b", "user-c"];
  const removedMemberRead = await invoke(
    removedMemberDb,
    "user-a",
    "POST",
    "/api/messaging/read",
    { messageId: "group-message" }
  );
  assert.equal(
    removedMemberRead.status,
    404,
    "a former group member must not mutate read state for a group message"
  );

  // Secure quoted replies must stay inside the exact one-to-one conversation.
  const replyDb = platformFixture();
  const replyOk = await invokePlatform(replyDb, "user-a", "POST", "/api/v2/messages/bravo", {
    text: "Following up on that.", replyTo: "ab-own"
  });
  assert.equal(replyOk.status, 201);
  assert.equal(replyDb.rzV2.messages.at(-1).replyTo, "ab-own");
  assert.equal(replyOk.saves, 1);

  const crossDmDb = platformFixture();
  const crossDm = await invokePlatform(crossDmDb, "user-a", "POST", "/api/v2/messages/bravo", {
    text: "Attempted cross-DM quote.", replyTo: "ac-private"
  });
  assert.equal(crossDm.status, 404);
  assert.equal(crossDmDb.rzV2.messages.length, 3);
  assert.equal(crossDm.saves, 0);

  const unrelatedDb = platformFixture();
  const unrelated = await invokePlatform(unrelatedDb, "user-a", "POST", "/api/v2/messages/bravo", {
    text: "Attempted unrelated quote.", replyTo: "bc-private"
  });
  assert.equal(unrelated.status, 404);

  const missingDb = platformFixture();
  const missing = await invokePlatform(missingDb, "user-a", "POST", "/api/v2/messages/bravo", {
    text: "Missing quote target.", replyTo: "missing-message"
  });
  assert.equal(missing.status, 404);

  const normalDb = platformFixture();
  const normal = await invokePlatform(normalDb, "user-a", "POST", "/api/v2/messages/bravo", {
    text: "Normal message without a quote."
  });
  assert.equal(normal.status, 201, "ordinary messages must remain backward compatible");
  console.log("RIZORA messaging privacy tests: PASS (including secure quoted replies)");
}

main().catch(error => {
  console.error("RIZORA messaging privacy tests: FAIL");
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
