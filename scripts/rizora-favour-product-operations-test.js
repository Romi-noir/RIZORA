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

const operatorStart=server.indexOf("function isProductOperator(user) {");
const operatorEnd=server.indexOf("function isAdmin(user)",operatorStart);
const productOperatorBlock=operatorStart>=0&&operatorEnd>operatorStart?server.slice(operatorStart,operatorEnd):"";
assert.ok(productOperatorBlock.includes("return isSuperAdmin(user);"),"Only the super administrator can use Product Ops.");
assert.ok(!/favour|restrictedAdmin/i.test(productOperatorBlock),"Favour's restricted administrator role must not grant Product Ops access.");
for(const text of [
 "function isProductOperator(user)",
 "function isRestrictedAdmin(user)",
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
assert.ok(backend.includes('restrictedAdmin:String(user.username||"").trim().toLowerCase()==="favour"&&user.role==="admin"&&user.restrictedAdmin===true'),"Authenticated self-profile must preserve Favour's restricted workspace flag.");
assert.ok(core.includes('href:"/favour-studio"')&&core.includes('class="rz-btn rz-top-studio"'),"Favour must have a direct Studio link in her account shell.");
assert.ok(backend.includes("item.id===uploadedMediaId&&item.ownerId===user.id"));
assert.ok(backend.includes("Campaign media must be an image or video."));
assert.ok(backend.includes("Use a video file for Feed video"));
assert.ok(backend.includes("uploadedMedia&&uploadedMedia.id"));
assert.ok(command.includes('name="mediaFile" type="file"'));
assert.ok(command.includes("window.RIZORA_UPLOAD_FILE(file,status)"));
assert.ok(command.includes("data-cmd-ad-upload-status"));
assert.ok(read("rizora-v2-media-backend.js").includes("ad.active===true&&ad.createdBy===record.ownerId"));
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
 'desktopItems.push({id:"favour-studio",label:"Your Studio"',
 'label:"Your Studio"',
 "hasPrivateEntry",
 "requestedView"
])assert.ok(core.includes(text),"Creator OS access route missing: "+text);

for(const tab of ["community","support","reports","updates","integrations"])assert.ok(command.includes('["'+tab+'"'),"Product Ops command centre is missing "+tab);
for(const action of ["data-cmd-verify-reject","data-cmd-update-form","data-cmd-mission","data-cmd-support-form","data-cmd-report","protectedRow"])assert.ok(command.includes(action),"Missing working Product Ops control: "+action);

for(const view of ["app:appAccess","profile:profileDesign","features:features","implementation:implementation"])assert.ok(studio.includes(view),"Favour Studio view missing "+view);
for(const action of ["profile_design_create","profile_design_delete","feature_create","feature_update","implementation_create","implementation_update"])assert.ok(studio.includes(action),"Favour Studio action missing "+action);
assert.ok(studio.includes("/api/v2/media/uploads/sign"));
assert.ok(studio.includes("/api/v2/media/uploads/complete"));
assert.ok(index.includes("rizora-owner-command-center.js?v=20261217-favour-product-ops2"));
assert.ok(index.includes("rizora-v2.js?v=20261221-favour-studio-nav"));
assert.ok(sw.includes("rizora-v2-shell-v106-product-studio-ai-refresh"));

assert.ok(studio.includes('navItem("overview","Design Studio"')&&studio.includes("Your Studio")&&studio.includes("Back to Workspace"),"Favour's private workspace is Your Studio with Design Studio and Back to Workspace.");
assert.doesNotMatch(studio,/Command centre|Command Centre|Favour Studio/,"The private workspace must not show Command Centre or the old Favour Studio label.");
assert.ok(read("favour-studio.css").includes("@media(max-width:760px)")&&read("favour-studio.css").includes("@media(max-width:1100px)"),"Your Studio is responsive on tablets and phones.");
console.log("RIZORA Favour workspace isolation, design and feature workflows: PASS");
