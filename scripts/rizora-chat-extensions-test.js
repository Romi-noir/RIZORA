"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");
const {
  handleRizoraChatExtensions,
  CALL_RING_TTL_MS
} = require("../rizora-v2-chat-extensions");

function fixture() {
  return {
    users: [
      { id: "user-a", username: "alpha", publicUsername: "alpha", displayName: "Alpha", status: "active" },
      { id: "user-b", username: "bravo", publicUsername: "bravo", displayName: "Bravo", status: "active" },
      { id: "user-c", username: "charlie", publicUsername: "charlie", displayName: "Charlie", status: "active" },
      { id: "user-d", username: "delta", publicUsername: "delta", displayName: "Delta", status: "active" }
    ],
    creatorProfiles: {},
    notifications: [],
    rzV2: {
      groups: [],
      conversations: [],
      messages: [],
      blocks: [],
      media: [
        { id: "image-a", ownerId: "user-a", filename: "studio-shot.png", mimeType: "image/png", bytes: 4096, provider: "supabase", url: "/api/v2/media/image-a.png" }
      ]
    }
  };
}

async function invoke(db, userId, method, path, payload) {
  let result = null;
  let saves = 0;
  const req = Readable.from(payload === undefined ? [] : [Buffer.from(JSON.stringify(payload))]);
  req.url = path;
  req.method = method;
  req.headers = {};
  const handled = await handleRizoraChatExtensions({
    req,
    res: {},
    db,
    saveDB() { saves++; },
    getCurrentUser() { return db.users.find(user => user.id === userId) || null; },
    sendJSON(_res, status, data) { result = { status, data }; },
    sendError(_res, status, message) { result = { status, error: message }; }
  });
  return { handled, ...result, saves };
}

