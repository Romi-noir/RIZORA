"use strict";

const assert = require("node:assert/strict");
const EventEmitter = require("node:events");
const { handleRizoraAceStep, createAceStepClient, configuredBaseUrl } = require("../rizora-acestep");

function fakeResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; }
  };
}

function makeRequest(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = {};
  if (body !== undefined) {
    process.nextTick(() => {
      req.emit("data", Buffer.from(JSON.stringify(body)));
      req.emit("end");
    });
  }
  return req;
}

async function callRoute({ method = "GET", url, body, userId = "user-ace-1", db, storeGeneratedAudio, mediaStorageConfigured = () => true }) {
  let response;
  const req = makeRequest(method, url, body);
  const ctx = {
    req,
    res: {},
    url: new URL(url, "https://rizora.test"),
    db: db || {},
    user: userId ? { id: userId, username: "creator" } : null,
    saveDB() {},
    mediaStorageConfigured,
    storeGeneratedAudio: storeGeneratedAudio || (async () => ({ id: "media-test", url: "/api/v2/media/media-test.mp3" })),
    sendJSON(_res, status, data) { response = { status, data }; },
    sendError(_res, status, message) { response = { status, data: { error: message } }; }
  };
  const handled = await handleRizoraAceStep(ctx);
  return { handled, response, db: ctx.db };
}

