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
const routes=new Set(['login','signup','join','verification','terms','privacy','copyright','info','romi-noir','favour-studio']);
const refs=[...index.matchAll(/(?:src|href)=["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1])
 .concat([...core.matchAll(/(?:src|href)\s*=\s*["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1]))
 .concat([...favour.matchAll(/(?:src|href)=["']\/([^"'?#]+)(?:\?[^"']*)?["']/g)].map(m=>m[1]));
const rootAssets=[...new Set(refs.filter(x=>!x.startsWith('assets/')&&!x.startsWith('creator/')&&!routes.has(x)))];
for(const file of rootAssets){assert.ok(fs.existsSync(path.join(root,file)),'Referenced asset must exist: '+file);assert.ok(allowlist.has(file),'Render static allowlist must include: '+file);}
for(const file of ['info.html','romi-noir.html','favour-studio.html','favour-studio.css','favour-studio.js','favour-studio.webmanifest','rizora-mark.webp','rizora-theme.css','rizora-theme.js','rizora-info-refresh.css','rizora-v2-landing-mobile.css']){
 assert.ok(allowlist.has(file),'Render must serve '+file);
}
assert.ok(server.includes('pathname === "/api/favour/studio"'),'Favour studio API route is registered');
assert.ok(worker.includes('/favour-studio.js')&&worker.includes('/rizora-v2-landing-mobile.css'),'PWA caches workspace and restored mobile sheet');
assert.ok(!worker.includes('rizora-3d-showcase.js')&&!worker.includes('rizora-3d-showcase.css'),'Legacy 3D scene is not precached');

const manifest=JSON.parse(read('manifest.json'));
const communityFixes=read('rizora-v2-community-fixes.js');
assert.equal(manifest.theme_color.toLowerCase(),'#ffffff','PWA theme colour must match the white System default.');
assert.equal(manifest.background_color.toLowerCase(),'#ffffff','PWA launch surface must match the white System default.');
assert.ok(manifest.icons.some(icon=>icon.src.includes('/rizora-mark.webp')&&icon.sizes==='512x512'&&icon.type==='image/webp'),'PWA must use the current 512px RIZORA WebP brand mark.');
assert.ok(manifest.icons.every(icon=>icon.src.includes('/rizora-mark.webp')&&icon.type==='image/webp'),'PWA manifest icons must use the same current RIZORA mark.');
assert.ok(index.includes('apple-touch-icon')&&index.includes('/rizora-mark.webp?v=20261223-rizora-mark-v4'),'Apple touch icon must use the current RIZORA mark.');
assert.ok(index.includes('/rizora-mark.webp?v=20261223-rizora-mark-v4'),'Chrome tab favicon must use the current RIZORA brand mark.');
assert.ok(!index.includes('/rizora-icon-32.png')&&!index.includes('/rizora-icon-128.png')&&!index.includes('/assets/logo-neon.png'),'Browser and touch icons must not reference the retired RIZORA logo files.');
assert.ok(core.includes('/assets/rizora-default-avatar.svg')&&!core.includes('/assets/rizora-default-avatar.jpg'),'Core profile avatars must use the branded default.');
assert.ok(communityFixes.includes('/assets/rizora-default-avatar.svg')&&!communityFixes.includes('/assets/rizora-default-avatar.jpg'),'Broken remote profile images must fall back to the branded avatar.');
for(const asset of ['/assets/rizora-default-avatar.svg','/rizora-icon-32.png','/rizora-icon-128.png','/assets/logo-neon.png']){
 assert.ok(worker.includes(asset),'PWA must precache '+asset);
}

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
assert.ok(landingHtml.includes('20261229-social-stories-trial-topics-v1'),'Homepage script URL must refresh browsers after the copy update.');
assert.ok(landingCore.includes('id="landingSignup" class="rz-btn primary">Create your account</button><button id="landingLogin" class="rz-btn">Log in</button><a class="rz-public-info-link" href="/info">RIZORA Info Hub</a>'),'Rendered homepage CTA order must be create account, login, then Info Hub.');
assert.ok(!landingCore.includes('id="landingSignupHero" class="rz-btn primary"'),'Rendered homepage must not duplicate the primary create-account button in the hero.');


const deploymentIgnore=new Set(read('.vercelignore').split(/\r?\n/).map(x=>x.trim()).filter(Boolean));
for(const file of ['rizora-integrations.js','rizora-ai-media.js','rizora-audio-engine.js','rizora-ace-step.js','rizora-music-sources.js','rizora-v2-music-services.js','rizora-v2-live.js','rizora-v2-messaging.js','rizora-email.js','rizora-account-deletion.js','rizora-auth-identity.js','rizora-creator-stats.js','rizora-v2-before-avatar-badge.js','auth.js','index.tsx','script.js','v7.js','v8.js','v9.js','LIVEKIT_SETUP.md','render.yaml']){
 assert.ok(deploymentIgnore.has(file),'Vercel must not publish internal or obsolete file: '+file);
}
for(const dir of ['.github/','scripts/','audio-engine/','docs/','rizora-desktop/']){
 assert.ok(deploymentIgnore.has(dir),'Vercel must not publish internal directory: '+dir);
}
const precacheStart=worker.indexOf('c.addAll(['),precacheEnd=worker.indexOf(']);',precacheStart);
assert.ok(precacheStart>=0&&precacheEnd>precacheStart,'PWA shell cache list must exist.');
assert.ok(!worker.slice(precacheStart,precacheEnd).includes('rizora-v2-live.js'),'PWA shell must not precache the backend LiveKit route module.');
assert.ok(worker.includes('cache.delete("/rizora-v2-live.js")'),'Existing PWA caches must purge the previously precached backend module.');
const audioEngine=read('rizora-audio-engine.js');
assert.ok(audioEngine.includes('DEFAULT_MAX_UPLOAD_BYTES=50*1024*1024'),'Audio engine must default to a Supabase Free-compatible 50 MiB limit.');
assert.ok(audioEngine.includes('Math.ceil(MAX_UPLOAD_BYTES/(1024*1024))+" MB limit."'),'Audio upload error must report the configured limit rather than a stale fixed value.');
assert.ok(read('.env.example').includes('RIZORA_AUDIO_MAX_UPLOAD_BYTES=52428800'),'Audio upload size override must be documented.');
const romiProfile=read('creator/romi.noir/index.html');
assert.ok(romiProfile.includes('RoMi Noir — Artist, Developer &amp; RIZORA Creator'),'RoMi Noir creator SEO title must match the current creator identity.');
assert.ok(!romiProfile.includes('@romi.noir</div>')&&!romiProfile.includes('TikTok · @romi.noir')&&!romiProfile.includes('Instagram · @rominoir01'),'Creator social links must not print account handles.');
const rizoraProfile=read('creator/rizora/index.html');
assert.ok(rizoraProfile.includes('CREATE.</span><br><span class="gradient">CONNECT.</span><br><span class="gradient">GROW.</span>'),'Official RIZORA creator page must use the current CREATE. CONNECT. GROW. tagline.');
assert.ok(!/Create\\. Grow only\\.|GROW ONLY/i.test(rizoraProfile),'Official RIZORA creator page must not retain the retired tagline.');
assert.ok(rizoraProfile.includes('Your all-in-one Creator OS that helps creators grow, connect, create, and access opportunities.'),'Official RIZORA creator page must use the approved Creator OS positioning.');

console.log('RIZORA approved homepage copy and CTA hierarchy: PASS');
