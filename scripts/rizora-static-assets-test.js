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
for(const file of ['info.html','romi-noir.html','favour-studio.html','favour-studio.css','favour-studio.js','favour-studio.webmanifest','rizora-mark.webp','rizora-theme.css','rizora-theme.js','rizora-v2-landing-mobile.css']){
 assert.ok(allowlist.has(file),'Render must serve '+file);
}
assert.ok(server.includes('pathname === "/api/favour/studio"'),'Favour studio API route is registered');
assert.ok(worker.includes('/favour-studio.js')&&worker.includes('/rizora-v2-landing-mobile.css'),'PWA caches workspace and restored mobile sheet');
assert.ok(!worker.includes('rizora-3d-showcase.js')&&!worker.includes('rizora-3d-showcase.css'),'Legacy 3D scene is not precached');
console.log('RIZORA Render static asset allowlist: PASS');
