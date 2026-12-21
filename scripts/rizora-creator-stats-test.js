"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { calculateCreatorSocialStats } = require("../rizora-creator-stats");
const { renderCreatorProfilePage } = require("../rizora-seo");

const creatorId = "creator_1";
const db = {
  rzV2: {
    posts: [
      {id:"p1",userId:creatorId,visibility:"public"},
      {id:"p2",userId:creatorId,visibility:"public"},
      {id:"p3",userId:creatorId,visibility:"private"},
      {id:"p4",userId:creatorId,visibility:"public",deleted:true},
      {id:"p5",userId:"creator_2",visibility:"public"}
    ],
    follows: [
      {followerId:"a",followingId:creatorId},
      {followerId:"b",followingId:creatorId},
      {followerId:creatorId,followingId:"c"}
    ],
    likes: [
      {userId:"a",postId:"p1"},
      {userId:"b",postId:"p1"},
      {userId:"c",postId:"p2"},
      {userId:"d",postId:"p3"},
      {userId:"e",postId:"p5"}
    ]
  }
};

assert.deepEqual(calculateCreatorSocialStats(db,creatorId),{
  posts:2,
  followers:2,
  following:1,
  likes:3
});
assert.deepEqual(calculateCreatorSocialStats({},creatorId),{
  posts:0,
  followers:0,
  following:0,
  likes:0
});

const livePage=renderCreatorProfilePage({
  baseUrl:"https://rizora.com.ng",
  creator:{
    publicUsername:"romi.noir",
    displayName:"RoMi Noir",
    posts:900,
    followers:9000,
    following:900,
    likes:90000
  },
  stats:{posts:2,followers:2,following:1,likes:3},
  profile:{}
});
assert.ok(livePage.includes("2</strong> posts"),"Public profile must use live post counts.");
assert.ok(livePage.includes("2</strong> followers"),"Public profile must use live follower counts.");
assert.ok(livePage.includes("1</strong> following"),"Public profile must use live following counts.");
assert.ok(livePage.includes("3</strong> likes"),"Public profile must use live like counts.");
assert.ok(!livePage.includes("9,000</strong> followers"),"Stale cached account counters must not override social records.");

const server=fs.readFileSync(path.join(__dirname,"../server.js"),"utf8");
assert.ok(server.includes('require("./rizora-creator-stats")'),"The server must use the canonical public creator stats helper.");
assert.ok(server.includes("posts:socialStats.posts") && server.includes("followers:socialStats.followers") && server.includes("following:socialStats.following") && server.includes("likes:socialStats.likes"),"The public creator API must return live counts.");
assert.ok(server.includes("stats: socialStats"),"Server-rendered public creator pages must receive the live statistics.");
assert.ok(!server.includes("if (!fs.existsSync(existingStaticProfile))"),"Static creator profile snapshots must not hide newer live stats.");

console.log("RIZORA live public creator statistics tests: PASS");
