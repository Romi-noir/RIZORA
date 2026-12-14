"use strict";

const { createMusicSourcesHandler } = require("./rizora-music-sources");
const handleMusicSources = createMusicSourcesHandler();

const SEARCH_LIMITS = new Map();
const SEARCH_CACHE = new Map();
const TRENDING_CACHE = new Map();
const LYRICS_CACHE = new Map();
const METADATA_CACHE = new Map();
let musicBrainzQueue = Promise.resolve();
let musicBrainzLastRequestAt = 0;
let lrclibQueue = Promise.resolve();
let lrclibLastRequestAt = 0;
let lrclibBlockedUntil = 0;

function clean(value, max) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max || 180);
}

function cleanLyrics(value, max) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max || 120000);
}

function safeHttpUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return "";
    return parsed.toString();
  } catch (_) {
    return "";
  }
}
function safeProviderUrl(value, domains) {
  const text = safeHttpUrl(value);
  if (!text) return "";
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase();
    return (Array.isArray(domains) ? domains : [domains]).some(domain =>
      host === domain || host.endsWith("." + domain)
    ) ? parsed.toString() : "";
  } catch (_) {
    return "";
  }
}

function safeAudiusUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const candidate = raw.startsWith("/") && !raw.startsWith("//")
    ? "https://audius.co" + raw
    : raw;
  return safeProviderUrl(candidate, "audius.co");
}

function truthyFlag(value) {
  return value === true || value === 1 || /^(1|true|yes)$/i.test(String(value == null ? "" : value).trim());
}

function explicitlyFalse(value) {
  return value === false || value === 0 || /^(0|false|no)$/i.test(String(value == null ? "" : value).trim());
}

const AUDIUS_OML_URL = "https://openaudiofoundation.org/open-music-license.pdf";

function audiusCommercialUseEnabled() {
  return /^(1|true|yes|approved)$/i.test(String(process.env.AUDIUS_COMMERCIAL_USE || "").trim());
}

function audiusLicenseDetails(item) {
  const raw = item && (
    item.alternative_license_uri || item.alternativeLicenseUri ||
    item.license_url || item.licenseUrl || item.license_uri || item.licenseUri ||
    item.license
  );
  const value = raw && typeof raw === "object"
    ? (raw.url || raw.uri || raw.href || raw.name || raw.type || "")
    : raw;
  const text = clean(value, 500);
  if (!text) return { label: "Open Music License (OML)", url: AUDIUS_OML_URL };

  const lower = text.toLowerCase();
  const nonCommercial = /non[\s_-]*commercial|by[\s_-]*nc|cc[\s_-]*by[\s_-]*nc/.test(lower);
  if (nonCommercial && audiusCommercialUseEnabled()) return null;

  if (/^https?:\/\//i.test(text)) {
    if (/creativecommons\.org\/(?:licenses\/(?:by(?:-nc)?(?:-sa|-nd)?|zero)\/|publicdomain\/zero\/)/i.test(text)) {
      return { label: "Creative Commons license", url: safeHttpUrl(text) };
    }
    if (/openaudiofoundation\.org\/.*open-music-license/i.test(text) || /open.?music.?license/i.test(text)) {
      return { label: "Open Music License (OML)", url: AUDIUS_OML_URL };
    }
    return null;
  }

  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const ccUrls = {
    "cc-by": "https://creativecommons.org/licenses/by/4.0/",
    "cc-by-4-0": "https://creativecommons.org/licenses/by/4.0/",
    "attribution-cc-by": "https://creativecommons.org/licenses/by/4.0/",
    "attribution-cc-by-4-0": "https://creativecommons.org/licenses/by/4.0/",
    "cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
    "cc-by-sa-4-0": "https://creativecommons.org/licenses/by-sa/4.0/",
    "attribution-cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
    "attribution-cc-by-sa-4-0": "https://creativecommons.org/licenses/by-sa/4.0/",
    "cc-by-nd": "https://creativecommons.org/licenses/by-nd/4.0/",
    "cc-by-nd-4-0": "https://creativecommons.org/licenses/by-nd/4.0/",
    "attribution-cc-by-nd": "https://creativecommons.org/licenses/by-nd/4.0/",
    "attribution-cc-by-nd-4-0": "https://creativecommons.org/licenses/by-nd/4.0/",
    "cc-by-nc": "https://creativecommons.org/licenses/by-nc/4.0/",
    "cc-by-nc-4-0": "https://creativecommons.org/licenses/by-nc/4.0/",
    "attribution-cc-by-nc": "https://creativecommons.org/licenses/by-nc/4.0/",
    "attribution-cc-by-nc-4-0": "https://creativecommons.org/licenses/by-nc/4.0/",
    "cc-by-nc-sa": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    "cc-by-nc-sa-4-0": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    "attribution-cc-by-nc-sa": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    "attribution-cc-by-nc-sa-4-0": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    "cc-by-nc-nd": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
    "cc-by-nc-nd-4-0": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
    "attribution-cc-by-nc-nd": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
    "attribution-cc-by-nc-nd-4-0": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
    "cc0": "https://creativecommons.org/publicdomain/zero/1.0/",
    "cc-zero": "https://creativecommons.org/publicdomain/zero/1.0/"
  };
  if (ccUrls[slug]) {
    let label = "Creative Commons license";
    if (slug === "cc0" || slug === "cc-zero") label = "CC0";
    else if (slug.includes("cc-by-nc-sa") || slug.includes("attribution-cc-by-nc-sa")) label = "CC BY-NC-SA 4.0";
    else if (slug.includes("cc-by-nc-nd") || slug.includes("attribution-cc-by-nc-nd")) label = "CC BY-NC-ND 4.0";
    else if (slug.includes("cc-by-nc") || slug.includes("attribution-cc-by-nc")) label = "CC BY-NC 4.0";
    else if (slug.includes("cc-by-sa") || slug.includes("attribution-cc-by-sa")) label = "CC BY-SA 4.0";
    else if (slug.includes("cc-by-nd") || slug.includes("attribution-cc-by-nd")) label = "CC BY-ND 4.0";
    else if (slug.includes("cc-by") || slug.includes("attribution-cc-by")) label = "CC BY 4.0";
    return { label: label, url: ccUrls[slug] };
  }
  if (slug === "oml" || slug === "open-music-license" || slug === "all-rights-reserved") return { label: "Open Music License (OML)", url: AUDIUS_OML_URL };
  return null;
}

