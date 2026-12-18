'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../rizora-theme.js'),'utf8').split('/* Scroll-in')[0];
let landing=true,saved='system';
const attributes={};const classes=new Set();
const root={getAttribute:k=>attributes[k],setAttribute:(k,v)=>attributes[k]=v,classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)},style:{}};
const body={getAttribute:k=>attributes['body:'+k],setAttribute:(k,v)=>attributes['body:'+k]=v};
const context={document:{documentElement:root,body,querySelector:s=>s==='.rz-public-shell'&&landing?{}:null,addEventListener:()=>{}},localStorage:{getItem:k=>k==='rizora_app_theme'?saved:null,setItem:(k,v)=>{if(k==='rizora_app_theme')saved=v;},removeItem:()=>{}},window:{},MutationObserver:class{observe(){}},setTimeout:()=>0,clearTimeout:()=>{}};
vm.runInNewContext(source,context);
assert.equal(attributes['data-rizora-theme'],'dark','landing must stay dark even with System preference');
assert.equal(saved,'system','landing must not overwrite the saved app preference');
landing=false;context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'light','System must restore the default light appearance');
assert.equal(attributes['data-rizora-appearance'],'system','System must remain the selected preference while using light appearance');
assert.equal(classes.has('dark'),false);
saved='white';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'light','White must use the light color scheme');assert.equal(attributes['body:data-rizora-appearance'],'white','White preference must remain explicit');
saved='black';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'dark','Black must activate the dark appearance');
saved='dark';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'dark','Legacy Dark must remain dark');
assert.equal(saved,'black','Legacy Dark must migrate to the Black preference value');

// Confirm that the theme stylesheet defines every token used by the updated surfaces.
const themeCss=fs.readFileSync(path.join(__dirname,'../rizora-theme.css'),'utf8');
for(const token of ['--rzt-bg-rgb','--rzt-fg-rgb','--rzt-muted','--rzt-border','--rzt-card']){
  assert.ok(themeCss.includes(token),'theme token '+token+' must be defined');
assert.ok(themeCss.includes('html[data-rizora-appearance="white"]'),'the explicit White preference must define its own palette');
}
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

/* A first-time app visit defaults to white; the public landing remains dark. */
const defaultAttributes={};const defaultClasses=new Set();
const defaultRoot={getAttribute:k=>defaultAttributes[k],setAttribute:(k,v)=>defaultAttributes[k]=v,classList:{toggle:(k,on)=>on?defaultClasses.add(k):defaultClasses.delete(k)},style:{}};
const defaultBody={getAttribute:k=>defaultAttributes['body:'+k],setAttribute:(k,v)=>defaultAttributes['body:'+k]=v};
const defaultStorage={};const defaultContext={document:{documentElement:defaultRoot,body:defaultBody,querySelector:()=>null,addEventListener:()=>{}},localStorage:{getItem:k=>defaultStorage[k]||null,setItem:(k,v)=>{defaultStorage[k]=v;},removeItem:k=>{delete defaultStorage[k];}},window:{},MutationObserver:class{observe(){}},setTimeout:()=>0,clearTimeout:()=>{}};
vm.runInNewContext(source,defaultContext);
assert.equal(defaultAttributes['data-rizora-theme'],'light','a first-time app visit must default to System light appearance');
assert.equal(defaultClasses.has('dark'),false,'a first-time app visit must not activate Black mode');
assert.equal(defaultStorage.rizora_app_theme,'system','a first-time app visit must store System as the default preference');
assert.equal(defaultStorage.rizora_profile_theme,'system','the profile and Settings appearance preferences must stay aligned');
const indexHtml=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
assert.ok(indexHtml.includes('rizora-presentation-stability.css'),'presentation stability styles must be loaded');
assert.ok(indexHtml.includes('rizora-focus-logo.js'),'focus logo behavior must be loaded');
assert.ok(!indexHtml.includes('rizora-3d-showcase.css'),'desktop 3D showcase stylesheet must be removed');


