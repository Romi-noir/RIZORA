"use strict";

const MUSICBRAINZ_BASE = "https://musicbrainz.org/ws/2/";
const LRCLIB_BASE = "https://lrclib.net";
const DEFAULT_USER_AGENT = "RIZORA/8.1.0 (https://rizora.com.ng; contact: rizora.hq@gmail.com)";

function clean(value, maxLength = 160) {
  return String(value || "").trim().slice(0, maxLength);
}

function approvedForCommercialMusicBrainz(env = process.env) {
  return /^(1|true|yes|approved)$/i.test(String(env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED || "").trim());
}

function approvedForLyricsDisplay(env = process.env) {
  return /^(1|true|yes|approved)$/i.test(String(env.LRCLIB_LYRICS_DISPLAY_APPROVED || "").trim());
}

function retryAfterSeconds(header) {
  const value = String(header || "").trim();
  if (!value) return 5;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(3600, Math.ceil(seconds));
  const dateDelay = Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(dateDelay) && dateDelay > 0 ? Math.min(3600, dateDelay) : 5;
}

function cacheGet(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(cache, key, value, ttlMs) {
  if (cache.size > 500) {
    for (const [entryKey, entry] of cache) {
      if (entry.expiresAt <= Date.now() || cache.size > 400) cache.delete(entryKey);
      if (cache.size <= 400) break;
    }
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function createRequestQueue(intervalMs) {
  let queue = Promise.resolve();
  let lastStartedAt = 0;
  return function schedule(task) {
    const next = queue.then(async function () {
      const waitMs = Math.max(0, lastStartedAt + intervalMs - Date.now());
      if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
      lastStartedAt = Date.now();
      return task();
    });
    queue = next.catch(() => undefined);
    return next;
  };
}

function createWindowLimiter(limit, windowMs) {
  let count = 0;
  let resetAt = 0;
  return function consume() {
    const now = Date.now();
    if (now >= resetAt) {
      count = 0;
      resetAt = now + windowMs;
    }
    if (count >= limit) return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
    count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

function artistCreditText(credit) {
  if (!Array.isArray(credit)) return "";
  return credit.map(function (entry) {
    if (typeof entry === "string") return entry;
    if (!entry || typeof entry !== "object") return "";
    const name = clean(entry.name || (entry.artist && entry.artist.name), 120);
    return name + clean(entry.joinphrase, 30);
  }).join("").trim();
}

function normalizeMusicBrainz(payload, type) {
  const key = type === "artist" ? "artists" : type === "release" ? "releases" : "recordings";
  const records = Array.isArray(payload && payload[key]) ? payload[key] : [];
  return records.slice(0, 25).map(function (item) {
    if (type === "artist") {
      return {
        id: clean(item.id, 64),
        name: clean(item.name, 160),
        sortName: clean(item["sort-name"], 160),
        type: clean(item.type, 80),
        country: clean(item.country, 8),
        disambiguation: clean(item.disambiguation, 180),
        score: Math.max(0, Math.min(100, Number(item.score) || 0))
      };
    }
    if (type === "release") {
      return {
        id: clean(item.id, 64),
        title: clean(item.title, 180),
        artist: artistCreditText(item["artist-credit"]) || "Unknown artist",
        date: clean(item.date, 24),
        country: clean(item.country, 8),
        status: clean(item.status, 40),
        score: Math.max(0, Math.min(100, Number(item.score) || 0))
      };
    }
    return {
      id: clean(item.id, 64),
      title: clean(item.title, 180),
      artist: artistCreditText(item["artist-credit"]) || "Unknown artist",
      durationMs: Math.max(0, Number(item.length) || 0),
      firstReleaseDate: clean(item["first-release-date"], 24),
      releases: (Array.isArray(item.releases) ? item.releases : []).slice(0, 3).map(function (release) {
        return {
          id: clean(release.id, 64),
          title: clean(release.title, 180),
          date: clean(release.date, 24),
          country: clean(release.country, 8)
        };
      }),
      score: Math.max(0, Math.min(100, Number(item.score) || 0))
    };
  }).filter(item => item.id && (item.name || item.title));
}

function normalizeLyricsSearch(payload) {
  return (Array.isArray(payload) ? payload : []).slice(0, 20).map(function (item) {
    return {
      id: Number(item.id) || null,
      trackName: clean(item.trackName || item.name, 180),
      artistName: clean(item.artistName, 160),
      albumName: clean(item.albumName, 180),
      duration: Math.max(0, Number(item.duration) || 0),
      instrumental: item.instrumental === true,
      hasPlainLyrics: item.hasPlainLyrics === true || Boolean(item.plainLyrics),
      hasSyncedLyrics: item.hasSyncedLyrics === true || Boolean(item.syncedLyrics),
      hasWordSync: item.hasWordSync === true
    };
  }).filter(item => item.trackName && item.artistName);
}

function normalizeLyricsRecord(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  return {
    id: Number(item.id) || null,
    trackName: clean(item.trackName || item.name, 180),
    artistName: clean(item.artistName, 160),
    albumName: clean(item.albumName, 180),
    duration: Math.max(0, Number(item.duration) || 0),
    instrumental: item.instrumental === true,
    hasWordSync: item.hasWordSync === true,
    plainLyrics: typeof item.plainLyrics === "string" ? item.plainLyrics.slice(0, 30000) : "",
    syncedLyrics: typeof item.syncedLyrics === "string" ? item.syncedLyrics.slice(0, 40000) : ""
  };
}

function createMusicSourcesHandler(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const musicBrainzCache = new Map();
  const lrclibCache = new Map();
  const scheduleMusicBrainz = createRequestQueue(1000);
  const scheduleLrclib = createRequestQueue(300);
  const allowMusicBrainzRequest = createWindowLimiter(45, 60_000);
  const allowLrclibRequest = createWindowLimiter(50, 60_000);

  function musicBrainzUserAgent() {
    return clean(env.MUSICBRAINZ_USER_AGENT || DEFAULT_USER_AGENT, 250);
  }

  function lrclibHeaders() {
    const headers = { "User-Agent": clean(env.LRCLIB_USER_AGENT || DEFAULT_USER_AGENT, 250) };
    const apiKey = clean(env.LRCLIB_API_KEY, 500);
    if (apiKey) headers["Lrclib-Api-Key"] = apiKey;
    return headers;
  }

  async function fetchJson(url, headers) {
    if (typeof fetchImpl !== "function") throw new Error("The music metadata provider is unavailable.");
    const response = await fetchImpl(url, {
      method: "GET",
      headers,
      signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(12000)
        : undefined
    });
    if (response.status === 429) {
      const error = new Error("The lyrics service is rate-limiting requests. Please retry shortly.");
      error.status = 429;
      error.retryAfterSeconds = retryAfterSeconds(response.headers && response.headers.get("Retry-After"));
      throw error;
    }
    if (!response.ok) {
      const error = new Error("The external music service returned an error.");
      error.status = response.status === 404 ? 404 : response.status === 503 ? 503 : 502;
      throw error;
    }
    const contentType = String(response.headers && response.headers.get("Content-Type") || "");
    if (contentType && !/application\/json/i.test(contentType)) {
      const error = new Error("The external music service returned an unexpected response.");
      error.status = 502;
      throw error;
    }
    try {
      return await response.json();
    } catch (_) {
      const error = new Error("The external music service returned invalid JSON.");
      error.status = 502;
      throw error;
    }
  }

  async function searchMusicBrainz(query, type) {
    if (!approvedForCommercialMusicBrainz(env)) {
      const error = new Error("MusicBrainz is disabled until RIZORA's commercial-use arrangement is confirmed.");
      error.status = 503;
      error.code = "MUSIC_METADATA_COMMERCIAL_APPROVAL_REQUIRED";
      throw error;
    }
    const cacheKey = type + ":" + query.toLowerCase();
    const cached = cacheGet(musicBrainzCache, cacheKey);
    if (cached) return cached;
    const allowance = allowMusicBrainzRequest();
    if (!allowance.allowed) {
      const error = new Error("Music metadata search is taking a short break. Try again shortly.");
      error.status = 429;
      error.retryAfterSeconds = allowance.retryAfterSeconds;
      throw error;
    }
    const endpoint = new URL(type + "/", MUSICBRAINZ_BASE);
    endpoint.searchParams.set("query", query);
    endpoint.searchParams.set("fmt", "json");
    endpoint.searchParams.set("limit", "25");
    const payload = await scheduleMusicBrainz(() => fetchJson(endpoint.toString(), {
      "User-Agent": musicBrainzUserAgent(),
      "Accept": "application/json"
    }));
    const result = normalizeMusicBrainz(payload, type);
    cacheSet(musicBrainzCache, cacheKey, result, 60 * 60 * 1000);
    return result;
  }

  async function searchLyrics(query) {
    const cacheKey = "search:" + query.toLowerCase();
    const cached = cacheGet(lrclibCache, cacheKey);
    if (cached) return cached;
    const allowance = allowLrclibRequest();
    if (!allowance.allowed) {
      const error = new Error("Lyrics search is temporarily rate-limited. Try again shortly.");
      error.status = 429;
      error.retryAfterSeconds = allowance.retryAfterSeconds;
      throw error;
    }
    const endpoint = new URL("/api/v2/search", LRCLIB_BASE);
    endpoint.searchParams.set("track_name", query);
    const payload = await scheduleLrclib(() => fetchJson(endpoint.toString(), lrclibHeaders()));
    const result = normalizeLyricsSearch(payload);
    cacheSet(lrclibCache, cacheKey, result, 10 * 60 * 1000);
    return result;
  }

  async function getLyrics(trackName, artistName, albumName, duration) {
    const params = new URLSearchParams({ track_name: trackName, artist_name: artistName });
    if (albumName) params.set("album_name", albumName);
    if (duration) params.set("duration", String(duration));
    const cacheKey = "get:" + params.toString().toLowerCase();
    const cached = cacheGet(lrclibCache, cacheKey);
    if (cached) return cached;
    const allowance = allowLrclibRequest();
    if (!allowance.allowed) {
      const error = new Error("Lyrics are temporarily rate-limited. Try again shortly.");
      error.status = 429;
      error.retryAfterSeconds = allowance.retryAfterSeconds;
      throw error;
    }
    const endpoint = new URL("/api/get", LRCLIB_BASE);
    params.forEach((value, key) => endpoint.searchParams.set(key, value));
    const payload = await scheduleLrclib(() => fetchJson(endpoint.toString(), lrclibHeaders()));
    const result = normalizeLyricsRecord(payload);
    if (!result) {
      const error = new Error("No matching lyrics were found.");
      error.status = 404;
      throw error;
    }
    cacheSet(lrclibCache, cacheKey, result, 2 * 60 * 60 * 1000);
    return result;
  }

  return async function handleMusicSources(ctx) {
    const { req, res, sendJSON, sendError } = ctx;
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    const method = req.method;

    if (method !== "GET") return false;
    if (path === "/api/music/sources/status") {
      const musicBrainzEnabled = approvedForCommercialMusicBrainz(env);
      return sendJSON(res, 200, {
        success: true,
        sources: {
          trackMetadata: {
            enabled: musicBrainzEnabled,
            requiresCommercialApproval: !musicBrainzEnabled
          },
          lyrics: {
            enabled: true,
            registeredForHigherLimits: Boolean(clean(env.LRCLIB_API_KEY, 500)),
            apiKeyRequired: false,
            displayEnabled: approvedForLyricsDisplay(env)
          }
        }
      }) || true;
    }

    if (path === "/api/music/musicbrainz/search") {
      const query = clean(url.searchParams.get("q"), 120);
      const typeValue = clean(url.searchParams.get("type") || "recording", 20).toLowerCase();
      const type = ["recording", "artist", "release"].includes(typeValue) ? typeValue : "";
      if (query.length < 2) return sendError(res, 400, "Enter at least two characters to search music metadata.");
      if (!type) return sendError(res, 400, "Choose recording, artist or release metadata.");
      try {
        const results = await searchMusicBrainz(query, type);
        return sendJSON(res, 200, { success: true, type, results }) || true;
      } catch (error) {
        const status = Number(error && error.status) || 502;
        return sendJSON(res, status, {
          error: clean(error && error.message, 240) || "Music metadata search is temporarily unavailable.",
          code: clean(error && error.code, 80) || undefined,
          retryAfterSeconds: Number(error && error.retryAfterSeconds) || undefined
        }) || true;
      }
    }

    if (path === "/api/music/lyrics/search") {
      const query = clean(url.searchParams.get("q"), 120);
      if (query.length < 2) return sendError(res, 400, "Enter at least two characters to search lyrics.");
      try {
        const results = await searchLyrics(query);
        return sendJSON(res, 200, { success: true, results }) || true;
      } catch (error) {
        const status = Number(error && error.status) || 502;
        return sendJSON(res, status, {
          error: clean(error && error.message, 240) || "Lyrics search is temporarily unavailable.",
          retryAfterSeconds: Number(error && error.retryAfterSeconds) || undefined
        }) || true;
      }
    }

    if (path === "/api/music/lyrics/get") {
      if (!approvedForLyricsDisplay(env)) {
        return sendError(res, 403, "In-app lyrics display is disabled until RIZORA confirms the required content rights.");
      }
      const trackName = clean(url.searchParams.get("track_name"), 180);
      const artistName = clean(url.searchParams.get("artist_name"), 160);
      const albumName = clean(url.searchParams.get("album_name"), 180);
      const durationRaw = url.searchParams.get("duration");
      const duration = durationRaw === null || durationRaw === "" ? 0 : Number(durationRaw);
      if (!trackName || !artistName) return sendError(res, 400, "Track title and artist are required to find lyrics.");
      if (durationRaw !== null && durationRaw !== "" && (!Number.isFinite(duration) || duration < 1 || duration > 3600)) {
        return sendError(res, 400, "Track duration must be between 1 and 3600 seconds.");
      }
      try {
        const lyrics = await getLyrics(trackName, artistName, albumName, duration);
        return sendJSON(res, 200, { success: true, lyrics }) || true;
      } catch (error) {
        const status = Number(error && error.status) || 502;
        return sendJSON(res, status, {
          error: clean(error && error.message, 240) || "Lyrics could not be loaded.",
          retryAfterSeconds: Number(error && error.retryAfterSeconds) || undefined
        }) || true;
      }
    }
    return false;
  };
}

module.exports = {
  createMusicSourcesHandler,
  approvedForCommercialMusicBrainz,
  normalizeMusicBrainz,
  normalizeLyricsSearch,
  normalizeLyricsRecord,
  retryAfterSeconds
};