function audiusCopyrightNotice(item) {
  const raw = item && (
    item.copyright_line || item.copyrightLine ||
    item.producer_copyright_line || item.producerCopyrightLine
  );
  if (raw && typeof raw === "object") {
    const owner = clean(raw.text || raw.owner || raw.name || raw.value || "", 180);
    const year = clean(raw.year || "", 8);
    return owner ? owner + (year ? " · " + year : "") : "";
  }
  return clean(raw, 240);
}

function audiusTrackHasRequiredCredits(item, license) {
  if (!license) return false;
  // The OML grants Music Players the right to stream by default. Its additional
  // copyright-owner notice requirement applies when RIZORA is used commercially.
  // In non-commercial mode, the creator name, direct track link and OML link are
  // still rendered in the player. Commercial mode fails closed without a real
  // rights-owner notice supplied by Audius.
  if (license.label === "Open Music License (OML)" && audiusCommercialUseEnabled()) {
    return !!audiusCopyrightNotice(item);
  }
  return true;
}

function audiusTrackIsStreamable(item, apiKey) {
  const streamable = item && (item.is_streamable != null ? item.is_streamable : item.isStreamable);
  if (streamable != null && explicitlyFalse(streamable)) return false;
  if (truthyFlag(item && (item.is_stream_gated != null ? item.is_stream_gated : item.isStreamGated))) return false;
  if (truthyFlag(item && (item.is_unlisted != null ? item.is_unlisted : item.isUnlisted))) return false;
  const allowedKeys = item && (item.allowed_api_keys || item.allowedApiKeys);
  if (Array.isArray(allowedKeys) && allowedKeys.length && (!apiKey || !allowedKeys.includes(apiKey))) return false;
  return true;
}

