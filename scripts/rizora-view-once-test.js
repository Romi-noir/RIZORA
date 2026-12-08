"use strict";

const assert = require("node:assert/strict");
const { handleRizoraPlatform } = require("../rizora-v2-platform");
const {
  viewOnceMessageForMedia,
  validateViewOnceMediaToken,
  mediaIsPublic
} = require("../rizora-v2-media-backend");

function fixture(provider) {
  const users = [
    { id: "sender", username: "alpha", publicUsername: "alpha", status: "active" },
    { id: "recipient", username: "bravo", publicUsername: "bravo", status: "active" },
    { id: "outsider", username: "charlie", publicUsername: "charlie", status: "active" }
  ];
  const media = {
    id: "media_snap_001",
    ownerId: "sender",
    filename: "snap.png",
    mimeType: "image/png",
    bytes: 128,
    url: "/api/v2/media/media_snap_001.png",
    provider: provider || "supabase",
    objectPath: provider === "cloudinary" ? "" : "sender/media_snap_001.png",
    remoteUrl: provider === "cloudinary" ? "https://cdn.example/snap.png" : "",
    createdAt: new Date().toISOString()
  };
  return {
    users,
    creatorProfiles: {},
    notifications: [],
    musicCatalog: [],
    rzV2: {
      messages: [],
      media: [media],
      mediaUploads: [],
      mediaUsage: {},
      chatStreaks: {},
      viewOnceTokens: {},
      opportunities: [],
      opportunityApplications: [],
      policy: { warnings: {}, exemptions: {} }
    }
  };
}

async function invoke(db, userId, method, url, payload) {
  let result = null;
  let saves = 0;
  const user = db.users.find(item => item.id === userId) || null;
  const req = {
    method,
    url,
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (payload !== undefined) yield Buffer.from(JSON.stringify(payload));
    }
  };
  const handled = await handleRizoraPlatform({
    req,
    res: {},
    db,
    getCurrentUser() { return user; },
    saveDB() { saves++; },
    sendJSON(_res, status, data) { result = { status, data }; },
    sendError(_res, status, message) { result = { status, error: message }; },
    uid(prefix) { return prefix + "test"; },
    cleanString(value, max) { return String(value || "").trim().slice(0, max); }
  });
  assert.equal(handled, true, "platform handler should claim the request");
  assert.ok(result, "platform handler should return a response");
  return { ...result, saves };
}

