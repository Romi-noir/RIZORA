"use strict";

const crypto = require("node:crypto");
const {
  getLiveKitConfig,
  liveKitRoomName,
  createLiveKitRoom,
  createParticipantToken,
  deleteLiveKitRoom
} = require("./rizora-livekit");

const CALL_RING_TTL_MS = 60 * 1000;
const MAX_GROUP_MEMBERS = 50;

function uid(prefix) {
  return String(prefix || "rz_") + crypto.randomBytes(10).toString("hex");
}

function ensure(db) {
  db.rzV2 = db.rzV2 || {};
  db.rzV2.groups = Array.isArray(db.rzV2.groups) ? db.rzV2.groups : [];
  db.rzV2.conversations = Array.isArray(db.rzV2.conversations) ? db.rzV2.conversations : [];
  db.rzV2.messages = Array.isArray(db.rzV2.messages) ? db.rzV2.messages : [];
  db.rzV2.blocks = Array.isArray(db.rzV2.blocks) ? db.rzV2.blocks : [];
  db.rzV2.calls = Array.isArray(db.rzV2.calls) ? db.rzV2.calls : [];
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.creatorProfiles = db.creatorProfiles || {};
}

async function readBody(req) {
  let raw = "";
  try {
    for await (const chunk of req) {
      raw += chunk.toString();
      if (raw.length > 1024 * 1024) {
        const error = new Error("Request body is too large.");
        error.status = 413;
        throw error;
      }
    }
  } catch (error) {
    if (error && error.status) throw error;
    const wrapped = new Error("Unable to read this request.");
    wrapped.status = 400;
    throw wrapped;
  }
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid JSON body.");
    return parsed;
  } catch (_) {
    const error = new Error("Invalid JSON body.");
    error.status = 400;
    throw error;
  }
}

function profile(db, user) {
  const details = db.creatorProfiles[user.id] || {};
  return {
    id: user.id,
    username: user.username || "",
    publicUsername: user.publicUsername || user.username || "",
    displayName: user.displayName || user.username || "RIZORA creator",
    avatarUrl: details.avatarUrl || user.avatarUrl || "",
    verified: user.verified === true || user.verificationStatus === "verified"
  };
}

function findActiveUser(db, value) {
  const key = String(value || "").trim().replace(/^@/, "").toLowerCase();
  if (!key) return null;
  return (db.users || []).find(user =>
    user &&
    user.status === "active" &&
    (String(user.id || "").toLowerCase() === key ||
      String(user.username || "").toLowerCase() === key ||
      String(user.publicUsername || "").toLowerCase() === key)
  ) || null;
}

function isBlocked(db, a, b) {
  return (db.rzV2.blocks || []).some(item =>
    (item.userId === a && item.targetUserId === b) ||
    (item.userId === b && item.targetUserId === a)
  );
}

function groupFor(db, id) {
  return db.rzV2.groups.find(group => group && group.id === id) || null;
}

function groupMember(group, userId) {
  return !!group && Array.isArray(group.members) && group.members.includes(userId);
}

function notify(db, userId, title, message, type, data) {
  db.notifications.unshift({
    id: uid("notif_"),
    userId,
    title,
    message,
    type: type || "message",
    read: false,
    createdAt: new Date().toISOString(),
    data: data || null
  });
  if (db.notifications.length > 10000) db.notifications.length = 10000;
}

function latestGroupMessage(db, groupId) {
  return db.rzV2.messages
    .filter(message => message && message.groupId === groupId && message.moderationHidden !== true)
    .slice()
    .sort((a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0))
    .pop() || null;
}

function groupSnapshot(db, group, userId, includeMessages) {
  const members = (Array.isArray(group.members) ? group.members : []).map(id => {
    const member = (db.users || []).find(user => user && user.id === id && user.status === "active");
    return member ? profile(db, member) : null;
  }).filter(Boolean);
  const allMessages = db.rzV2.messages.filter(message =>
    message && message.groupId === group.id && message.moderationHidden !== true
  );
  const unread = allMessages.filter(message =>
    message.fromUserId !== userId &&
    !(Array.isArray(message.readBy) && message.readBy.includes(userId))
  ).length;
  const lastMessage = latestGroupMessage(db, group.id);
  const result = {
    id: group.id,
    name: group.name,
    ownerId: group.ownerId || group.owner,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt || group.createdAt,
    members,
    memberCount: members.length,
    unread,
    lastMessage: lastMessage ? {
      id: lastMessage.id,
      text: lastMessage.text || "",
      messageType: lastMessage.messageType || "text",
      createdAt: lastMessage.createdAt,
      senderId: lastMessage.fromUserId || lastMessage.from || ""
    } : null
  };
  if (includeMessages) {
    result.messages = allMessages.slice(-200).map(message => Object.assign({}, message));
  }
  return result;
}