async function main() {
  const originalUrl = process.env.ACE_STEP_API_URL;
  const originalKey = process.env.ACE_STEP_API_KEY;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFetch = global.fetch;
  const calls = [];
  let queryCount = 0;
  const audioBytes = Uint8Array.from([1, 2, 3, 4, 5]).buffer;

  process.env.ACE_STEP_API_URL = "https://acestep.internal";
  process.env.ACE_STEP_API_KEY = "test-ace-key";
  process.env.NODE_ENV = "production";
  assert.equal(configuredBaseUrl(), "https://acestep.internal");
  assert.equal(configuredBaseUrl({ ACE_STEP_API_URL: "file:///tmp/ace" }), "");

  global.fetch = async (input, options) => {
    const url = new URL(String(input));
    calls.push({ url, options: options || {} });
    assert.equal(options.headers.Authorization, "Bearer test-ace-key");
    if (url.pathname === "/release_task") {
      const requestBody = JSON.parse(options.body);
      if (requestBody.prompt.indexOf("Genre:") !== -1) {
        assert.match(requestBody.prompt, /Genre: Afrobeats/);
        assert.match(requestBody.prompt, /Mood: Modern/);
        assert.match(requestBody.prompt, /A mellow Afro-fusion groove/);
      } else {
        assert.equal(requestBody.prompt, "A mellow Afro-fusion groove");
      }
      assert.equal(requestBody.audio_duration, 30);
      assert.equal(requestBody.audio_format, "mp3");
      assert.equal(requestBody.lyrics, "[inst]");
      return fakeResponse(200, { data: { task_id: "provider-task-ace-001" }, code: 200, error: null });
    }
    if (url.pathname === "/query_result") {
      queryCount += 1;
      if (queryCount === 1) {
        return fakeResponse(200, { data: [{ task_id: "provider-task-ace-001", status: 0 }] });
      }
      return fakeResponse(200, {
        data: [{
          task_id: "provider-task-ace-001",
          status: 1,
          result: JSON.stringify([{ file: "/v1/audio?path=%2Ftmp%2Fgenerated.mp3", dit_model: "acestep-v15-turbo" }])
        }]
      });
    }
    if (url.pathname === "/v1/audio") {
      assert.equal(url.searchParams.get("path"), "/tmp/generated.mp3");
      return {
        ok: true,
        status: 200,
        headers: { get(name) { return name.toLowerCase() === "content-type" ? "audio/mpeg" : null; } },
        async arrayBuffer() { return audioBytes; }
      };
    }
    throw new Error("Unexpected ACE-Step request: " + url.href);
  };

  try {
    const client = createAceStepClient();
    const clientTaskId = await client.createTask({
      prompt: "A mellow Afro-fusion groove",
      durationSeconds: 30,
      forceInstrumental: true
    });
    assert.equal(clientTaskId, "provider-task-ace-001");

    const config = await callRoute({ url: "/api/music/acestep/config" });
    assert.equal(config.handled, true);
    assert.equal(config.response.status, 200);
    assert.equal(config.response.data.enabled, true);

    const db = { musicAIJobs: [], musicOutputs: [] };
    const started = await callRoute({
      method: "POST",
      url: "/api/music/acestep/generate",
      body: { prompt: "A mellow Afro-fusion groove", genre: "Afrobeats", mood: "Modern", durationSeconds: 30, forceInstrumental: true },
      db
    });
    assert.equal(started.response.status, 202);
    assert.equal(started.response.data.job.status, "processing");
    const jobId = started.response.data.job.id;
    assert(jobId);
    assert.equal(Object.prototype.hasOwnProperty.call(started.response.data.job, "providerTaskId"), false);

    const pending = await callRoute({ url: "/api/music/acestep/jobs/" + jobId, db });
    assert.equal(pending.response.status, 200);
    assert.equal(pending.response.data.job.status, "processing");

    let storedBuffer = null;
    const completed = await callRoute({
      url: "/api/music/acestep/jobs/" + jobId,
      db,
      storeGeneratedAudio: async (_db, ownerId, buffer, filename) => {
        assert.equal(ownerId, "user-ace-1");
        assert.equal(filename, "rizora-acestep-" + jobId + ".mp3");
        storedBuffer = buffer;
        return { id: "media-ace-1", url: "/api/v2/media/media-ace-1.mp3" };
      }
    });
    assert.equal(completed.response.status, 200);
    assert.equal(completed.response.data.job.status, "succeeded");
    assert.equal(completed.response.data.job.media.url, "/api/v2/media/media-ace-1.mp3");
    assert.equal(completed.response.data.job.output.provider, "RIZORA Studio Engine");
    assert(Buffer.isBuffer(storedBuffer));
    assert.deepEqual(Array.from(storedBuffer), [1, 2, 3, 4, 5]);
    assert.equal(db.musicOutputs.length, 1);

    const denied = await callRoute({
      url: "/api/music/acestep/jobs/" + jobId,
      db,
      userId: "another-user"
    });
    assert.equal(denied.response.status, 404);

    const invalid = await callRoute({
      method: "POST",
      url: "/api/music/acestep/generate",
      body: { prompt: "short", durationSeconds: 30 },
      db: { musicAIJobs: [], musicOutputs: [] }
    });
    assert.equal(invalid.response.status, 400);

    const noStorage = await callRoute({
      method: "POST",
      url: "/api/music/acestep/generate",
      body: { prompt: "A mellow Afro-fusion groove", durationSeconds: 30 },
      db: { musicAIJobs: [], musicOutputs: [] },
      mediaStorageConfigured: () => false
    });
    assert.equal(noStorage.response.status, 503);

    const hostileClient = createAceStepClient({
      env: { ACE_STEP_API_URL: "https://acestep.internal" },
      fetchImpl: async input => {
        const url = new URL(String(input));
        if (url.pathname === "/release_task") return fakeResponse(200, { data: { task_id: "hostile-task" } });
        if (url.pathname === "/query_result") return fakeResponse(200, { data: [{ task_id: "hostile-task", status: 1, result: JSON.stringify([{ file: "https://evil.example/v1/audio?path=%2Ftmp%2Fx.mp3" }]) }] });
        throw new Error("Unexpected request");
      }
    });
    const hostileTaskId = await hostileClient.createTask({ prompt: "A valid musical prompt", durationSeconds: 30 });
    const hostileResult = await hostileClient.queryTask(hostileTaskId);
    await assert.rejects(
      hostileClient.fetchGeneratedAudio(JSON.parse(hostileResult.result)[0].file),
      /unsupported audio location/i
    );

    assert(calls.some(call => call.url.pathname === "/release_task"));
    assert(calls.some(call => call.url.pathname === "/query_result"));
    assert(calls.some(call => call.url.pathname === "/v1/audio"));
    console.log("RIZORA ACE-Step integration regression tests: PASS");
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.ACE_STEP_API_URL;
    else process.env.ACE_STEP_API_URL = originalUrl;
    if (originalKey === undefined) delete process.env.ACE_STEP_API_KEY;
    else process.env.ACE_STEP_API_KEY = originalKey;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