function jamendoLicenseLabel(value) {
  const text = safeHttpUrl(value);
  const match = text.match(/licenses\/(by(?:-sa|-nd)?)\/(\d+(?:\.\d+)?)/i);
  if (match) return "CC " + match[1].toUpperCase() + " " + match[2];
  if (/creativecommons\.org\/publicdomain\/zero\//i.test(text)) return "CC0";
  return "Creative Commons license";
}

function durationLabel(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}

function cacheRead(cache, key) {
  const item = cache.get(key);
  if (!item || Date.now() >= item.expiresAt) {
    if (item) cache.delete(key);
    return null;
  }
  return item.value;
}

function cacheWrite(cache, key, value, ttlMs) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  if (cache.size > 500) {
    const now = Date.now();
    for (const [entryKey, item] of cache) {
      if (now >= item.expiresAt) cache.delete(entryKey);
      if (cache.size <= 400) break;
    }
  }
}

function rateAllowed(ctx, bucket, limit, windowMs) {
  const req = ctx.req || {};
  const headers = req.headers || {};
  const forwarded = String(headers["x-forwarded-for"] || "").split(",")[0].trim().slice(0, 80);
  const address = forwarded || String(req.socket && req.socket.remoteAddress || "unknown").slice(0, 80);
  let user = null;
  try {
    if (typeof ctx.getCurrentUser === "function") user = ctx.getCurrentUser(ctx.db, req);
  } catch (_) {}
  const key = bucket + "|" + String(user && user.id || "guest") + "|" + address;
  const now = Date.now();
  const state = SEARCH_LIMITS.get(key) || { count: 0, resetAt: now + windowMs };
  if (now >= state.resetAt) {
    state.count = 0;
    state.resetAt = now + windowMs;
  }
  if (state.count >= limit) return false;
  state.count += 1;
  SEARCH_LIMITS.set(key, state);
  if (SEARCH_LIMITS.size > 3000) {
    for (const [entryKey, value] of SEARCH_LIMITS) {
      if (now >= value.resetAt) SEARCH_LIMITS.delete(entryKey);
    }
  }
  return true;
}

async function fetchJson(url, options) {
  const config = Object.assign({
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12000)
  }, options || {});
  const response = await fetch(url, config);
  if (!response.ok) {
    const error = new Error("Upstream request failed.");
    error.status = response.status;
    error.retryAfter = response.headers && typeof response.headers.get === "function" ? response.headers.get("retry-after") : null;
    throw error;
  }
  return response.json();
}

function mapAudiusTrack(item) {
  const artwork = item.artwork && typeof item.artwork === "object"
    ? (item.artwork["480x480"] || item.artwork["150x150"] || item.artwork["1000x1000"])
    : item.artwork;
  const artist = item.user && typeof item.user === "object"
    ? (item.user.name || item.user.handle)
    : item.artist_name;
  const duration = Math.max(0, Math.floor(Number(item.duration) || 0));
  const license = audiusLicenseDetails(item);
  const copyrightNotice = audiusCopyrightNotice(item);
  return {
    id: "stream_a_" + clean(item.id, 100),
    title: clean(item.title, 160) || "Untitled track",
    artist: clean(artist, 120) || "Unknown artist",
    artwork: safeHttpUrl(artwork),
    audioUrl: "https://api.audius.co/v1/tracks/" + encodeURIComponent(String(item.id)) + "/stream?app_name=RIZORA",
    downloadUrl: "",
    downloadable: false,
    album: "",
    releaseDate: clean(item.release_date || item.releaseDate, 24),
    licenseUrl: license.url,
    licenseLabel: license.label,
    copyrightNotice: copyrightNotice,
    providerName: "External audio catalogue",
    providerTrackUrl: safeAudiusUrl(item.permalink),
    artistProfileUrl: safeAudiusUrl(item.user && item.user.permalink)
      || (/^[A-Za-z0-9._-]+$/.test(clean(item.user && item.user.handle, 80))
        ? "https://audius.co/" + encodeURIComponent(clean(item.user.handle, 80))
        : ""),
    duration: durationLabel(duration),
    genre: clean(item.genre, 80),
    source: "external"
  };
}

function filterAudiusTracks(rows, apiKey) {
  return (Array.isArray(rows) ? rows : []).slice(0, 100).filter(item =>
    item && item.id &&
    audiusTrackIsStreamable(item, apiKey) &&
    safeAudiusUrl(item.permalink) &&
    audiusTrackHasRequiredCredits(item, audiusLicenseDetails(item))
  ).map(mapAudiusTrack);
}

