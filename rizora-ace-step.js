"use strict";

const QUEUE_BASE_URL = "https://queue.fal.run/";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const AUDIO_MIME_EXTENSIONS = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "webm"
};
const MODEL_PATHS = Object.freeze({
  "noir-fast": "fal-ai/ace-step/prompt-to-audio",
  "noir-lyrics": "fal-ai/ace-step",
  "noir-song-pro": "fal-ai/minimax-music/v2.6"
});

function aceStepError(status, message) {
  return Object.assign(new Error(message), { status });
}

function getApiKey(env) {
  return String((env || process.env).FAL_KEY || "").trim();
}

function isAceStepConfigured(env) {
  return Boolean(getApiKey(env));
}

function modelPath(modelId) {
  const id = String(modelId || "noir-fast").trim();
  const path = MODEL_PATHS[id];
  if (!path) throw aceStepError(400, "Choose a supported RIZORA music engine.");
  return path;
}

function modelLabel(modelId) {
  if (modelId === "noir-song-pro") return "NOIR Song Pro";
  if (modelId === "noir-lyrics") return "NOIR Lyrics Engine";
  return "NOIR Fast";
}

function validateRequestId(requestId, invalidStatus) {
  const value = String(requestId || "").trim();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(value)) {
    const status = Number(invalidStatus) || 400;
    throw aceStepError(status, status === 400
      ? "The music generation request is invalid. Start a new track."
      : "The music service returned an invalid generation request. Start a new track.");
  }
  return value;
}

function allowFalAudioUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch (_) { return false; }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return host === "storage.googleapis.com" || host === "fal.media" || host.endsWith(".fal.media");
}

function falErrorMessage(payload) {
  const detail = payload && (payload.detail || payload.error || payload.message);
  if (typeof detail === "string" && detail.trim()) return detail.trim().slice(0, 240);
  if (Array.isArray(detail)) return detail.map(item => item && (item.msg || item.message)).filter(Boolean).join("; ").slice(0, 240);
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
      headers: Object.assign({}, options && options.headers || {}, { Authorization: "Key " + apiKey }),
      signal: options && options.signal ? options.signal : AbortSignal.timeout(25000)
    }));
  } catch (_) {
    throw aceStepError(503, "The music generation service could not be reached. Try again shortly.");
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 422) throw aceStepError(422, falErrorMessage(payload) || "This music request could not be accepted. Adjust it and try again.");
    if (response.status === 429) throw aceStepError(429, "Music generation is busy. Try again shortly.");
    if (response.status === 402) throw aceStepError(503, "The selected music engine has no available generation balance.");
    if (response.status === 401 || response.status === 403) throw aceStepError(503, "The optional external music engine is unavailable. RIZORA's self-hosted Audio Engine remains available for music drafts.");
    throw aceStepError(503, "The music generation service could not complete the request.");
  }
  return payload;
}

function buildModelInput(options, selectedModel) {
  const prompt = String(options.prompt || "").trim().slice(0, 2000);
  const lyrics = String(options.lyrics || "").trim().slice(0, 3500);
  const instrumental = options.instrumental === true;
  const duration = Math.round(Number(options.durationSeconds) || 0);
  if (prompt.length < (selectedModel === "noir-song-pro" ? 10 : 8)) {
    throw aceStepError(400, "Describe the music you want in at least 10 characters.");
  }
  if (duration < 5 || duration > 240) throw aceStepError(400, "Choose a duration between 5 and 240 seconds.");

  if (selectedModel === "noir-lyrics" && !instrumental && lyrics.length < 8) {
    throw aceStepError(400, "Add your lyrics or choose NOIR Song Pro to create a complete song from your prompt.");
  }

  if (selectedModel === "noir-song-pro") {
    return {
      endpoint: MODEL_PATHS[selectedModel],
      modelId: selectedModel,
      falModelId: MODEL_PATHS[selectedModel],
      input: {
        prompt,
        lyrics,
        lyrics_optimizer: !instrumental && !lyrics,
        is_instrumental: instrumental,
        enable_safety_checker: true,
        audio_setting: { sample_rate: 44100, bitrate: 256000, format: "mp3" }
      }
    };
  }

  if (selectedModel === "noir-lyrics" || (!instrumental && lyrics)) {
    return {
      endpoint: MODEL_PATHS["noir-lyrics"],
      modelId: "noir-lyrics",
      falModelId: MODEL_PATHS["noir-lyrics"],
      input: {
        tags: prompt,
        lyrics: instrumental ? "[inst]" : lyrics,
        duration,
        enable_safety_checker: true,
        number_of_steps: 27
      }
    };
  }

  return {
    endpoint: MODEL_PATHS["noir-fast"],
    modelId: "noir-fast",
    falModelId: MODEL_PATHS["noir-fast"],
    input: { prompt, instrumental, duration, enable_safety_checker: true, number_of_steps: 27 }
  };
}

