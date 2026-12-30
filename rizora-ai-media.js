"use strict";

const crypto = require("node:crypto");

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const DEFAULT_MODEL_API_BASE_URL = "https://api.meta.ai/v1";

function config(env) {
  const source = env || process.env;
  return {
    modelApiKey: String(source.MODEL_API_KEY || "").trim(),
    modelApiBaseUrl: String(source.MODEL_API_BASE_URL || DEFAULT_MODEL_API_BASE_URL).trim().replace(/\/+$/, ""),
    museImageModel: String(source.MUSE_IMAGE_MODEL || "muse-image-2.0").trim(),
    museVideoModel: String(source.MUSE_VIDEO_MODEL || "muse-video-2.0").trim(),
    pollinationsKey: String(source.POLLINATIONS_API_KEY || "").trim(),
    pollinationsModel: String(source.POLLINATIONS_IMAGE_MODEL || "black-forest-labs/flux.1-schnell").trim(),
    falKey: String(source.FAL_KEY || "").trim()
  };
}

function safetyIdentifier(userId) {
  return crypto.createHash("sha256").update(String(userId || "anonymous")).digest("hex").slice(0, 40);
}

function timeout(ms) {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(ms)
    : undefined;
}

async function limitedBuffer(response, limit) {
  const advertised = Number(response.headers && response.headers.get("content-length") || 0);
  if (advertised > limit) {
    const error = new Error("Generated media exceeds RIZORA's size limit.");
    error.status = 413;
    throw error;
  }
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > limit) {
        try { await reader.cancel(); } catch (_) {}
        const error = new Error("Generated media exceeds RIZORA's size limit.");
        error.status = 413;
        throw error;
      }
      chunks.push(Buffer.from(part.value));
    }
    return Buffer.concat(chunks, total);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > limit) {
    const error = new Error("Generated media exceeds RIZORA's size limit.");
    error.status = 413;
    throw error;
  }
  return buffer;
}

function safeImageMime(value) {
  const type = String(value || "").split(";")[0].trim().toLowerCase();
  return /^image\/(?:jpeg|png|webp)$/.test(type) ? type : "";
}

async function generateMuseImage(prompt, userId, settings) {
  const cfg = settings.config;
  const response = await settings.fetch(cfg.modelApiBaseUrl + "/images/generations", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + cfg.modelApiKey,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      model: cfg.museImageModel,
      prompt,
      size: "1024x1024",
      n: 1,
      output_format: "jpeg",
      response_format: "b64_json",
      safety_identifier: safetyIdentifier(userId)
    }),
    signal: timeout(120000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("Muse image generation returned HTTP " + response.status + ".");
    error.status = response.status;
    throw error;
  }
  const item = Array.isArray(data.data) ? data.data[0] : null;
  const base64 = String(item && item.b64_json || "");
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error("Muse returned no usable image data.");
  }
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    const error = new Error("Generated image exceeds RIZORA's 16 MB limit.");
    error.status = 413;
    throw error;
  }
  const mimeType = safeImageMime(item && (item.mime_type || item.content_type)) || "image/jpeg";
  return { buffer, mimeType, source: "muse" };
}

async function generatePollinationsImage(prompt, settings) {
  const cfg = settings.config;
  const url = new URL("https://gen.pollinations.ai/image/" + encodeURIComponent(prompt));
  url.searchParams.set("model", cfg.pollinationsModel);
  url.searchParams.set("width", "1024");
  url.searchParams.set("height", "1024");
  url.searchParams.set("seed", String(crypto.randomInt(0, 2147483647)));
  url.searchParams.set("nologo", "true");
  url.searchParams.set("private", "true");
  const response = await settings.fetch(url.href, {
    headers: {
      Authorization: "Bearer " + cfg.pollinationsKey,
      Accept: "image/jpeg,image/png,image/webp"
    },
    signal: timeout(120000)
  });
  if (!response.ok) {
    const error = new Error("Image service returned HTTP " + response.status + ".");
    error.status = response.status;
    throw error;
  }
  const mimeType = safeImageMime(response.headers && response.headers.get("content-type"));
  if (!mimeType) throw new Error("Image service returned an unsupported image format.");
  const buffer = await limitedBuffer(response, MAX_IMAGE_BYTES);
  if (!buffer.length) throw new Error("Image service returned an empty image.");
  return { buffer, mimeType, source: "pollinations" };
}

