"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("rizora-v2-monochrome.css", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const theme = fs.readFileSync("rizora-theme.css", "utf8");
const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));

for (const selector of [
  ".rz-chat-suite", ".rz-cs-nav", ".rz-chat-thread", ".rz-chat-title",
  ".rz-chat-history", ".rz-chat-composer", ".rz-activity-item", ".rz-cs-tab.is-active", ".rz-icon-btn", ".rz-filter-pill", ".rz-snap-tool-btn",
  ".rz-msg-bubble.received", ".rz-message-theirs", ".rz-chat-reply-preview",
  ".rz-view-once-card"
]) {
  assert.ok(css.includes(selector), "Missing transparent chat surface selector: " + selector);
}
assert.ok(css.includes("background: transparent !important"), "Chat panels must have transparent backgrounds.");
assert.ok(css.includes(".rz-activity-item > button[style*=\"background\"]"), "Inline activity reply fills must be removed.");
assert.ok(css.includes(".rz-message-bubble.rz-message-own, .rz-msg-bubble.sent"), "Sent messages must remain visually distinct.");
assert.ok(css.includes("Full-screen camera, snap viewer and call stages retain"), "Full-screen camera and call stages must retain their deliberate backgrounds.");
assert.ok(index.includes("rizora-v2-monochrome.css?v=20261210-transparent-chat-surfaces"), "Chat stylesheet must be cache-busted.");
assert.ok(packageJson.scripts.test.includes("rizora-chat-transparent-surfaces-test.js"), "Chat surface regression test must run in npm test.");
assert.ok(theme.includes(".rz-public-feature:hover"), "Landing feature cards must have a transparent hover state.");
assert.ok(theme.includes(".rz-public-feature > b"), "Landing feature actions must have a transparent background.");
assert.ok(theme.includes("background-color: transparent !important"), "Landing feature panels must not retain a fill.");
assert.ok(index.includes("rizora-theme.css?v=20261228-graphite-violet-global"), "Landing theme stylesheet must be cache-busted.");

const core = fs.readFileSync("rizora-v2.js", "utf8");
const base = fs.readFileSync("rizora-v2.css", "utf8");
assert.ok(theme.includes(".rz-chatroom-shell") && theme.includes(".rz-conversation-row") && theme.includes(".rz-conversation-unread"), "Messages must render as a clean, theme-aware conversation list.");
assert.ok(core.includes("rzToggleNewChat") && core.includes("data-chat") && core.includes("rzChatStartForm"), "The chat list must open real conversations and an explicitly requested new-chat flow.");
assert.ok(theme.includes(".rz-ai-image-attachment") && theme.includes(".rz-ai-attachment-preview"), "NOIR image attachments must show a preview before and after sending.");
assert.ok(!base.includes(".rz-avatar-wrap:has(.rz-live-badge)"), "Creator avatars must not receive the old red LIVE halo.");
console.log("RIZORA transparent chat surfaces: PASS");
