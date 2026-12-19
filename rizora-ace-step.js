"use strict";

const QUEUE_BASE_URL = "https://queue.fal.run/";
const MAX_AUDIO_BYTES = 64 * 1024 * 1024;
const MUSIC_MODELS = Object.freeze({
  ace_step_beat: "fal-ai/ace-step/prompt-to-audio",
  ace_step_song: "fal-ai/ace-step",
  minimax_music_3: "minimax/music-3"
});
const AUDIO_MIME_EXTENSIONS = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "webm"
};

function aceStepError(status, message) {
  return Object.assign(new Error(message), { status });
}

function getApiKey(env) {
  return String((env || process.env).FAL_KEY || "").trim();
}

function isAceStepConfigured(env) {
  return Boolean(getApiKey(env));
}

function resolveMusicModel(modelKey) {
  const key = String(modelKey || "ace_step_beat").trim();
  if (Object.prototype.hasOwnProperty.call(MUSIC_MODELS, key)) return { key, id: MUSIC_MODELS[key] };
  const entry = Object.entries(MUSIC_MODELS).find(function (item) { return item[1] === key; });
  if (entry) return { key: entry[0], id: entry[1] };
  throw aceStepError(400, "Choose a supported RIZORA music generation mode.");
}

function validateRequestId(requestId) {
  const value = String(requestId || "").trim();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(value)) {
    throw aceStepError(502, "The music generation service returned an invalid request reference.");
  }
  return value;
}

function allowFalAudioUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch (_) {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return host === "storage.googleapis.com" ||
    host === "fal.media" ||
    host.endsWith(".fal.media");
}

function falErrorMessage(payload) {
  const detail = payload && (payload.detail || payload.error || payload.message);
  if (typeof detail === "string" && detail.trim()) return detail.trim().slice(0, 240);
  if (Array.isArray(detail)) return detail.map(function (item) { return item && item.msg || ""; }).filter(Boolean).join(" ").slice(0, 240);
  return "";
}

async function fetchFalJson(url, options, settings) {
  const fetchImpl = settings && settings.fetch ? settings.fetch : global.fetch;
  if (typeof fetchImpl !== "function") throw aceStepError(503, "Music generation is not available on this server.");
  const apiKey = getApiKey(settings && settings.env);
  if (!apiKey) throw aceStepError(503, "RIZORA AI music generation is not configured yet.");

  let response;
  try {
    response = await fetchImpl(url, Object.assign({}, options || {}, {
      headers: Object.assign({}, options && options.headers || {}, {
        Authorization: "Key " + apiKey
      }),
      signal: options && options.signal ? options.signal : AbortSignal.timeout(30000)
    }));
  } catch (_) {
    throw aceStepError(503, "The music generation service could not be reached. Try again shortly.");
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 400 || response.status === 422) {
      throw aceStepError(422, falErrorMessage(payload) || "This music request could not be accepted. Check the lyrics and description, then try again.");
    }
    if (response.status === 429) throw aceStepError(429, "Music generation is busy. Try again shortly.");
    if (response.status === 401 || response.status === 403) {
      throw aceStepError(503, "RIZORA's music-generation credentials were rejected. Check the server configuration.");
    }
    throw aceStepError(503, "The music generation service could not complete the request.");
  }
  return payload;
}

function buildMusicInput(model, options) {
  const prompt = String(options.prompt || "").trim().slice(0, 1600);
  const lyrics = String(options.lyrics || "").trim().slice(0, 7000);
  const duration = Math.round(Number(options.durationSeconds) || 0);
  const maxDuration = model.key === "minimax_music_3" ? 300 : 240;
  const minDuration = model.key === "minimax_music_3" ? 1 : 5;
  if (prompt.length < 8) throw aceStepError(400, "Describe the music you want in at least 8 characters.");
  if (!Number.isFinite(duration) || duration < minDuration || duration > maxDuration) {
    throw aceStepError(400, "Choose a supported music duration for this generation mode.");
  }

  if (model.key === "ace_step_beat") {
    return {
      prompt,
      instrumental: true,
      duration,
      enable_safety_checker: true
    };
  }

  if (lyrics.length < 20) {
    throw aceStepError(400, "Add your lyrics or use NOIR to draft them before generating a song.");
  }

  if (model.key === "ace_step_song") {
    return {
      tags: prompt,
      lyrics,
      duration,
      enable_safety_checker: true
    };
  }

  return {
    prompt,
    lyrics,
    duration,
    num_inference_steps: 30,
    guidance_scale: 1.7,
    enable_safety_checker: true
  };
}

async function submitMusicRequest(options, settings) {
  options = options || {};
  const model = resolveMusicModel(options.modelKey || options.modelId);
  const input = buildMusicInput(model, options);
  const payload = await fetchFalJson(QUEUE_BASE_URL + model.id, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  }, settings);
  const requestId = validateRequestId(payload.request_id);
  return {
    requestId,
    modelKey: model.key,
    modelId: model.id,
    queuePosition: Number.isFinite(Number(payload.queue_position)) ? Number(payload.queue_position) : null
  };
}

