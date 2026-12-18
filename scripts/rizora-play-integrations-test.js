"use strict";

const assert = require("assert");
const { handleRizoraMusicServices } = require("../rizora-v2-music-services");

async function request(path, address) {
  let response;
  const req = {
    method: "GET",
    url: path,
    headers: {},
    socket: { remoteAddress: address || "127.0.0.71" }
  };
  const handled = await handleRizoraMusicServices({
    req,
    res: {},
    db: {},
    getCurrentUser: () => null,
    sendJSON: (_res, status, data) => { response = { status, data }; },
    sendError: (_res, status, message) => { response = { status, data: { error: message } }; }
  });
  assert.strictEqual(handled, true, "The requested RIZORA PLAY service route should be handled.");
  return response;
}

async function main() {
  const originalFetch = global.fetch;
  const originalJamendoId = process.env.JAMENDO_CLIENT_ID;
  const originalAudiusKey = process.env.AUDIUS_API_KEY;
  const originalAudiusCommercialUse = process.env.AUDIUS_COMMERCIAL_USE;
  const originalJamendoApproval = process.env.JAMENDO_PLAY_APPROVED;
  const originalMusicBrainzApproval = process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED;
  const originalLyricsDisplayApproval = process.env.LRCLIB_LYRICS_DISPLAY_APPROVED;
  const calls = [];

  process.env.JAMENDO_CLIENT_ID = "test-jamendo-client";
  process.env.AUDIUS_API_KEY = "test-audius-key";
  process.env.AUDIUS_COMMERCIAL_USE = "false";
  process.env.JAMENDO_PLAY_APPROVED = "false";
  process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED = "false";
  process.env.LRCLIB_LYRICS_DISPLAY_APPROVED = "false";

  global.fetch = async (input, options) => {
    const url = new URL(String(input));
    calls.push({ url, options: options || {} });

    if (url.hostname === "api.audius.co") {
      assert.strictEqual(options.headers["x-api-key"], "test-audius-key");
      if (url.pathname === "/v1/tracks/trending") {
        assert.strictEqual(url.searchParams.get("limit"), "40");
        assert.strictEqual(url.searchParams.get("time"), "week");
        assert.strictEqual(url.searchParams.get("genre"), "Electronic");
        return { ok: true, json: async () => ({ data: [{
          id: "audius-trending-001",
          title: "Afterglow",
          duration: 204,
          genre: "Electronic",
          artwork: { "480x480": "https://cdn.example/trending.jpg" },
          permalink: "/sample-artist/afterglow",
          is_streamable: true,
          is_stream_gated: false,
          license: "open_music_license",
          copyright_line: "© Sample Artist",
          user: { name: "Sample Artist", permalink: "/sample-artist" }
        }] }) };
      }
      assert.strictEqual(url.searchParams.get("limit"), "100", "Audius should search beyond its first page so filtered results are not needlessly sparse.");
      const query = url.searchParams.get("query").toLowerCase();
      const baseTrack = {
        id: "audius-001",
        title: "Night Drive",
        duration: 187,
        genre: "Electronic",
        artwork: { "480x480": "https://cdn.example/a.jpg" },
        permalink: "/sample-artist/night-drive",
        is_streamable: true,
        is_stream_gated: false,
        license: "open_music_license",
        copyright_line: "© Sample Artist",
        user: { name: "Sample Artist", permalink: "/sample-artist" }
      };
      const data = [baseTrack];
      if (query.includes("allrights")) {
        data.splice(0, data.length, Object.assign({}, baseTrack, {
          id: "audius-all-rights-reserved",
          title: "All Rights Reserved Default",
          license: "All rights reserved",
          copyright_line: null,
          producer_copyright_line: null
        }));
      } else if (query.includes("cclicensed")) {
        data.splice(0, data.length, Object.assign({}, baseTrack, {
          id: "audius-cc-licensed",
          title: "CC Licensed Track",
          permalink: "/sample-artist/cc-licensed-track",
          license: "Attribution CC BY",
          copyright_line: null,
          producer_copyright_line: null
        }));
      }
      if (query.includes("licensecheck") || query.includes("noncommercial")) {
        data.push(Object.assign({}, baseTrack, { id: "audius-nc", license: "cc_by_nc" }));
        data.push(Object.assign({}, baseTrack, { id: "audius-gated", is_stream_gated: true }));
        data.push(Object.assign({}, baseTrack, { id: "audius-no-copyright", copyright_line: null, producer_copyright_line: null }));
      }
      return { ok: true, json: async () => ({ data }) };
    }

    if (url.hostname === "api.jamendo.com") {
      assert.strictEqual(url.searchParams.get("client_id"), "test-jamendo-client");
      assert.strictEqual(url.searchParams.get("audioformat"), "mp32");
      const query = url.searchParams.get("search").toLowerCase();
      const allowed = query.indexOf("allowed") >= 0;
      const baseTrack = {
        id: allowed ? "jamendo-allowed" : "jamendo-preview",
        name: allowed ? "Allowed Track" : "Preview Track",
        artist_name: "Independent Artist",
        album_name: "First Light",
        album_image: "https://cdn.example/j.jpg",
        shareurl: "https://www.jamendo.com/track/1848357",
        shorturl: "https://jamen.do/t/1848357",
        audio: query.indexOf("insecure") >= 0 ? "http://cdn.jamendo.example/insecure.mp3" : "https://cdn.jamendo.example/preview.mp3",
        audiodownload: allowed ? "https://cdn.jamendo.example/download.mp3" : "",
        audiodownload_allowed: allowed,
        license_ccurl: "https://creativecommons.org/licenses/by-sa/4.0/",
        duration: 194,
        releasedate: "2024-06-01",
        musicinfo: { tags: { genres: ["Electronic"] } }
      };
      const results = [baseTrack];
      if (query.indexOf("noncommercial") >= 0) {
        results.push(Object.assign({}, baseTrack, {
          id: "jamendo-noncommercial",
          name: "Noncommercial Track",
          license_ccurl: "https://creativecommons.org/licenses/by-nc-sa/4.0/"
        }));
      }
      return { ok: true, json: async () => ({ results }) };
    }

    if (url.hostname === "lrclib.net") {
      assert.strictEqual(url.pathname, "/api/get");
      assert.strictEqual(options.headers["User-Agent"], "RIZORA/8.1.0 (https://rizora.com.ng; contact: rizora.hq@gmail.com)");
      return {
        ok: true,
        json: async () => ({
          trackName: "Night Drive",
          artistName: "Sample Artist",
          albumName: "First Light",
          duration: 194,
          instrumental: false,
          hasWordSync: false,
          plainLyrics: "First line\nSecond line",
          syncedLyrics: "[00:01.20]First line\n[00:03.50]Second line"
        })
      };
    }

    if (url.hostname === "musicbrainz.org") {
      assert.strictEqual(options.headers["User-Agent"], "RIZORA/8.1.0 (https://rizora.com.ng; contact: rizora.hq@gmail.com)");
      return {
        ok: true,
        json: async () => ({
          recordings: [{
            id: "recording-id",
            title: "Night Drive",
            length: 194000,
            score: 100,
            "artist-credit": [{
              name: "Sample Artist",
              joinphrase: " feat. ",
              artist: { id: "artist-id", name: "Sample Artist" }
            }, {
              name: "Guest Artist",
              artist: { id: "guest-id", name: "Guest Artist" }
            }],
            releases: [{ id: "release-id", title: "First Light", date: "2024-06-01", country: "US" }],
            tags: [{ name: "electronic" }, { name: "ambient" }]
          }]
        })
      };
    }

    throw new Error("Unexpected upstream request: " + url.href);
  };

  try {
    const jamendoBlocked = await request("/api/music/jamendo/search?q=blocked", "127.0.0.70");
    assert.strictEqual(jamendoBlocked.status, 503, "The Jamendo catalogue must stay disabled until applicable commercial-use permission is confirmed.");
    const metadataBlocked = await request("/api/music/metadata/search?title=blocked", "127.0.0.69");
    assert.strictEqual(metadataBlocked.status, 503, "Commercial metadata lookup must stay disabled until permission is explicit.");
    assert.strictEqual(calls.some(call => call.url.hostname === "api.jamendo.com" || call.url.hostname === "musicbrainz.org"), false, "Disabled services must not receive upstream requests.");
    process.env.JAMENDO_PLAY_APPROVED = "true";
    const insecureJamendoAudio = await request("/api/music/jamendo/search?q=insecure%20audio", "127.0.0.77");
    assert.strictEqual(insecureJamendoAudio.status, 200);
    assert.strictEqual(insecureJamendoAudio.data.tracks.length, 0, "Jamendo audio URLs must use HTTPS.");
    process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED = "true";
    const search = await request("/api/music/search?q=night%20drive", "127.0.0.71");
    assert.strictEqual(search.status, 200);
    assert.strictEqual(search.data.success, true);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(search.data, "provider"), false);
    assert.strictEqual(search.data.tracks.length, 2);
    assert(search.data.tracks.every(track => track.source === "external"));
    const audiusTrack = search.data.tracks.find(track => track.id === "stream_a_audius-001");
    assert(audiusTrack);
    assert.strictEqual(audiusTrack.providerName, "Audius");
    assert.strictEqual(audiusTrack.providerTrackUrl, "https://audius.co/sample-artist/night-drive");
    assert.strictEqual(audiusTrack.copyrightNotice, "© Sample Artist");
    assert.strictEqual(audiusTrack.licenseLabel, "Open Music License (OML)");
    assert.match(audiusTrack.licenseUrl, /open-music-license\.pdf$/);
    const ccLicensed = await request("/api/music/audius/search?q=cclicensed", "127.0.0.84");
    assert.strictEqual(ccLicensed.status, 200);
    assert.strictEqual(ccLicensed.data.tracks.length, 1, "A commercially usable CC track with a relative Audius permalink should be discoverable without inventing a copyright notice.");
    assert.strictEqual(ccLicensed.data.tracks[0].providerTrackUrl, "https://audius.co/sample-artist/cc-licensed-track");
    assert.strictEqual(ccLicensed.data.tracks[0].artistProfileUrl, "https://audius.co/sample-artist");
    assert.strictEqual(ccLicensed.data.tracks[0].licenseUrl, "https://creativecommons.org/licenses/by/4.0/");
    assert.strictEqual(ccLicensed.data.tracks[0].licenseLabel, "CC BY 4.0");
    assert.strictEqual(ccLicensed.data.tracks[0].copyrightNotice, "");
    const audiusAlias = await request("/api/music/audius/search?q=night%20drive", "127.0.0.79");
    assert.strictEqual(audiusAlias.status, 200);
    assert.strictEqual(audiusAlias.data.tracks[0].providerName, "Audius");
    assert.strictEqual(audiusAlias.data.tracks[0].providerTrackUrl, "https://audius.co/sample-artist/night-drive");

    const invalidTrendingPeriod = await request("/api/music/trending?time=day", "127.0.0.88");
    assert.strictEqual(invalidTrendingPeriod.status, 400, "Trending must reject unsupported time ranges.");
    const trending = await request("/api/music/trending?time=week&genre=Electronic", "127.0.0.89");
    assert.strictEqual(trending.status, 200);
    assert.strictEqual(trending.data.success, true);
    assert.strictEqual(trending.data.tracks.length, 1);
    assert.strictEqual(trending.data.tracks[0].title, "Afterglow");
    assert.strictEqual(trending.data.tracks[0].providerName, "Audius");
    assert.strictEqual(trending.data.tracks[0].providerTrackUrl, "https://audius.co/sample-artist/afterglow");
    assert.strictEqual(trending.data.tracks[0].downloadable, false);
    assert.strictEqual(trending.data.tracks[0].licenseLabel, "Open Music License (OML)");
    const upstreamTrendCalls = calls.filter(call => call.url.pathname === "/v1/tracks/trending").length;
    const trendingCached = await request("/api/music/trending?time=week&genre=Electronic", "127.0.0.90");
    assert.strictEqual(trendingCached.status, 200);
    assert.strictEqual(calls.filter(call => call.url.pathname === "/v1/tracks/trending").length, upstreamTrendCalls, "Trending responses should use the short-lived server cache.");

    const preview = search.data.tracks.find(track => track.id === "stream_j_jamendo-preview");
    assert(preview);
    assert.strictEqual(preview.downloadable, false);
    assert.strictEqual(preview.downloadUrl, "");
    assert.strictEqual(preview.audioUrl, "https://cdn.jamendo.example/preview.mp3");
    assert.strictEqual(preview.providerName, "Jamendo");
    assert.strictEqual(preview.providerTrackUrl, "https://www.jamendo.com/track/1848357");
    assert.strictEqual(preview.licenseLabel, "CC BY-SA 4.0");
    assert.strictEqual(preview.licenseUrl, "https://creativecommons.org/licenses/by-sa/4.0/");

    const allowed = await request("/api/music/jamendo/search?q=allowed%20track", "127.0.0.72");
    assert.strictEqual(allowed.status, 200);
    assert.strictEqual(allowed.data.tracks[0].downloadable, true);
    assert.strictEqual(allowed.data.tracks[0].downloadUrl, "https://cdn.jamendo.example/download.mp3");
    assert(allowed.data.tracks[0].licenseUrl);
    assert.strictEqual(allowed.data.tracks[0].providerName, "Jamendo");
    assert.strictEqual(allowed.data.tracks[0].providerTrackUrl, "https://www.jamendo.com/track/1848357");
    const commercialFilter = await request("/api/music/jamendo/search?q=night%20drive%20noncommercial", "127.0.0.75");
    assert.strictEqual(commercialFilter.status, 200);
    assert.strictEqual(commercialFilter.data.tracks.length, 1, "Non-commercial Creative Commons tracks must be excluded from this commercial catalogue.");
    assert.strictEqual(commercialFilter.data.tracks[0].id, "stream_j_jamendo-preview");

    const audiusRightsFilter = await request("/api/music/audius/search?q=licensecheck", "127.0.0.78");
    assert.strictEqual(audiusRightsFilter.status, 200);
    assert.strictEqual(audiusRightsFilter.data.tracks.some(track => track.id === "stream_a_audius-nc"), true, "Non-commercial mode may surface CC BY-NC content with its exact licence attribution.");
    assert.strictEqual(audiusRightsFilter.data.tracks.some(track => track.id === "stream_a_audius-no-copyright"), true, "The OML's additional copyright-line requirement is conditional on commercial use.");
    assert.strictEqual(audiusRightsFilter.data.tracks.some(track => track.id === "stream_a_audius-gated"), false, "Gated Audius tracks must never be exposed as public streams.");
    assert.strictEqual(audiusRightsFilter.data.tracks.find(track => track.id === "stream_a_audius-nc").licenseUrl, "https://creativecommons.org/licenses/by-nc/4.0/");
    const allRightsDefault = await request("/api/music/audius/search?q=allrights", "127.0.0.86");
    assert.strictEqual(allRightsDefault.status, 200);
    assert.strictEqual(allRightsDefault.data.tracks.length, 1, "Audius' All Rights Reserved in-app label still uses OML for default API streaming.");
    assert.strictEqual(allRightsDefault.data.tracks[0].licenseLabel, "Open Music License (OML)");
    process.env.AUDIUS_COMMERCIAL_USE = "true";
    const audiusCommercialRights = await request("/api/music/audius/search?q=licensecheck", "127.0.0.85");
    assert.strictEqual(audiusCommercialRights.status, 200);
    assert.strictEqual(audiusCommercialRights.data.tracks.some(track => track.id === "stream_a_audius-nc"), false, "CC BY-NC content must be hidden when Audius playback is commercial.");
    assert.strictEqual(audiusCommercialRights.data.tracks.some(track => track.id === "stream_a_audius-no-copyright"), false, "Commercial OML playback requires a source-provided rights-owner notice.");
    assert.strictEqual(audiusCommercialRights.data.tracks.some(track => track.id === "stream_a_audius-001"), true, "Commercial OML tracks with a source-provided rights-owner notice remain available.");
    const allRightsCommercial = await request("/api/music/audius/search?q=allrights", "127.0.0.87");
    assert.strictEqual(allRightsCommercial.status, 200);
    assert.strictEqual(allRightsCommercial.data.tracks.length, 0, "Commercial OML playback requires a source-provided rights-owner notice even for All Rights Reserved defaults.");

    const lyricsBlocked = await request("/api/music/lyrics?track=Night%20Drive&artist=Sample%20Artist", "127.0.0.76");
    assert.strictEqual(lyricsBlocked.status, 403, "Full lyrics must remain blocked until display rights are approved.");
    assert.strictEqual(calls.some(call => call.url.hostname === "lrclib.net"), false, "Blocked lyric requests must not reach LRCLIB.");
    process.env.LRCLIB_LYRICS_DISPLAY_APPROVED = "true";
    const lyrics = await request("/api/music/lyrics?track=Night%20Drive&artist=Sample%20Artist&album=First%20Light&duration=194", "127.0.0.73");
    assert.strictEqual(lyrics.status, 200);
    assert.strictEqual(lyrics.data.lyrics.plainLyrics, "First line\nSecond line");
    assert.strictEqual(lyrics.data.lyrics.syncedLyrics, "[00:01.20]First line\n[00:03.50]Second line");

    const metadata = await request("/api/music/metadata/search?title=Night%20Drive&artist=Sample%20Artist", "127.0.0.74");
    assert.strictEqual(metadata.status, 200);
    assert.strictEqual(metadata.data.recordings[0].artist, "Sample Artist feat. Guest Artist");
    assert.strictEqual(metadata.data.recordings[0].release, "First Light");
    assert.deepStrictEqual(metadata.data.recordings[0].tags, ["electronic", "ambient"]);

    assert(calls.some(call => call.url.hostname === "api.audius.co"));
    assert(calls.some(call => call.url.hostname === "api.jamendo.com"));
    assert(calls.some(call => call.url.hostname === "lrclib.net"));
    assert(calls.some(call => call.url.hostname === "musicbrainz.org"));
    console.log("RIZORA PLAY unified services checks: PASS");
  } finally {
    global.fetch = originalFetch;
    if (originalJamendoId === undefined) delete process.env.JAMENDO_CLIENT_ID;
    else process.env.JAMENDO_CLIENT_ID = originalJamendoId;
    if (originalAudiusKey === undefined) delete process.env.AUDIUS_API_KEY;
    else process.env.AUDIUS_API_KEY = originalAudiusKey;
    if (originalAudiusCommercialUse === undefined) delete process.env.AUDIUS_COMMERCIAL_USE;
    else process.env.AUDIUS_COMMERCIAL_USE = originalAudiusCommercialUse;
    if (originalJamendoApproval === undefined) delete process.env.JAMENDO_PLAY_APPROVED;
    else process.env.JAMENDO_PLAY_APPROVED = originalJamendoApproval;
    if (originalMusicBrainzApproval === undefined) delete process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED;
    else process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED = originalMusicBrainzApproval;
    if (originalLyricsDisplayApproval === undefined) delete process.env.LRCLIB_LYRICS_DISPLAY_APPROVED;
    else process.env.LRCLIB_LYRICS_DISPLAY_APPROVED = originalLyricsDisplayApproval;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
