"use strict";
const fs=require("fs");
const ui=fs.readFileSync("rizora-v2-growth-roadmap.js","utf8");
const html=fs.readFileSync("index.html","utf8");
const worker=fs.readFileSync("service-worker.js","utf8");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));
[
 ["roadmap module is loaded",html.includes("rizora-v2-growth-roadmap.js?v=20261225-all-growth-phases-v1")],
 ["roadmap is cached",worker.includes("/rizora-v2-growth-roadmap.js?v=20261225-all-growth-phases-v1")],
 ["audience phase uses live discovery",ui.includes('api("/api/v2/discover")')],
 ["content phase uses recorded analytics",ui.includes('api("/api/v2/analytics/content")')],
 ["phase five uses the real collaboration inbox",ui.includes('api("/api/v2/collaborations/inbox")')],
 ["no fake opportunity endpoint is called",!ui.includes("/api/v2/opportunities")],
 ["referral link uses the account endpoint",ui.includes('api("/api/referrals/me")')],
 ["momentum uses the existing creator goal endpoint",ui.includes('"/api/v2/growth/momentum?timezone="')],
 ["no fabricated reach claims",ui.includes("Reach and follower growth are not estimated or guaranteed.")],
 ["momentum reads the API response envelope",ui.includes(`momentum=data(3,"",{})`)],
 ["momentum reads the API progress shape",ui.includes("momentum.progress&&momentum.progress.posts")],
 ["momentum reads the saved goal shape",ui.includes("momentum.goal&&momentum.goal.weeklyPosts")],
 ["momentum reads the streak shape",ui.includes("momentum.streak&&momentum.streak.weeks")],
 ["roadmap test is included in npm test",pkg.scripts.test.includes("rizora-growth-roadmap-test.js")]
].forEach(([name,ok])=>{if(!ok)throw new Error("FAIL "+name);console.log("PASS "+name);});