function decodeJwt(token, secret) {
  const parts = String(token || "").split(".");
  assert.equal(parts.length, 3);
  const unsigned = parts[0] + "." + parts[1];
  const expected = crypto.createHmac("sha256", secret).update(unsigned).digest();
  const actual = Buffer.from(parts[2], "base64url");
  assert.ok(crypto.timingSafeEqual(actual, expected));
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

async function main() {
  const db = fixture();
  const created = await invoke(db, "user-a", "POST", "/api/v2/groups", {
    name: "Studio Crew",
    members: ["bravo", "charlie", "@bravo"]
  });
  assert.equal(created.handled, true);
  assert.equal(created.status, 201);
  const group = created.data.group;
  assert.equal(group.memberCount, 3);
  assert.deepEqual(group.members.map(member => member.id), ["user-a", "user-b", "user-c"]);
  assert.equal(db.notifications.filter(item => item.type === "group_message").length, 2);

  const listed = await invoke(db, "user-b", "GET", "/api/v2/groups");
  assert.equal(listed.status, 200);
  assert.equal(listed.data.groups[0].id, group.id);

  const posted = await invoke(db, "user-a", "POST", "/api/v2/groups/" + group.id + "/messages", {
    text: "Private studio update"
  });
  assert.equal(posted.status, 201);
  assert.equal(posted.data.message.groupId, group.id);
  assert.equal(posted.data.message.fromUserId, "user-a");
  assert.equal(db.notifications.filter(item => item.message.includes("Private studio update")).length, 2);

  const readAsMember = await invoke(db, "user-b", "GET", "/api/v2/groups/" + group.id + "/messages");
  assert.equal(readAsMember.status, 200);
  assert.equal(readAsMember.data.messages.length, 1);
  assert.ok(readAsMember.data.messages[0].readBy.includes("user-b"));

  const strangerRead = await invoke(db, "user-d", "GET", "/api/v2/groups/" + group.id + "/messages");
  assert.equal(strangerRead.status, 404);
  const strangerSend = await invoke(db, "user-d", "POST", "/api/v2/groups/" + group.id + "/messages", { text: "Intrusion" });
  assert.equal(strangerSend.status, 404);
  assert.equal(db.rzV2.messages.length, 1);

  const wrongReply = await invoke(db, "user-b", "POST", "/api/v2/groups/" + group.id + "/messages", {
    text: "Bad reply",
    replyTo: "not-in-this-group"
  });
  assert.equal(wrongReply.status, 404);
  assert.equal(db.rzV2.messages.length, 1);

  const attached = await invoke(db, "user-a", "POST", "/api/v2/groups/" + group.id + "/messages", {
    text: "Design preview",
    mediaId: "image-a"
  });
  assert.equal(attached.status, 201);
  assert.equal(attached.data.message.mediaId, "image-a");
  assert.equal(attached.data.message.mediaUrl, "/api/v2/media/image-a.png");
  assert.equal(attached.data.message.messageType, "image");
  const attachmentForMember = await invoke(db, "user-b", "GET", "/api/v2/groups/" + group.id + "/messages");
  assert.equal(attachmentForMember.status, 200);
  assert.ok(attachmentForMember.data.messages.some(message => message.mediaId === "image-a" && message.messageType === "image"));

  const addMember = await invoke(db, "user-a", "POST", "/api/v2/groups/" + group.id + "/members", { members: ["delta"] });
  assert.equal(addMember.status, 200);
  assert.equal(addMember.data.group.memberCount, 4);
  const nonOwnerAdd = await invoke(db, "user-b", "POST", "/api/v2/groups/" + group.id + "/members", { members: ["alpha"] });
  assert.equal(nonOwnerAdd.status, 403);

  const oldEnv = {
    url: process.env.LIVEKIT_URL,
    key: process.env.LIVEKIT_API_KEY,
    secret: process.env.LIVEKIT_API_SECRET
  };
  const oldFetch = global.fetch;
  try {
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    const unconfigured = await invoke(db, "user-a", "POST", "/api/v2/calls", { recipient: "bravo", type: "audio" });
    assert.equal(unconfigured.status, 503);
    assert.equal(db.rzV2.calls.length, 0, "No database-only call must be advertised when media is not configured.");

    process.env.LIVEKIT_URL = "wss://rizora-test.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "RIZORA_TEST_KEY";
    process.env.LIVEKIT_API_SECRET = "RIZORA_TEST_SECRET_0123456789";
    const providerCalls = [];
    global.fetch = async function (url, options) {
      providerCalls.push({ url, options });
      return { ok: true, status: 200 };
    };

    const started = await invoke(db, "user-a", "POST", "/api/v2/calls", { recipient: "bravo", type: "video" });
    assert.equal(started.status, 201);
    const call = started.data.call;
    assert.equal(call.status, "ringing");
    assert.equal(call.callType, "video");
    assert.equal(decodeJwt(started.data.credentials.token, process.env.LIVEKIT_API_SECRET).video.canPublish, true);
    assert.equal(providerCalls[0].url, "https://rizora-test.livekit.cloud/twirp/livekit.RoomService/CreateRoom");

    const incoming = await invoke(db, "user-b", "GET", "/api/v2/calls");
    assert.equal(incoming.status, 200);
    assert.equal(incoming.data.calls.some(item => item.id === call.id && item.recipientId === "user-b"), true);

    const wrongAccept = await invoke(db, "user-c", "POST", "/api/v2/calls/" + call.id + "/accept", {});
    assert.equal(wrongAccept.status, 404);
    const accepted = await invoke(db, "user-b", "POST", "/api/v2/calls/" + call.id + "/accept", {});
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.call.status, "active");
    const receiverClaims = decodeJwt(accepted.data.credentials.token, process.env.LIVEKIT_API_SECRET);
    assert.equal(receiverClaims.video.canPublish, true);
    assert.equal(receiverClaims.video.roomJoin, true);

    const duplicate = await invoke(db, "user-c", "POST", "/api/v2/calls", { recipient: "alpha", type: "audio" });
    assert.equal(duplicate.status, 409, "A participant already in a call cannot be called again.");

    const ended = await invoke(db, "user-b", "POST", "/api/v2/calls/" + call.id + "/end", {});
    assert.equal(ended.status, 200);
    assert.equal(ended.data.call.status, "ended");
    assert.equal(providerCalls.some(item => item.url.endsWith("/twirp/livekit.RoomService/DeleteRoom")), true);

    const nextCall = await invoke(db, "user-c", "POST", "/api/v2/calls", { recipient: "delta", type: "audio" });
    assert.equal(nextCall.status, 201);
    const declined = await invoke(db, "user-d", "POST", "/api/v2/calls/" + nextCall.data.call.id + "/reject", {});
    assert.equal(declined.status, 200);
    assert.equal(declined.data.call.status, "rejected");

    const missedCall = await invoke(db, "user-a", "POST", "/api/v2/calls", { recipient: "delta", type: "audio" });
    assert.equal(missedCall.status, 201);
    const missed = db.rzV2.calls.find(item => item.id === missedCall.data.call.id);
    missed.createdAt = new Date(Date.now() - CALL_RING_TTL_MS - 1000).toISOString();
    const callerList = await invoke(db, "user-a", "GET", "/api/v2/calls");
    assert.equal(callerList.status, 200);
    assert.equal(db.rzV2.calls.find(item => item.id === missed.id).status, "missed");
  } finally {
    global.fetch = oldFetch;
    if (oldEnv.url === undefined) delete process.env.LIVEKIT_URL; else process.env.LIVEKIT_URL = oldEnv.url;
    if (oldEnv.key === undefined) delete process.env.LIVEKIT_API_KEY; else process.env.LIVEKIT_API_KEY = oldEnv.key;
    if (oldEnv.secret === undefined) delete process.env.LIVEKIT_API_SECRET; else process.env.LIVEKIT_API_SECRET = oldEnv.secret;
  }

  const fs = require("node:fs");
  const path = require("node:path");
  const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const html = read("index.html");
  const server = read("server.js");
  const client = read("rizora-v2-chat-ui.js");
  const shell = read("service-worker.js");
  assert.ok(html.includes("rizora-v2-chat-ui.js?v=20261229-chat-attachments-v2"));
  assert.ok(html.includes("rizora-v2-chat-ui.css?v=20261230-conversation-layout-v1"));
  assert.ok(server.includes("handleRizoraChatExtensions"));
  assert.ok(server.includes('"rizora-v2-chat-ui.js"'));
  assert.ok(client.includes("/api/v2/groups"));
  assert.ok(client.includes("/api/v2/calls"));
  assert.ok(client.includes("setMicrophoneEnabled"));
  assert.ok(client.includes("setCameraEnabled"));
  assert.ok(client.includes("/rizora-mark.webp") && !client.includes('<div class="rz-call-incoming-avatar">R</div>') && !client.includes("<span>R</span>"), "Chat and call avatars must use the official RIZORA mark.");
  assert.ok(shell.includes("v131-device-picker-chat-repairs"));

  console.log("RIZORA group messaging and private audio/video call tests: PASS");
}

main().catch(error => {
  console.error("RIZORA group messaging and private audio/video call tests: FAIL");
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
