'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../rizora-theme.js'),'utf8').split('/* Scroll-in')[0];
let landing=true,saved='system',migrationMarker='';const systemMedia={matches:false};
const attributes={};const classes=new Set();
const root={getAttribute:k=>attributes[k],setAttribute:(k,v)=>attributes[k]=v,classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)},style:{}};
const body={getAttribute:k=>attributes['body:'+k],setAttribute:(k,v)=>attributes['body:'+k]=v};
const context={document:{documentElement:root,body,querySelector:s=>s==='.rz-public-shell'&&landing?{}:null,addEventListener:()=>{}},localStorage:{getItem:k=>k==='rizora_app_theme'?saved:k==='rizora_theme_default_contract_v2'?migrationMarker:null,setItem:(k,v)=>{if(k==='rizora_app_theme')saved=v;if(k==='rizora_theme_default_contract_v2')migrationMarker=v;},removeItem:()=>{}},window:{matchMedia:()=>systemMedia},MutationObserver:class{observe(){}},setTimeout:()=>0,clearTimeout:()=>{}};
vm.runInNewContext(source,context);
assert.equal(attributes['data-rizora-theme'],'dark','A previous System default must migrate to the new Black default');
assert.equal(saved,'black','the first run must migrate the old System preference to Black');
saved='system';context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'light','An explicitly selected System preference must follow the light device');
systemMedia.matches=true;context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'dark','An explicitly selected System preference must follow a dark device');
saved='white';context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'light','White must override a dark device preference on the public landing');
saved='black';systemMedia.matches=false;context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'dark','Black must override a light device preference on the public landing');
landing=false;saved='system';context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'light','System must also apply to signed-in routes');
assert.equal(classes.has('dark'),false);
saved='black';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'dark','Black must activate the dark appearance');
saved='dark';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'dark','Legacy Dark must remain dark');
assert.equal(saved,'black','Legacy Dark must migrate to the Black preference value');
saved='light';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'light','Legacy light preference must remain light');
assert.equal(saved,'white','Legacy light preference must migrate to White');

// Confirm that the theme stylesheet defines every token used by the updated surfaces.
const themeCss=fs.readFileSync(path.join(__dirname,'../rizora-theme.css'),'utf8');
assert.ok(themeCss.includes('-webkit-tap-highlight-color:transparent') && themeCss.includes(':focus:not(:focus-visible)') && themeCss.includes('color-scheme:dark'), 'Dark-mode taps must not leave a white highlight, while keyboard focus and native dark selects stay usable.');

