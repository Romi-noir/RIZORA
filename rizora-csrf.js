"use strict";

const crypto = require("node:crypto");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_EXEMPT_PATHS = new Set([
  "/api/paystack/webhook"
]);

function cookieValue(header, name) {
  const key = String(name || "").trim();
  if (!key) return "";
  const prefix = key + "=";
  let value = "";
  let found = false;
  for (const part of String(header || "").split(";")) {
    const item = part.trim();
    if (!item.startsWith(prefix)) continue;
    const raw = item.slice(prefix.length);
    try { value = decodeURIComponent(raw); } catch (_) { value = raw; }
    found = true;
  }
  return found ? value : "";
}

function isValidCsrfToken(value) {
  return /^[a-f0-9]{64}$/i.test(String(value || ""));
}

function createCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function csrfTokenForRequest(req) {
  const existing = cookieValue(req && req.headers && req.headers.cookie, "rizora_csrf");
  if (isValidCsrfToken(existing)) return { token: existing, created: false };
  return { token: createCsrfToken(), created: true };
}

function requiresCsrf(req, pathname) {
  const method = String(req && req.method || "GET").toUpperCase();
  const path = String(pathname || "");
  if (SAFE_METHODS.has(method)) return false;
  if (!path.startsWith("/api/")) return false;
  if (CSRF_EXEMPT_PATHS.has(path)) return false;
  const sessionCookie = cookieValue(req && req.headers && req.headers.cookie, "rizora_session");
  return Boolean(sessionCookie);
}

function validateCsrfRequest(req) {
  const headers = req && req.headers || {};
  const cookieToken = cookieValue(headers.cookie, "rizora_csrf");
  const headerToken = String(headers["x-csrf-token"] || "").trim();
  if (!isValidCsrfToken(cookieToken) || !isValidCsrfToken(headerToken)) return false;

  const expected = Buffer.from(cookieToken, "hex");
  const supplied = Buffer.from(headerToken, "hex");
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

module.exports = {
  cookieValue,
  isValidCsrfToken,
  createCsrfToken,
  csrfTokenForRequest,
  requiresCsrf,
  validateCsrfRequest
};
