"use strict";
const assert = require("node:assert/strict");
const { handleRizoraMusic } = require("../rizora-v2-music");
const { createStemPrediction, normalizeStemOutputs, downloadStemFile } = require("../rizora-stem-separation");
const { storeGeneratedAudio } = require("../rizora-v2-media-backend");

const originalEnv = {
  REPLICATE_API_TOKEN: process.env.REPLICATE_API_TOKEN,
  REPLICATE_DEMUCS_VERSION: process.env.REPLICATE_DEMUCS_VERSION,
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_PRIVATE_MEDIA_BUCKET: process.env.SUPABASE_PRIVATE_MEDIA_BUCKET,
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET
};
const originalFetch = global.fetch;
const version = "a".repeat(64);
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "Content-Type": "application/json" }
});
function makeReq(url, method, body) {
  return {
    url, method, headers: {}, socket: { remoteAddress: "127.0.0.1" },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body));
    }
  };
}
function makeContext({ url, method, body, user, db, fetcher, storeGeneratedAudio }) {
  const res = {};
  return {
    res,
    ctx: {
      req: makeReq(url, method, body), res, db,
      saveDB: () => {},
      getCurrentUser: () => user,
      sendJSON: (_res, status, data) => { res.status = status; res.data = data; },
      sendError: (_res, status, message) => { res.status = status; res.data = { error: message }; },
      storeGeneratedAudio,
      generateMusicAI: async () => null,
      generateMusicAudio: async () => null,
      generateVoiceAudio: async () => null,
      listMusicVoices: async () => [],
      musicAudioConfigured: () => false,
      musicAudioRequirements: () => ["ELEVENLABS_API_KEY"]
    },
    fetcher
  };
}
async function main() {
  process.env.REPLICATE_API_TOKEN = "replicate-test-token";
  process.env.REPLICATE_DEMUCS_VERSION = version;
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "supabase-service-test-key";
  process.env.SUPABASE_PRIVATE_MEDIA_BUCKET = "rizora-private-media";
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "supabase-service-test-key";
  process.env.SUPABASE_PRIVATE_MEDIA_BUCKET = "rizora-private-media";
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;

  let createPayload;
  const created = await createStemPrediction(
    "https://res.cloudinary.com/rizora/video/upload/source-track.mp3",
    {
      env: process.env,
      fetch: async (url, options) => {
        assert.equal(url, "https://api.replicate.com/v1/predictions");
        assert.equal(options.headers.Authorization, "Bearer replicate-test-token");
        createPayload = JSON.parse(options.body);
        return json({ id: "pred-test-12345678", status: "starting" }, 201);
      }
    }
  );
  assert.equal(created.id, "pred-test-12345678");
  assert.equal(createPayload.version, version);
  assert.equal(createPayload.input.model, "htdemucs");
  assert.equal(createPayload.input.format, "mp3");
  assert.equal(createPayload.input.audio, "https://res.cloudinary.com/rizora/video/upload/source-track.mp3");

  let supabaseCreatePayload;
  const signedAudioUrl = "https://supabase.test/storage/v1/object/sign/rizora-private-media/user-3/source.mp3?token=temp-read-token";
  const createdFromPrivateStorage = await createStemPrediction(signedAudioUrl, {
    env: process.env,
    fetch: async (_url, options) => {
      supabaseCreatePayload = JSON.parse(options.body);
      return json({ id: "pred-supabase-12345678", status: "starting" }, 201);
    }
  });
  assert.equal(createdFromPrivateStorage.id, "pred-supabase-12345678");
  assert.equal(supabaseCreatePayload.input.audio, signedAudioUrl);
  await assert.rejects(
    () => createStemPrediction("https://supabase.test/storage/v1/object/user-3/source.mp3", { env: process.env, fetch: async () => { throw new Error("must not fetch"); } }),
    error => error.status === 400
  );
  await assert.rejects(
    () => createStemPrediction("https://example.com/source.mp3", { env: process.env, fetch: async () => { throw new Error("must not fetch"); } }),
    error => error.status === 400
  );

  const safeOutputs = {
    vocals: "https://replicate.delivery/files/vocals.mp3",
    drums: "https://replicate.delivery/files/drums.mp3",
    bass: "https://storage.googleapis.com/replicate-files/bass.mp3",
    other: "https://replicate.delivery/files/other.mp3"
  };
  assert.deepEqual(normalizeStemOutputs(safeOutputs), safeOutputs);
  assert.equal(normalizeStemOutputs({ ...safeOutputs, vocals: "https://evil.example/vocals.mp3" }), null);
  await assert.rejects(
    () => downloadStemFile("https://evil.example/file.mp3", { fetch: async () => { throw new Error("must not fetch"); } }),
    error => error.status === 502
  );
  const audio = await downloadStemFile("https://replicate.delivery/files/vocals.mp3", {
    fetch: async (_url, options) => {
      assert.equal(options.redirect, "error", "Stem downloads must reject redirects to untrusted hosts");
      return new Response(Buffer.from("mp3-audio"), { headers: { "Content-Type": "audio/mpeg" } });
    }
  });
  assert.equal(audio.toString(), "mp3-audio");

  const db = {
    rzV2: { media: [
      { id: "source-media-1", ownerId: "user-1", provider: "cloudinary", remoteUrl: "https://res.cloudinary.com/rizora/video/upload/source.mp3", mimeType: "audio/mpeg", bytes: 1024 },
      { id: "source-media-2", ownerId: "user-3", provider: "supabase", bucket: "rizora-private-media", objectPath: "user-3/source.mp3", mimeType: "audio/mpeg", bytes: 1024 }
    ] },
    musicStems: []
  };
  const user = { id: "user-1", username: "creator" };
  let routePredictionAudio = "";
  global.fetch = async (url, options) => {
    const requested = String(url);
    if (requested.startsWith("https://supabase.test/storage/v1/object/sign/")) {
      return json({ signedURL: "/object/sign/rizora-private-media/user-3/source.mp3?token=temp-route-token" });
    }
    if (requested === "https://api.replicate.com/v1/predictions") {
      const payload = JSON.parse(options.body || "{}");
      routePredictionAudio = payload.input && payload.input.audio || "";
      return json({ id: routePredictionAudio.includes("supabase.test") ? "pred-supabase-route-12345" : "pred-route-12345678", status: "starting" }, 201);
    }
    if (requested === "https://api.replicate.com/v1/predictions/pred-route-12345678") return json({ id: "pred-route-12345678", status: "succeeded", output: safeOutputs });
    if (requested === "https://api.replicate.com/v1/predictions/pred-supabase-route-12345") return json({ id: "pred-supabase-route-12345", status: "succeeded", output: safeOutputs });
    if (String(url).startsWith("https://replicate.delivery/") || String(url).startsWith("https://storage.googleapis.com/")) {
      return new Response(Buffer.from("stem-audio"), { headers: { "Content-Type": "audio/mpeg" } });
    }
    throw new Error("Unexpected URL " + url);
  };
  const stored = [];
  const storeGeneratedAudio = async (_db, ownerId, buffer, filename) => {
    stored.push({ ownerId, bytes: buffer.length, filename });
    const id = "output-" + filename.replace(/[^a-z0-9]+/gi, "-");
    return { id, url: "/api/v2/media/" + id + ".mp3", filename, mimeType: "audio/mpeg", bytes: buffer.length };
  };
  const post = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-1" }, user, db, storeGeneratedAudio });
  assert.equal(await handleRizoraMusic(post.ctx), true);
  assert.equal(post.res.status, 202);
  assert.equal(post.res.data.stem.parts.join(","), "vocals,drums,bass,other");
  assert.equal(db.musicStems.length, 1);
  assert.equal(db.musicStemRateLimits[0].count, 1, "Per-user stem usage must be persisted");

  const second = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-1" }, user, db, storeGeneratedAudio });
  await handleRizoraMusic(second.ctx);
  assert.equal(second.res.status, 202);
  const third = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-1" }, user, db, storeGeneratedAudio });
  await handleRizoraMusic(third.ctx);
  assert.equal(third.res.status, 202);
  const fourth = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-1" }, user, db, storeGeneratedAudio });
  await handleRizoraMusic(fourth.ctx);
  assert.equal(fourth.res.status, 429, "The fourth request in the window must be rate-limited");
  assert.equal(db.musicStemRateLimits[0].count, 3);

  const get = makeContext({ url: "/api/music/stems/" + db.musicStems[0].id, method: "GET", user, db, storeGeneratedAudio });
  assert.equal(await handleRizoraMusic(get.ctx), true);
  assert.equal(get.res.status, 200);
  assert.equal(get.res.data.stem.status, "succeeded");
  assert.deepEqual(Object.keys(get.res.data.stem.outputs).sort(), ["bass", "drums", "other", "vocals"]);
  assert.equal(stored.length, 4);
  assert.ok(stored.every(item => item.ownerId === "user-1"));

  const privateUser = { id: "user-3", username: "private-creator" };
  const privatePost = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-2" }, user: privateUser, db, storeGeneratedAudio });
  await handleRizoraMusic(privatePost.ctx);
  assert.equal(privatePost.res.status, 202);
  assert.equal(routePredictionAudio, "https://supabase.test/storage/v1/object/sign/rizora-private-media/user-3/source.mp3?token=temp-route-token");
  const privateStem = db.musicStems.find(item => item.owner === "user-3");
  assert.ok(privateStem, "A private Supabase source must create an owner-bound stem job.");
  const privateGet = makeContext({ url: "/api/music/stems/" + privateStem.id, method: "GET", user: privateUser, db, storeGeneratedAudio });
  await handleRizoraMusic(privateGet.ctx);
  assert.equal(privateGet.res.status, 200);
  assert.equal(privateGet.res.data.stem.status, "succeeded");
  assert.equal(Object.keys(privateGet.res.data.stem.outputs).length, 4);

  const generatedDb = { rzV2: { media: [], mediaUsage: {} } };
  global.fetch = async (url, options) => {
    assert.ok(String(url).startsWith("https://supabase.test/storage/v1/object/rizora-private-media/"));
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-upsert"], "false");
    return json({ Key: "user-3/generated.mp3" });
  };
  await storeGeneratedAudio(generatedDb, "user-3", Buffer.from("generated-stem-audio"), "noir-vocals.mp3");
  assert.equal(generatedDb.rzV2.media[0].provider, "supabase");
  assert.equal(generatedDb.rzV2.media[0].bucket, "rizora-private-media");
  assert.ok(generatedDb.rzV2.media[0].objectPath.startsWith("user-3/"));

  const otherUser = { id: "user-2", username: "other" };
  const denied = makeContext({ url: "/api/music/stems/" + db.musicStems[0].id, method: "GET", user: otherUser, db, storeGeneratedAudio });
  await handleRizoraMusic(denied.ctx);
  assert.equal(denied.res.status, 404);

  const noAuth = makeContext({ url: "/api/music/split", method: "POST", body: { mediaId: "source-media-1" }, user: null, db, storeGeneratedAudio });
  await handleRizoraMusic(noAuth.ctx);
  assert.equal(noAuth.res.status, 401);

  console.log("RIZORA NOIR real stem separation tests: PASS");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
