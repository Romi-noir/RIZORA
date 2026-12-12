"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const server = read("server.js");
const integrations = read("rizora-integrations.js");
const backend = read("rizora-v2-backend.js");
const app = read("rizora-v2.js");
const index = read("index.html");
const command = read("rizora-owner-command-center.js");
const styles = read("rizora-owner-command-center.css");
const reset = read("reset-admin.js");

assert.match(server, /!\[400, 401, 422\]\.includes\(error\.providerStatus\)/);
assert.match(server, /verifyPassword\(password, user\.passwordHash\)/);
assert.match(server, /legacy_password_login_fallback/);
assert.match(server, /normalizeUsername\(item\.publicUsername\) === identifier/);
assert.match(integrations, /method: "GET", admin: true/);
assert.match(integrations, /authProviderIdentityMatchesUser\(providerUser, identity\)/);
assert.match(integrations, /method: "PUT", admin: true/);

assert.match(backend, /path==="\/api\/v2\/ads"/);
assert.match(backend, /if\(adminAds&&!ctx\.isSuperAdmin\(user\)\)/);
assert.match(backend, /if\(!ctx\.isSuperAdmin\(user\)\).*Super Admin access is required/s);
assert.match(backend, /owner_user_moderation/);
assert.match(backend, /target\.warningCount>=3/);
assert.match(backend, /A protected Super Admin account cannot be moderated/);

assert.match(app, /window\.RizoraOwnerCommandCenter\.mount\("#rzAdminRootMount"\)/);
assert.match(app, /api\("\/api\/superadmin\/verification"\)/);
assert.match(index, /rizora-owner-command-center\.css/);
assert.match(index, /rizora-owner-command-center\.js/);
assert.match(command, /api\("\/api\/v2\/ads\?admin=1"\)/);
assert.match(command, /\/api\/v2\/admin\/users\//);
assert.match(command, /api\("\/api\/superadmin\/verification\/grant"/);
assert.match(command, /\/api\/superadmin\/dashboard/);
assert.match(styles, /\.rz-cmd-suite/);

assert.match(reset, /process\.env\.RIZORA_RESET_ADMIN_PASSWORD/);
assert.doesNotMatch(reset, /const newPassword\s*=\s*["']/);
assert.doesNotMatch(reset, /console\.log\(\s*newPassword/);

console.log("RIZORA owner command center and login migration tests passed.");
