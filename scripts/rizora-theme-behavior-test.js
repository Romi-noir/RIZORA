'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../rizora-theme.js'),'utf8').split('/* Scroll-in')[0];
let landing=true,saved='light';
const attributes={};const classes=new Set();
const root={getAttribute:k=>attributes[k],setAttribute:(k,v)=>attributes[k]=v,classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)},style:{}};
const body={getAttribute:k=>attributes['body:'+k],setAttribute:(k,v)=>attributes['body:'+k]=v};
const context={document:{documentElement:root,body,querySelector:s=>s==='.rz-public-shell'&&landing?{}:null,addEventListener:()=>{}},localStorage:{getItem:k=>k==='rizora_app_theme'?saved:null},window:{},MutationObserver:class{observe(){}},setTimeout:()=>0,clearTimeout:()=>{}};
vm.runInNewContext(source,context);
assert.equal(attributes['data-rizora-theme'],'dark','landing must stay dark even with light preference');
assert.equal(saved,'light','landing must not overwrite the saved app preference');
landing=false;context.window.RIZORA_SYNC_THEME();
assert.equal(attributes['data-rizora-theme'],'light','auth restores the saved light preference');
assert.equal(classes.has('dark'),false);
saved='dark';context.window.RIZORA_SYNC_THEME();assert.equal(attributes['body:data-rizora-theme'],'dark');

// Confirm that the theme stylesheet defines every token used by the updated surfaces.
const themeCss=fs.readFileSync(path.join(__dirname,'../rizora-theme.css'),'utf8');
for(const token of ['--rzt-bg-rgb','--rzt-fg-rgb','--rzt-muted','--rzt-border','--rzt-card']){
  assert.ok(themeCss.includes(token),'theme token '+token+' must be defined');
}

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
// The public navigation stays pinned and does not trap the scroll-driven first-visit 3D stage.
assert.match(themeCss, /#rzPublicLanding > \.rz-public-nav\s*\{[\s\S]*?position:\s*sticky\s*!important;[\s\S]*?top:\s*0\s*!important;/);
assert.match(themeCss, /#rzPublicLanding\s*\{[^}]*overflow-x:\s*clip\s*!important;[^}]*overflow-y:\s*visible\s*!important;/);
assert.ok(themeCss.includes("#rzPublicLanding > .rz-public-nav .rz-public-brand img { filter: none !important;"), "the official RIZORA logo must not be recoloured");
assert.ok(themeCss.includes("background: linear-gradient(135deg,#6d28d9,#9333ea 55%,#a855f7) !important;"), "shared primary controls must use the violet RIZORA accent");
console.log('RIZORA theme behavior: PASS');
