"use strict";

/**
 * RIZORA RIZORA Studio Engine adapter.
 *
 * RIZORA Studio Engine runs as a separately hosted/private service. This module deliberately
 * has no localhost fallback: a local address on Render/Vercel would point at the
 * web container itself, not the creator's workstation or RIZORA Studio Engine host.
 *
 * Native API flow:
 *   POST /release_task
 *   POST /query_result { task_id_list: [task_id] }
 *   GET  /v1/audio?path=...
 */

const crypto = require("crypto");

const GENERATION_LIMIT = 3;
const GENERATION_WINDOW_MS = 60 * 60 * 1000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const generationLimits = new Map();

function aceError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function configuredBaseUrl(env) {
  const raw = String((env || process.env).ACE_STEP_API_URL || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) return "";
    if (parsed.pathname !== "/" && parsed.pathname !== "") return "";
    return parsed.origin;
  } catch (_) {
    return "";
  }
}

function aceHeaders(env) {
  const key = String((env || process.env).ACE_STEP_API_KEY || "").trim();
  return Object.assign({ Accept: "application/json" }, key ? { Authorization: "Bearer " + key } : {});
}

async function readJsonResponse(response) {
  let payload = {};
  try {
    payload = await response.json();
  } catch (_) {
    throw aceError(502, "RIZORA Studio Engine returned an unreadable response.");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw aceError(503, "RIZORA Studio Engine rejected its configured API credentials.");
    if (response.status === 429) throw aceError(429, "RIZORA Studio Engine is busy. Try again shortly.");
    throw aceError(502, "RIZORA Studio Engine could not complete the music request.");
  }
  if (payload && payload.error) throw aceError(502, "RIZORA Studio Engine could not complete the music request.");
  if (payload && Number(payload.code) >= 400) throw aceError(502, "RIZORA Studio Engine could not complete the music request.");
  return payload && Object.prototype.hasOwnProperty.call(payload, "data") ? payload.data : payload;
}

function createAceStepClient(options) {
  const env = options && options.env ? options.env : process.env;
  const fetchImpl = options && options.fetchImpl ? options.fetchImpl : global.fetch;
  const baseUrl = configuredBaseUrl(env);
  const headers = aceHeaders(env);

  async function postJson(path, body, timeoutMs) {
    if (!baseUrl) throw aceError(503, "RIZORA Studio Engine is not connected to RIZORA yet.");
    if (typeof fetchImpl !== "function") throw aceError(503, "The RIZORA Studio Engine connection is not available in this runtime.");
    let response;
    try {
      response = await fetchImpl(new URL(path, baseUrl), {
        method: "POST",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs || 30000)
      });
    } catch (_) {
      throw aceError(503, "RIZORA could not reach RIZORA Studio Engine. Check its private service URL.");
    }
    return readJsonResponse(response);
  }

  async function createTask(input) {
    const payload = {
      prompt: input.prompt,
      lyrics: input.lyrics || (input.forceInstrumental ? "[inst]" : ""),
      audio_duration: input.durationSeconds,
      audio_format: "mp3",
      thinking: input.thinking === true
    };
    const data = await postJson("/release_task", payload, 30000);
    const taskId = String(data && (data.task_id || data.taskId) || "").trim();
    if (!taskId || taskId.length > 180) throw aceError(502, "RIZORA Studio Engine did not return a valid generation task.");
    return taskId;
  }

  async function queryTask(taskId) {
    const data = await postJson("/query_result", { task_id_list: [taskId] }, 20000);
    const rows = Array.isArray(data) ? data : Array.isArray(data && data.data) ? data.data : data ? [data] : [];
    const row = rows.find(item => item && String(item.task_id || item.taskId || "") === String(taskId)) || rows[0];
    if (!row) throw aceError(502, "RIZORA Studio Engine did not return the generation task status.");
    return row;
  }

  async function fetchGeneratedAudio(fileValue) {
    if (!baseUrl) throw aceError(503, "RIZORA Studio Engine is not connected to RIZORA yet.");
    const file = String(fileValue || "").trim();
    if (!file) throw aceError(502, "RIZORA Studio Engine completed without an audio file.");
    const dataUri = file.match(/^data:audio\/(?:mpeg|mp3);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (dataUri) {
      const buffer = Buffer.from(dataUri[1].replace(/\s+/g, ""), "base64");
      if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) throw aceError(413, "The generated audio exceeded RIZORA's file limit.");
      return buffer;
    }

    let audioUrl;
    try {
      audioUrl = new URL(file, baseUrl);
    } catch (_) {
      throw aceError(502, "RIZORA Studio Engine returned an invalid audio path.");
    }
    if (audioUrl.origin !== baseUrl || audioUrl.pathname !== "/v1/audio" || !audioUrl.searchParams.get("path")) {
      throw aceError(502, "RIZORA Studio Engine returned an unsupported audio location.");
    }

    let response;
    try {
      response = await fetchImpl(audioUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(60000)
      });
    } catch (_) {
      throw aceError(503, "RIZORA could not retrieve the generated audio from RIZORA Studio Engine.");
    }
    if (!response.ok) throw aceError(502, "RIZORA could not retrieve the generated audio from RIZORA Studio Engine.");
    const mime = String(response.headers && response.headers.get("content-type") || "").toLowerCase();
    if (mime && !mime.startsWith("audio/") && !mime.includes("application/octet-stream")) {
      throw aceError(502, "RIZORA Studio Engine returned an unsupported audio format.");
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) throw aceError(413, "The generated audio exceeded RIZORA's file limit.");
    return buffer;
  }

  return {
    configured: Boolean(baseUrl),
    createTask,
    queryTask,
    fetchGeneratedAudio
  };
}

