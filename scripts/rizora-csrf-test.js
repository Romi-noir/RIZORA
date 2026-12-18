"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  cookieValue,
  isValidCsrfToken,
  createCsrfToken,
  csrfTokenForRequest,
  requiresCsrf,
  validateCsrfRequest
} = require("../rizora-csrf");

const token = "a".repeat(64);
const otherToken = "b".repeat(64);

function request(method, pathname, cookie, header) {
  return {
    method,
    url: pathname,
    headers: {
      cookie: cookie || "",
      "x-csrf-token": header || ""
    }
  };
}

assert.equal(cookieValue("other=x; rizora_csrf=a%2Fb; rizora_session=abc", "rizora_csrf"), "a/b");
assert.equal(cookieValue("rizora_session=abc", "rizora_csrf"), "");
assert.equal(cookieValue("rizora_session=attacker; rizora_session=victim", "rizora_session"), "victim", "duplicate cookies must resolve like the server session parser");
assert.equal(cookieValue("rizora_csrf="+token+"; rizora_csrf="+otherToken, "rizora_csrf"), otherToken, "the final CSRF cookie must win consistently");
assert.equal(isValidCsrfToken(token), true);
assert.equal(isValidCsrfToken("short"), false);
assert.equal(isValidCsrfToken("g".repeat(64)), false);
assert.match(createCsrfToken(), /^[a-f0-9]{64}$/);

const existing = csrfTokenForRequest(request("GET", "/api/auth/csrf", "rizora_csrf=" + token));
assert.deepEqual(existing, { token, created: false });

const created = csrfTokenForRequest(request("GET", "/api/auth/csrf", ""));
assert.equal(created.created, true);
assert.match(created.token, /^[a-f0-9]{64}$/);

assert.equal(requiresCsrf(request("GET", "/api/v2/feed", "rizora_session=session")), false);
assert.equal(requiresCsrf(request("HEAD", "/api/v2/feed", "rizora_session=session")), false);
assert.equal(requiresCsrf(request("OPTIONS", "/api/v2/feed", "rizora_session=session")), false);
assert.equal(requiresCsrf(request("POST", "/api/v2/messages", ""), "/api/v2/messages"), false);
assert.equal(requiresCsrf(request("POST", "/api/v2/messages", "rizora_session=session"), "/api/v2/messages"), true);
assert.equal(requiresCsrf(request("PATCH", "/api/v2/profile", "rizora_session=session"), "/api/v2/profile"), true);
assert.equal(requiresCsrf(request("DELETE", "/api/v2/posts/1", "rizora_session=session"), "/api/v2/posts/1"), true);
assert.equal(requiresCsrf(request("POST", "/api/paystack/webhook", "rizora_session=session"), "/api/paystack/webhook"), false);
assert.equal(requiresCsrf(request("POST", "/non-api/action", "rizora_session=session"), "/non-api/action"), false);

assert.equal(validateCsrfRequest(request("POST", "/api/v2/messages", "rizora_session=session; rizora_csrf=" + token, token)), true);
assert.equal(validateCsrfRequest(request("POST", "/api/v2/messages", "rizora_session=session; rizora_csrf=" + token, otherToken)), false);
assert.equal(validateCsrfRequest(request("POST", "/api/v2/messages", "rizora_session=session", token)), false);
assert.equal(validateCsrfRequest(request("POST", "/api/v2/messages", "rizora_session=session; rizora_csrf=" + token, "not-a-token")), false);

const appClient = fs.readFileSync(path.join(__dirname, "../rizora-v2.js"), "utf8");
assert.ok(appClient.includes("var parts=String(document.cookie||\"\").split(\";\"),lastToken=\"\""), "browser CSRF reader must select the final duplicate cookie like the backend");
assert.ok(appClient.includes('readRizoraCsrfCookie()||window.RIZORA_CSRF_TOKEN||rizoraCsrfToken'), "fresh cookie must take priority over stale in-memory tokens");
assert.ok(appClient.includes('csrfBody.code==="CSRF_TOKEN_INVALID"'), "CSRF retry must recognize the structured invalid-token response even when a proxy strips the response header");
assert.ok(appClient.includes('ensureRizoraCsrfToken(true)'), "CSRF rejection must trigger a forced token refresh");

console.log("RIZORA CSRF protection tests: PASS");