async function generateFalImage(prompt, settings) {
  const cfg = settings.config;
  const response = await settings.fetch("https://queue.fal.run/fal-ai/flux-2/klein/9b", {
    method: "POST",
    headers: {
      Authorization: "Key " + cfg.falKey,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      prompt,
      image_size: "square_hd",
      num_images: 1,
      sync_mode: true,
      output_format: "jpeg",
      enable_safety_checker: true,
      seed: crypto.randomInt(0, 2147483647)
    }),
    signal: timeout(120000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("Image service returned HTTP " + response.status + ".");
    error.status = response.status;
    throw error;
  }
  const item = Array.isArray(payload.images) ? payload.images[0] : null;
  const location = String(item && item.url || "");
  let buffer;
  let mimeType;
  const dataUri = location.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (dataUri) {
    mimeType = dataUri[1].toLowerCase();
    buffer = Buffer.from(dataUri[2], "base64");
  } else {
    let parsed;
    try { parsed = new URL(location); } catch (_) { throw new Error("Image service returned no usable image URL."); }
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" || !(host === "fal.media" || host.endsWith(".fal.media") || host === "storage.googleapis.com")) {
      throw new Error("Image service returned an unsupported image URL.");
    }
    const downloaded = await settings.fetch(parsed.href, {
      redirect: "error",
      headers: { Accept: "image/jpeg,image/png,image/webp" },
      signal: timeout(30000)
    });
    if (!downloaded.ok) throw new Error("Generated image could not be downloaded.");
    mimeType = safeImageMime(downloaded.headers && downloaded.headers.get("content-type") || item && item.content_type);
    if (!mimeType) throw new Error("Image service returned an unsupported image format.");
    buffer = await limitedBuffer(downloaded, MAX_IMAGE_BYTES);
  }
  if (!buffer || !buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    const error = new Error("Generated image exceeds RIZORA's 16 MB limit.");
    error.status = 413;
    throw error;
  }
  return { buffer, mimeType: mimeType || "image/jpeg", source: "fal" };
}

async function generateRizoraImage({ prompt, userId, env, fetch: fetchImpl }) {
  const cfg = config(env);
  const fetcher = fetchImpl || global.fetch;
  if (typeof fetcher !== "function") throw new Error("Image generation is unavailable.");
  const cleanPrompt = String(prompt || "").trim().replace(/\s+/g, " ").slice(0, 1000);
  if (cleanPrompt.length < 4) {
    const error = new Error("Describe the image first.");
    error.status = 400;
    throw error;
  }
  const settings = { config: cfg, fetch: fetcher };
  const providers = [];
  if (cfg.modelApiKey) providers.push(["muse", () => generateMuseImage(cleanPrompt, userId, settings)]);
  if (cfg.pollinationsKey) providers.push(["pollinations", () => generatePollinationsImage(cleanPrompt, settings)]);
  if (cfg.falKey) providers.push(["fal", () => generateFalImage(cleanPrompt, settings)]);
  if (!providers.length) {
    const error = new Error("Image generation is not configured.");
    error.status = 503;
    throw error;
  }
  const failures = [];
  for (const [name, generate] of providers) {
    try {
      const result = await generate();
      return result;
    } catch (error) {
      const status = Number(error && error.status || 0);
      failures.push({ provider: name, status, code: String(error && error.code || "") });
      if (status === 413) throw error;
      console.warn("RIZORA image provider attempt failed.", { provider: name, status, name: error && error.name || "Error" });
    }
  }
  const last = failures[failures.length - 1] || {};
  const error = new Error(last.status === 429
    ? "NOIR image generation is busy. Try again shortly."
    : last.status === 402
      ? "NOIR image generation has no available balance."
      : last.status === 401 || last.status === 403
        ? "NOIR could not access image generation right now."
        : "NOIR could not create that image. Try again shortly.");
  error.status = last.status === 429 ? 429 : last.status === 422 ? 422 : 502;
  error.attempts = failures;
  throw error;
}

