"use strict";

const assert = require("node:assert/strict");
const { handleRizoraMessaging } = require("../rizora-v2-messaging");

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

async function main() {
  const db = fixture();
  const direct = await invoke(db, "user-a", "GET", "/api/messaging/conversation/direct-ab");
  assert.equal(direct.status, 200);
  assert.deepEqual(
    direct.data.messages.map(message => message.id),
    ["ab-a", "ba"],
    "direct conversation must not reveal messages from another DM or group"
  );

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

  console.log("RIZORA messaging privacy tests: PASS");
}

main().catch(error => {
  console.error("RIZORA messaging privacy tests: FAIL");
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
