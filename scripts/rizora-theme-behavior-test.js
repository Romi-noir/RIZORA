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

// Business overlays and panels must use the app theme tokens, not fixed dark-only colours.
const businessCss=fs.readFileSync(path.join(__dirname,'../rizora-v2-business.css'),'utf8');
const themeCss=fs.readFileSync(path.join(__dirname,'../rizora-theme.css'),'utf8');
for(const token of ['--rzt-bg-rgb','--rzt-fg-rgb','--rzt-muted','--rzt-border']){
  assert.ok(themeCss.includes(token),'theme token '+token+' must be defined');
}
assert.match(businessCss,/\.rz-business-overlay\{[^}]*background:rgb\(var\(--rzt-bg-rgb\)/,'business overlay follows the active app background');
assert.match(businessCss,/\.rz-business-panel\{[^}]*background:linear-gradient\(145deg,rgb\(var\(--rzt-bg-rgb\)/,'business panel follows the active app background');
assert.match(businessCss,/\.rz-business-stat\{[^}]*var\(--rzt-border\)/,'business stats use the shared border token');
assert.match(businessCss,/\.rz-business-card\{[^}]*var\(--rzt-border\)/,'business cards use the shared border token');
console.log('RIZORA theme behavior: PASS');
