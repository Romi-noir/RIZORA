"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildCreatorMomentum } = require("../rizora-v2-growth");

const user = { id: "creator_momentum_test", username: "momentum" };
const db = {
  rzV2: {
    creatorMomentum: { [user.id]: { weeklyPostTarget: 2 } },
    posts: [
      { id: "lagos_monday", userId: user.id, createdAt: "2026-12-20T23:30:00.000Z", text: "Monday local post" },
      { id: "thursday_post", userId: user.id, createdAt: "2026-12-24T10:00:00.000Z", text: "Thursday post" },
      { id: "sunday_last_week", userId: user.id, createdAt: "2026-12-20T22:59:00.000Z", text: "Sunday post" },
      { id: "older_week", userId: user.id, createdAt: "2026-12-01T10:00:00.000Z", text: "Older post" },
      { id: "deleted_post", userId: user.id, createdAt: "2026-12-25T08:00:00.000Z", deleted: true, text: "Deleted" },
      { id: "other_creator", userId: "another_user", createdAt: "2026-12-25T08:00:00.000Z", text: "Not mine" }
    ],
    likes: [{ postId: "lagos_monday" }, { postId: "lagos_monday" }],
    comments: [{ postId: "thursday_post" }],
    saves: [],
    reposts: [],
    pollVotes: []
  }
};

const now = Date.parse("2026-12-25T12:00:00.000Z");
const momentum = buildCreatorMomentum(db, user, now, "Africa/Lagos");

assert.equal(momentum.timeZone, "Africa/Lagos");
assert.equal(momentum.week.key, "2026-12-21");
assert.equal(momentum.progress.posts, 2,
  "A post just after midnight Monday in the creator's local timezone belongs to the new week.");
assert.equal(momentum.progress.activeDays, 2);
assert.equal(momentum.progress.interactions, 3);
assert.equal(momentum.goal.weeklyPosts, 2);
assert.equal(momentum.progress.remaining, 0);
assert.equal(momentum.progress.percent, 100);
assert.equal(momentum.lastWeek.posts, 1);
assert.equal(momentum.streak.weeks, 2,
  "The publishing streak should include the active current week and the immediately previous active week.");
assert.equal(momentum.streak.currentWeekActive, true);
assert.equal(momentum.topPost.id, "lagos_monday");
assert.equal(momentum.topPost.metrics.likes, 2);

const invalidZone = buildCreatorMomentum(db, user, now, "Not/A_Real_Time_Zone");
assert.equal(invalidZone.timeZone, "UTC", "Invalid timezone identifiers must safely fall back to UTC.");
assert.equal(invalidZone.week.key, "2026-12-21");

const newCreator = { id: "creator_without_goal" };
const defaultGoal = buildCreatorMomentum({ rzV2: { posts: [] } }, newCreator, now, "Africa/Lagos");
assert.equal(defaultGoal.goal.weeklyPosts, 3, "New creators should receive a sensible editable default goal.");
assert.equal(defaultGoal.progress.posts, 0);
assert.equal(defaultGoal.progress.percent, 0);

const backend = fs.readFileSync(path.join(__dirname, "..", "rizora-v2-growth.js"), "utf8");
const ui = fs.readFileSync(path.join(__dirname, "..", "rizora-v2-growth-ui.js"), "utf8");
const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const worker = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
assert.ok(backend.includes('path === "/api/v2/growth/momentum"'),
  "Authenticated weekly momentum GET and PATCH routes must exist.");
assert.ok(ui.includes("Creator Momentum") && ui.includes("/api/v2/growth/momentum"),
  "The creator momentum dashboard and editable goal request must be wired.");
assert.ok(index.includes("rizora-v2-growth-ui.js?v=20261225-weekly-momentum-v1"),
  "The refreshed growth UI must be versioned in the app shell.");
assert.ok(worker.includes('"/rizora-v2-growth-ui.js?v=20261225-weekly-momentum-v1"'),
  "The refreshed growth UI must be included in the installable app shell.");
console.log("RIZORA creator momentum and weekly habit tests: PASS");
