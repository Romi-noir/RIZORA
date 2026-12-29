"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "rizora-v2-backend.js"), "utf8");
const app = fs.readFileSync(path.join(root, "rizora-v2.js"), "utf8");
const theme = fs.readFileSync(path.join(root, "rizora-theme.css"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const serviceWorker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");

assert.ok(backend.includes('distributionMode:distributionMode'), "Posts must persist their distribution mode.");
assert.ok(backend.includes('allowDuet:pb.allowDuet===true') && backend.includes('allowStitch:pb.allowStitch===true'), "Duet and Stitch permissions must be stored per post.");
assert.ok(backend.includes('allowStickers:pb.allowStickers!==false'), "Sticker permission must be stored per post.");
assert.ok(backend.includes('post.distributionMode==="trial"&&post.userId!==user.id&&followedIds.has(post.userId)'), "Trial posts must not be recommended to existing followers.");
assert.ok(backend.includes('var followers=distributionMode==="trial"?[]:'), "Trial posts must not fan out follower notifications.");
assert.ok(backend.includes('profileTab==="trials"'), "Creators must have a private view of their own trial posts.");
assert.ok(backend.includes('post.distributionMode!=="trial"'), "Trial posts must stay out of the normal creator profile grid.");
assert.ok(backend.includes('/api/v2/profile/posts/order'), "The profile grid order endpoint must exist.");
assert.ok(backend.includes('postIds.some(function(id){return !ownedIds.has(id);})'), "Profile reordering must reject posts that do not belong to the creator.");
assert.ok(app.includes('id=\'postDistributionMode\''), "The composer must expose Trial Post distribution.");
assert.ok(app.includes('id=\'postAllowDuet\''), "The composer must expose the Duet permission.");
assert.ok(app.includes('id=\'postAllowStitch\''), "The composer must expose the Stitch permission.");
assert.ok(app.includes('id=\'postAllowStickers\''), "The composer must expose the sticker permission.");
assert.ok(app.includes('api("/api/v2/profile/posts/order"'), "The profile grid controls must persist their order.");
assert.ok(app.includes('data-profile-tab="trials"'), "The profile must expose a Trial Posts tab.");
assert.ok(theme.includes(".rz-profile-grid-order-controls"), "Profile grid ordering controls must be styled.");
assert.ok(index.includes("rizora-v2.js?v=20261229-social-publishing-v1"), "The browser must load the updated publishing logic.");
assert.ok(serviceWorker.includes('const RIZORA_CACHE="rizora-v2-shell-v128-social-publishing-controls"'), "The PWA shell cache must be refreshed.");
assert.ok(serviceWorker.includes('/rizora-v2.js?v=20261229-social-publishing-v1'), "The PWA must precache the updated publishing logic.");

console.log("RIZORA social publishing controls tests passed.");