async function searchAudius(query) {
  const endpoint = new URL("https://api.audius.co/v1/tracks/search");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("limit", "100");
  endpoint.searchParams.set("app_name", "RIZORA");
  const apiKey = String(process.env.AUDIUS_API_KEY || "").trim();
  const headers = apiKey ? { "x-api-key": apiKey } : {};
  const payload = await fetchJson(endpoint, { headers });
  return filterAudiusTracks(payload && payload.data, apiKey);
}

async function trendingAudius(genre, time) {
  const endpoint = new URL("https://api.audius.co/v1/tracks/trending");
  endpoint.searchParams.set("limit", "40");
  endpoint.searchParams.set("time", time || "week");
  endpoint.searchParams.set("app_name", "RIZORA");
  if (genre) endpoint.searchParams.set("genre", genre);
  const apiKey = String(process.env.AUDIUS_API_KEY || "").trim();
  const headers = apiKey ? { "x-api-key": apiKey } : {};
  const payload = await fetchJson(endpoint, { headers });
  return filterAudiusTracks(payload && payload.data, apiKey).slice(0, 40);
}

function jamendoLicenseAllowsCommercial(value) {
  const license = safeHttpUrl(value).toLowerCase();
  if (!license) return false;
  return /creativecommons\.org\/licenses\/(?:by(?:-sa|-nd)?)\//i.test(license)
    || /creativecommons\.org\/publicdomain\/zero\//i.test(license);
}

function jamendoPlayApproved() {
  return /^(1|true|yes|approved)$/i.test(String(process.env.JAMENDO_PLAY_APPROVED || "").trim());
}

async function searchJamendo(query) {
  const clientId = String(process.env.JAMENDO_CLIENT_ID || "").trim();
  if (!clientId || !jamendoPlayApproved()) return [];
  const endpoint = new URL("https://api.jamendo.com/v3.0/tracks/");
  endpoint.searchParams.set("client_id", clientId);
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("limit", "20");
  endpoint.searchParams.set("search", query);
  endpoint.searchParams.set("type", "single albumtrack");
  endpoint.searchParams.set("audioformat", "mp32");
  endpoint.searchParams.set("imagesize", "300");
  endpoint.searchParams.set("include", "licenses musicinfo");
  const payload = await fetchJson(endpoint);
  const rows = Array.isArray(payload.results) ? payload.results : [];
  return rows.slice(0, 20).filter(item => item && item.id && safeHttpUrl(item.audio) && (safeProviderUrl(item.shareurl, "jamendo.com") || safeProviderUrl(item.shorturl, "jamen.do") || /^\d+$/.test(String(item.id))) && jamendoLicenseAllowsCommercial(item.license_ccurl)).map(item => {
    const duration = Math.max(0, Math.floor(Number(item.duration) || 0));
    const tags = item.musicinfo && item.musicinfo.tags ? item.musicinfo.tags : {};
    const genres = Array.isArray(tags.genres) ? tags.genres : [];
    const downloadAllowed = item.audiodownload_allowed === true || item.audiodownload_allowed === 1 || String(item.audiodownload_allowed || "").toLowerCase() === "true";
    const downloadable = downloadAllowed && !!safeHttpUrl(item.audiodownload);
    const trackId = clean(item.id, 100);
    const providerTrackUrl = safeProviderUrl(item.shareurl, "jamendo.com")
      || safeProviderUrl(item.shorturl, "jamen.do")
      || (/^\d+$/.test(trackId) ? "https://www.jamendo.com/track/" + trackId : "");
    return {
      id: "stream_j_" + trackId,
      title: clean(item.name, 160) || "Untitled track",
      artist: clean(item.artist_name, 120) || "Unknown artist",
      artwork: safeHttpUrl(item.album_image || item.image),
      audioUrl: safeHttpUrl(item.audio),
      downloadUrl: downloadable ? safeHttpUrl(item.audiodownload) : "",
      downloadable: downloadable,
      album: clean(item.album_name, 160),
      releaseDate: clean(item.releasedate, 20),
      licenseUrl: safeHttpUrl(item.license_ccurl),
      licenseLabel: jamendoLicenseLabel(item.license_ccurl),
      providerName: "External audio catalogue",
      providerTrackUrl: providerTrackUrl,
      duration: durationLabel(duration),
      genre: clean(genres.slice(0, 3).join(", "), 80),
      source: "external"
    };
  });
}

