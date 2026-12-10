"use strict";

const REPLICATE_API = "https://api.replicate.com/v1";
const DEFAULT_DEMUCS_VERSION = "ff5ad47d2685b27c0f820ee134c4394140804f08fa755cb20c846459faa4b337";
const STEM_KEYS = ["vocals", "drums", "bass", "other"];
const OUTPUT_HOSTS = new Set(["replicate.delivery", "storage.googleapis.com"]);
const MAX_OUTPUT_BYTES = 25 * 1024 * 1024;

function stemError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function replicateConfig(env = process.env) {
  const token = String(env.REPLICATE_API_TOKEN || "").trim();
  const version = String(env.REPLICATE_DEMUCS_VERSION || DEFAULT_DEMUCS_VERSION).trim();
  if (!token || !/^[a-f0-9]{64}$/i.test(version)) {
    throw stemError(503, "NOIR AI stem separation is not configured. Add REPLICATE_API_TOKEN to the backend environment. REPLICATE_DEMUCS_VERSION is optional and defaults to the pinned Demucs v4 model.");
  }
  return { token, version };
}

async function readJson(response) {
  const raw = await response.text().catch(() => "");
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!response.ok) {
    const message = response.status === 429
      ? "NOIR stem separation is busy. Try again shortly."
      : response.status === 401 || response.status === 403
        ? "NOIR stem separation credentials were rejected. Check the backend provider configuration."
        : "NOIR stem separation provider is temporarily unavailable.";
    throw stemError(response.status === 429 ? 429 : response.status >= 500 ? 502 : 503, message);
  }
  return data;
}

async function createStemPrediction(audioUrl, options = {}) {
  const config = replicateConfig(options.env || process.env);
  const parsed = new URL(String(audioUrl || ""));
  const supabaseUrl = String((options.env || process.env).SUPABASE_URL || "").trim().replace(/\\/+$/, "");
  let supabaseOrigin = "";
  try { supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : ""; } catch (_) {}
  const isCloudinary = parsed.hostname === "res.cloudinary.com";
  const isSignedSupabase = Boolean(
    supabaseOrigin &&
    parsed.origin === supabaseOrigin &&
    parsed.pathname.startsWith("/storage/v1/object/sign/") &&
    parsed.searchParams.has("token")
  );
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || (!isCloudinary && !isSignedSupabase)) {
    throw stemError(400, "Upload source audio to RIZORA media storage before separating stems.");
  }
  const response = await (options.fetch || fetch)(REPLICATE_API + "/predictions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.token,
      "Content-Type": "application/json",
      Accept: "application/json",
      Prefer: "wait=5"
    },
    body: JSON.stringify({
      version: config.version,
      input: {
        audio: parsed.toString(),
        model: "htdemucs",
        format: "mp3",
        shifts: 1,
        split_overlap: 0.25,
        clip_mode: "rescale"
      }
    }),
    signal: AbortSignal.timeout(15000)
  });
  const prediction = await readJson(response);
  if (!prediction.id || !prediction.status) throw stemError(502, "The stem provider returned an incomplete job response.");
  return prediction;
}

async function getStemPrediction(predictionId, options = {}) {
  const config = replicateConfig(options.env || process.env);
  const id = String(predictionId || "");
  if (!/^[a-z0-9-]{8,80}$/i.test(id)) throw stemError(400, "Invalid stem job identifier.");
  const response = await (options.fetch || fetch)(REPLICATE_API + "/predictions/" + encodeURIComponent(id), {
    headers: { Authorization: "Bearer " + config.token, Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  return readJson(response);
}

function normalizeStemOutputs(output) {
  if (!output || typeof output !== "object" || Array.isArray(output)) return null;
  const result = {};
  for (const key of STEM_KEYS) {
    const value = output[key];
    if (typeof value !== "string" || !value) return null;
    let parsed;
    try { parsed = new URL(value); } catch (_) { return null; }
    if (parsed.protocol !== "https:" || !OUTPUT_HOSTS.has(parsed.hostname) || parsed.username || parsed.password) return null;
    result[key] = parsed.toString();
  }
  return result;
}

async function downloadStemFile(url, options = {}) {
  let parsed;
  try { parsed = new URL(String(url || "")); } catch (_) { throw stemError(400, "The stem provider returned an invalid audio file URL."); }
  if (parsed.protocol !== "https:" || !OUTPUT_HOSTS.has(parsed.hostname) || parsed.username || parsed.password) {
    throw stemError(502, "The stem provider returned an untrusted output location.");
  }
  const response = await (options.fetch || fetch)(parsed.toString(), { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw stemError(502, "A separated audio file could not be downloaded from the provider.");
  const mimeType = String(response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (mimeType && !mimeType.startsWith("audio/") && mimeType !== "application/octet-stream") {
    throw stemError(502, "The stem provider returned a non-audio file.");
  }
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_OUTPUT_BYTES) throw stemError(413, "A separated stem exceeds the 25 MB output limit.");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_OUTPUT_BYTES) throw stemError(413, "A separated stem is empty or exceeds the 25 MB output limit.");
  return buffer;
}

module.exports = {
  STEM_KEYS,
  replicateConfig,
  createStemPrediction,
  getStemPrediction,
  normalizeStemOutputs,
  downloadStemFile
};
