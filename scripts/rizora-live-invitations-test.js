"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const liveBackend = read("rizora-v2-live.js");
const app = read("rizora-v2.js");
const communityFixes = read("rizora-v2-community-fixes.js");

assert.ok(liveBackend.includes('path==="/api/v2/live/start"'), "Live start route must exist");
assert.ok(!liveBackend.includes("800 followers"), "Live hosting must not require a follower threshold");
assert.ok(!liveBackend.includes("Premium subscription required to host live streams"), "Live hosting must not require a subscription");
assert.ok(liveBackend.includes("db.liveInvites = Array.isArray(db.liveInvites) ? db.liveInvites : []"), "Live invitation storage must be initialized");
assert.ok(liveBackend.includes('path==="/api/v2/live/invite"') && liveBackend.includes('path==="/api/v2/live/invitations/accept"'), "Host invite and invite acceptance routes must exist");
assert.ok(liveBackend.includes("item.userId===user.id") && liveBackend.includes("item.inviteeId===user.id"), "Only the room host can invite and only the invitee can accept");
assert.ok(liveBackend.includes("data:{inviteId:invite.id,liveId:live.id"), "Invitation notification must carry its invitation and room identifiers");
assert.ok(liveBackend.includes("isHost:!!(user && x.userId===user.id)"), "Live discovery must identify the current user's own room");

assert.ok(app.includes('data-live-invite="') && app.includes("Invite creator"), "A room host must see an Invite creator control");
assert.ok(app.includes('data-live-invite-accept="') && app.includes("Join Live Space"), "Invitees must see a Join Live Space action in notifications");
assert.ok(app.includes("/api/v2/live/invite") && app.includes("/api/v2/live/invitations/accept"), "Invite controls must call the Live invitation APIs");
assert.ok(app.includes("signupReferralCode") && app.includes('payload.referralCode=String(($("signupReferralCode")&&$("signupReferralCode").value)'), "Signup must provide a referral-code field and submit its value");
assert.ok(!app.includes('class="rz-avatar-live"') && !communityFixes.includes('classList.add("rz-avatar-live")'), "Live rings must not be added around profile avatars");

console.log("RIZORA Live invitations and signup referral tests: PASS");