function rateAllowed(userId) {
  const key = String(userId || "");
  const now = Date.now();
  const state = generationLimits.get(key) || { count: 0, resetAt: now + GENERATION_WINDOW_MS };
  if (now >= state.resetAt) {
    state.count = 0;
    state.resetAt = now + GENERATION_WINDOW_MS;
  }
  if (state.count >= GENERATION_LIMIT) return false;
  state.count += 1;
  generationLimits.set(key, state);
  if (generationLimits.size > 5000) {
    for (const [id, value] of generationLimits) if (now >= value.resetAt) generationLimits.delete(id);
  }
  return true;
}

function mediaStorageReady(ctx) {
  if (typeof ctx.mediaStorageConfigured === "function") {
    try { return Boolean(ctx.mediaStorageConfigured()); } catch (_) { return false; }
  }
  return process.env.NODE_ENV !== "production" || Boolean(String(process.env.RIZORA_MEDIA_ROOT || "").trim());
}

function parseResult(value) {
  if (typeof value === "string") {
    const raw = value.trim();
    try { value = JSON.parse(raw); } catch (_) { throw aceError(502, "RIZORA Studio Engine returned an incomplete audio result."); }
  }
  if (Array.isArray(value)) value = value[0];
  if (!value || typeof value !== "object") throw aceError(502, "RIZORA Studio Engine returned an incomplete audio result.");
  return value;
}

function publicJob(job) {
  return {
    id: job.id,
    status: job.status,
    durationSeconds: job.durationSeconds,
    forceInstrumental: job.forceInstrumental,
    createdAt: job.createdAt,
    completedAt: job.completedAt || null,
    error: job.status === "failed" ? (job.error || "Music generation failed.") : null,
    output: job.output || null,
    media: job.media || null
  };
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let tooLarge = false;
    req.on("data", chunk => {
      raw += chunk.toString("utf8");
      if (raw.length > (maxBytes || 30000)) tooLarge = true;
    });
    req.on("end", () => {
      if (tooLarge) return reject(aceError(413, "The music request is too large."));
      try { resolve(JSON.parse(raw || "{}")); }
      catch (_) { reject(aceError(400, "The music request could not be read.")); }
    });
    req.on("error", () => reject(aceError(400, "The music request could not be read.")));
  });
}

