'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const legal = [
  { route: '/terms', file: 'terms.html', title: 'Terms of Service' },
  { route: '/privacy', file: 'privacy.html', title: 'Privacy Policy' },
  { route: '/copyright', file: 'copyright.html', title: 'Copyright Policy' }
];
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const deletionPage = fs.readFileSync(path.join(root, 'delete-account.html'), 'utf8');
assert.match(deletionPage, /Confirm and delete account/);
assert.match(deletionPage, /\/api\/account-deletion\/request/);
assert.match(deletionPage, /\/api\/account-deletion\/confirm/);
assert.ok(server.includes('"delete-account.html"'));
assert.ok(server.includes('requestedPath === "/delete-account"'));
assert.ok(vercel.rewrites.some(item => item.source === '/delete-account' && item.destination === '/delete-account.html'));
assert.ok(worker.includes('"/delete-account"') && worker.includes('"/delete-account.html"'));
for (const page of legal) {
  const filePath = path.join(root, page.file);
  assert.ok(fs.existsSync(filePath), page.file + ' must exist');
  const html = fs.readFileSync(filePath, 'utf8');
  assert.ok(html.includes('<title>' + page.title + ' | RIZORA</title>'), page.file + ' must have its expected title');
  assert.match(html, /<main>/, page.file + ' must include a main landmark');
  assert.match(html, /<h1>/, page.file + ' must include a page heading');
  assert.ok(html.includes('Last updated · 27 December 2026'), page.file + ' must show an updated date');
  assert.ok(html.includes('https://rizora.com.ng' + page.route), page.file + ' must declare a canonical URL');
  assert.ok(html.includes('href="/terms"') && html.includes('href="/privacy"') && html.includes('href="/copyright"'),
    page.file + ' must link to the full legal set');
  assert.ok(html.includes('href="/"'), page.file + ' must link back to RIZORA');
  assert.ok(html.includes('rizora.hq@gmail.com'), page.file + ' must show a contact method');
  assert.ok(vercel.rewrites.some(item => item.source === page.route && item.destination === '/' + page.file),
    page.route + ' must have a Vercel rewrite');
  assert.ok(server.includes('requestedPath === "' + page.route + '"'), page.route + ' must map in the Render static server');
  assert.ok(server.includes('"' + page.file + '"'), page.file + ' must be in the Render static allowlist');
  assert.ok(worker.includes('"' + page.route + '"') && worker.includes('"/' + page.file + '"'),
    page.route + ' must be precached by the new service worker');
}
console.log('RIZORA legal pages and route wiring: PASS');