async function museRequest(path, options) {
  const settings = options || {};
  const cfg = config(settings.env);
  if (!cfg.modelApiKey) {
    const error = new Error("Muse media generation is not configured.");
    error.status = 503;
    throw error;
  }
  const fetcher = settings.fetch || global.fetch;
  if (typeof fetcher !== "function") throw new Error("Muse media generation is unavailable.");
  const response = await fetcher(cfg.modelApiBaseUrl + path, {
    method: options && options.method || "GET",
    headers: Object.assign({ Authorization: "Bearer " + cfg.modelApiKey, Accept: "application/json" }, options && options.headers || {}),
    body: options && options.body,
    signal: timeout(options && options.timeoutMs || 30000)
  });
  return response;
}

async function createMuseVideoJob({ prompt, userId, duration, ratio, env, fetch: fetchImpl }) {
  const cfg = config(env);
  const safeDuration = Math.max(4, Math.min(30, Math.round(Number(duration) || 10)));
  const safeRatio = ["16:9", "9:16", "4:3", "3:4", "1:1", "21:9"].includes(String(ratio || "")) ? String(ratio) : "9:16";
  const response = await museRequest("/videos", {
    method: "POST",
    env,
    fetch: fetchImpl,
    timeoutMs: 30000,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: cfg.museVideoModel,
      prompt: String(prompt || "").trim().slice(0, 1000),
      duration: safeDuration,
      ratio: safeRatio,
      resolution: "720p",
      safety_identifier: safetyIdentifier(userId)
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("Muse video generation returned HTTP " + response.status + ".");
    error.status = response.status;
    throw error;
  }
  const id = String(data.id || "");
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) throw new Error("Muse returned an invalid video job reference.");
  return { id, status: String(data.status || "queued").toLowerCase(), model: cfg.museVideoModel };
}

async function getMuseVideoJob(id, settings) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(String(id || ""))) throw new Error("Invalid Muse video job reference.");
  const response = await museRequest("/videos/" + encodeURIComponent(id), settings);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("Muse video status returned HTTP " + response.status + ".");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function downloadMuseVideo(id, settings) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(String(id || ""))) throw new Error("Invalid Muse video job reference.");
  const response = await museRequest("/videos/" + encodeURIComponent(id) + "/content", {
    env: settings && settings.env,
    fetch: settings && settings.fetch,
    timeoutMs: 45000,
    headers: { Accept: "video/mp4,application/octet-stream" }
  });
  if (!response.ok) {
    const error = new Error("The completed video could not be downloaded.");
    error.status = response.status;
    throw error;
  }
  const mimeType = String(response.headers && response.headers.get("content-type") || "video/mp4").split(";")[0].trim().toLowerCase();
  if (mimeType !== "video/mp4" && mimeType !== "application/octet-stream") throw new Error("Muse returned an unsupported video format.");
  const buffer = await limitedBuffer(response, 80 * 1024 * 1024);
  if (!buffer.length) throw new Error("Muse returned an empty video.");
  return { buffer, mimeType: "video/mp4" };
}

module.exports = {
  MAX_IMAGE_BYTES,
  config,
  safetyIdentifier,
  generateRizoraImage,
  createMuseVideoJob,
  getMuseVideoJob,
  downloadMuseVideo
};
