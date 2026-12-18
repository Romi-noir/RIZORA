"use strict";

const crypto = require("node:crypto");

const TOKEN_TTL_SECONDS = 60 * 60;
const LIVEKIT_SOURCE_PERMISSIONS = ["camera", "microphone", "screen_share", "screen_share_audio"];

function b64url(value) {
  return Buffer.from(value).toString("base64url");
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function getLiveKitConfig(env) {
  const source = env || process.env;
  const wsUrl = String(source.LIVEKIT_URL || "").trim();
  const apiKey = String(source.LIVEKIT_API_KEY || "").trim();
  const apiSecret = String(source.LIVEKIT_API_SECRET || "").trim();

  if (!wsUrl || !apiKey || !apiSecret) {
    const error = new Error("Live broadcasting is not configured. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET to the RIZORA server environment.");
    error.code = "LIVEKIT_NOT_CONFIGURED";
    error.status = 503;
    throw error;
  }

  let parsed;
  try {
    parsed = new URL(wsUrl);
  } catch (_) {
    throw new Error("LIVEKIT_URL must be a valid LiveKit WebSocket URL.");
  }

  if (!["wss:", "ws:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("LIVEKIT_URL must use wss:// (or ws://localhost for local development) without credentials or query parameters.");
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  if (parsed.protocol === "ws:" && !localHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error("LIVEKIT_URL must use a secure wss:// connection outside local development.");
  }

  return { wsUrl: parsed.toString().replace(/\/$/, ""), apiKey, apiSecret };
}

function isLiveKitConfigured(env) {
  try {
    getLiveKitConfig(env);
    return true;
  } catch (_) {
    return false;
  }
}

function liveKitRoomName(liveId) {
  const value = String(liveId || "").trim();
  if (!value) throw new Error("A Live Space ID is required.");
  return "rz_" + sha256(value).slice(0, 48);
}

function createJwt(config, claims) {
  if (!config || !config.apiKey || !config.apiSecret) throw new Error("LiveKit credentials are unavailable.");
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const payload = Object.assign({
    iss: config.apiKey,
    nbf: now - 5,
    exp: now + TOKEN_TTL_SECONDS,
    jti: crypto.randomUUID()
  }, claims || {});
  const unsigned = b64url(JSON.stringify(header)) + "." + b64url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", config.apiSecret).update(unsigned).digest("base64url");
  return unsigned + "." + signature;
}

function createParticipantToken(config, options) {
  const settings = options || {};
  const room = String(settings.room || "").trim();
  const userId = String(settings.userId || "").trim();
  const displayName = String(settings.displayName || "RIZORA creator").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64) || "RIZORA creator";
  const role = String(settings.role || "").toLowerCase();

  if (!room || !userId) throw new Error("LiveKit room and participant identity are required.");
  if (!["host", "guest", "viewer"].includes(role)) throw new Error("Invalid Live Space participant role.");

  const canPublish = role !== "viewer";
  const identity = "u_" + sha256(userId).slice(0, 24) + "_" + crypto.randomBytes(5).toString("hex");
  const grants = {
    room,
    roomJoin: true,
    canPublish,
    canSubscribe: true,
    canPublishData: canPublish
  };
  if (canPublish) grants.canPublishSources = LIVEKIT_SOURCE_PERMISSIONS;

  const token = createJwt(config, {
    sub: identity,
    name: displayName,
    metadata: JSON.stringify({ role }),
    video: grants
  });

  return {
    token,
    identity,
    role,
    expiresAt: new Date((Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS) * 1000).toISOString()
  };
}

function createRoomControlToken(config) {
  return createJwt(config, {
    sub: "rizora-live-control",
    video: { roomCreate: true }
  });
}

function liveKitHttpBase(wsUrl) {
  const parsed = new URL(wsUrl);
  parsed.protocol = parsed.protocol === "wss:" ? "https:" : "http:";
  parsed.pathname = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.origin;
}

async function createLiveKitRoom(liveId, options) {
  const settings = options || {};
  const config = settings.config || getLiveKitConfig(settings.env);
  const fetchImpl = settings.fetch || global.fetch;
  if (typeof fetchImpl !== "function") throw new Error("The server fetch API is unavailable.");
  const room = liveKitRoomName(liveId);
  const token = createRoomControlToken(config);
  const response = await fetchImpl(liveKitHttpBase(config.wsUrl) + "/twirp/livekit.RoomService/CreateRoom", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: room,
      emptyTimeout: 300,
      departureTimeout: 30
    }),
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
  });
  if (response.ok) return room;
  if (response.status === 409) return room;
  throw new Error("LiveKit could not create the broadcast room (HTTP " + response.status + ").");
}

async function deleteLiveKitRoom(liveId, options) {
  const settings = options || {};
  const config = settings.config || getLiveKitConfig(settings.env);
  const fetchImpl = settings.fetch || global.fetch;
  if (typeof fetchImpl !== "function") throw new Error("The server fetch API is unavailable.");
  const room = liveKitRoomName(liveId);
  const token = createRoomControlToken(config);
  const response = await fetchImpl(liveKitHttpBase(config.wsUrl) + "/twirp/livekit.RoomService/DeleteRoom", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ room }),
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
  });
  if (response.ok || response.status === 404) return true;
  throw new Error("LiveKit could not close the Live Space room (HTTP " + response.status + ").");
}

module.exports = {
  TOKEN_TTL_SECONDS,
  LIVEKIT_SOURCE_PERMISSIONS,
  getLiveKitConfig,
  isLiveKitConfigured,
  liveKitRoomName,
  createParticipantToken,
  createRoomControlToken,
  liveKitHttpBase,
  createLiveKitRoom,
  deleteLiveKitRoom
};
