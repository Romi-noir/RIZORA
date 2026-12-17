"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const server = read("server.js");
const integrations = read("rizora-integrations.js");
const backend = read("rizora-v2-backend.js");
const enterprise = read("rizora-v2-enterprise.js");
const app = read("rizora-v2.js");
const index = read("index.html");
const command = read("rizora-owner-command-center.js");
const styles = read("rizora-owner-command-center.css");
const reset = read("reset-admin.js");

assert.ok(server.includes("![400, 401, 422].includes(error.providerStatus)"));
assert.match(server, /verifyPassword(password, user.passwordHash)/);
assert.match(server, /legacy_password_login_fallback/);
assert.match(server, /normalizeUsername(item.publicUsername) === identifier/);
assert.match(integrations, /method: "GET", admin: true/);
assert.match(integrations, /authProviderIdentityMatchesUser(providerUser, identity)/);
assert.match(integrations, /method: "PUT", admin: true/);

// Favour is a scoped product operator, not a super administrator.
assert.match(server, /function isProductOperator(user)/);
assert.match(server, /normalizeUsername(user.username) === "favour"/);
assert.match(server, /user.role === "admin"/);
assert.match(server, /user.restrictedAdmin === true/);
assert.match(server, /function requireProductOperator/);
assert.match(server, /getCurrentUser, isSuperAdmin, isProductOperator/);
assert.match(server, /if(!isProductOperator(admin))/);

assert.match(backend, /if(adminAds&&!isProductOperator)/);
assert.match(backend, /if(!isProductOperator).*Product operations access is required/s);
assert.match(backend, /target.id===user.id/);
assert.match(backend, /target.role||"admin"/);
assert.match(backend, /owner_user_moderation/);
assert.match(backend, /This protected administrator account cannot be moderated here/);
assert.match(backend, /if(!ctx.isSuperAdmin(user)).*badgeRoute/s);

assert.match(enterprise, /function productOperator(ctx, user)/);
assert.match(enterprise, /path === "\/api\/v2\/admin\/support" && method === "GET"[\s\S]*?productOperator/);
assert.match(enterprise, /path === "\/api\/v2\/admin\/reports" && method === "GET"[\s\S]*?productOperator/);
assert.match(enterprise, /adminTicketMatch && method === "POST"[\s\S]*?productOperator/);
assert.match(enterprise, /adminReportMatch && method === "POST"[\s\S]*?productOperator/);
assert.match(enterprise, /path === "\/api\/v2\/admin\/users\/password" && method === "POST"[\s\S]*?admin\(ctx, user\)/);
assert.match(enterprise, /path === "\/api\/v2\/admin\/official\/rizora\/password" && method === "POST"[\s\S]*?admin\(ctx, user\)/);
assert.match(enterprise, /if \(!ctx\.isSuperAdmin\(user\) && \(target\.id===user\.id \|\| target\.role!=="user"/);

assert.match(app, /window\.RizoraOwnerCommandCenter\.mount\("#rzAdminRootMount"\)/);
assert.match(app, /\{id:"admin",label:"Product Ops"/);
assert.match(app, /productOperator=!!\(state\.user/);
assert.match(app, /requestedView/);
assert.match(index, /rizora-owner-command-center\.css/);
assert.match(index, /rizora-owner-command-center\.js\?v=20261217-favour-product-ops/);
for (const tab of ["community","support","reports","updates","integrations"]) assert.ok(command.includes('["'+tab+'"'), "Missing Product Ops tab: "+tab);
assert.match(command, /data-cmd-mission/);
assert.match(command, /data-cmd-support-form/);
assert.match(command, /data-cmd-report/);
assert.match(command, /data-cmd-update-form/);
assert.match(command, /data-cmd-verify-reject/);
assert.match(command, /protectedRow/);
assert.match(styles, /\.rz-cmd-suite/);

assert.match(reset, /process\.env\.RIZORA_RESET_ADMIN_PASSWORD/);
assert.doesNotMatch(reset, /const newPassword\s*=\s*["']/);
assert.doesNotMatch(reset, /console\.log\(\s*newPassword/);

console.log("RIZORA product operations and owner-only security tests: PASS");