function participantToken(call, user, role) {
  const config = getLiveKitConfig();
  const room = call.roomName || liveKitRoomName(call.id);
  const participant = createParticipantToken(config, {
    room,
    userId: user.id,
    displayName: user.displayName || user.username || "RIZORA creator",
    role
  });
  return {
    serverUrl: config.wsUrl,
    roomName: room,
    identity: participant.identity,
    token: participant.token,
    expiresAt: participant.expiresAt
  };
}

function callSnapshot(db, call) {
  const caller = (db.users || []).find(user => user && user.id === call.callerId);
  const recipient = (db.users || []).find(user => user && user.id === call.recipientId);
  return Object.assign({}, call, {
    caller: caller ? profile(db, caller) : null,
    recipient: recipient ? profile(db, recipient) : null
  });
}

async function handleRizoraChatExtensions(ctx) {
  const { req, res, db, saveDB, getCurrentUser, sendJSON, sendError } = ctx;
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  const method = String(req.method || "GET").toUpperCase();

  if (!path.startsWith("/api/v2/groups") && !path.startsWith("/api/v2/calls")) return false;

  ensure(db);
  const user = getCurrentUser(db, req);
  if (!user) {
    sendError(res, 401, "Authentication required.");
    return true;
  }
  if (user.status !== "active") {
    sendError(res, 403, "This account cannot use messaging or calls right now.");
    return true;
  }

  if (path === "/api/v2/groups" && method === "GET") {
    const groups = db.rzV2.groups
      .filter(group => groupMember(group, user.id))
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .slice(0, 100)
      .map(group => groupSnapshot(db, group, user.id, false));
    sendJSON(res, 200, { success: true, groups });
    return true;
  }

  if (path === "/api/v2/groups" && method === "POST") {
    if (user.postingRestricted === true) {
      sendError(res, 403, "Your account cannot create new conversations right now.");
      return true;
    }
    let body;
    try { body = await readBody(req); } catch (error) {
      sendError(res, error.status || 400, error.message);
      return true;
    }
    const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 80);
    if (!name) {
      sendError(res, 400, "Give your group a name.");
      return true;
    }
    const requested = Array.isArray(body.members) ? body.members : [];
    if (!requested.length) {
      sendError(res, 400, "Add at least one creator to start a group.");
      return true;
    }
    const resolved = [];
    for (const entry of requested.slice(0, MAX_GROUP_MEMBERS)) {
      const member = findActiveUser(db, entry);
      if (!member) {
        sendError(res, 404, "A creator could not be found: " + String(entry || "").replace(/^@/, "").slice(0, 40));
        return true;
      }
      if (member.id !== user.id && !resolved.includes(member.id)) resolved.push(member.id);
    }
    if (!resolved.length) {
      sendError(res, 400, "Add at least one other creator.");
      return true;
    }
    const members = [user.id].concat(resolved).slice(0, MAX_GROUP_MEMBERS);
    const now = new Date().toISOString();
    const group = {
      id: uid("group_"),
      owner: user.id,
      ownerId: user.id,
      name,
      members,
      createdAt: now,
      updatedAt: now
    };
    db.rzV2.groups.push(group);
    db.rzV2.conversations.push({
      id: group.id,
      groupId: group.id,
      members: members.slice(),
      createdAt: now,
      updatedAt: now
    });
    resolved.forEach(memberId => notify(
      db,
      memberId,
      "You were added to a group",
      (user.displayName || user.username || "A creator") + " added you to " + name + ".",
      "group_message",
      { groupId: group.id }
    ));
    saveDB(db);
    sendJSON(res, 201, { success: true, group: groupSnapshot(db, group, user.id, true) });
    return true;
  }

  const groupMatch = path.match(/^\/api\/v2\/groups\/([^/]+)(?:\/(messages|members|leave))?$/);
  if (groupMatch) {
    let groupId;
    try { groupId = decodeURIComponent(groupMatch[1]); } catch (_) {
      sendError(res, 400, "Invalid group identifier.");
      return true;
    }
    const action = groupMatch[2] || "";
    const group = groupFor(db, groupId);
    if (!group || !groupMember(group, user.id)) {
      sendError(res, 404, "Group not found.");
      return true;
    }

    if (!action && method === "GET") {
      sendJSON(res, 200, { success: true, group: groupSnapshot(db, group, user.id, false) });
      return true;
    }

    if (action === "messages" && method === "GET") {
      const messages = db.rzV2.messages.filter(message =>
        message && message.groupId === group.id && message.moderationHidden !== true
      ).slice(-200);
      let changed = false;
      messages.forEach(message => {
        message.readBy = Array.isArray(message.readBy) ? message.readBy : [];
        if (message.fromUserId !== user.id && !message.readBy.includes(user.id)) {
          message.readBy.push(user.id);
          changed = true;
        }
      });
      if (changed) saveDB(db);
      sendJSON(res, 200, {
        success: true,
        group: groupSnapshot(db, group, user.id, false),
        messages: messages.map(message => Object.assign({}, message))
      });
      return true;
    }

    if (action === "messages" && method === "POST") {
      if (user.postingRestricted === true) {
        sendError(res, 403, "Your account cannot send messages right now.");
        return true;
      }
      let body;
      try { body = await readBody(req); } catch (error) {
        sendError(res, error.status || 400, error.message);
        return true;
      }
      const text = String(body.text || "").trim().slice(0, 2000);
      const mediaId = String(body.mediaId || "").trim().slice(0, 160);
      const media = mediaId
        ? (db.rzV2.media || []).find(item => item && item.id === mediaId && item.ownerId === user.id)
        : null;
      if (mediaId && !media) {
        sendError(res, 404, "Message attachment not found.");
        return true;
      }
      if (!text && !media) {
        sendError(res, 400, "Write a message or attach media.");
        return true;
      }
      const replyTo = String(body.replyTo || "").trim().slice(0, 120);
      if (replyTo && !db.rzV2.messages.some(message =>
        message && message.id === replyTo && message.groupId === group.id
      )) {
        sendError(res, 404, "The reply belongs to a different conversation or is no longer available.");
        return true;
      }
      const mime = String(media && media.mimeType || "").toLowerCase();
      const messageType = media
        ? mime.indexOf("audio/") === 0 ? "voice"
          : mime.indexOf("image/") === 0 ? "image"
            : mime.indexOf("video/") === 0 ? "video" : "file"
        : "text";
      const message = {
        id: uid("msg_"),
        groupId: group.id,
        fromUserId: user.id,
        toUserId: null,
        text,
        mediaId: media ? media.id : "",
        mediaUrl: media ? media.url : "",
        mimeType: media ? media.mimeType : "",
        messageType,
        replyTo: replyTo || null,
        readBy: [user.id],
        reactions: {},
        createdAt: new Date().toISOString()
      };
      db.rzV2.messages.push(message);
      group.updatedAt = message.createdAt;
      group.members.filter(memberId => memberId !== user.id).forEach(memberId => notify(
        db,
        memberId,
        group.name,
        (user.displayName || user.username || "A creator") + ": " +
          (text || (messageType === "voice" ? "Voice message" : messageType === "image" ? "Photo" : messageType === "video" ? "Video" : "Attachment")),
        "group_message",
        { groupId: group.id, messageId: message.id, senderId: user.id }
      ));
      saveDB(db);
      sendJSON(res, 201, { success: true, message });
      return true;
    }

    if (action === "members" && method === "POST") {
      if ((group.ownerId || group.owner) !== user.id) {
        sendError(res, 403, "Only the group owner can add members.");
        return true;
      }
      let body;
      try { body = await readBody(req); } catch (error) {
        sendError(res, error.status || 400, error.message);
        return true;
      }
      const requested = Array.isArray(body.members) ? body.members : [];
      if (!requested.length) {
        sendError(res, 400, "Choose at least one creator to add.");
        return true;
      }
      const added = [];
      for (const entry of requested.slice(0, MAX_GROUP_MEMBERS)) {
        const member = findActiveUser(db, entry);
        if (!member) {
          sendError(res, 404, "A creator could not be found: " + String(entry || "").replace(/^@/, "").slice(0, 40));
          return true;
        }
        if (!group.members.includes(member.id) && group.members.length < MAX_GROUP_MEMBERS) {
          group.members.push(member.id);
          added.push(member);
        }
      }
      group.updatedAt = new Date().toISOString();
      const conversation = db.rzV2.conversations.find(item => item.id === group.id);
      if (conversation) conversation.members = group.members.slice();
      added.forEach(member => notify(db, member.id, "You were added to a group", "You are now a member of " + group.name + ".", "group_message", { groupId: group.id }));
      saveDB(db);
      sendJSON(res, 200, { success: true, group: groupSnapshot(db, group, user.id, false) });
      return true;
    }

    if (action === "leave" && method === "POST") {
      if ((group.ownerId || group.owner) === user.id) {
        sendError(res, 409, "Transfer group ownership before leaving this group.");
        return true;
      }
      group.members = group.members.filter(memberId => memberId !== user.id);
      const conversation = db.rzV2.conversations.find(item => item.id === group.id);
      if (conversation) conversation.members = group.members.slice();
      group.updatedAt = new Date().toISOString();
      saveDB(db);
      sendJSON(res, 200, { success: true, left: true });
      return true;
    }

    sendError(res, 405, "This group action is not supported.");
    return true;
  }

  if (path === "/api/v2/calls" && method === "GET") {
    const now = Date.now();
    let changed = false;
    db.rzV2.calls.forEach(call => {
      if (call.status === "ringing" && Date.parse(call.createdAt || "") + CALL_RING_TTL_MS <= now) {
        call.status = "missed";
        call.endedAt = new Date(now).toISOString();
        changed = true;
        notify(db, call.callerId, "Missed call", "Your audio/video call was not answered.", "call", { callId: call.id, status: "missed" });
      }
    });
    if (changed) saveDB(db);
    const calls = db.rzV2.calls
      .filter(call => call.callerId === user.id || call.recipientId === user.id)
      .filter(call => call.status === "ringing" || call.status === "active" ||
        Date.parse(call.endedAt || call.createdAt || "") > now - 10 * 60 * 1000)
      .slice()
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
      .slice(0, 30)
      .map(call => callSnapshot(db, call));
    sendJSON(res, 200, { success: true, calls });
    return true;
  }

  if (path === "/api/v2/calls" && method === "POST") {
    if (user.postingRestricted === true) {
      sendError(res, 403, "Your account cannot start calls right now.");
      return true;
    }
    let body;
    try { body = await readBody(req); } catch (error) {
      sendError(res, error.status || 400, error.message);
      return true;
    }
    const target = findActiveUser(db, body.recipient || body.username || body.userId);
    const callType = String(body.type || "audio").toLowerCase();
    if (!target) {
      sendError(res, 404, "The creator you are calling could not be found.");
      return true;
    }
    if (target.id === user.id) {
      sendError(res, 400, "You cannot call your own account.");
      return true;
    }
    if (!["audio", "video"].includes(callType)) {
      sendError(res, 400, "Choose an audio or video call.");
      return true;
    }
    if (isBlocked(db, user.id, target.id)) {
      sendError(res, 403, "This call is unavailable because one of the accounts has blocked the other.");
      return true;
    }
    const activeCall = db.rzV2.calls.find(call =>
      call.status === "ringing" || call.status === "active"
        ? (call.callerId === user.id || call.recipientId === user.id ||
          call.callerId === target.id || call.recipientId === target.id)
        : false
    );
    if (activeCall) {
      sendError(res, 409, "One of these creators is already in a call.");
      return true;
    }
    let config;
    try { config = getLiveKitConfig(); } catch (error) {
      sendError(res, error.status || 503, "Calls are temporarily unavailable. Please try again shortly.");
      return true;
    }
    const call = {
      id: uid("call_"),
      callerId: user.id,
      recipientId: target.id,
      callType,
      status: "ringing",
      createdAt: new Date().toISOString(),
      roomName: "",
      acceptedAt: null,
      endedAt: null
    };
    try {
      call.roomName = await createLiveKitRoom(call.id, { config });
      const credentials = participantToken(call, user, "host");
      db.rzV2.calls.push(call);
      notify(
        db,
        target.id,
        callType === "video" ? "Incoming video call" : "Incoming audio call",
        (user.displayName || user.username || "A creator") + " is calling you.",
        "call",
        { callId: call.id, callType, callerId: user.id }
      );
      saveDB(db);
      sendJSON(res, 201, {
        success: true,
        call: callSnapshot(db, call),
        credentials
      });
    } catch (error) {
      try { await deleteLiveKitRoom(call.id, { config }); } catch (_) {}
      sendError(res, error && error.status || 503, "RIZORA could not start this call. Check your connection and try again.");
    }
    return true;
  }

  const callRoute = path.match(/^\/api\/v2\/calls\/([^/]+)\/(accept|reject|end|token)$/);
  if (callRoute && method === "POST") {
    let callId;
    try { callId = decodeURIComponent(callRoute[1]); } catch (_) {
      sendError(res, 400, "Invalid call identifier.");
      return true;
    }
    const call = db.rzV2.calls.find(item => item.id === callId);
    if (!call || (call.callerId !== user.id && call.recipientId !== user.id)) {
      sendError(res, 404, "Call not found.");
      return true;
    }
    const action = callRoute[2];

    if (action === "accept") {
      if (call.recipientId !== user.id) {
        sendError(res, 403, "Only the invited creator can accept this call.");
        return true;
      }
      if (call.status !== "ringing" || Date.parse(call.createdAt || "") + CALL_RING_TTL_MS <= Date.now()) {
        if (call.status === "ringing") {
          call.status = "missed";
          call.endedAt = new Date().toISOString();
          saveDB(db);
        }
        sendError(res, 410, "This call is no longer available.");
        return true;
      }
      if (isBlocked(db, call.callerId, call.recipientId)) {
        call.status = "rejected";
        call.endedAt = new Date().toISOString();
        saveDB(db);
        sendError(res, 403, "This call is no longer available.");
        return true;
      }
      try {
        const credentials = participantToken(call, user, "guest");
        call.status = "active";
        call.acceptedAt = new Date().toISOString();
        notify(db, call.callerId, "Call answered", (user.displayName || user.username || "A creator") + " answered your call.", "call", { callId: call.id, status: "active" });
        saveDB(db);
        sendJSON(res, 200, { success: true, call: callSnapshot(db, call), credentials });
      } catch (_) {
        sendError(res, 503, "RIZORA could not connect this call. Try again.");
      }
      return true;
    }

    if (action === "reject") {
      if (call.recipientId !== user.id || call.status !== "ringing") {
        sendError(res, 409, "This call can no longer be declined.");
        return true;
      }
      call.status = "rejected";
      call.endedAt = new Date().toISOString();
      notify(db, call.callerId, "Call declined", (user.displayName || user.username || "A creator") + " declined your call.", "call", { callId: call.id, status: "rejected" });
      saveDB(db);
      try { await deleteLiveKitRoom(call.id); } catch (_) { call.cleanupPending = true; saveDB(db); }
      sendJSON(res, 200, { success: true, call: callSnapshot(db, call) });
      return true;
    }

    if (action === "end") {
      if (!["ringing", "active"].includes(call.status)) {
        sendJSON(res, 200, { success: true, call: callSnapshot(db, call), alreadyEnded: true });
        return true;
      }
      call.status = "ended";
      call.endedAt = new Date().toISOString();
      const otherId = call.callerId === user.id ? call.recipientId : call.callerId;
      notify(db, otherId, "Call ended", "Your RIZORA call has ended.", "call", { callId: call.id, status: "ended" });
      saveDB(db);
      try { await deleteLiveKitRoom(call.id); } catch (_) { call.cleanupPending = true; saveDB(db); }
      sendJSON(res, 200, { success: true, call: callSnapshot(db, call) });
      return true;
    }

    if (action === "token") {
      if (call.status !== "active") {
        sendError(res, 409, "Accept the call before connecting.");
        return true;
      }
      try {
        const role = call.callerId === user.id ? "host" : "guest";
        sendJSON(res, 200, { success: true, call: callSnapshot(db, call), credentials: participantToken(call, user, role) });
      } catch (_) {
        sendError(res, 503, "RIZORA could not refresh the secure call connection.");
      }
      return true;
    }
  }

  sendError(res, 405, "This messaging or call action is not supported.");
  return true;
}

module.exports = {
  handleRizoraChatExtensions,
  CALL_RING_TTL_MS,
  MAX_GROUP_MEMBERS
};
