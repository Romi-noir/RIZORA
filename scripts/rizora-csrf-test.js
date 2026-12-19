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

const client = fs.readFileSync(path.join(__dirname,"../rizora-v2.js"),"utf8");
const server = fs.readFileSync(path.join(__dirname,"../server.js"),"utf8");
assert.ok(client.includes('cache:"no-store"'),"API and CSRF bootstrap requests must not use stale browser cache entries.");
assert.ok(client.includes('var refreshedToken=String(csrfRefresh||"").trim()'),"A CSRF rejection retry must use the exact token returned by the server.");
assert.ok(client.includes("latest=decodeURIComponent(value)"),"The browser must read the last duplicate CSRF cookie, matching server cookie parsing.");
assert.ok(client.includes("readRizoraCsrfCookie()||window.RIZORA_CSRF_TOKEN"),"A current browser cookie must take precedence over stale in-memory CSRF state.");
assert.ok(server.includes('error: "We couldn\'t verify this request. Refresh the page and try again."'),"Raw token-refresh implementation details must not be exposed to users.");

assert.ok(!client.includes("ensureRizoraCsrfToken(true)"),"CSRF retry must not race a second token bootstrap request.");
assert.ok(server.includes('res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate")'),"CSRF bootstrap and rejection responses must not be cached.");
assert.ok(server.includes('res.setHeader("X-RIZORA-CSRF-Token", csrf.token)'),"CSRF rejection responses must expose the refreshed token for the one-time retry.");

console.log("RIZORA CSRF protection tests: PASS");