async function main() {
  const db = fixture();
  const sent = await invoke(db, "sender", "POST", "/api/v2/messages/bravo", {
    mediaId: "media_snap_001",
    isViewOnce: true
  });
  assert.equal(sent.status, 201);
  assert.equal(db.rzV2.messages.length, 1);
  const message = db.rzV2.messages[0];
  assert.equal(message.isViewOnce, true);
  assert.equal(message.viewOnceTokenKey, null);
  assert.ok(sent.saves >= 1);

  const history = await invoke(db, "recipient", "GET", "/api/v2/messages/alpha");
  assert.equal(history.status, 200);
  assert.equal(history.data.messages.length, 1);
  const serialized = history.data.messages[0];
  assert.equal(serialized.mediaUrl, "", "DM history must not reveal the reusable storage URL");
  assert.equal(serialized.mediaId, "", "DM history must not reveal the storage media ID");
  assert.equal(serialized.viewOnceTokenKey, undefined, "DM history must never reveal the private access token");
  assert.equal(serialized.viewOnceAvailable, true);

  const senderOpen = await invoke(db, "sender", "POST", "/api/v2/messages/bravo/" + message.id + "/open", {});
  assert.equal(senderOpen.status, 404, "sender must not open the recipient's snap");

  const outsiderOpen = await invoke(db, "outsider", "POST", "/api/v2/messages/alpha/" + message.id + "/open", {});
  assert.equal(outsiderOpen.status, 404, "unrelated users must not open the snap");

  const opened = await invoke(db, "recipient", "POST", "/api/v2/messages/alpha/" + message.id + "/open", {});
  assert.equal(opened.status, 201);
  assert.match(opened.data.url, /viewOnceToken=/);
  const token = new URL(opened.data.url, "https://rizora.test").searchParams.get("viewOnceToken");
  assert.ok(token && token.length >= 64);
  assert.equal(opened.data.messageType, "image");
  assert.equal(validateViewOnceMediaToken(db, { id: "recipient" }, db.rzV2.media[0], token), true);
  assert.equal(validateViewOnceMediaToken(db, { id: "sender" }, db.rzV2.media[0], token), false);
  assert.equal(validateViewOnceMediaToken(db, { id: "recipient" }, { id: "different-media" }, token), false);
  assert.equal(validateViewOnceMediaToken(db, { id: "recipient" }, db.rzV2.media[0], "wrong-token"), false);
  assert.equal(mediaIsPublic(db, db.rzV2.media[0]), false, "view-once media must never become public through another media reference");

  const secondOpen = await invoke(db, "recipient", "POST", "/api/v2/messages/alpha/" + message.id + "/open", {});
  assert.equal(secondOpen.status, 410, "the same snap cannot be opened twice");

  const expiredDb = fixture();
  const expiredMessage = {
    id: "expired-message",
    fromUserId: "sender",
    toUserId: "recipient",
    messageType: "image",
    isViewOnce: true,
    mediaId: "media_snap_001",
    mediaUrl: db.rzV2.media[0].url,
    viewOnceOpenedAt: new Date(Date.now() - 120000).toISOString(),
    viewOnceClosedAt: null,
    viewOnceTokenKey: "expired-token"
  };
  expiredDb.rzV2.messages.push(expiredMessage);
  expiredDb.rzV2.viewOnceTokens["expired-token"] = {
    messageId: expiredMessage.id,
    mediaId: expiredMessage.mediaId,
    viewerId: "recipient",
    openedAt: expiredMessage.viewOnceOpenedAt,
    expiresAt: new Date(Date.now() - 1000).toISOString(),
    closedAt: null
  };
  assert.equal(validateViewOnceMediaToken(expiredDb, { id: "recipient" }, expiredDb.rzV2.media[0], "expired-token"), false);

  const closed = await invoke(db, "recipient", "POST", "/api/v2/messages/alpha/" + message.id + "/close", {});
  assert.equal(closed.status, 200);
  assert.equal(validateViewOnceMediaToken(db, { id: "recipient" }, db.rzV2.media[0], token), false);
  assert.ok(db.rzV2.messages[0].viewOnceClosedAt);

  const cloudinaryDb = fixture("cloudinary");
  const publicStorage = await invoke(cloudinaryDb, "sender", "POST", "/api/v2/messages/bravo", {
    mediaId: "media_snap_001",
    isViewOnce: true
  });
  assert.equal(publicStorage.status, 422, "view-once requires private Supabase media");

  const audioDb = fixture();
  audioDb.rzV2.media[0].mimeType = "audio/webm";
  const audioSnap = await invoke(audioDb, "sender", "POST", "/api/v2/messages/bravo", {
    mediaId: "media_snap_001",
    isViewOnce: true
  });
  assert.equal(audioSnap.status, 400, "voice/audio attachments cannot be sent as view-once snaps");

  const reusedDb = fixture();
  reusedDb.rzV2.messages.push({
    id: "previous-share",
    fromUserId: "sender",
    toUserId: "outsider",
    mediaId: "media_snap_001",
    mediaUrl: reusedDb.rzV2.media[0].url
  });
  const reused = await invoke(reusedDb, "sender", "POST", "/api/v2/messages/bravo", {
    mediaId: "media_snap_001",
    isViewOnce: true
  });
  assert.equal(reused.status, 409, "already shared media cannot be converted into a view-once snap");

  const normalDb = fixture();
  const ordinary = await invoke(normalDb, "sender", "POST", "/api/v2/messages/bravo", {
    mediaId: "media_snap_001"
  });
  assert.equal(ordinary.status, 201, "ordinary private media messages remain compatible");
  assert.equal(normalDb.rzV2.messages[0].isViewOnce, false);

  assert.equal(viewOnceMessageForMedia(db, db.rzV2.media[0]), message);
  console.log("RIZORA server-enforced view-once tests: PASS");
}

main().catch(error => {
  console.error("RIZORA server-enforced view-once tests: FAIL");
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
