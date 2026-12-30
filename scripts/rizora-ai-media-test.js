"use strict";

const assert = require("node:assert/strict");
const {
  config,
  safetyIdentifier,
  generateRizoraImage,
  createMuseVideoJob,
  getMuseVideoJob,
  downloadMuseVideo
} = require("../rizora-ai-media");

function response(body, status, headers) {
  return new Response(body, { status: status || 200, headers: headers || {} });
}

async function main() {
  const identifier = safetyIdentifier("user-123");
  assert.match(identifier, /^[a-f0-9]{40}$/);
  assert.notEqual(identifier, "user-123");
  assert.equal(config({}).modelApiBaseUrl, "https://api.meta.ai/v1");
  assert.equal(config({}).museImageModel, "muse-image-2.0");
  assert.equal(config({}).museVideoModel, "muse-video-2.0");

  const imageBytes = Buffer.from("test-image").toString("base64");
  const calls = [];
  const museImage = await generateRizoraImage({
    prompt: "Create a cinematic violet music cover",
    userId: "user-123",
    env: { MODEL_API_KEY: "muse-test-key" },
    fetch: async (url, options) => {
      calls.push({ url: String(url), options });
      return response(JSON.stringify({ data: [{ b64_json: imageBytes }] }), 200, { "Content-Type": "application/json" });
    }
  });
  assert.equal(museImage.source, "muse");
  assert.equal(museImage.mimeType, "image/jpeg");
  assert.equal(museImage.buffer.toString(), "test-image");
  assert.equal(calls[0].url, "https://api.meta.ai/v1/images/generations");
  const imageBody = JSON.parse(calls[0].options.body);
  assert.equal(imageBody.model, "muse-image-2.0");
  assert.equal(imageBody.response_format, "b64_json");
  assert.equal(imageBody.safety_identifier, identifier);
  assert.equal(calls[0].options.headers.Authorization, "Bearer muse-test-key");

  const fallbackCalls = [];
  const fallback = await generateRizoraImage({
    prompt: "A modern creator studio at night",
    userId: "user-456",
    env: {
      MODEL_API_KEY: "bad-muse-key",
      POLLINATIONS_API_KEY: "good-pollinations-key",
      FAL_KEY: "unused-fal-key"
    },
    fetch: async (url, options) => {
      fallbackCalls.push({ url: String(url), options });
      if (String(url).includes("/images/generations")) {
        return response(JSON.stringify({ error: "not authorized" }), 403, { "Content-Type": "application/json" });
      }
      return response(Buffer.from("webp-image"), 200, { "Content-Type": "image/webp" });
    }
  });
  assert.equal(fallback.source, "pollinations");
  assert.equal(fallback.mimeType, "image/webp");
  assert.equal(fallback.buffer.toString(), "webp-image");
  assert.equal(fallbackCalls.length, 2);
  assert.ok(fallbackCalls[1].url.startsWith("https://gen.pollinations.ai/image/"));
  assert.equal(fallbackCalls[1].options.headers.Authorization, "Bearer good-pollinations-key");

  const finalFallbackCalls = [];
  const finalFallback = await generateRizoraImage({
    prompt: "A refined purple creator brand poster",
    userId: "user-789",
    env: {
      MODEL_API_KEY: "denied-muse-key",
      POLLINATIONS_API_KEY: "denied-pollinations-key",
      FAL_KEY: "valid-fal-key"
    },
    fetch: async (url, options) => {
      finalFallbackCalls.push({ url: String(url), options });
      if (String(url).includes("/images/generations") || String(url).includes("gen.pollinations.ai")) {
        return response(JSON.stringify({ error: "forbidden" }), 403, { "Content-Type": "application/json" });
      }
      if (String(url).includes("queue.fal.run")) {
        return response(JSON.stringify({ images: [{ url: "data:image/png;base64," + imageBytes }] }), 200, { "Content-Type": "application/json" });
      }
      throw new Error("Unexpected FAL image fetch: " + String(url));
    }
  });
  assert.equal(finalFallback.source, "fal");
  assert.equal(finalFallback.mimeType, "image/png");
  assert.equal(finalFallback.buffer.toString(), "test-image");
  assert.equal(finalFallbackCalls.length, 3);

  await assert.rejects(
    () => generateRizoraImage({ prompt: "test image", userId: "u", env: {}, fetch: async () => response("{}", 500) }),
    error => error.status === 503
  );

  const videoCalls = [];
  const videoEnv = { MODEL_API_KEY: "muse-video-test-key" };
  const submitted = await createMuseVideoJob({
    prompt: "Vertical cinematic shot of Lagos at dusk",
    userId: "user-123",
    duration: 45,
    ratio: "9:16",
    env: videoEnv,
    fetch: async (url, options) => {
      videoCalls.push({ url: String(url), options });
      return response(JSON.stringify({ id: "video_test_123", status: "queued" }), 200, { "Content-Type": "application/json" });
    }
  });
  assert.equal(submitted.id, "video_test_123");
  assert.equal(submitted.status, "queued");
  const videoBody = JSON.parse(videoCalls[0].options.body);
  assert.equal(videoBody.model, "muse-video-2.0");
  assert.equal(videoBody.duration, 30, "Muse video duration must be capped at 30 seconds.");
  assert.equal(videoBody.ratio, "9:16");
  assert.equal(videoBody.resolution, "720p");
  assert.equal(videoBody.safety_identifier, identifier);

  const job = await getMuseVideoJob("video_test_123", {
    env: videoEnv,
    fetch: async (url, options) => {
      assert.equal(String(url), "https://api.meta.ai/v1/videos/video_test_123");
      assert.equal(options.headers.Authorization, "Bearer muse-video-test-key");
      return response(JSON.stringify({ id: "video_test_123", status: "completed" }), 200, { "Content-Type": "application/json" });
    }
  });
  assert.equal(job.status, "completed");

  const clip = await downloadMuseVideo("video_test_123", {
    env: videoEnv,
    fetch: async (url, options) => {
      assert.equal(String(url), "https://api.meta.ai/v1/videos/video_test_123/content");
      assert.equal(options.headers.Authorization, "Bearer muse-video-test-key");
      return response(Buffer.from("mp4-data"), 200, { "Content-Type": "video/mp4", "Content-Length": "8" });
    }
  });
  assert.equal(clip.mimeType, "video/mp4");
  assert.equal(clip.buffer.toString(), "mp4-data");

  console.log("RIZORA Muse media and provider fallback tests: PASS");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