for(const token of ['--rzt-bg-rgb','--rzt-fg-rgb','--rzt-muted','--rzt-border','--rzt-card']){
  assert.ok(themeCss.includes(token),'theme token '+token+' must be defined');
}
assert.ok(themeCss.includes("RIZORA light surfaces: remove legacy charcoal gradients") && themeCss.includes(".rzda-studio") && themeCss.includes(".rz-live-media-window"), "Light mode must remove legacy charcoal panels from Music Studio, Manual Production and Live.");
assert.ok(themeCss.includes("var(--rzt-card)") && themeCss.includes("var(--rzt-card-2)"), "Studio surfaces must use the active RIZORA theme tokens.");
assert.ok(!themeCss.includes(".rz-public-feature b){background:var(--rzt-glass-strong)"),"Landing feature action labels must not receive filled glass-button styling.");
assert.ok(/#rzPublicLanding \.rz-public-feature > b\{[^}]*background:transparent !important/s.test(themeCss),"Landing feature action labels must remain transparent text actions.");

// These overlays and panels must inherit the active theme rather than force dark-only colours.
const themeSurfaceChecks=[
  ['rizora-v2-business.css','.rz-business-overlay','--rzt-bg-rgb'],
  ['rizora-v2-comments.css','.rz-comment-overlay','--rzt-bg-rgb'],
  ['rizora-v2-events.css','.rz-event-backdrop','--rzt-bg-rgb'],
  ['rizora-v2-global.css','.rz-global-backdrop','--rzt-bg-rgb'],
  ['rizora-v2-growth.css','.rz-growth-overlay','--rzt-bg-rgb'],
  ['rizora-v2-labs.css','.rz-labs-overlay','--rzt-bg-rgb'],
  ['rizora-v2-modern.css','.rz-modern-overlay','--rzt-bg-rgb'],
  ['rizora-v2-series.css','.rz-series-backdrop','--rzt-bg-rgb'],
  ['rizora-v2-next.css','.rz-next-overlay','--rzt-bg-rgb'],
  ['rizora-v2-suite.css','.rz-suite-overlay','--rzt-bg-rgb'],
  ['rizora-v2-upgrades.css','.rz-upgrade-overlay','--rzt-bg-rgb'],
  ['rizora-v2-media.css','.rz-media-file','--rzt-fg-rgb'],
  ['rizora-v2-enterprise.css','.rz-enterprise-tools .rz-btn','--rzt-fg-rgb']
];
for(const [file,selector,token] of themeSurfaceChecks){
  const css=fs.readFileSync(path.join(__dirname,'../'+file),'utf8');
  const start=css.indexOf(selector+'{');
  assert.notEqual(start,-1,file+' must define '+selector);
  const end=css.indexOf('}',start);
  assert.ok(end>start,file+' must have a complete '+selector+' rule');
  assert.ok(css.slice(start,end).includes('var('+token+')'),file+' '+selector+' must use '+token);
}
// Legacy accent aliases must follow the violet theme instead of monochrome fallbacks.
for(const token of ['--rz-theme-accent: var(--rzt-accent)','--rz-action-bg: #6d28d9','--purple: var(--rzt-accent)','--rz-studio-purple: var(--rzt-accent)','--rz-green: var(--rzt-accent)']){
  assert.ok(themeCss.includes(token),'shared theme alias '+token+' must be restored');
}

/* A first-time app visit defaults to Black; System remains an explicit choice. */
const defaultAttributes={};const defaultClasses=new Set();
const defaultRoot={getAttribute:k=>defaultAttributes[k],setAttribute:(k,v)=>defaultAttributes[k]=v,classList:{toggle:(k,on)=>on?defaultClasses.add(k):defaultClasses.delete(k)},style:{}};
const defaultBody={getAttribute:k=>defaultAttributes['body:'+k],setAttribute:(k,v)=>defaultAttributes['body:'+k]=v};
const defaultStorage={};const defaultMedia={matches:false};const defaultContext={document:{documentElement:defaultRoot,body:defaultBody,querySelector:()=>null,addEventListener:()=>{}},localStorage:{getItem:k=>defaultStorage[k]||null,setItem:(k,v)=>{defaultStorage[k]=v;},removeItem:k=>{delete defaultStorage[k];}},window:{matchMedia:()=>defaultMedia},MutationObserver:class{observe(){}},setTimeout:()=>0,clearTimeout:()=>{}};
vm.runInNewContext(source,defaultContext);
assert.equal(defaultAttributes['data-rizora-theme'],'dark','a first-time app visit must default to Black dark appearance');
assert.equal(defaultClasses.has('dark'),true,'a first-time app visit must activate Black mode');
assert.equal(defaultStorage.rizora_app_theme,'black','a first-time app visit must store Black as the default preference');
assert.equal(defaultStorage.rizora_profile_theme,'black','the profile and Settings appearance preferences must stay aligned');
assert.equal(defaultStorage.rizora_theme_default_contract_v2,'1','the default migration must run only once');
defaultMedia.matches=true;defaultContext.window.RIZORA_SYNC_THEME();assert.equal(defaultAttributes['data-rizora-theme'],'dark','Black must remain dark on a dark device');
defaultMedia.matches=false;defaultContext.window.RIZORA_SYNC_THEME();assert.equal(defaultAttributes['data-rizora-theme'],'dark','Black must remain dark on a light device');
defaultStorage.rizora_app_theme='system';defaultContext.window.RIZORA_SYNC_THEME();assert.equal(defaultAttributes['data-rizora-theme'],'light','An explicitly selected System preference follows a light device');
defaultMedia.matches=true;defaultContext.window.RIZORA_SYNC_THEME();assert.equal(defaultAttributes['data-rizora-theme'],'dark','An explicitly selected System preference follows a dark device');
const indexHtml=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
assert.ok(indexHtml.includes('rizora-presentation-stability.css'),'presentation stability styles must be loaded');
assert.ok(indexHtml.includes('rizora-focus-logo.js'),'focus logo behavior must be loaded');
assert.ok(!indexHtml.includes('rizora-3d-showcase.css'),'desktop 3D showcase stylesheet must be removed');


/* System follows the device; White and Black are explicit choices. */
const communityFixes=fs.readFileSync(path.join(__dirname,'../rizora-v2-community-fixes.js'),'utf8');
const settingsUi=fs.readFileSync(path.join(__dirname,'../rizora-v2-modern-ui.js'),'utf8');
const glassSelectCss=fs.readFileSync(path.join(__dirname,'../rizora-v2-landing-mobile.css'),'utf8');
const serviceWorker=fs.readFileSync(path.join(__dirname,'../service-worker.js'),'utf8');
assert.ok(communityFixes.includes('data-rz-profile-theme="system"')&&communityFixes.includes('data-rz-profile-theme="white"')&&communityFixes.includes('data-rz-profile-theme="black"'),"Profile appearance controls must offer System, White and Black.");
assert.ok(settingsUi.includes('data-rz-settings-theme="system"')&&settingsUi.includes('data-rz-settings-theme="white"')&&settingsUi.includes('data-rz-settings-theme="black"'),"Settings appearance controls must offer System, White and Black.");
assert.ok(!settingsUi.includes('data-rz-settings-theme="light"')&&!communityFixes.includes('data-rz-profile-theme="light"'),"Appearance controls use the White label rather than a legacy light label.");
assert.ok(glassSelectCss.includes('html[data-rizora-theme="dark"] body select')&&glassSelectCss.includes('backdrop-filter: blur(18px)')&&glassSelectCss.includes('background-color: #211d29'),"Dark theme dropdowns and their option lists must use the frosted-glass palette.");
assert.ok(indexHtml.includes('rizora-theme.js?v=20261228-black-default-v1')&&indexHtml.includes('rizora-v2-modern-ui.js?v=20261228-graphite-violet-settings')&&indexHtml.includes('rizora-v2-community-fixes.js?v=20261228-dark-default-theme')&&indexHtml.includes('rizora-v2-landing-mobile.css?v=20261218-system-white-glass-select'),"Theme and selector asset cache versions must be refreshed.");
assert.match(serviceWorker,/const RIZORA_CACHE="rizora-v2-shell-v123-graphite-violet-chat";/,"Offline shell cache must be refreshed for the public experience.");
assert.ok(serviceWorker.includes("/rizora-info-refresh.css?v=20261228-info-refresh")&&serviceWorker.includes("/rizora-v2.js?v=20261228-graphite-violet-chat"),"Offline cache must include refreshed public assets.");

const favHtml=fs.readFileSync(path.join(__dirname,'../favour-studio.html'),'utf8');
const favCss=fs.readFileSync(path.join(__dirname,'../favour-studio.css'),'utf8');
assert.ok(favHtml.includes('rizora-theme.js?v=20261228-black-default-v1')&&favHtml.includes('rizora-theme.css?v=20261228-graphite-violet-global'),"Favour's standalone workspace must load the shared appearance preference and theme tokens.");
assert.ok(favCss.includes('html[data-rizora-theme="light"]')&&favCss.includes("var(--rzt-bg")&&favCss.includes("var(--rzt-card"),"Your Studio must replace legacy dark panels in White mode.");

const styleOrder=[...indexHtml.matchAll(/<link rel="stylesheet" href="([^"]+\.css(?:\?[^"]*)?)">/g)].map(match=>match[1]);
assert.equal(styleOrder[styleOrder.length-1],"/rizora-theme.css?v=20261228-graphite-violet-global","The shared theme must load after every root stylesheet.");
const infoHtml=fs.readFileSync(path.join(__dirname,"../info.html"),"utf8");
const infoRefresh=fs.readFileSync(path.join(__dirname,"../rizora-info-refresh.css"),"utf8");
assert.ok(infoHtml.includes('id="rzInfoHub"')&&infoHtml.includes('data-info-tab="tech"')&&infoHtml.includes("Creator Experience"),"Info Hub navigation must use the public creator experience label.");
assert.ok(infoHtml.includes("https://www.instagram.com/rizora.hq")&&infoHtml.includes("https://www.tiktok.com/@official_rizora.hq"),"Official Info Hub links must point to the confirmed RIZORA accounts.");
assert.ok(!/Technical Infrastructure|PostgreSQL|Web Audio API|32-bit floating point|Tech Stack|Discover Video Feed &amp; Outro/i.test(infoHtml),"Info Hub must not publish internal architecture or malformed feature copy.");
assert.ok(infoRefresh.includes("@media(max-width:900px)")&&infoRefresh.includes("prefers-reduced-motion")&&infoRefresh.includes("--rz-info-muted:#4d5968"),"Info Hub refresh must include responsive, reduced-motion and readable neutral styles.");
const app=fs.readFileSync(path.join(__dirname,"../rizora-v2.js"),"utf8");
const landingStart=app.indexOf("function landing(){");
const landingEnd=app.indexOf("function auth(){",landingStart);
const landingMarkup=app.slice(landingStart,landingEnd);
assert.ok(landingMarkup.includes('id="landingAdvertise" class="rz-btn" href="mailto:official@rizora.com.ng?subject=Work%20with%20RIZORA"'),"Work with RIZORA must be a working email link.");
assert.ok(!landingMarkup.includes("RIZORA · @rizora")&&!landingMarkup.includes("RoMi · @romi.noir"),"Public trust cards must not expose account usernames.");
assert.ok(landingMarkup.includes("RIZORA</strong><span>Official verified platform account")&&landingMarkup.includes("RoMi Noir</strong>"),"Public trust cards must use clear brand and creator names.");

const chatApp=fs.readFileSync(path.join(__dirname,'../rizora-v2.js'),'utf8');
assert.ok(chatApp.includes('src="/rizora-mark.webp" alt="RIZORA logo"')&&chatApp.includes('data-chat-nav="camera"'),"Chat must use the official RIZORA logo and provide its camera route.");
assert.ok(chatApp.includes('function wireChatCamera()')&&chatApp.includes('rzChatCaptureStory')&&chatApp.includes('rzChatCapturePost'),"The camera handoff must use the existing Story and Post publishing flows.");
assert.ok(chatApp.includes('Prepare for NOIR')&&chatApp.includes('state.aiPrefill')&&chatApp.includes('Review it before sending'),"NOIR handoff must be opt-in and reviewable before sending.");
assert.ok(chatApp.includes('discoverySpacesMarkup')&&chatApp.includes('data-discover-route="communities"'),"Discover must retain its current content and add creator/community destinations.");

console.log('RIZORA theme behavior: PASS');
