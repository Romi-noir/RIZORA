"use strict";

const ORIGIN = "https://rizora.com.ng";
const ROUTES = Object.freeze({
  "": "/", home: "/", login: "/login", signup: "/signup", studio: "/studio",
  audio: "/studio/audio", noir: "/?open=ai", ai: "/?open=ai",
  messages: "/?open=messages", profile: "/?open=profile", premium: "/premium",
  info: "/info", help: "/info", privacy: "/privacy", terms: "/terms"
});
const QUERY_ALLOWLIST = new Set(["open", "tab", "track", "share", "post", "id", "ref", "source"]);
const AI_HOSTS = [
  "openai.com", "chatgpt.com", "anthropic.com", "claude.ai", "gemini.google.com",
  "ai.google.dev", "aistudio.google.com", "openrouter.ai"
];
const EXTERNAL_HOSTS = [
  "accounts.google.com", "google.com", "tiktok.com", "instagram.com",
  "x.com", "youtube.com", "youtu.be", "paystack.com"
];

function isAiHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^www\./, "");
  return AI_HOSTS.some(domain => host === domain || host.endsWith("." + domain));
}
function isRizoraUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" &&
      (url.origin === ORIGIN || url.origin === "https://www.rizora.com.ng") &&
      !url.username && !url.password;
  } catch { return false; }
}
function canonicalizeRizoraUrl(value) {
  try {
    const url = new URL(String(value), ORIGIN);
    if (!isRizoraUrl(url.toString())) return ORIGIN + "/";
    return new URL(url.pathname + url.search + url.hash, ORIGIN).toString();
  } catch { return ORIGIN + "/"; }
}
function resolveDeepLink(value) {
  try {
    const incoming = new URL(String(value));
    if (incoming.protocol !== "rizora:") return ORIGIN + "/";
    const host = incoming.hostname.toLowerCase();
    const path = incoming.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    let routeKey = host === "app" ? (path.split("/")[0] || "") : host;
    if (routeKey === "studio" && path.split("/")[1] === "audio") routeKey = "audio";
    const route = ROUTES[routeKey];
    if (!route) return ORIGIN + "/";
    const destination = new URL(route, ORIGIN);
    for (const [key, val] of incoming.searchParams.entries()) {
      if (QUERY_ALLOWLIST.has(key) && val.length <= 300) destination.searchParams.set(key, val);
    }
    if (incoming.hash && incoming.hash.length <= 120) destination.hash = incoming.hash;
    return destination.toString();
  } catch { return ORIGIN + "/"; }
}
function isAllowedExternalUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" || isAiHost(url.hostname)) return false;
    const host = url.hostname.toLowerCase();
    return EXTERNAL_HOSTS.some(domain => host === domain || host.endsWith("." + domain));
  } catch { return false; }
}
module.exports = { ORIGIN, ROUTES, isAiHost, isRizoraUrl, canonicalizeRizoraUrl, resolveDeepLink, isAllowedExternalUrl };