/* System, White and Black are the app appearance choices. */
const communityFixes=fs.readFileSync(path.join(__dirname,'../rizora-v2-community-fixes.js'),'utf8');
const settingsUi=fs.readFileSync(path.join(__dirname,'../rizora-v2-modern-ui.js'),'utf8');
const glassSelectCss=fs.readFileSync(path.join(__dirname,'../rizora-v2-landing-mobile.css'),'utf8');
const serviceWorker=fs.readFileSync(path.join(__dirname,'../service-worker.js'),'utf8');
assert.ok(communityFixes.includes('data-rz-profile-theme="system"')&&communityFixes.includes('data-rz-profile-theme="white"')&&communityFixes.includes('data-rz-profile-theme="black"'),"Profile appearance controls must offer System, White and Black.");
assert.ok(settingsUi.includes('data-rz-settings-theme="system"')&&settingsUi.includes('data-rz-settings-theme="white"')&&settingsUi.includes('data-rz-settings-theme="black"'),"Settings appearance controls must offer System, White and Black.");
assert.ok(!settingsUi.includes('data-rz-settings-theme="light"')&&!communityFixes.includes('data-rz-profile-theme="light"'),"Light must not be exposed as a duplicate theme option.");
assert.ok(glassSelectCss.includes('html[data-rizora-theme="dark"] body select')&&glassSelectCss.includes('backdrop-filter: blur(18px)')&&glassSelectCss.includes('background-color: #211d29'),"Dark theme dropdowns and their option lists must use the frosted-glass palette.");
assert.ok(indexHtml.includes('rizora-theme.js?v=20261218-system-white')&&indexHtml.includes('rizora-v2-modern-ui.js?v=20261218-white-theme')&&indexHtml.includes('rizora-v2-community-fixes.js?v=20261218-white-theme-live-rings')&&indexHtml.includes('rizora-v2-landing-mobile.css?v=20261218-glass-select'),"Theme and selector asset cache versions must be refreshed.");
assert.ok(serviceWorker.includes('v99-white-csrf-live-invites'),"Offline shell cache must be refreshed for System theme and glass selectors.");
assert.ok(indexHtml.includes('rizora-v2-studio-page.css?v=20261218-system-theme-cards')&&indexHtml.includes('rizora-v2-studio-daw.css?v=20261218-system-theme-cards'),"Music Studio stylesheet cache versions must be refreshed.");
assert.ok(indexHtml.includes('preference!=="system"&&preference!=="white"&&preference!=="black"'),"Inline boot must preserve System, White and Black preferences.");
assert.ok(indexHtml.includes('root.setAttribute("data-rizora-appearance",preference)')&&indexHtml.includes('document.body.setAttribute("data-rizora-appearance",preference)'),"Inline boot must keep the root and body appearance attributes aligned.");
assert.ok(indexHtml.includes('root.removeAttribute("data-rizora-wallpaper")')&&indexHtml.includes('wall==="soft"||wall==="texture"'),"Plain must clear texture and Soft texture must be applied during boot.");
assert.ok(communityFixes.includes('data-rz-profile-wallpaper="plain"')&&communityFixes.includes('data-rz-profile-wallpaper="soft"')&&communityFixes.includes('applyWallpaper(document,selected,true)'),"Plain and Soft texture profile wallpapers must remain functional.");
assert.ok(settingsUi.includes('data-rz-settings-wallpaper="plain"')&&settingsUi.includes('data-rz-settings-wallpaper="soft"'),"Settings must provide functional Plain and Soft texture wallpaper choices.");
const studioPageCss=fs.readFileSync(path.join(__dirname,'../rizora-v2-studio-page.css'),'utf8');
const studioDawCss=fs.readFileSync(path.join(__dirname,'../rizora-v2-studio-daw.css'),'utf8');
assert.ok(studioPageCss.includes('html[data-rizora-theme="light"] .rzs-page')&&studioPageCss.includes('--rzs-text:#1a1520'),"Music Studio feature pages must use the light System palette.");
assert.ok(studioDawCss.includes('html[data-rizora-theme="light"] .rzda-studio')&&studioDawCss.includes('--rzda-copy:#1a1520'),"The multitrack workstation must use the light System palette.");

console.log('RIZORA theme behavior: PASS');
