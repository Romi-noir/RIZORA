"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const links = require("../src/link-resolver.cjs");

test("resolves only known RIZORA routes", () => {
  assert.equal(links.resolveDeepLink("rizora://studio"), "https://rizora.com.ng/studio");
  assert.equal(links.resolveDeepLink("rizora://audio"), "https://rizora.com.ng/studio/audio");
  assert.equal(links.resolveDeepLink("rizora://noir"), "https://rizora.com.ng/?open=ai");
  assert.equal(links.resolveDeepLink("rizora://unknown/path"), "https://rizora.com.ng/");
});
test("permits only approved query keys", () => {
  const resolved = new URL(links.resolveDeepLink("rizora://studio?track=123&ref=abc&url=https%3A%2F%2Fevil.example"));
  assert.equal(resolved.searchParams.get("track"), "123");
  assert.equal(resolved.searchParams.get("ref"), "abc");
  assert.equal(resolved.searchParams.has("url"), false);
});
test("never opens third-party AI domains", () => {
  assert.equal(links.isAllowedExternalUrl("https://chatgpt.com"), false);
  assert.equal(links.isAllowedExternalUrl("https://api.openai.com/v1"), false);
  assert.equal(links.resolveDeepLink("https://chatgpt.com"), "https://rizora.com.ng/");
});
test("pins internal navigation to RIZORA", () => {
  assert.equal(links.canonicalizeRizoraUrl("https://www.rizora.com.ng/login?next=studio"), "https://rizora.com.ng/login?next=studio");
  assert.equal(links.canonicalizeRizoraUrl("https://example.com/login"), "https://rizora.com.ng/");
  assert.equal(links.isRizoraUrl("http://rizora.com.ng/login"), false);
});
test("opens only allow-listed HTTPS external destinations", () => {
  assert.equal(links.isAllowedExternalUrl("https://accounts.google.com"), true);
  assert.equal(links.isAllowedExternalUrl("https://www.instagram.com"), true);
  assert.equal(links.isAllowedExternalUrl("http://www.instagram.com"), false);
  assert.equal(links.isAllowedExternalUrl("https://random.example"), false);
});
