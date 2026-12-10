"use strict";

const assert = require("node:assert/strict");
const {
  createMusicSourcesHandler,
  approvedForCommercialMusicBrainz,
  normalizeMusicBrainz,
  normalizeLyricsSearch,
  normalizeLyricsRecord,
  retryAfterSeconds
} = require("../rizora-music-sources");

function response(status, payload, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers[String(name).toLowerCase()] || null;
      }
    },
    async json() { return payload; }
  };
}

function context(path, options = {}) {
  const result = {};
  const req = {
    method: options.method || "GET",
    url: path,
    headers: {},
    socket: { remoteAddress: "127.0.0.1" }
  };
  return {
    result,
    ctx: {
      req,
      res: {},
      sendJSON(_res, status, body) {
        result.status = status;
        result.body = body;
        return true;
      },
      sendError(_res, status, message) {
        result.status = status;
        result.body = { error: message };
        return true;
      }
    }
  };
}

async function run() {
  assert.equal(approvedForCommercialMusicBrainz({}), false);
  assert.equal(approvedForCommercialMusicBrainz({ MUSICBRAINZ_COMMERCIAL_USE_APPROVED: "true" }), true);
  assert.equal(retryAfterSeconds("3"), 3);
  assert.equal(retryAfterSeconds(""), 5);

  const normalizedRecordings = normalizeMusicBrainz({
    recordings: [{
      id: "mbid-1",
      title: "Example Song",
      length: 187000,
      score: "98",
      "first-release-date": "2024-01-01",
      "artist-credit": [{ name: "Example Artist", joinphrase: "" }],
      releases: [{ id: "release-1", title: "Example Album", date: "2024" }]
    }]
  }, "recording");
  assert.equal(normalizedRecordings[0].artist, "Example Artist");
  assert.equal(normalizedRecordings[0].durationMs, 187000);
  assert.equal(normalizedRecordings[0].releases[0].title, "Example Album");

  const summaries = normalizeLyricsSearch([{
    id: 7,
    trackName: "Example Song",
    artistName: "Example Artist",
    hasPlainLyrics: true,
    hasSyncedLyrics: true
  }]);
  assert.equal(summaries[0].hasSyncedLyrics, true);
  assert.equal(summaries[0].hasPlainLyrics, true);
  assert.equal(Object.prototype.hasOwnProperty.call(summaries[0], "plainLyrics"), false);
  assert.equal(normalizeLyricsRecord({ trackName: "Song", artistName: "Artist", plainLyrics: "Words" }).plainLyrics, "Words");

  let fetchCalls = [];
  const disabled = createMusicSourcesHandler({
    env: {},
    fetchImpl: async () => { throw new Error("MusicBrainz must be gated"); }
  });
  let call = context("/api/music/musicbrainz/search?q=Example");
  await disabled(call.ctx);
  assert.equal(call.result.status, 503);
  assert.equal(call.result.body.code, "MUSIC_METADATA_COMMERCIAL_APPROVAL_REQUIRED");
  assert.equal(call.result.body.error, "Track details are not available yet.");
  assert.doesNotMatch(call.result.body.error, /Audius|Jamendo|LRCLIB|MusicBrainz/i);

  const enabled = createMusicSourcesHandler({
    env: { MUSICBRAINZ_COMMERCIAL_USE_APPROVED: "true" },
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url: String(url), headers: init.headers });
      return response(200, {
        recordings: [{
          id: "mbid-2",
          title: "Example Song",
          "artist-credit": [{ name: "Example Artist", joinphrase: "" }],
          length: 187000,
          score: 99
        }]
      });
    }
  });
  call = context("/api/music/musicbrainz/search?q=Example%20Song&type=recording");
  await enabled(call.ctx);
  assert.equal(call.result.status, 200);
  assert.equal(Object.prototype.hasOwnProperty.call(call.result.body, "provider"), false, "Provider names must not leak into RIZORA API responses.");
  assert.equal(call.result.body.results[0].artist, "Example Artist");
  assert.match(fetchCalls[0].url, /\/recording\/\?query=Example\+Song&fmt=json&limit=25$/);
  assert.match(fetchCalls[0].headers["User-Agent"], /^RIZORA\//);

  let blockedLyricsFetches = 0;
  const lyricsLocked = createMusicSourcesHandler({
    env: {},
    fetchImpl: async () => { blockedLyricsFetches += 1; throw new Error("Lyrics must stay blocked until approved"); }
  });
  call = context("/api/music/lyrics/get?track_name=Example%20Song&artist_name=Example%20Artist");
  await lyricsLocked(call.ctx);
  assert.equal(call.result.status, 403);
  assert.equal(blockedLyricsFetches, 0);

  fetchCalls = [];
  const lyricsHandler = createMusicSourcesHandler({
    env: { LRCLIB_USER_AGENT: "RIZORA-test/1.0 (https://rizora.com.ng)", LRCLIB_LYRICS_DISPLAY_APPROVED: "true" },
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url: String(url), headers: init.headers });
      if (String(url).includes("/api/v2/search")) {
        const searchUrl = new URL(String(url));
        assert.equal(searchUrl.searchParams.get("track_name"), "Example Song");
        return response(200, [{
          id: 11,
          trackName: "Example Song",
          artistName: "Example Artist",
          albumName: "Example Album",
          duration: 187,
          instrumental: false,
          hasPlainLyrics: true,
          hasSyncedLyrics: true,
          hasWordSync: false
        }]);
      }
      return response(200, {
        id: 11,
        trackName: "Example Song",
        artistName: "Example Artist",
        albumName: "Example Album",
        duration: 187,
        plainLyrics: "Example lyrics",
        syncedLyrics: "[00:01.00] Example lyrics",
        instrumental: false
      });
    }
  });

  call = context("/api/music/lyrics/search?q=Example%20Song");
  await lyricsHandler(call.ctx);
  assert.equal(call.result.status, 200);
  assert.equal(call.result.body.results[0].trackName, "Example Song");
  assert.equal(Object.prototype.hasOwnProperty.call(call.result.body, "provider"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(call.result.body.results[0], "plainLyrics"), false);
  assert.match(fetchCalls[0].headers["User-Agent"], /RIZORA-test/);

  call = context("/api/music/lyrics/get?track_name=Example%20Song&artist_name=Example%20Artist&album_name=Example%20Album&duration=187");
  await lyricsHandler(call.ctx);
  assert.equal(call.result.status, 200);
  assert.equal(call.result.body.lyrics.plainLyrics, "Example lyrics");
  assert.equal(Object.prototype.hasOwnProperty.call(call.result.body, "provider"), false);
  const getUrl = new URL(fetchCalls[1].url);
  assert.equal(getUrl.searchParams.get("duration"), "187");
  assert.equal(getUrl.searchParams.get("artist_name"), "Example Artist");

  let rateLimitCalls = 0;
  const limited = createMusicSourcesHandler({
    env: {},
    fetchImpl: async () => {
      rateLimitCalls += 1;
      return response(429, { message: "Too many requests" }, { "retry-after": "4" });
    }
  });
  call = context("/api/music/lyrics/search?q=Rate%20Limited");
  await limited(call.ctx);
  assert.equal(call.result.status, 429);
  assert.equal(call.result.body.retryAfterSeconds, 4);
  assert.equal(rateLimitCalls, 1);

  const invalid = context("/api/music/lyrics/get?track_name=OnlyTitle");
  await lyricsHandler(invalid.ctx);
  assert.equal(invalid.result.status, 400);

  const methodNotAllowed = context("/api/music/lyrics/search?q=Example", { method: "POST" });
  assert.equal(await lyricsHandler(methodNotAllowed.ctx), false);

  console.log("RIZORA MusicBrainz and LRCLIB integration tests: PASS");
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