async function getMusicRequestStatus(modelKey, requestId, settings) {
  const model = resolveMusicModel(modelKey);
  const safeId = validateRequestId(requestId);
  return fetchFalJson(QUEUE_BASE_URL + model.id + "/requests/" + encodeURIComponent(safeId) + "/status", {
    method: "GET"
  }, settings);
}

async function getMusicRequestResult(modelKey, requestId, settings) {
  const model = resolveMusicModel(modelKey);
  const safeId = validateRequestId(requestId);
  return fetchFalJson(QUEUE_BASE_URL + model.id + "/requests/" + encodeURIComponent(safeId), {
    method: "GET"
  }, settings);
}

async function downloadAceStepAudio(file, settings) {
  const fileUrl = typeof file === "string" ? file : file && file.url;
  if (!allowFalAudioUrl(fileUrl)) {
    throw aceStepError(502, "The music service returned an unsupported audio file.");
  }
  const fetchImpl = settings && settings.fetch ? settings.fetch : global.fetch;
  if (typeof fetchImpl !== "function") throw aceStepError(503, "Audio download is not available on this server.");

  let response;
  try {
    response = await fetchImpl(fileUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(60000)
    });
  } catch (_) {
    throw aceStepError(503, "The generated track could not be downloaded. Check again shortly.");
  }
  if (!response.ok) throw aceStepError(502, "The generated track could not be downloaded.");
  if (response.url && !allowFalAudioUrl(response.url)) {
    throw aceStepError(502, "The music service returned an unsupported audio location.");
  }

  const responseContentType = String(response.headers && response.headers.get("content-type") || "")
    .split(";")[0].trim().toLowerCase();
  const declaredContentType = String(file && file.content_type || "").split(";")[0].trim().toLowerCase();
  const contentType = responseContentType && responseContentType !== "application/octet-stream"
    ? responseContentType
    : declaredContentType || responseContentType;
  const fileName = String(file && file.file_name || "").trim();
  const pathName = (() => {
    try { return new URL(fileUrl).pathname; } catch (_) { return ""; }
  })();
  const extension = (fileName || pathName).toLowerCase().match(/\.(wav|mp3|m4a|ogg|webm)(?:$|\?)/);
  let mimeType = contentType;
  if (mimeType === "audio/x-wav") mimeType = "audio/wav";
  if (!AUDIO_MIME_EXTENSIONS[mimeType] && (mimeType === "application/octet-stream" || !mimeType) && extension) {
    mimeType = extension[1] === "wav" ? "audio/wav" :
      extension[1] === "mp3" ? "audio/mpeg" :
      extension[1] === "m4a" ? "audio/mp4" :
      "audio/" + extension[1];
  }
  if (!AUDIO_MIME_EXTENSIONS[mimeType]) {
    throw aceStepError(502, "The generated track uses an unsupported audio format.");
  }

  const declaredSize = Number(response.headers && response.headers.get("content-length"));
  const providerSize = Number(file && file.file_size);
  if ((Number.isFinite(declaredSize) && declaredSize > MAX_AUDIO_BYTES) ||
      (Number.isFinite(providerSize) && providerSize > MAX_AUDIO_BYTES)) {
    throw aceStepError(413, "The generated track exceeds RIZORA's 64 MB audio limit.");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) {
    throw aceStepError(413, "The generated track is empty or exceeds RIZORA's 64 MB audio limit.");
  }

  const ext = AUDIO_MIME_EXTENSIONS[mimeType];
  const safeBaseName = (fileName || "rizora-generated-track." + ext)
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .slice(0, 100);
  const filename = /\.[A-Za-z0-9]{2,5}$/.test(safeBaseName)
    ? safeBaseName.replace(/\.[A-Za-z0-9]{2,5}$/, "." + ext)
    : safeBaseName + "." + ext;

  return { buffer, mimeType, filename };
}

// Backward-compatible wrappers for the original ACE-Step instrumental route.
function submitAceStepRequest(options, settings) {
  return submitMusicRequest(Object.assign({}, options, { modelKey: "ace_step_beat" }), settings);
}
function getAceStepRequestStatus(requestId, settings) {
  return getMusicRequestStatus("ace_step_beat", requestId, settings);
}
function getAceStepRequestResult(requestId, settings) {
  return getMusicRequestResult("ace_step_beat", requestId, settings);
}

module.exports = {
  MUSIC_MODELS,
  isAceStepConfigured,
  resolveMusicModel,
  submitMusicRequest,
  getMusicRequestStatus,
  getMusicRequestResult,
  submitAceStepRequest,
  getAceStepRequestStatus,
  getAceStepRequestResult,
  downloadAceStepAudio,
  allowFalAudioUrl
};
