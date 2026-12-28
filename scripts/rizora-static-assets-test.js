'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const server=read('server.js'),index=read('index.html'),core=read('rizora-v2.js');
const favour=read('favour-studio.html'),worker=read('service-worker.js');
const start=server.indexOf('const PUBLIC_ROOT_FILES = new Set(['),end=server.indexOf(']);',start);
assert.ok(start>=0&&end>start,'Render static allowlist must be present');
const allowlist=new Set([...server.slice(start,end).matchAll(/"([^"]+)"/g)].map(m=>m[1]));
const routes=new Set(['login','signup','join','verification','terms','privacy','copyright','info','romi-noir','favour-studio','work-with-rizora']);
const refs=[...index.matchAll(/(?:src|href)=["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1])
 .concat([...core.matchAll(/(?:src|href)\s*=\s*["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1]))
 .concat([...favour.matchAll(/(?:src|href)=["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1]));
const rootAssets=[...new Set(refs.filter(x=>!x.startsWith('assets/')&&!x.startsWith('creator/')&&!routes.has(x)))];
for(const file of rootAssets){assert.ok(fs.existsSync(path.join(root,file)),'Referenced asset must exist: '+file);assert.ok(allowlist.has(file),'Render static allowlist must include: '+file);}
for(const file of ['info.html','romi-noir.html','favour-studio.html','favour-studio.css','favour-studio.js','favour-studio.webmanifest','work-with-rizora.html','rizora-mark.webp','rizora-theme.css','rizora-theme.js','rizora-info-refresh.css','rizora-v2-landing-mobile.css']){
 assert.ok(allowlist.has(file),'Render must serve '+file);
}
assert.ok(server.includes('pathname === "/api/favour/studio"'),'Favour studio API route is registered');
assert.ok(worker.includes('/favour-studio.js')&&worker.includes('/rizora-v2-landing-mobile.css'),'PWA caches workspace and restored mobile sheet');
assert.ok(!worker.includes('rizora-3d-showcase.js')&&!worker.includes('rizora-3d-showcase.css'),'Legacy 3D scene is not precached');

const manifest=JSON.parse(read('manifest.json'));
const communityFixes=read('rizora-v2-community-fixes.js');
assert.equal(manifest.theme_color.toLowerCase(),'#ffffff','PWA theme colour must match the white System default.');
assert.equal(manifest.background_color.toLowerCase(),'#ffffff','PWA launch surface must match the white System default.');
assert.ok(manifest.icons.some(icon=>icon.src.includes('/assets/rizora-r-emblem.svg?v=20261228-brand-v3')&&icon.type==='image/svg+xml'),'PWA must use the current RIZORA emblem.');
assert.ok(manifest.icons.every(icon=>icon.src.includes('/assets/rizora-r-emblem.svg')&&icon.type==='image/svg+xml'),'PWA manifest icons must consistently use the current emblem.');
assert.ok(index.includes('apple-touch-icon')&&index.includes('/assets/rizora-r-emblem.svg?v=20261228-brand-v2'),'Apple touch icon must use the current RIZORA mark.');
assert.ok(index.includes('rel="icon" type="image/svg+xml" sizes="any" href="/assets/rizora-r-emblem.svg?v=20261228-brand-v2"'),'Chrome tab favicon must use the current RIZORA emblem.');
assert.ok(!index.includes('/rizora-icon-32.png')&&!index.includes('/rizora-icon-128.png')&&!index.includes('/assets/logo-neon.png'),'Browser and touch icons must not reference the retired RIZORA logo files.');
assert.ok(core.includes('/assets/rizora-default-avatar.svg')&&!core.includes('/assets/rizora-default-avatar.jpg'),'Core profile avatars must use the branded default.');
assert.ok(communityFixes.includes('/assets/rizora-default-avatar.svg')&&!communityFixes.includes('/assets/rizora-default-avatar.jpg'),'Broken remote profile images must fall back to the branded avatar.');
for(const asset of ['/assets/rizora-default-avatar.svg','/assets/rizora-r-emblem.svg','/assets/rizora-r-emblem.svg?v=20261228-brand-v3','/work-with-rizora.html']){
 assert.ok(worker.includes(asset),'PWA must precache '+asset);
}
assert.ok(!worker.includes('/rizora-icon-32.png')&&!worker.includes('/rizora-icon-128.png')&&!worker.includes('/rizora-mark.webp'),'PWA must not precache retired logo assets.');

assert.ok(!worker.includes('/assets/logo-neon.png'),'PWA must not precache the retired logo image.');
assert.ok(server.includes('requestedPath === "/work-with-rizora"')&&server.includes('"work-with-rizora.html"'),'Work with RIZORA route must resolve to its static destination.');
console.log('RIZORA Render static asset allowlist: PASS');


const landingHtml=read('index.html');
const landingCore=read('rizora-v2.js');
const approvedCreatorOS='Your all-in-one Creator OS that helps creators grow, connect, create, and access opportunities.';
assert.ok(landingHtml.includes(approvedCreatorOS),'Static homepage must show the approved Creator OS positioning.');
assert.ok(landingCore.includes(approvedCreatorOS),'JavaScript-rendered homepage must show the approved Creator OS positioning.');
const signupAt=landingHtml.indexOf('href="/signup"');
const loginAt=landingHtml.indexOf('href="/login"');
const infoAt=landingHtml.indexOf('href="/info"');
assert.ok(signupAt>=0&&loginAt>signupAt&&infoAt>loginAt,'Static homepage CTA order must be create account, login, then Info Hub.');
assert.ok(landingHtml.includes('>Create your account</a>'),'Static homepage signup CTA must use the approved label.');
assert.ok(landingHtml.includes('>Log in to RIZORA</a>'),'Static homepage login CTA must be labelled.');
assert.ok(landingHtml.includes('>RIZORA Info Hub</a>'),'Static homepage Info Hub CTA must be labelled.');
assert.ok(!landingHtml.includes('Open JavaScript to use the full RIZORA Creator OS.'),'Obsolete black no-JavaScript placeholder must be removed.');
assert.ok(landingHtml.includes('#rzLandingSplash,#rizoraBoot{display:none!important}'),'No-JavaScript users must see the useful static homepage instead of a stuck splash.');
assert.ok(landingHtml.includes('20261228-account-menu-brand-v2'),'Homepage script URL must refresh browsers after the copy update.');
assert.ok(landingHtml.includes("rizora-v2.js?v=20261228-messages-groups-v2") && landingHtml.includes("rizora-v2.css?v=20261228-live-avatar-cleanup") && landingHtml.includes("rizora-v2-creator-experience.css?v=20261228-messages-glass-studio-v2"), "Homepage must load the refreshed NOIR, LIVE avatar and theme assets.");
assert.ok(landingCore.includes('id="landingSignup" class="rz-btn primary">Create your account</button><button id="landingLogin" class="rz-btn">Log in</button><a class="rz-public-info-link" href="/info">RIZORA Info Hub</a>'),'Rendered homepage CTA order must be create account, login, then Info Hub.');
assert.ok(!landingCore.includes('id="landingSignupHero" class="rz-btn primary"'),'Rendered homepage must not duplicate the primary create-account button in the hero.');

console.log('RIZORA approved homepage copy and CTA hierarchy: PASS');