async function handleSearch(ctx, url, mode) {
  const query = clean(url.searchParams.get("q"), 120);
  if (query.length < 2) {
    ctx.sendError(ctx.res, 400, "Enter at least two characters to search music.");
    return true;
  }
  if (!rateAllowed(ctx, "play-search", 30, 60000)) {
    ctx.sendError(ctx.res, 429, "Music search is taking a short break. Try again in a minute.");
    return true;
  }
  const cacheKey = mode + "|" + (audiusCommercialUseEnabled() ? "commercial" : "noncommercial") + "|" + query.toLowerCase();
  const cached = cacheRead(SEARCH_CACHE, cacheKey);
  if (cached) {
    ctx.sendJSON(ctx.res, 200, { success: true, tracks: cached });
    return true;
  }
  try {
    let tracks = [];
    if (mode === "jamendo") {
      if (!String(process.env.JAMENDO_CLIENT_ID || "").trim() || !jamendoPlayApproved()) {
        ctx.sendError(ctx.res, 503, "This music catalogue is not enabled for this RIZORA account yet.");
        return true;
      }
      tracks = await searchJamendo(query);
    } else if (mode === "audius") {
      tracks = await searchAudius(query);
    } else {
      const jobs = [searchAudius(query)];
      const jamendoReady = !!String(process.env.JAMENDO_CLIENT_ID || "").trim() && jamendoPlayApproved();
      if (jamendoReady) jobs.push(searchJamendo(query));
      const results = await Promise.allSettled(jobs);
      results.forEach(result => {
        if (result.status === "fulfilled" && Array.isArray(result.value)) tracks = tracks.concat(result.value);
      });
      if (!results.some(result => result.status === "fulfilled")) {
        ctx.sendError(ctx.res, 502, "RIZORA music search is temporarily unavailable.");
        return true;
      }
    }
    cacheWrite(SEARCH_CACHE, cacheKey, tracks, 120000);
    ctx.sendJSON(ctx.res, 200, { success: true, tracks: tracks.slice(0, 40) });
  } catch (_) {
    ctx.sendError(ctx.res, 502, "RIZORA music search is temporarily unavailable.");
  }
  return true;
}

function lrclibRecord(record) {
  if (!record || typeof record !== "object") return null;
  return {
    trackName: clean(record.trackName || record.name, 160),
    artistName: clean(record.artistName, 120),
    albumName: clean(record.albumName, 160),
    duration: Math.max(0, Math.floor(Number(record.duration) || 0)),
    instrumental: record.instrumental === true,
    hasWordSync: record.hasWordSync === true,
    plainLyrics: cleanLyrics(record.plainLyrics, 120000),
    syncedLyrics: cleanLyrics(record.syncedLyrics, 120000)
  };
}


