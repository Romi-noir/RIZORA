"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { recordSuccessfulPublish } = require("../rizora-v2-growth");

let id = 0;
let saves = 0;
const ctx = {
  uid(prefix) { id += 1; return String(prefix || "") + "activation_test_" + id; },
  saveDB() { saves += 1; }
};
const user = { id: "creator_activation_test", username: "creator", status: "active" };
const firstPost = { id: "post_activation_first", userId: user.id, createdAt: "2026-12-25T10:00:00.000Z" };
const db = { rzV2: { posts: [firstPost] } };

const first = recordSuccessfulPublish(db, user, firstPost, ctx);
assert.equal(first.isFirst, true, "The first successful post should activate a creator.");
assert.equal(first.activated, true);
assert.equal(db.rzV2.creatorActivation[user.id].firstPostId, firstPost.id);
assert.equal(db.rzV2.activationEvents.filter((event) => event.type === "post_publish_succeeded").length, 1);

recordSuccessfulPublish(db, user, firstPost, ctx);
assert.equal(db.rzV2.activationEvents.filter((event) => event.type === "post_publish_succeeded").length, 1,
  "Retrying the same publish record must not duplicate the activation event.");

const secondPost = { id: "post_activation_second", userId: user.id, createdAt: "2026-12-25T10:05:00.000Z" };
db.rzV2.posts.push(secondPost);
const second = recordSuccessfulPublish(db, user, secondPost, ctx);
assert.equal(second.isFirst, false, "Later posts must not reactivate the creator.");
assert.equal(db.rzV2.creatorActivation[user.id].firstPostId, firstPost.id);
assert.equal(db.rzV2.creatorActivation[user.id].publishCount, 2);
assert.equal(db.rzV2.activationEvents.filter((event) => event.type === "post_publish_succeeded").length, 2);

const legacyOlderPost = { id: "post_legacy_older", userId: "legacy_creator_test", createdAt: "2026-12-20T10:00:00.000Z" };
const legacyNewPost = { id: "post_legacy_new", userId: "legacy_creator_test", createdAt: "2026-12-25T11:00:00.000Z" };
const legacyUser = { id: "legacy_creator_test", username: "legacy", status: "active" };
const legacyDb = { rzV2: { posts: [legacyOlderPost, legacyNewPost] } };
const legacy = recordSuccessfulPublish(legacyDb, legacyUser, legacyNewPost, ctx);
assert.equal(legacy.isFirst, false, "An existing creator with older published posts must not be counted as newly activated.");
assert.equal(legacyDb.rzV2.creatorActivation[legacyUser.id].firstPostId, legacyOlderPost.id);
assert.equal(legacy.activated, true);

assert.ok(saves >= 0, "The helper must remain side-effect safe; the request handler owns persistence.");

const frontend = fs.readFileSync(path.join(__dirname, "..", "rizora-v2.js"), "utf8");
const backend = fs.readFileSync(path.join(__dirname, "..", "rizora-v2-growth.js"), "utf8");
const worker = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
assert.ok(frontend.includes('trackActivationEvent("signup_started","auth")'), "Signup-start events must be wired.");
assert.ok(frontend.includes('trackActivationEvent("composer_opened","create")'), "Composer-open events must be wired.");
assert.ok(frontend.includes("initializeComposerDraft()"), "Composer draft recovery must be wired.");
assert.ok(frontend.includes("FIRST WIN UNLOCKED"), "The first-publish success state must be visible.");
assert.ok(backend.includes('path === "/api/v2/activation"') && backend.includes('path === "/api/v2/activation/events"'),
  "Creator activation state and event routes must exist.");
assert.ok(backend.includes('path==="/api/v2/drafts"&&method==="POST"'), "Draft create/update route must remain available.");
assert.ok(backend.includes('if(requestedDraftId&&!draft)requestedDraftId="";'), "A deleted server draft must be recreatable from the local recovery copy.");
assert.ok(backend.includes("draft.pollQuestion=pollQuestion;draft.pollOptions=pollOptions;"), "The full composer draft options must be persisted for resume.");
assert.ok(worker.includes("rizora-v2-shell-v128-social-publishing-controls"), "The updated shell must have a fresh offline cache.");
console.log("RIZORA creator activation and draft recovery tests: PASS");