async function handleRizoraAceStep(ctx) {
  const { req, res, db, user, saveDB, sendJSON, sendError, storeGeneratedAudio } = ctx;
  const url = ctx.url || new URL(req.url, "http://localhost");
  const path = url.pathname;
  const method = String(req.method || "GET").toUpperCase();
  if (!path.startsWith("/api/music/acestep/")) return false;

  const client = createAceStepClient();
  const storageReady = mediaStorageReady(ctx);

  if (method === "GET" && path === "/api/music/acestep/config") {
    sendJSON(res, 200, {
      success: true,
      configured: client.configured,
      storageReady,
      enabled: client.configured && storageReady,
      provider: "RIZORA Studio Engine",
      durationOptionsSeconds: [30, 60, 120, 180, 300, 600]
    });
    return true;
  }

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return true;
  }

  db.musicAIJobs = Array.isArray(db.musicAIJobs) ? db.musicAIJobs : [];
  db.musicOutputs = Array.isArray(db.musicOutputs) ? db.musicOutputs : [];

  if (method === "POST" && path === "/api/music/acestep/generate") {
    let body;
    try { body = await readBody(req); }
    catch (error) { sendError(res, error.status || 400, error.message); return true; }
    const prompt = String(body.prompt || "").trim().slice(0, 1200);
    const genre = String(body.genre || "").trim().slice(0, 80);
    const mood = String(body.mood || "").trim().slice(0, 80);
    const providerPrompt = [genre ? "Genre: " + genre : "", mood ? "Mood: " + mood : "", prompt].filter(Boolean).join(". ");
    const lyrics = String(body.lyrics || "").trim().slice(0, 12000);
    const durationSeconds = Math.round(Number(body.durationSeconds || body.duration) || 0);
    const forceInstrumental = body.forceInstrumental === true && !lyrics;
    if (prompt.length < 8) {
      sendError(res, 400, "Describe the sound you want in at least 8 characters.");
      return true;
    }
    if (!Number.isFinite(durationSeconds) || durationSeconds < 10 || durationSeconds > 600) {
      sendError(res, 400, "Choose a track length between 10 and 600 seconds.");
      return true;
    }
    if (!client.configured) {
      sendError(res, 503, "RIZORA Studio Engine is not connected to RIZORA yet. Add its private service URL in the backend environment.");
      return true;
    }
    if (!storageReady || typeof storeGeneratedAudio !== "function") {
      sendError(res, 503, "Connect durable RIZORA media storage before generating tracks.");
      return true;
    }
    if (!rateAllowed(user.id)) {
      sendError(res, 429, "RIZORA Studio Engine generation is limited to 3 tracks per hour. Try again later.");
      return true;
    }

    let providerTaskId;
    try {
      providerTaskId = await client.createTask({ prompt: providerPrompt, lyrics, durationSeconds, forceInstrumental, thinking: body.thinking === true });
    } catch (error) {
      sendError(res, error.status || 503, error.message || "RIZORA Studio Engine could not start generation.");
      return true;
    }

    const job = {
      id: "ace_" + crypto.randomBytes(12).toString("hex"),
      type: "acestep_music_generation",
      provider: "RIZORA Studio Engine",
      providerTaskId,
      userId: user.id,
      status: "processing",
      prompt,
      genre,
      mood,
      lyrics,
      durationSeconds,
      forceInstrumental,
      createdAt: new Date().toISOString()
    };
    db.musicAIJobs.unshift(job);
    if (db.musicAIJobs.length > 5000) db.musicAIJobs.length = 5000;
    saveDB(db);
    sendJSON(res, 202, { success: true, job: publicJob(job) });
    return true;
  }

  const jobMatch = path.match(/^\/api\/music\/acestep\/jobs\/([A-Za-z0-9_-]{8,100})$/);
  if (method === "GET" && jobMatch) {
    const job = db.musicAIJobs.find(item =>
      item && item.id === jobMatch[1] &&
      item.type === "acestep_music_generation" &&
      item.userId === user.id
    );
    if (!job) {
      sendError(res, 404, "Music generation job not found.");
      return true;
    }
    if (job.status === "succeeded" || job.status === "failed" || job.status === "saving") {
      sendJSON(res, 200, { success: true, job: publicJob(job) });
      return true;
    }

    let task;
    try {
      task = await client.queryTask(job.providerTaskId);
    } catch (error) {
      sendError(res, error.status || 502, error.message || "RIZORA Studio Engine status is temporarily unavailable.");
      return true;
    }
    const status = Number(task.status);
    if (status === 0 || !Number.isFinite(status)) {
      sendJSON(res, 200, { success: true, job: publicJob(job) });
      return true;
    }
    if (status === 2) {
      job.status = "failed";
      job.error = "RIZORA Studio Engine could not generate this track. Try a different prompt.";
      job.completedAt = new Date().toISOString();
      saveDB(db);
      sendJSON(res, 200, { success: true, job: publicJob(job) });
      return true;
    }
    if (status !== 1) {
      sendJSON(res, 200, { success: true, job: publicJob(job) });
      return true;
    }

    job.status = "saving";
    saveDB(db);
    try {
      const result = parseResult(task.result);
      const audioBuffer = await client.fetchGeneratedAudio(result.file || result.audio_url || result.url);
      const media = await storeGeneratedAudio(
        db,
        user.id,
        audioBuffer,
        "rizora-acestep-" + job.id + ".mp3"
      );
      const output = {
        id: "music_output_" + crypto.randomBytes(10).toString("hex"),
        userId: user.id,
        mediaId: media.id,
        audioUrl: media.url,
        provider: "RIZORA Studio Engine",
        modelId: String(result.dit_model || "acestep-v15"),
        durationSeconds: job.durationSeconds,
        forceInstrumental: job.forceInstrumental,
        prompt: job.prompt,
        genre: job.genre || "",
        mood: job.mood || "",
        status: "ready",
        createdAt: new Date().toISOString()
      };
      db.musicOutputs.unshift(output);
      job.output = output;
      job.media = media;
      job.status = "succeeded";
      job.completedAt = new Date().toISOString();
      delete job.providerTaskId;
      saveDB(db);
      sendJSON(res, 200, { success: true, job: publicJob(job) });
    } catch (error) {
      job.status = "failed";
      job.error = error && error.status === 413
        ? "The generated audio exceeded RIZORA's media limit."
        : "The generated track could not be saved to RIZORA media.";
      job.completedAt = new Date().toISOString();
      delete job.providerTaskId;
      saveDB(db);
      sendJSON(res, 200, { success: true, job: publicJob(job) });
    }
    return true;
  }

  sendError(res, 404, "RIZORA Studio Engine route not found.");
  return true;
}

module.exports = { handleRizoraAceStep, createAceStepClient, configuredBaseUrl };
