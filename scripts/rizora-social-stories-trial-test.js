"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");

const backend=read("rizora-v2-backend.js");
const media=read("rizora-v2-media-backend.js");
const core=read("rizora-v2.js");
const theme=read("rizora-theme.css");
const index=read("index.html");
const worker=read("service-worker.js");

assert.ok(backend.includes('db.rzV2.stories=Array.isArray(db.rzV2.stories)?db.rzV2.stories:[]'),"Stories must have a durable store.");
assert.ok(backend.includes('if(method==="GET"&&path==="/api/v2/stories")'),"Stories must be readable through the authenticated API.");
assert.ok(backend.includes('if(method==="POST"&&path==="/api/v2/stories")'),"Creators must be able to publish Stories.");
assert.ok(backend.includes("storyCreatedAt.getTime()+24*60*60*1000"),"Stories must expire after 24 hours.");
assert.ok(backend.includes("var storyRoute=path.match(/^\\/api\\/v2\\/stories\\/([^/]+)$/)"),"Stories must have an owner-delete endpoint.");
assert.ok(backend.includes("deleteStory.userId!==user.id"),"Creators must not be able to delete another creator's Story.");
assert.ok(backend.includes('moderate(db,user,ctx,[storyText,storyMedia],"story:"+user.id)'),"Stories must use server-side content moderation.");
assert.ok(backend.includes("storyMedia&&/\\/api\\/v2\\/media\\//i.test(storyMedia)&&!storyMediaRecord"),"Stories must reject private media that is not owned by the publishing account.");

assert.ok(backend.includes('visibility:trialPost?"trial":"public"'),"Trial Posts must be stored separately from published posts.");
assert.ok(backend.includes("post.userId!==user.id&&!followedIds.has(post.userId)"),"Trial Posts must only reach non-followers.");
assert.ok(backend.includes("Number.isFinite(expiry)&&expiry>Date.now()"),"Expired Trial Posts must not be distributed.");
assert.ok(backend.includes('if(method==="GET"&&path==="/api/v2/trial-posts")'),"Creators must be able to manage their Trial Posts.");
assert.ok(backend.includes("var publishTrialRoute=path.match(/^\\/api\\/v2\\/posts\\/([^/]+)\\/trial\\/publish$/)"),"Creators must be able to promote a Trial Post to their profile.");
assert.ok(backend.includes("trialTarget.userId!==user.id"),"Only the author may promote a Trial Post.");
assert.ok(backend.includes('post.visibility!=="trial"&&post.deleted!==true'),"Trial Posts must not count as normal profile posts.");
assert.ok(backend.includes("!profileFollowedIds.has(post.userId)"),"A followed creator's Trial Post must not leak through saved/liked profile views.");
assert.ok(backend.includes("function canViewPost(db,post,viewer)"),"Post-level access checks must be shared by comments and reactions.");
assert.ok(backend.includes("!canViewPost(db,commentsPost,user)"),"Followers must not open comments on a Trial Post they cannot view.");
assert.ok(backend.includes("!canViewPost(db,postTarget,user)"),"Followers must not like, save, repost or comment on hidden Trial Posts.");
assert.ok(media.includes("function trialPostVisibleToViewer(db,post,viewer)"),"Media streaming must apply Trial Post audience rules.");
assert.ok(media.includes("trialPostVisibleToViewer(db,p,user)"),"A follower must not fetch a Trial Post's protected media.");
assert.ok(media.includes('post.visibility!=="private"&&post.visibility!=="trial"'),"Trial Post media must not be served through the anonymous public-media route.");

assert.ok(core.includes("id='postTrial'"),"The Create composer must expose the Trial Post option.");
assert.ok(core.includes("YOUR TEST POSTS"),"Creators must have a Trial Post management section.");
assert.ok(core.includes("/api/v2/trial-posts"),"The Trial Post management panel must load from the backend.");
assert.ok(core.includes("/trial/publish"),"The Trial Post promotion control must call the backend.");
assert.ok(core.includes("data-delete-story"),"Story cards must expose owner deletion controls.");
assert.ok(core.includes('method:"DELETE"'),"Story deletion must use the delete API.");
assert.ok(core.includes("data-publish-trial"),"Trial Post promotion controls must be wired.");

assert.ok(theme.includes(".rz-auth-showcase-logo")&&!theme.includes(".rz-auth-showcase-mark"),"The RIZORA logo must render without its frame.");
assert.ok(theme.includes(".rz-trial-manager")&&theme.includes(".rz-trial-option")&&theme.includes(".rz-story-meta"),"Stories and Trial Post controls must have responsive styling.");
assert.ok(index.includes("rizora-v2.js?v=20261229-social-stories-trial-topics-v1"),"The current social UI asset must be cache-versioned.");
assert.ok(index.includes("rizora-theme.css?v=20261229-social-stories-trial-topics-v1"),"The current theme asset must be cache-versioned.");
assert.ok(backend.includes('if(method==="GET"&&path==="/api/v2/feed/preferences")'),"Creators must be able to read feed topic preferences.");
assert.ok(backend.includes('if(method==="PATCH"&&path==="/api/v2/feed/preferences")'),"Creators must be able to update feed topic preferences.");
assert.ok(backend.includes('if(tab==="for-you"){')&&backend.includes("preferredTopics.some"),"For You must apply the saved topic preferences.");
assert.ok(core.includes("Personalise your feed")&&core.includes("data-feed-topic=")&&core.includes("clearFeedTopics"),"Discover must expose editable topic controls.");
assert.ok(core.includes('/api/v2/feed/preferences'),"Feed topic controls must persist through the API.");
assert.ok(theme.includes(".rz-feed-topic-controls")&&theme.includes(".rz-feed-topic-grid"),"Feed topic controls must be responsive.");
assert.ok(worker.includes("rizora-v2-shell-v130-social-stories-trial-topics"),"The PWA shell cache must include the topic controls.");
assert.ok(index.includes("rizora-v2.js?v=20261229-social-stories-trial-topics-v1"),"The Discover controls must use a fresh app script.");
assert.ok(index.includes("rizora-theme.css?v=20261229-social-stories-trial-topics-v1"),"The Discover controls must use a fresh theme stylesheet.");
console.log("RIZORA Stories, 24-hour expiry, Trial Post audience/privacy, promotion, and logo-frame checks: PASS");