function lrclibRequest(endpoint) {
  const run = lrclibQueue.then(async () => {
    const now = Date.now();
    if (now < lrclibBlockedUntil) {
      const error = new Error("Lyrics service is temporarily rate-limited.");
      error.status = 429;
      throw error;
    }
    const wait = Math.max(0, 350 - (now - lrclibLastRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    lrclibLastRequestAt = Date.now();
    try {
      return await fetchJson(endpoint, {
        headers: {
          Accept: "application/json",
          "User-Agent": String(process.env.LRCLIB_USER_AGENT || "RIZORA/8.1.0 (https://rizora.com.ng; contact: rizora.hq@gmail.com)")
        }
      });
    } catch (error) {
      if (error.status === 429) {
        const raw = String(error.retryAfter || "").trim();
        const numeric = Number(raw);
        const parsedDate = Date.parse(raw);
        const retryMs = Number.isFinite(numeric) && numeric > 0
          ? numeric * 1000
          : Number.isFinite(parsedDate)
            ? Math.max(1000, parsedDate - Date.now())
            : 5000;
        lrclibBlockedUntil = Date.now() + Math.min(retryMs, 300000);
      }
      throw error;
    }
  });
  lrclibQueue = run.catch(() => {});
  return run;
}

async function lookupLyrics(url) {
  const track = clean(url.searchParams.get("track"), 160);
  const artist = clean(url.searchParams.get("artist"), 120);
  const album = clean(url.searchParams.get("album"), 160);
  const duration = Math.floor(Number(url.searchParams.get("duration")) || 0);
  if (!track || !artist) {
    const error = new Error("Choose a track with both a title and artist.");
    error.status = 400;
    throw error;
  }
  const key = [track, artist, album, duration].join("|").toLowerCase();
  const cached = cacheRead(LYRICS_CACHE, key);
  if (cached) return cached;
  const exact = new URL("https://lrclib.net/api/get");
  exact.searchParams.set("track_name", track);
  exact.searchParams.set("artist_name", artist);
  if (album) exact.searchParams.set("album_name", album);
  if (duration > 0 && duration <= 3600) exact.searchParams.set("duration", String(duration));
  let record = null;
  try {
    record = await lrclibRequest(exact);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  if (!record) {
    const search = new URL("https://lrclib.net/api/search");
    search.searchParams.set("track_name", track);
    search.searchParams.set("artist_name", artist);
    if (album) search.searchParams.set("album_name", album);
    const payload = await lrclibRequest(search);
    const rows = Array.isArray(payload) ? payload : [];
    const normalize = value => clean(value, 160).toLowerCase();
    record = rows.find(item => normalize(item.trackName || item.name) === normalize(track) && normalize(item.artistName) === normalize(artist))
      || rows.find(item => normalize(item.artistName) === normalize(artist))
      || null;
  }
  const lyrics = lrclibRecord(record);
  if (!lyrics || (!lyrics.plainLyrics && !lyrics.syncedLyrics && !lyrics.instrumental)) {
    cacheWrite(LYRICS_CACHE, key, null, 300000);
    return null;
  }
  cacheWrite(LYRICS_CACHE, key, lyrics, 6 * 60 * 60 * 1000);
  return lyrics;
}

function musicBrainzRequest(endpoint) {
  const run = musicBrainzQueue.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - musicBrainzLastRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    musicBrainzLastRequestAt = Date.now();
    return fetchJson(endpoint, {
      headers: {
        Accept: "application/json",
        "User-Agent": String(process.env.MUSICBRAINZ_USER_AGENT || "RIZORA/8.1.0 (https://rizora.com.ng; contact: rizora.hq@gmail.com)")
      }
    });
  });
  musicBrainzQueue = run.catch(() => {});
  return run;
}

function artistCredit(credit) {
  if (!Array.isArray(credit)) return "";
  return credit.map(item => item
    ? (item.name || (item.artist && item.artist.name) || "") + (item.joinphrase || "")
    : "").filter(Boolean).join("");
}

function metadataRecord(recording) {
  const releases = Array.isArray(recording.releases) ? recording.releases : [];
  const firstRelease = releases[0] || {};
  const credits = artistCredit(recording["artist-credit"]);
  const tags = Array.isArray(recording.tags)
    ? recording.tags.map(tag => clean(tag && tag.name, 50)).filter(Boolean).slice(0, 8)
    : [];
  const artistIds = Array.isArray(recording["artist-credit"])
    ? recording["artist-credit"].map(item => item && item.artist && item.artist.id).filter(Boolean)
    : [];
  return {
    title: clean(recording.title, 160),
    artist: clean(credits, 180),
    release: clean(firstRelease.title, 160),
    releaseDate: clean(firstRelease.date || recording["first-release-date"], 20),
    country: clean(firstRelease.country, 80),
    lengthMs: Math.max(0, Math.floor(Number(recording.length) || 0)),
    disambiguation: clean(recording.disambiguation, 160),
    score: Math.max(0, Math.min(100, Number(recording.score) || 0)),
    recordingId: clean(recording.id, 80),
    releaseId: clean(firstRelease.id, 80),
    artistIds: artistIds.slice(0, 5),
    tags: tags,
    releaseCount: releases.length
  };
}

async function lookupMetadata(url) {
  const title = clean(url.searchParams.get("title") || url.searchParams.get("q"), 160);
  const artist = clean(url.searchParams.get("artist"), 120);
  if (!title) {
    const error = new Error("Choose a track title to look up its details.");
    error.status = 400;
    throw error;
  }
  const key = (title + "|" + artist).toLowerCase();
  const cached = cacheRead(METADATA_CACHE, key);
  if (cached) return cached;
  const query = artist
    ? 'recording:"' + title.replace(/["\\]/g, " ") + '" AND artist:"' + artist.replace(/["\\]/g, " ") + '"'
    : title;
  const endpoint = new URL("https://musicbrainz.org/ws/2/recording/");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("fmt", "json");
  endpoint.searchParams.set("limit", "6");
  endpoint.searchParams.set("inc", "artists+releases+tags");
  const payload = await musicBrainzRequest(endpoint);
  const rows = Array.isArray(payload.recordings) ? payload.recordings : [];
  const data = { recordings: rows.slice(0, 6).map(metadataRecord).filter(item => item.title) };
  cacheWrite(METADATA_CACHE, key, data, 12 * 60 * 60 * 1000);
  return data;
}

async function handleRizoraMusicServices(ctx) {
  const sourceHandled = await handleMusicSources(ctx);
  if (sourceHandled) return true;
  const url = ctx.url || new URL(ctx.req.url, "http://localhost");
  const path = url.pathname;
  if (ctx.req.method !== "GET") return false;

  if (path === "/api/music/search") return handleSearch(ctx, url, "all");
  if (path === "/api/music/jamendo/search") return handleSearch(ctx, url, "jamendo");
  if (path === "/api/music/audius/search" || path === "/api/music/audius/search-unified") return handleSearch(ctx, url, "audius");

  if (path === "/api/music/trending") {
    const time = clean(url.searchParams.get("time") || "week", 12);
    const genre = clean(url.searchParams.get("genre"), 80);
    if (!["week", "month", "year", "allTime"].includes(time)) {
      ctx.sendError(ctx.res, 400, "Choose a supported trending period.");
      return true;
    }
    if (!rateAllowed(ctx, "play-trending", 20, 60000)) {
      ctx.sendError(ctx.res, 429, "Trending music is temporarily limited. Try again shortly.");
      return true;
    }
    const cacheKey = (audiusCommercialUseEnabled() ? "commercial" : "noncommercial") + "|" + time + "|" + genre.toLowerCase();
    const cached = cacheRead(TRENDING_CACHE, cacheKey);
    if (cached) {
      ctx.sendJSON(ctx.res, 200, { success: true, tracks: cached });
      return true;
    }
    try {
      const tracks = await trendingAudius(genre, time);
      cacheWrite(TRENDING_CACHE, cacheKey, tracks, 180000);
      ctx.sendJSON(ctx.res, 200, { success: true, tracks: tracks });
    } catch (_) {
      ctx.sendError(ctx.res, 502, "RIZORA trending music is temporarily unavailable.");
    }
    return true;
  }

  if (path === "/api/music/lyrics") {
    if (!/^(1|true|yes|approved)$/i.test(String(process.env.LRCLIB_LYRICS_DISPLAY_APPROVED || "").trim())) {
      ctx.sendError(ctx.res, 403, "In-app lyrics display is disabled until RIZORA confirms the required content rights.");
      return true;
    }
    if (!rateAllowed(ctx, "play-lyrics", 40, 60000)) {
      ctx.sendError(ctx.res, 429, "Lyrics requests are temporarily limited. Try again shortly.");
      return true;
    }
    try {
      const lyrics = await lookupLyrics(url);
      if (!lyrics) ctx.sendError(ctx.res, 404, "Lyrics are not available for this track yet.");
      else ctx.sendJSON(ctx.res, 200, { success: true, lyrics: lyrics });
    } catch (error) {
      ctx.sendError(ctx.res, error.status === 400 ? 400 : error.status === 429 ? 429 : 502, error.status === 400 ? error.message : error.status === 429 ? "Lyrics are temporarily rate-limited. Please retry later." : "Lyrics are temporarily unavailable.");
    }
    return true;
  }

  if (path === "/api/music/metadata/search") {
    if (!/^(1|true|yes|approved)$/i.test(String(process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED || "").trim())) {
      ctx.sendError(ctx.res, 503, "Track details are not enabled for this RIZORA account yet.");
      return true;
    }
    if (!rateAllowed(ctx, "play-metadata", 30, 60000)) {
      ctx.sendError(ctx.res, 429, "Track details are temporarily limited. Try again shortly.");
      return true;
    }
    try {
      const metadata = await lookupMetadata(url);
      ctx.sendJSON(ctx.res, 200, Object.assign({ success: true }, metadata));
    } catch (error) {
      ctx.sendError(ctx.res, error.status === 400 ? 400 : 502, error.status === 400 ? error.message : "Track details are temporarily unavailable.");
    }
    return true;
  }

  return false;
}

module.exports = { handleRizoraMusicServices };
