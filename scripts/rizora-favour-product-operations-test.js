"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const server=read("server.js");
const backend=read("rizora-v2-backend.js");
const enterprise=read("rizora-v2-enterprise.js");
const core=read("rizora-v2.js");
const command=read("rizora-owner-command-center.js");
const studio=read("favour-studio.js");
const index=read("index.html");
const sw=read("service-worker.js");

for(const text of [
 "function isProductOperator(user)",
 'normalizeUsername(user.username) === "favour"',
 'user.status === "active"',
 'user.role === "admin"',
 "user.restrictedAdmin === true",
 "function requireProductOperator",
 "delete reviewerVisibleUser.email",
 "delete reviewerVisibleCreator.email",
 'pathname === "/api/social/tasks/review-queue"',
 'pathname === "/api/social/tasks/review"',
 'pathname === "/api/superadmin/dashboard"',
 "if(!isProductOperator(admin))"
])assert.ok(server.includes(text),"Server permission contract missing: "+text);

assert.ok(backend.includes("if(adminAds&&!isProductOperator)"));
assert.ok(backend.includes("if(!isProductOperator)"));
assert.ok(backend.includes("target.id===user.id"));
assert.ok(backend.includes('String(target.role||"")==="admin"'));
assert.ok(backend.includes("This protected administrator account cannot be moderated here"));
assert.ok(backend.includes("if(!user||!ctx.isSuperAdmin(user))"));

for(const text of [
 'if (path === "/api/v2/admin/support" && method === "GET")',
 'if (path === "/api/v2/admin/reports" && method === "GET")',
 'const adminTicketMatch = path.match',
 'const adminReportMatch = path.match',
 'path === "/api/v2/admin/users/password" && method === "POST"',
 'path === "/api/v2/admin/official/rizora/password" && method === "POST"',
 'latestTransactions: ctx.isSuperAdmin(user) ?',
 "This protected account cannot be moderated by this product-operator account."
])assert.ok(enterprise.includes(text),"Enterprise security contract missing: "+text);

for(const text of [
 'function adminView()',
 'productOperator=!!(state.user',
 'desktopItems.push({id:"admin",label:"Product Ops"',
 'mobile.push({id:"admin",label:"Ops"',
 "hasPrivateEntry",
 "requestedView"
])assert.ok(core.includes(text),"Creator OS access route missing: "+text);

for(const tab of ["community","support","reports","updates","integrations"])assert.ok(command.includes('["'+tab+'"'),"Product Ops command centre is missing "+tab);
for(const action of ["data-cmd-verify-reject","data-cmd-update-form","data-cmd-mission","data-cmd-support-form","data-cmd-report","protectedRow"])assert.ok(command.includes(action),"Missing working Product Ops control: "+action);

for(const view of ["app:appAccess","profile:profileDesign","features:features","implementation:implementation"])assert.ok(studio.includes(view),"Favour Studio view missing "+view);
for(const action of ["profile_design_create","profile_design_delete","feature_create","feature_update","implementation_create","implementation_update"])assert.ok(studio.includes(action),"Favour Studio action missing "+action);
assert.ok(studio.includes("/api/v2/media/uploads/sign"));
assert.ok(studio.includes("/api/v2/media/uploads/complete"));
assert.ok(index.includes("rizora-owner-command-center.js?v=20261217-favour-product-ops"));
assert.ok(index.includes("rizora-v2.js?v=20261217-favour-product-ops-core"));
assert.ok(sw.includes("rizora-v2-shell-v96-favour-product-operations"));

console.log("RIZORA Favour product-operator access, design and feature workflows: PASS");
