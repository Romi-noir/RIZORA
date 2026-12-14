"use strict";

const assert = require("assert");
const { handleRizoraMusic } = require("../rizora-v2-music");

async function callSearch(query, address) {
  let response;
  const req = {
    method: "GET",
    url: "/api/music/audius/search?q=" + encodeURIComponent(query),
    headers: {},
    socket: { remoteAddress: address }
  };
  const res = {};
  const handled = await handleRizoraMusic({
    req,
    res,
    db: {},
    getCurrentUser: () => null,
    sendJSON: (_res, status, data) => { response = { status, data }; },
    sendError: (_res, status, message) => { response = { status, data: { error: message } }; }
  });
  assert.strictEqual(handled, true);
  return response;
}

async function main() {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.AUDIUS_API_KEY;
  let providerCalls = 0;
  let providerUrl;
  let providerHeaders;

  process.env.AUDIUS_API_KEY = "test-audius-key";
  global.fetch = async (url, options) => {
    providerCalls++;
    providerUrl = String(url);
    providerHeaders = options.headers;
    const baseTrack = {
      id: "track-123",
      title: "Night Drive",
      duration: 187,
      genre: "Electronic",
      permalink: "/artist/night-drive",
      artwork: { "480x480": "https://cdn.audius.co/artwork.jpg" },
      is_streamable: true,
      is_stream_gated: false,
      is_unlisted: false,
      license: "open_music_license",
      copyright_line: "© Sample Artist",
      user: {
        name: "Sample Artist",
        permalink: "/artist"
      }
    };
    const query = new URL(String(url)).searchParams.get("query") || "";
    const data = query === "cclicensed"
      ? [Object.assign({}, baseTrack, {
          id: "track-cc",
          title: "CC Licensed Track",
          permalink: "/artist/cc-licensed-track",
          license: "Attribution CC BY",
          copyright_line: null,
          producer_copyright_line: null
        })]
      : [baseTrack];
    return { ok: true, json: async () => ({ data }) };
  };

  try {
    const result = await callSearch("night drive", "127.0.0.42");
    assert.strictEqual(result.status, 200);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(result.data, "provider"), false);
    const track = result.data.tracks[0];
    assert(track, "The Audius route should return the streamable, rights-cleared track.");
    assert.strictEqual(track.source, "external");
    assert.strictEqual(track.providerName, "External audio catalogue");
    assert.strictEqual(track.title, "Night Drive");
    assert.strictEqual(track.artist, "Sample Artist");
    assert.strictEqual(track.duration, "3:07");
    assert.strictEqual(track.audioUrl, "https://api.audius.co/v1/tracks/track-123/stream?app_name=RIZORA");
    assert.strictEqual(track.providerTrackUrl, "https://audius.co/artist/night-drive");
    assert.strictEqual(track.artistProfileUrl, "https://audius.co/artist");
    assert.strictEqual(track.copyrightNotice, "© Sample Artist");
    assert.strictEqual(track.licenseLabel, "Open Music License (OML)");
    assert.strictEqual(track.licenseUrl, "https://openaudiofoundation.org/open-music-license.pdf");
    const ccLicensed = await callSearch("cclicensed", "127.0.0.44");
    assert.strictEqual(ccLicensed.status, 200);
    assert.strictEqual(ccLicensed.data.tracks.length, 1);
    assert.strictEqual(ccLicensed.data.tracks[0].providerTrackUrl, "https://audius.co/artist/cc-licensed-track");
    assert.strictEqual(ccLicensed.data.tracks[0].artistProfileUrl, "https://audius.co/artist");
    assert.strictEqual(ccLicensed.data.tracks[0].licenseUrl, "https://creativecommons.org/licenses/by/4.0/");
    assert.strictEqual(ccLicensed.data.tracks[0].licenseLabel, "CC BY 4.0");
    assert.strictEqual(ccLicensed.data.tracks[0].copyrightNotice, "");
    assert(providerUrl.startsWith("https://api.audius.co/v1/tracks/search?"));
    assert.strictEqual(providerHeaders["x-api-key"], "test-audius-key");

    const invalid = await callSearch("x", "127.0.0.43");
    assert.strictEqual(invalid.status, 400);
    assert.strictEqual(providerCalls, 2, "The invalid short query must not make another upstream request.");

    for (let i = 1; i < 30; i++) {
      const limited = await callSearch("night drive", "127.0.0.42");
      assert.strictEqual(limited.status, 200);
    }
    const rateLimited = await callSearch("night drive", "127.0.0.42");
    assert.strictEqual(rateLimited.status, 429);
    assert.strictEqual(providerCalls, 2, "Only the original and the separate CC-licensed search should reach Audius; repeated searches should use cache.");
    console.log("RIZORA Audius search checks: PASS");
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.AUDIUS_API_KEY;
    else process.env.AUDIUS_API_KEY = originalApiKey;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
