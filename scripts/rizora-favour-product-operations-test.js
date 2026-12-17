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

assert.match(server,/function isProductOperator\(user\)/);
assert.match(server,/normalizeUsername\(user\.username\) === "favour"/);
assert.match(server,/user\.status === "active"/);
assert.match(server,/user\.role === "admin"/);
assert.match(server,/user\.restrictedAdmin === true/);
assert.match(server,/function requireProductOperator/);
assert.match(server,/delete reviewerVisibleUser\.email/);
assert.match(server,/delete reviewerVisibleCreator\.email/);
assert.match(server,/pathname === "\/api\/social\/tasks\/review-queue"[\s\S]*?isProductOperator/);
assert.match(server,/pathname === "\/api\/social\/tasks\/review"[\s\S]*?isProductOperator/);
assert.match(server,/pathname === "\/api\/superadmin\/dashboard"[\s\S]*?requireProductOperator/);
assert.match(server,/isRestrictedAdmin\(user\).*delete row\.email/s);

assert.match(backend,/if\(adminAds&&!isProductOperator\)/);
assert.match(backend,/if\(!isProductOperator\).*Product operations access is required/s);
assert.match(backend,/if\(method==="POST"&&path==="\/api\/v2\/admin\/updates"\)[\s\S]*?if\(!isProductOperator\)/);
assert.match(backend,/target\.id===user\.id/);
assert.match(backend,/target\.role\|\|"admin"/);
assert.match(backend,/if\(!user\|\|!ctx\.isSuperAdmin\(user\)\).*badgeRoute/s);

assert.match(enterprise,/path === "\/api\/v2\/admin\/support" && method === "GET"[\s\S]*?productOperator/);
assert.match(enterprise,/path === "\/api\/v2\/admin\/reports" && method === "GET"[\s\S]*?productOperator/);
assert.match(enterprise,/if \(!ctx\.isSuperAdmin\(user\) && \(target\.id===user\.id \|\| target\.role!=="user"/);
assert.match(enterprise,/latestTransactions: ctx\.isSuperAdmin\(user\) \?/);
assert.match(enterprise,/path === "\/api\/v2\/admin\/users\/password" && method === "POST"[\s\S]*?admin\(ctx, user\)/);
assert.match(enterprise,/path === "\/api\/v2\/admin\/official\/rizora\/password" && method === "POST"[\s\S]*?admin\(ctx, user\)/);

assert.match(core,/function adminView\(\)[\s\S]*?productOperator/);
assert.match(core,/desktopItems\.push\(\{id:"admin",label:"Product Ops"/);
assert.match(core,/mobile\.push\(\{id:"admin",label:"Ops"/);
assert.match(core,/hasPrivateEntry/);
assert.match(core,/requestedView/);
assert.doesNotMatch(core,/String\(state\.user\.username\|\|""\)\.trim\(\)\.toLowerCase\(\)==="favour"&&!\//);
for(const tab of ["community","support","reports","updates","integrations"])assert.ok(command.includes('["'+tab+'"'),"Product Ops command centre is missing "+tab);
assert.match(command,/data-cmd-verify-reject/);
assert.match(command,/data-cmd-update-form/);
assert.match(command,/data-cmd-mission/);
assert.match(command,/data-cmd-support-form/);
assert.match(command,/protectedRow/);

for(const view of ["app:appAccess","profile:profileDesign","features:features","implementation:implementation"])assert.ok(studio.includes(view),"Favour Studio view missing "+view);
for(const action of ["profile_design_create","profile_design_delete","feature_create","feature_update","implementation_create","implementation_update"])assert.ok(studio.includes(action),"Favour Studio action missing "+action);
assert.match(studio,/\/api\/v2\/media\/uploads\/sign/);
assert.match(studio,/\/api\/v2\/media\/uploads\/complete/);
console.log("RIZORA Favour product-operator access, design and feature workflows: PASS");
