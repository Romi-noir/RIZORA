"use strict";

const assert = require("node:assert/strict");
const { handleRizoraMusicServices } = require("../rizora-v2-music-services");

async function request(path, address) {
  let response;
  const req = {
    method: "GET",
    url: path,
    headers: {},
    socket: { remoteAddress: address || "127.0.0.91" }
  };
  const handled = await handleRizoraMusicServices({
    req,
    url: new URL(path, "https://rizora.test"),
    res: {},
    db: {},
    getCurrentUser: () => null,
    sendJSON: (_res, status, data) => { response = { status, data }; },
    sendError: (_res, status, message) => { response = { status, data: { error: message } }; }
  });
  assert.equal(handled, true);
  return response;
}

async function main() {
  const originalFetch = global.fetch;
  const originalKey = process.env.AUDIUS_API_KEY;
  const originalCommercial = process.env.AUDIUS_COMMERCIAL_USE;
  const calls = [];

  process.env.AUDIUS_API_KEY = "test-audius-key";
  process.env.AUDIUS_COMMERCIAL_USE = "false";

  global.fetch = async (input, options) => {
    const url = new URL(String(input));
    calls.push({ url, options: options || {} });
    assert.equal(options.headers["x-api-key"], "test-audius-key");
    assert.equal(url.pathname, "/v1/tracks/trending");
    assert.equal(url.searchParams.get("limit"), "40");
    assert.equal(url.searchParams.get("app_name"), "RIZORA");
    assert.equal(url.searchParams.get("time"), "week");
    assert.equal(url.searchParams.get("genre"), "Electronic");

    const valid = {
      id: "audius-trending-001",
      title: "Purple Horizon",
      artist_name: "Sample Artist",
      duration: 188,
      genre: "Electronic",
      permalink: "/sample-artist/purple-horizon",
      artwork: { "480x480": "https://cdn.example/purple-horizon.jpg" },
      is_streamable: true,
      is_stream_gated: false,
      is_unlisted: false,
      license: "open_music_license",
      copyright_line: "© Sample Artist",
      producer_copyright_line: "© Sample Artist",
      user: {
        name: "Sample Artist",
        handle: "sample-artist",
        permalink: "/sample-artist"
      }
    };
    const gated = Object.assign({}, valid, { id: "audius-trending-gated", is_stream_gated: true });
    const unlisted = Object.assign({}, valid, { id: "audius-trending-unlisted", is_unlisted: true });
    const blocked = Object.assign({}, valid, { id: "audius-trending-blocked", is_streamable: false });
    return {
      ok: true,
      status: 200,
      async json() { return { data: [valid, gated, unlisted, blocked] }; }
    };
  };

  try {
    const result = await request("/api/music/trending?time=week&genre=Electronic");
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);
    assert.equal(result.data.tracks.length, 1);
    const track = result.data.tracks[0];
    assert.equal(track.id, "stream_a_audius-trending-001");
    assert.equal(track.title, "Purple Horizon");
    assert.equal(track.artist, "Sample Artist");
    assert.equal(track.providerName, "External audio catalogue");
    assert.equal(track.source, "external");
    assert.equal(track.downloadable, false);
    assert.match(track.audioUrl, /api\.audius\.co\/v1\/tracks\/audius-trending-001\/stream/);
    assert.equal(track.providerTrackUrl, "https://audius.co/sample-artist/purple-horizon");
    assert.equal(track.licenseLabel, "Open Music License (OML)");
    assert.equal(calls.length, 1);

    const invalid = await request("/api/music/trending?time=forever&genre=Electronic", "127.0.0.92");
    assert.equal(invalid.status, 400);
    assert.equal(calls.length, 1, "Invalid trending windows must not call Audius.");

    console.log("RIZORA Audius trending regression tests: PASS");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.AUDIUS_API_KEY;
    else process.env.AUDIUS_API_KEY = originalKey;
    if (originalCommercial === undefined) delete process.env.AUDIUS_COMMERCIAL_USE;
    else process.env.AUDIUS_COMMERCIAL_USE = originalCommercial;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
