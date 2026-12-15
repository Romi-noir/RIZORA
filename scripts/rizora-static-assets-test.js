'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(root, 'rizora-v2.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const start = server.indexOf('const PUBLIC_ROOT_FILES = new Set([');
const end = server.indexOf(']);', start);
assert.ok(start >= 0 && end > start, 'Render static allowlist must be present');
const allowlist = new Set([...server.slice(start, end).matchAll(/"([^"]+)"/g)].map(match => match[1]));
const refs = [
  ...[...index.matchAll(/(?:src|href)=["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(match => match[1]),
  ...[...core.matchAll(/(?:src|href)\s*=\s*["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(match => match[1])
];
const routes = new Set(['login', 'signup', 'join', 'verification', 'terms', 'privacy', 'copyright', 'info', 'romi-noir']);
const rootAssets = [...new Set(refs.filter(file => !file.startsWith('assets/') && !file.startsWith('creator/') && !routes.has(file)))];
for (const file of rootAssets) {
  assert.ok(fs.existsSync(path.join(root, file)), 'Referenced static asset must exist: ' + file);
  assert.ok(allowlist.has(file), 'Render static allowlist must include referenced asset: ' + file);
}
for (const file of ['info.html','romi-noir.html','rizora-mark.webp','rizora-v2-studio.css','rizora-v2-studio-page.css','rizora-v2-studio-tools.css','rizora-v2-studio-daw.css','rizora-v2-studio-page.js','rizora-v2-studio-tools.js','rizora-v2-studio-daw.js','rizora-theme.css','rizora-theme.js','rizora-3d-showcase.css','rizora-3d-showcase.js']) {
  assert.ok(allowlist.has(file), 'Render must serve the Studio/theme/3D asset: ' + file);
}
assert.ok(!worker.includes('rizora-3d-showcase.js') && !worker.includes('rizora-3d-showcase.css'),
  'PC-only 3D showcase assets must remain outside the service-worker precache');
console.log('RIZORA Render static asset allowlist: PASS');