async function submitAceStepRequest(options, settings) {
  const selectedModel = String(options && options.modelId || "noir-fast");
  const request = buildModelInput(options || {}, selectedModel);
  const url = QUEUE_BASE_URL + request.endpoint;
  const payload = await fetchFalJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request.input)
  }, settings);
  const requestId = validateRequestId(payload.request_id, 502);
  return {
    requestId,
    modelId: request.modelId,
    falModelId: request.falModelId,
    modelLabel: modelLabel(request.modelId),
    queuePosition: Number.isFinite(Number(payload.queue_position)) ? Number(payload.queue_position) : null
  };
}

function requestUrl(requestId, modelId, suffix) {
  const safeId = validateRequestId(requestId);
  const path = modelPath(modelId || "noir-fast");
  return QUEUE_BASE_URL + path + "/requests/" + encodeURIComponent(safeId) + (suffix || "");
}

async function getAceStepRequestStatus(requestId, modelId, settings) {
  // Backward-compatible argument shape: (requestId, settings).
  if (modelId && typeof modelId === "object") { settings = modelId; modelId = "noir-fast"; }
  return fetchFalJson(requestUrl(requestId, modelId, "/status"), { method: "GET" }, settings);
}

async function getAceStepRequestResult(requestId, modelId, settings) {
  if (modelId && typeof modelId === "object") { settings = modelId; modelId = "noir-fast"; }
  return fetchFalJson(requestUrl(requestId, modelId, ""), { method: "GET" }, settings);
}

async function downloadAceStepAudio(file, settings) {
  const fileUrl = typeof file === "string" ? file : file && file.url;
  if (!allowFalAudioUrl(fileUrl)) throw aceStepError(502, "The music service returned an unsupported audio file.");
  const fetchImpl = settings && settings.fetch ? settings.fetch : global.fetch;
  if (typeof fetchImpl !== "function") throw aceStepError(503, "Audio download is not available on this server.");

  let response;
  try {
    response = await fetchImpl(fileUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(45000)
    });
  } catch (_) {
    throw aceStepError(503, "The generated track could not be downloaded. Check again shortly.");
  }
  if (!response.ok) throw aceStepError(502, "The generated track could not be downloaded.");
  if (response.url && !allowFalAudioUrl(response.url)) throw aceStepError(502, "The music service returned an unsupported audio location.");

  const responseContentType = String(response.headers && response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const declaredContentType = String(file && file.content_type || "").split(";")[0].trim().toLowerCase();
  const contentType = responseContentType && responseContentType !== "application/octet-stream" ? responseContentType : declaredContentType || responseContentType;
  const fileName = String(file && file.file_name || "").trim();
  const pathName = (() => { try { return new URL(fileUrl).pathname; } catch (_) { return ""; } })();
  const extension = (fileName || pathName).toLowerCase().match(/\.(wav|mp3|m4a|ogg|webm)(?:$|\?)/);
  let mimeType = contentType;
  if (mimeType === "audio/x-wav") mimeType = "audio/wav";
  if (!AUDIO_MIME_EXTENSIONS[mimeType] && (mimeType === "application/octet-stream" || !mimeType) && extension) {
    mimeType = extension[1] === "wav" ? "audio/wav" : extension[1] === "mp3" ? "audio/mpeg" : extension[1] === "m4a" ? "audio/mp4" : "audio/" + extension[1];
  }
  if (!AUDIO_MIME_EXTENSIONS[mimeType]) throw aceStepError(502, "The generated track uses an unsupported audio format.");

  const declaredSize = Number(response.headers && response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_AUDIO_BYTES) throw aceStepError(413, "The generated track exceeds RIZORA's 25 MB audio limit.");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) throw aceStepError(413, "The generated track is empty or exceeds RIZORA's 25 MB audio limit.");

  const ext = AUDIO_MIME_EXTENSIONS[mimeType];
  const safeBaseName = (fileName || "rizora-generated-track." + ext).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 100);
  const filename = /\.[A-Za-z0-9]{2,5}$/.test(safeBaseName)
    ? safeBaseName.replace(/\.[A-Za-z0-9]{2,5}$/, "." + ext)
    : safeBaseName + "." + ext;
  return { buffer, mimeType, filename };
}

module.exports = {
  MODEL_PATHS,
  isAceStepConfigured,
  submitAceStepRequest,
  getAceStepRequestStatus,
  getAceStepRequestResult,
  downloadAceStepAudio,
  allowFalAudioUrl,
  modelLabel
};
