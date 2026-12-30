"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { calculateCreatorSocialStats } = require("../rizora-creator-stats");
const { renderCreatorProfilePage } = require("../rizora-seo");
const creatorId = "creator_1";
const db = { rzV2: {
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
}};
assert.deepEqual(calculateCreatorSocialStats(db,creatorId),{posts:2,followers:2,following:1,likes:3});
assert.deepEqual(calculateCreatorSocialStats({},creatorId),{posts:0,followers:0,following:0,likes:0});
const page=renderCreatorProfilePage({
  baseUrl:"https://rizora.com.ng",
  creator:{publicUsername:"romi.noir",displayName:"RoMi",posts:900,followers:9000,following:900,likes:90000},
  stats:{posts:2,followers:2,following:1,likes:3},profile:{}
});
assert.ok(page.includes("<title>RoMi Noir — Artist, Developer &amp; RIZORA Creator</title>"));
assert.ok(page.includes("<meta property=\"og:title\" content=\"RoMi Noir — Artist, Developer &amp; RIZORA Creator\">"));
assert.ok(page.includes("Ajiboye Hallelujah Oluwaromi"));
assert.ok(page.includes("RoMi Noir is an artist, developer and creator of RIZORA."));
assert.ok(page.includes("2</strong> posts"));
assert.ok(page.includes("2</strong> followers"));
assert.ok(page.includes("1</strong> following"));
assert.ok(page.includes("3</strong> likes"));
assert.ok(!page.includes("9,000</strong> followers"));
const server=fs.readFileSync(path.join(__dirname,"../server.js"),"utf8");
assert.ok(server.includes('require("./rizora-creator-stats")'));
assert.ok(server.includes("posts:socialStats.posts")&&server.includes("followers:socialStats.followers")&&server.includes("following:socialStats.following")&&server.includes("likes:socialStats.likes"));
assert.ok(server.includes("stats: socialStats"));
const platform=fs.readFileSync(path.join(__dirname,"../rizora-v2-platform.js"),"utf8");
const growth=fs.readFileSync(path.join(__dirname,"../rizora-v2-growth.js"),"utf8");
const postBackend=fs.readFileSync(path.join(__dirname,"../rizora-v2-backend.js"),"utf8");
const core=fs.readFileSync(path.join(__dirname,"../rizora-v2.js"),"utf8");
assert.ok(platform.includes('p.deleted!==true&&p.visibility!=="private"'),"Creator Desk overview excludes deleted/private posts.");
assert.ok(growth.includes('p.deleted!==true&&p.visibility!=="private"'),"Content analytics excludes deleted posts.");
assert.ok(postBackend.includes("stats:updatedStats"),"Delete response includes fresh creator stats.");
assert.ok(core.includes("Your creator counts have been updated")&&core.includes("state.analytics=Object.assign"),"UI refreshes creator counts after deletion.");
assert.ok(!server.includes("if (!fs.existsSync(existingStaticProfile))"));
console.log("RIZORA live public creator statistics tests: PASS");
