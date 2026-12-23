(function(){
"use strict";
var root=document.getElementById("favourStudioRoot");
var state={user:null,workspace:{tasks:[],briefs:[],components:[],reviews:[],notes:[],releases:[],assets:[],profileDesigns:[],featureRequests:[],implementations:[],tokens:{accent:"#8b5cf6",radius:18,spacing:16,font:"Inter"}},view:"overview",device:"desktop",busy:false};
var API="/api/favour/studio",statuses=["backlog","design","implementation","review","done"];
var statusLabels={backlog:"Backlog",design:"Design",implementation:"Implementation",review:"Review",done:"Done"};
function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
function fmtDate(v){try{return new Date(v).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});}catch(_){return "";}}
function toast(message){var el=document.getElementById("fsToast");if(!el)return;el.textContent=message;el.classList.add("is-visible");clearTimeout(toast.timer);toast.timer=setTimeout(function(){el.classList.remove("is-visible");},2600);}
function csrf(){return fetch("/api/auth/csrf",{credentials:"include",headers:{"Accept":"application/json"}}).then(function(r){return r.json().then(function(d){if(!r.ok||!d.csrfToken)throw new Error("Secure session could not be prepared. Reload and try again.");return d.csrfToken;});});}
function request(url,options){
 options=options||{};
 var headers=Object.assign({"Accept":"application/json","Content-Type":"application/json"},options.headers||{}),method=String(options.method||"GET").toUpperCase();
 var ready=method==="GET"?Promise.resolve(""):csrf();
 return ready.catch(function(){throw new Error("Your Studio could not prepare a secure connection. Reload and try again.");}).then(function(token){
  if(token)headers["X-CSRF-Token"]=token;
  return fetch(url,{method:method,headers:headers,credentials:"include",body:options.body||undefined}).catch(function(){
   throw new Error("Your Studio could not connect to RIZORA. Check your connection and try again.");
  });
 }).then(function(r){return r.json().catch(function(){return {};}).then(function(d){if(!r.ok){var e=new Error(d.message||d.error||"The request failed.");e.status=r.status;throw e;}return d;});});
}

function uploadProviderFile(url,method,body,headers,status){
 return new Promise(function(resolve,reject){
  var xhr=new XMLHttpRequest();xhr.open(method,url,true);xhr.timeout=120000;
  Object.keys(headers||{}).forEach(function(key){xhr.setRequestHeader(key,headers[key]);});
  xhr.upload.onprogress=function(event){if(event.lengthComputable&&status)status.textContent="Uploading "+Math.min(99,Math.round(event.loaded/event.total*100))+"%…";};
  xhr.onerror=function(){reject(new Error("The media provider could not be reached. Check your connection and try again."));};
  xhr.ontimeout=function(){reject(new Error("Upload took too long. Try again on a stronger connection."));};
  xhr.onload=function(){var result={};try{result=xhr.responseText?JSON.parse(xhr.responseText):{};}catch(_){}
   if(xhr.status<200||xhr.status>=300){reject(new Error(result.message||result.error||"The file could not be saved."));return;}
   resolve(result);
  };
  xhr.send(body);
 });
}
async function uploadDeviceFile(file,status){
 if(!file)throw new Error("Choose an image or video from this device.");
 var allowed=["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","application/pdf"];
 if(allowed.indexOf(String(file.type||"").toLowerCase())<0)throw new Error("Use JPG, PNG, WebP, GIF, MP4, WebM or PDF.");
 if(!file.size||file.size>25*1024*1024)throw new Error("Files must be between 1 byte and 25 MB.");
 if(status)status.textContent="Preparing a secure upload…";
 var session=await request("/api/v2/media/uploads/sign",{method:"POST",body:JSON.stringify({filename:file.name,mimeType:file.type,size:file.size,purpose:"public"})});
 var providerResponse;
 if(session.provider==="cloudinary"){
  var form=new FormData();form.append("file",file);form.append("api_key",session.upload.apiKey);form.append("timestamp",String(session.upload.timestamp));form.append("public_id",session.upload.publicId);form.append("overwrite","false");form.append("signature",session.upload.signature);
  providerResponse=await uploadProviderFile(session.upload.uploadUrl,"POST",form,{},status);
 }else if(session.provider==="supabase"){
  await uploadProviderFile(session.upload.uploadUrl,"PUT",file,{"Content-Type":file.type},status);
  providerResponse={bytes:file.size,mimeType:file.type};
 }else throw new Error("RIZORA could not choose a secure media provider.");
 if(status)status.textContent="Confirming the upload…";
 var done=await request("/api/v2/media/uploads/complete",{method:"POST",body:JSON.stringify({uploadId:session.uploadId,providerResponse:providerResponse,bytes:file.size,mimeType:file.type})});
 if(status)status.textContent="Upload complete.";
 return done.media;
}
function assetMediaHref(url){var value=String(url||"");return /^https?:\/\//i.test(value)?value:location.origin+(value.charAt(0)==="/"?value:"/"+value);}

function getWorkspace(){return request(API).then(function(d){state.workspace=d.workspace||state.workspace;});}
function navItem(key,label,icon){return '<button type="button" data-view="'+key+'" class="'+(state.view===key?"is-active":"")+'"><span class="fs-nav-icon">'+icon+'</span>'+label+'</button>';}
function stat(label,value,icon,sub){return '<article class="fs-card"><div class="fs-between"><span class="fs-kicker">'+esc(label)+'</span><span class="fs-stat-icon">'+icon+'</span></div><div class="fs-stat">'+esc(value)+'</div><div class="fs-stat-label">'+esc(sub)+'</div></article>';}
function empty(s){return '<div class="fs-empty">'+esc(s)+'</div>';}
function chip(s,k){return '<span class="fs-chip '+(k||"")+'">'+esc(s)+'</span>';}
function record(title,body,meta){return '<article class="fs-record"><h4>'+esc(title)+'</h4><p>'+esc(body)+'</p><div class="fs-record-foot"><span>'+esc(meta||"")+'</span></div></article>';}
function taskChip(t){var p=String(t.priority||"normal");return chip(p,p==="urgent"||p==="high"?"amber":"");}
function taskLine(t){return '<div class="fs-task"><div class="fs-task-copy"><strong class="fs-task-title">'+esc(t.title)+'</strong><div class="fs-task-meta">'+chip(t.area||"Product UI")+" "+taskChip(t)+" "+chip(t.device||"both")+'</div></div><button class="fs-task-action" type="button" data-task-next="'+esc(t.id)+'">Move →</button></div>';}
function taskCard(t){var n=statuses[Math.min(statuses.indexOf(t.status)+1,statuses.length-1)];return '<article class="fs-board-card"><strong>'+esc(t.title)+'</strong><p>'+esc(t.description||t.area||"No extra notes.")+'</p><div class="fs-board-card-footer">'+taskChip(t)+'<button type="button" class="fs-small-button" data-task-next="'+esc(t.id)+'">'+(n===t.status?"Done":"Move →")+'</button></div></article>';}
function head(title,copy){return '<div class="fs-page-head"><div><h1 class="fs-page-title">'+title+'</h1><p class="fs-page-copy">'+copy+'</p></div></div>';}
function taskForm(){return '<form class="fs-card fs-form" data-form="task"><div class="fs-field full"><span>Work item title</span><input name="title" required maxlength="140" placeholder="e.g. Rebuild creator profile layout"></div><label class="fs-field"><span>Area</span><select name="area"><option>Product UI</option><option>Design system</option><option>Responsive QA</option><option>Implementation</option><option>Accessibility</option><option>Assets</option></select></label><label class="fs-field"><span>Priority</span><select name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label class="fs-field"><span>Target device</span><select name="device"><option value="both">Desktop + mobile</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label><label class="fs-field full"><span>Acceptance notes</span><textarea name="description" placeholder="Expected behavior, edge cases and completion criteria."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Add to workboard</button></div></form>';}
function overview(){
 var w=state.workspace,t=w.tasks||[],open=t.filter(function(x){return x.status!=="done";}),done=t.length-open.length,ready=(w.releases||[]).filter(function(x){return x.checklist&&x.checklist.releaseReady;}).length,tokens=w.tokens||{};
 return head("Design operations","A full desktop-grade workspace for product design, interface systems, implementation planning and release quality.")+
 '<div class="fs-grid stats">'+stat("Open work",open.length,"◈","Tasks not completed")+stat("Completed",done,"✓","Closed work items")+stat("Design briefs",(w.briefs||[]).length,"▤","Saved product requirements")+stat("QA reviews",(w.reviews||[]).length,"⌁",ready+" releases marked ready")+'</div>'+
 '<div class="fs-grid two"><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Current work</h2>'+chip(open.length+" active","purple")+'</div><div class="fs-task-list">'+(t.slice(0,5).map(taskLine).join("")||empty("Your workboard is clear. Create your first task."))+'</div><div class="fs-divider"></div><button class="fs-button" data-view="workboard">Open full workboard →</button></section>'+
 '<section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Design system controls</h2>'+chip("Saved tokens","green")+'</div><div class="fs-token-preview" style="--fs-live-accent:'+esc(tokens.accent||"#8b5cf6")+'"><div class="fs-between"><div><span class="fs-kicker">Live theme token</span><h3 style="margin:7px 0 4px;font-size:18px">RIZORA interface kit</h3><span class="fs-note">Shared surfaces, spacing and component rules.</span></div><span class="fs-token-dot"></span></div></div><div class="fs-inline-list" style="margin-top:13px">'+chip(tokens.accent||"#8b5cf6")+chip("Radius "+(tokens.radius||18)+"px")+chip("Spacing "+(tokens.spacing||16)+"px")+'</div><div class="fs-divider"></div><button class="fs-button" data-view="tokens">Edit design tokens →</button></section></div>'+
 '<div class="fs-grid two" style="margin-top:14px"><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Professional toolset</h2>'+chip("Studio suite","purple")+'</div><div class="fs-grid two">'+[['Wireframe Lab','Screen concepts and reusable patterns.'],['Component Library','Document components and usage rules.'],['Responsive QA','Record desktop, tablet and phone checks.'],['Implementation','Track work through build and review.']].map(function(x){return '<div class="fs-record"><h4>'+x[0]+'</h4><p>'+x[1]+'</p></div>';}).join("")+'</div></section><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Workflow standards</h2>'+chip("Quality first","green")+'</div><div class="fs-stack"><div class="fs-row">'+chip("01","purple")+'<span class="fs-note">Start with a clear brief and acceptance criteria.</span></div><div class="fs-row">'+chip("02","purple")+'<span class="fs-note">Check phone and desktop behavior before approval.</span></div><div class="fs-row">'+chip("03","purple")+'<span class="fs-note">Keep implementation, assets and release notes traceable.</span></div><div class="fs-workspace-hint">This is the full desktop workspace canvas. On a phone, swipe sideways to use the complete PC layout; rotate to landscape for more room.</div></div></section></div>';
}
function workboard(){
 var w=state.workspace,cols=statuses.map(function(s){var rows=(w.tasks||[]).filter(function(t){return t.status===s;});return '<section class="fs-column"><div class="fs-column-head"><span>'+statusLabels[s]+'</span><span class="fs-column-count">'+rows.length+'</span></div>'+(rows.map(taskCard).join("")||'<div class="fs-empty">No items</div>')+'</section>';}).join("");
 return head("Workboard","Move work from backlog through design, implementation, review and done.")+'<div class="fs-grid two" style="align-items:start"><section>'+taskForm()+'</section><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Workflow stages</h2>'+chip((w.tasks||[]).length+" items","purple")+'</div><div class="fs-board">'+cols+'</div></section></div>';
}
function briefs(){
 var rows=(state.workspace.briefs||[]).map(function(b){return record(b.title,[b.objective,b.audience,b.requirements,b.acceptance].filter(Boolean).join("\n\n"),(b.surface||"Product brief")+" · "+fmtDate(b.createdAt));}).join("")||empty("No saved briefs. Capture goals, users, requirements and acceptance criteria.");
 return head("Product briefs","Capture product context before a screen or component is designed.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="brief"><label class="fs-field full"><span>Brief title</span><input name="title" required maxlength="140" placeholder="Feature or screen name"></label><label class="fs-field"><span>Product surface</span><input name="surface" maxlength="80" placeholder="Profile / Studio / Chat"></label><label class="fs-field"><span>Primary audience</span><input name="audience" maxlength="500" placeholder="Who is this for?"></label><label class="fs-field full"><span>Objective</span><textarea name="objective" placeholder="What should this experience help people accomplish?"></textarea></label><label class="fs-field full"><span>Requirements</span><textarea name="requirements" placeholder="Layout, interaction, states, data and constraints."></textarea></label><label class="fs-field full"><span>Acceptance criteria</span><textarea name="acceptance" placeholder="What must be true before sign-off?"></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save brief</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Saved briefs</h2>'+chip((state.workspace.briefs||[]).length+" saved")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function wireframe(){
 var accent=(state.workspace.tokens||{}).accent||"#8b5cf6";
 return head("Wireframe Lab","Create a live low-fidelity screen concept, compare desktop and phone proportions and save it to the component library.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-stack" data-form="wireframe"><div class="fs-card-head"><h2 class="fs-card-title">Screen definition</h2>'+chip("Live preview","purple")+'</div><label class="fs-field"><span>Screen title</span><input name="title" id="wfTitle" maxlength="120" value="Create your next move"></label><label class="fs-field"><span>Supporting copy</span><textarea name="copy" id="wfCopy">A clear, focused experience that helps creators take the next step.</textarea></label><label class="fs-field"><span>Primary action</span><input name="action" id="wfAction" maxlength="40" value="Continue"></label><label class="fs-field"><span>Accent colour</span><input name="accent" id="wfAccent" type="color" value="'+esc(accent)+'"></label><div class="fs-row"><button type="button" class="fs-button '+(state.device==="desktop"?"primary":"")+'" data-device="desktop">Desktop preview</button><button type="button" class="fs-button '+(state.device==="mobile"?"primary":"")+'" data-device="mobile">Phone preview</button></div><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save concept to library</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Canvas preview</h2>'+chip("Prototype","green")+'</div><div class="fs-wireframe-wrap"><div id="wfPreview" class="fs-wireframe-preview '+(state.device==="mobile"?"mobile":"")+'"><div class="wf-top"><span class="wf-brand">RIZORA</span><span class="wf-pill" id="wfActionPreview">Continue</span></div><div class="wf-hero"><span class="fs-kicker" style="color:#8b5cf6">CREATOR WORKSPACE</span><h3 id="wfTitlePreview">Create your next move</h3><p id="wfCopyPreview">A clear, focused experience that helps creators take the next step.</p></div><div class="wf-cards"><div class="wf-card"><span></span><b>Make</b></div><div class="wf-card"><span></span><b>Grow</b></div><div class="wf-card"><span></span><b>Connect</b></div><div class="wf-card"><span></span><b>Manage</b></div></div></div></div><p class="fs-note" style="margin-top:11px">Structural prototype preview. Save the concept, then create its implementation task and pass it through QA.</p></section></div>';
}
function library(){
 var rows=(state.workspace.components||[]).map(function(c){return '<article class="fs-record"><div class="fs-between"><h4>'+esc(c.name)+'</h4>'+chip(c.category||"Component","purple")+'</div><p>'+esc(c.description||"")+'</p>'+(c.tokenNotes?'<div class="fs-record-foot"><span>'+esc(c.tokenNotes)+'</span></div>':'')+'</article>';}).join("")||empty("Add documented buttons, inputs, cards, navigation, layouts, form states and usage rules.");
 return head("UI component library","A reusable reference for component behavior, responsive states, variants and design tokens.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="component"><label class="fs-field full"><span>Component name</span><input name="name" required maxlength="120" placeholder="Glass select / Creator card / Profile header"></label><label class="fs-field"><span>Category</span><select name="category"><option>Navigation</option><option>Form control</option><option>Surface</option><option>Creator UI</option><option>Studio UI</option><option>Wireframe</option><option>Feedback</option><option>Layout</option></select></label><label class="fs-field"><span>Token / variant notes</span><input name="tokenNotes" maxlength="900" placeholder="Spacing, radius, states, theme"></label><label class="fs-field full"><span>Usage and behavior</span><textarea name="description" placeholder="Purpose, anatomy, interactions, validation and responsive behavior."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Add component</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Saved UI patterns</h2>'+chip((state.workspace.components||[]).length+" patterns")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function qa(){
 var rows=(state.workspace.reviews||[]).map(function(r){return '<article class="fs-record"><div class="fs-between"><h4>'+esc(r.screen)+'</h4>'+chip(r.result,r.result==="pass"?"green":r.result==="blocked"?"red":"amber")+'</div><p>'+esc(r.findings||"No findings entered.")+'</p><div class="fs-record-foot"><span>'+esc(r.device||"mobile")+" · "+fmtDate(r.createdAt)+'</span></div></article>';}).join("")||empty("No QA reviews yet. Record device, screen, outcome and the issues found.");
 return head("Responsive QA","Capture review evidence across desktop, tablet and mobile.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="qa"><label class="fs-field full"><span>Screen or flow</span><input name="screen" required maxlength="120" placeholder="e.g. Music Studio search"></label><label class="fs-field"><span>Device target</span><select name="device"><option value="mobile">Mobile</option><option value="desktop">Desktop / PC</option><option value="tablet">Tablet</option></select></label><label class="fs-field"><span>Review result</span><select name="result"><option value="needs-work">Needs work</option><option value="pass">Pass</option><option value="blocked">Blocked</option></select></label><label class="fs-field full"><span>Findings / evidence</span><textarea name="findings" placeholder="Text wrapping, layout, focus, contrast, interaction, loading, errors and expected fix."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save QA review</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Review history</h2>'+chip((state.workspace.reviews||[]).length+" reviews")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function implementation(){
 var rows=(state.workspace.implementations||[]).map(function(item){
  var status=item.status||"draft";
  return '<article class="fs-record"><div class="fs-between"><h4>'+esc(item.title)+'</h4>'+chip(status,status==="released"?"green":status==="blocked"?"amber":"purple")+'</div>'+
   (item.targetPath?'<p class="fs-note"><code>'+esc(item.targetPath)+'</code></p>':'')+
   '<p>'+esc(item.summary||"")+'</p>'+
   (item.patch?'<details><summary>Saved code / patch</summary><pre class="fs-code-preview">'+esc(item.patch)+'</pre></details>':'')+
   (item.tests?'<p class="fs-note">Test plan: '+esc(item.tests)+'</p>':'')+
   (item.pullRequestUrl?'<p><a href="'+esc(item.pullRequestUrl)+'" target="_blank" rel="noopener noreferrer">Open GitHub pull request ↗</a></p>':'')+
   '<form class="fs-inline-form" data-implementation-update data-id="'+esc(item.id)+'"><label class="fs-field"><span>Stage</span><select name="status">'+["draft","ready","in_review","blocked","released"].map(function(s){return '<option value="'+s+'" '+(status===s?"selected":"")+'>'+s.replace(/_/g," ")+'</option>';}).join("")+'</select></label><label class="fs-field"><span>GitHub PR URL</span><input name="pullRequestUrl" type="url" placeholder="https://github.com/…/pull/123" value="'+esc(item.pullRequestUrl||"")+'"></label><button class="fs-small-button" type="submit">Save workflow</button></form></article>';
 }).join("")||empty("No implementation packets have been created. Save a code plan, tests and repository path to begin.");
 return head("Implementation studio","Create implementation packets with code, file targets and test plans. Records are saved here; source changes only go live after an authorised repository change is merged and deployed.")+
 '<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="implementation"><label class="fs-field full"><span>Implementation title</span><input name="title" maxlength="140" required placeholder="Rebuild creator profile editor"></label><label class="fs-field full"><span>Repository-relative file path</span><input name="targetPath" maxlength="180" placeholder="rizora-v2.js"></label><label class="fs-field full"><span>What should change?</span><textarea name="summary" maxlength="1800" required placeholder="Describe expected behavior, affected screens, edge cases and backwards compatibility."></textarea></label><label class="fs-field full"><span>Patch / code proposal</span><textarea name="patch" maxlength="12000" rows="9" placeholder="Paste a patch, implementation sketch or component source."></textarea></label><label class="fs-field full"><span>Validation and tests</span><textarea name="tests" maxlength="2200" placeholder="Commands, test cases, mobile/desktop checks and acceptance criteria."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save implementation packet</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Implementation records</h2>'+chip((state.workspace.implementations||[]).length+" packets")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function releases(){
 var checks=[["designApproved","Design approved"],["mobileQA","Mobile QA"],["desktopQA","Desktop QA"],["accessibility","Accessibility review"],["implementation","Implementation complete"],["releaseReady","Release approved"]];
 var rows=(state.workspace.releases||[]).map(function(r){var c=r.checklist||{},done=checks.filter(function(x){return c[x[0]]===true;}).length;return '<article class="fs-record"><div class="fs-between"><div><h4>'+esc(r.title)+'</h4><div class="fs-card-sub">'+esc(r.version||"Unversioned")+" · "+fmtDate(r.createdAt)+'</div></div>'+chip(done+"/"+checks.length+" checks",done===checks.length?"green":"purple")+'</div><p style="margin-top:8px">'+esc(r.summary||"No release summary.")+'</p><div class="fs-progress" style="margin:12px 0"><span style="width:'+Math.round(done/checks.length*100)+'%"></span></div>'+checks.map(function(x){return '<label class="fs-check-row"><input type="checkbox" data-release-check="'+esc(r.id)+'" data-check-key="'+x[0]+'" '+(c[x[0]]===true?"checked":"")+'>'+x[1]+'</label>';}).join("")+'</article>';}).join("")||empty("No release records yet. Create one when a feature moves toward production.");
 return head("Release management","Create release records, track readiness and keep sign-off evidence together.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="release"><label class="fs-field full"><span>Release title</span><input name="title" required maxlength="140" placeholder="Creator profile refresh"></label><label class="fs-field"><span>Version / milestone</span><input name="version" maxlength="48" placeholder="v1.2.0 / Sprint 04"></label><label class="fs-field full"><span>Summary</span><textarea name="summary" placeholder="Scope, shipped work, known limitations and owner."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Create release</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Release checklist</h2>'+chip((state.workspace.releases||[]).length+" releases")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function assets(){
 var rows=(state.workspace.assets||[]).map(function(a){
  var href=assetMediaHref(a.url),preview="";
  if(/^image\//i.test(a.mimeType||""))preview='<img src="'+esc(href)+'" alt="'+esc(a.name)+'" loading="lazy" style="display:block;max-width:100%;max-height:190px;object-fit:contain;border-radius:10px;margin:10px 0">';
  else if(/^video\//i.test(a.mimeType||""))preview='<video src="'+esc(href)+'" controls playsinline preload="metadata" style="display:block;width:100%;max-height:220px;border-radius:10px;margin:10px 0"></video>';
  return '<article class="fs-record"><div class="fs-between"><h4>'+esc(a.name)+'</h4>'+chip(a.type||"Asset")+'</div>'+preview+'<p><a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" style="color:#c4b5fd">Open imported asset ↗</a></p><div class="fs-record-foot"><span>'+esc(a.notes||"")+'</span><span>'+fmtDate(a.createdAt)+'</span></div></article>';
 }).join("")||empty("Import approved images or videos from this device, or add an external reference or font link.");
 return head("Asset register","Import images and videos directly from your tablet or device. Files are saved to Favour's RIZORA media library.")+
 '<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="asset"><label class="fs-field full"><span>Asset name</span><input name="name" maxlength="120" required placeholder="RIZORA mark / Creator banner"></label><label class="fs-field"><span>Asset type</span><select name="type" id="fsAssetType"><option>Image</option><option>Video</option><option>Logo</option><option>Icon</option><option>Reference</option><option>Font</option><option>Other</option></select></label><label class="fs-field full"><span>Import from this device</span><input name="assetFile" id="fsAssetFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"><small id="fsAssetUploadStatus" role="status" aria-live="polite">Choose an image or video from your tablet. No link is needed.</small></label><label class="fs-field full"><span>External reference URL (optional)</span><input name="url" type="url" maxlength="1000" placeholder="For external references or font pages only"></label><label class="fs-field full"><span>Notes / usage rights</span><textarea name="notes" placeholder="Owner, dimensions, version, usage restrictions or source."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Import asset</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Registered assets</h2>'+chip((state.workspace.assets||[]).length+" assets")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function notes(){
 var rows=(state.workspace.notes||[]).map(function(n){return record(n.title,n.content,fmtDate(n.createdAt));}).join("")||empty("No notes have been saved.");
 return head("Project notes","Keep decisions, implementation questions, handovers and meeting outcomes in one place.")+'<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="note"><label class="fs-field full"><span>Note title</span><input name="title" required maxlength="140" placeholder="Design decision: navigation hierarchy"></label><label class="fs-field full"><span>Note content</span><textarea name="content" required maxlength="4000" placeholder="Decision, context, options considered, owner and next step."></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save note</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Saved notes</h2>'+chip((state.workspace.notes||[]).length+" notes")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
function tokens(){
 var t=state.workspace.tokens||{};
 return head("Design system tokens","Tune the shared accent, corner radius, spacing and type reference used by your design work.")+'<div class="fs-grid two"><form class="fs-card fs-form" data-form="tokens"><label class="fs-field"><span>Accent colour</span><input name="accent" type="color" value="'+esc(t.accent||"#8b5cf6")+'"></label><label class="fs-field"><span>Corner radius</span><input name="radius" type="number" min="4" max="40" value="'+Number(t.radius||18)+'"></label><label class="fs-field"><span>Spacing base</span><input name="spacing" type="number" min="4" max="32" value="'+Number(t.spacing||16)+'"></label><label class="fs-field"><span>Font reference</span><input name="font" maxlength="32" value="'+esc(t.font||"Inter")+'"></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Save design tokens</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Token preview</h2>'+chip("Shared reference","purple")+'</div><div class="fs-token-preview" style="--fs-live-accent:'+esc(t.accent||"#8b5cf6")+'"><div class="fs-row"><span class="fs-token-dot"></span><div><strong style="font-size:12px">Primary action</strong><div class="fs-note">Accent · '+esc(t.accent||"#8b5cf6")+'</div></div></div><div class="fs-divider"></div><div class="fs-inline-list">'+chip("Radius "+(t.radius||18)+"px")+chip("Spacing "+(t.spacing||16)+"px")+chip(t.font||"Inter")+'</div></div><p class="fs-note" style="margin-top:13px">Confirm the actual production CSS token values before handing implementation work back to the engineering owner.</p></section></div>';
}
function appAccess(){
 var routes=[
  ["home","Creator home","Your daily work and platform updates."],["profile","Profile and identity","Edit your profile, photo, banner and creator details."],
  ["create","Post composer","Publish media, polls, scheduled posts and collaborations."],["discover","Discover and search","Browse creators, posts, hashtags, photos and videos."],
  ["stories","Stories","Create and view short-lived creator stories."],["communities","Community HQ","Join missions, developer tasks and the RIZORA growth community."],
  ["messages","Messages","Creator inbox, conversations and attachments."],["live","Live","Discover available live rooms and sessions."],
  ["grow","Grow","Missions, referrals and creator growth tools."],["boosts","Boosts","Create and complete creator promotion tasks."],
  ["opportunities","Opportunities","Browse and manage creator opportunities."],["analytics","Analytics","Review creator performance and post insights."],
  ["safety","Account safety","See account warnings and safety status."],["official","Official identities","Browse verified RIZORA identities."],
  ["ai","NOIR AI","Ideas, writing, analysis and creator planning."],
  ["studio","Music Studio","Music creation, recording, audio tools and cover art."],["admin","Product operations","Moderation, verification, support, campaigns and announcements."]
 ];
 var cards=routes.map(function(item){
  return '<a class="fs-access-card" href="/?open='+encodeURIComponent(item[0])+'"><strong>'+esc(item[1])+'</strong><span>'+esc(item[2])+'</span><b>Open in RIZORA ↗</b></a>';
 }).join("");
 return head("RIZORA app access","Open the actual creator app. These links use your existing signed-in session and open the selected working area.")+
 '<div class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Creator OS</h2>'+chip("Full app access","green")+'</div><div class="fs-access-grid">'+cards+'</div><p class="fs-note" style="margin-top:14px">Profile edits here affect your creator profile. The Profile Design Lab below stores visual concepts and variants for review; it does not silently overwrite the live site design.</p></div>';
}
function profileDesign(){
 var designs=state.workspace.profileDesigns||[],accent=(state.workspace.tokens||{}).accent||"#8b5cf6";
 var rows=designs.map(function(item){
  return '<article class="fs-record"><div class="fs-between"><h4>'+esc(item.name)+'</h4>'+chip(item.layout||"classic","purple")+'</div><div class="fs-profile-sample" style="--fs-live-accent:'+esc(item.accent||"#8b5cf6")+'"><div class="fs-profile-sample-banner"></div><div class="fs-profile-sample-person"><span>'+esc((item.displayName||"Creator").slice(0,1).toUpperCase())+'</span><div><strong>'+esc(item.displayName)+'</strong><small>'+esc(item.tagline||"Creator on RIZORA")+'</small></div></div><p>'+esc(item.bio||"Profile bio preview.")+'</p><button type="button">'+esc(item.buttonLabel||"Follow")+'</button></div><p class="fs-note">'+esc(item.notes||"Saved design variant · "+fmtDate(item.createdAt))+'</p><div class="fs-record-foot"><span>'+esc(item.accent||"")+'</span><button class="fs-small-button" type="button" data-profile-design-delete="'+esc(item.id)+'">Delete concept</button></div></article>';
 }).join("")||empty("No profile design concepts yet. Create variants and compare their layout, accent and creator identity.");
 return head("Profile design lab","Design profile header, identity, layout and colour variants. Save concepts, then use App Access → Profile to edit your real profile.")+
 '<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="profile-design"><label class="fs-field full"><span>Concept name</span><input name="name" required maxlength="120" placeholder="Editorial creator profile"></label><label class="fs-field full"><span>Display name</span><input name="displayName" id="fsProfileDisplayName" required maxlength="80" value="Your Creator Name"></label><label class="fs-field full"><span>Tagline</span><input name="tagline" id="fsProfileTagline" maxlength="120" placeholder="Artist · Digital creator · Builder"></label><label class="fs-field full"><span>Bio</span><textarea name="bio" id="fsProfileBio" maxlength="360" placeholder="Write the profile introduction."></textarea></label><label class="fs-field"><span>Accent colour</span><input type="color" name="accent" id="fsProfileAccent" value="'+esc(accent)+'"></label><label class="fs-field"><span>Layout</span><select name="layout"><option value="classic">Classic</option><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="creator">Creator / portfolio</option></select></label><label class="fs-field"><span>Primary button label</span><input name="buttonLabel" maxlength="40" value="Follow"></label><label class="fs-field full"><span>Design notes</span><textarea name="notes" maxlength="1000" placeholder="Cover treatment, profile hierarchy, mobile behavior, information order and interactions."></textarea></label><div class="fs-form-actions"><button type="submit" class="fs-button primary">Save profile concept</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Live preview</h2>'+chip("Interactive preview","green")+'</div><div id="fsProfilePreview" class="fs-profile-sample" style="--fs-live-accent:'+esc(accent)+'"><div class="fs-profile-sample-banner"></div><div class="fs-profile-sample-person"><span id="fsProfileInitial">Y</span><div><strong id="fsProfileNamePreview">Your Creator Name</strong><small id="fsProfileTaglinePreview">Artist · Digital creator · Builder</small></div></div><p id="fsProfileBioPreview">Your profile introduction will appear here.</p><button type="button" id="fsProfileButtonPreview">Follow</button></div><p class="fs-note" style="margin-top:12px">Preview updates as you type. Saved variants are workspace concepts; publishing changes to an actual account is done through the normal profile editor.</p></section></div>'+
 '<section class="fs-card" style="margin-top:16px"><div class="fs-card-head"><h2 class="fs-card-title">Saved profile concepts</h2>'+chip(designs.length+" designs")+'</div><div class="fs-grid two">'+rows+'</div></section>';
}
function features(){
 var list=state.workspace.featureRequests||[];
 var rows=list.map(function(item){
  return '<article class="fs-record"><div class="fs-between"><h4>'+esc(item.title)+'</h4>'+chip(item.status||"proposed",item.status==="released"?"green":"purple")+'</div><p class="fs-note">'+esc(item.surface||"Creator OS")+' · '+esc(item.priority||"normal")+' · '+fmtDate(item.createdAt)+'</p><p>'+esc(item.objective)+'</p><details><summary>Requirements and acceptance</summary><p>'+esc(item.requirements||"No detailed requirements yet.")+'</p><p>'+esc(item.acceptance||"No acceptance criteria yet.")+'</p></details><label class="fs-field"><span>Workflow stage</span><select data-feature-status="'+esc(item.id)+'">'+["proposed","design","implementation","review","released","declined"].map(function(s){return '<option value="'+s+'" '+((item.status||"proposed")===s?"selected":"")+'>'+s.replace(/_/g," ")+'</option>';}).join("")+'</select></label></article>';
 }).join("")||empty("No feature proposals yet. Capture the user problem, expected outcome and acceptance criteria before implementation.");
 return head("Feature workshop","Turn any product idea into a trackable, prioritised feature proposal with requirements and measurable acceptance criteria.")+
 '<div class="fs-grid two" style="align-items:start"><form class="fs-card fs-form" data-form="feature"><label class="fs-field full"><span>Feature name</span><input name="title" required maxlength="140" placeholder="Profile theme and layout controls"></label><label class="fs-field"><span>Product surface</span><select name="surface"><option>Creator OS</option><option>Profile</option><option>Discover</option><option>Messages</option><option>Live</option><option>Grow</option><option>Music Studio</option><option>NOIR AI</option></select></label><label class="fs-field"><span>Priority</span><select name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label class="fs-field full"><span>User problem and objective</span><textarea name="objective" required maxlength="1600" placeholder="Who needs this, what are they unable to do and what should improve?"></textarea></label><label class="fs-field full"><span>Functional requirements</span><textarea name="requirements" maxlength="3600" placeholder="Screens, actions, data, permissions, empty/loading/error states, mobile and desktop behavior."></textarea></label><label class="fs-field full"><span>Acceptance criteria</span><textarea name="acceptance" maxlength="1800" placeholder="What must be proven before the feature is called complete?"></textarea></label><div class="fs-form-actions"><button class="fs-button primary" type="submit">Create feature proposal</button></div></form><section class="fs-card"><div class="fs-card-head"><h2 class="fs-card-title">Feature backlog</h2>'+chip(list.length+" proposals")+'</div><div class="fs-stack">'+rows+'</div></section></div>';
}
var views={overview:overview,app:appAccess,workboard:workboard,briefs:briefs,wireframe:wireframe,profile:profileDesign,features:features,library:library,qa:qa,implementation:implementation,releases:releases,assets:assets,notes:notes,tokens:tokens};
var titles={overview:"Studio overview",app:"App access",workboard:"Workboard",briefs:"Product briefs",wireframe:"Wireframe Lab",profile:"Profile design lab",features:"Feature workshop",library:"UI library",qa:"Responsive QA",implementation:"Implementation studio",releases:"Releases",assets:"Asset register",notes:"Project notes",tokens:"Design tokens"};
function render(){
 root.innerHTML='<div class="fs-viewport"><div class="fs-desktop"><aside class="fs-sidebar"><div class="fs-brand"><img src="/rizora-mark.webp" alt="RIZORA"><div><strong>RIZORA</strong><small>YOUR STUDIO</small></div></div><div class="fs-workspace-label">Workspace</div><nav class="fs-nav">'+
 navItem("overview","Studio overview","⌂")+navItem("app","Full app access","↗")+navItem("workboard","Workboard","▦")+navItem("briefs","Product briefs","▤")+navItem("features","Feature workshop","✦")+navItem("wireframe","Wireframe Lab","◇")+navItem("profile","Profile design lab","◎")+navItem("library","UI component library","▧")+navItem("qa","Responsive QA","⌁")+navItem("implementation","Implementation studio","⚒")+navItem("releases","Release management","◷")+
 '<div class="fs-workspace-label">Resources</div>'+navItem("assets","Asset register","▣")+navItem("notes","Project notes","✎")+navItem("tokens","Design system tokens","◈")+'</nav><div class="fs-sidebar-foot"><div class="fs-user"><div class="fs-user-avatar">F</div><div><strong>Favour</strong><small>Design administrator</small></div></div><button type="button" class="fs-logout" data-logout>Sign out</button></div></aside><main class="fs-main"><header class="fs-topbar"><div><span class="fs-eyebrow">YOUR STUDIO / DESIGN WORKSPACE</span><div class="fs-topbar-title">'+esc(titles[state.view]||"Design Studio")+'</div></div><div class="fs-top-actions"><a class="fs-button" href="/?open=home" data-back-workspace>← Back to Workspace</a><span class="fs-live-state"><i class="fs-live-dot"></i> Private workspace · Saved to server</span><button class="fs-button" type="button" data-refresh>Refresh</button><button class="fs-button primary" type="button" data-view="workboard">＋ New work item</button></div></header><div class="fs-content">'+(views[state.view]||overview)()+'</div><footer class="fs-app-footer">YOUR STUDIO · PRIVATE DESIGN WORKSPACE · KEEP CUSTOMER DATA AND ACCOUNT SECURITY OUT OF DESIGN NOTES</footer></main></div></div><div id="fsToast" class="fs-toast" role="status" aria-live="polite"></div>';
}
function submitAction(action,payload){
 if(state.busy)return Promise.reject(new Error("A save is already in progress."));
 state.busy=true;
 return request(API,{method:"POST",body:JSON.stringify(Object.assign({action:action},payload||{}))}).then(function(d){state.workspace=d.workspace||state.workspace;render();toast("Saved to the workspace.");}).catch(function(e){toast(e.message||"The change could not be saved.");throw e;}).finally(function(){state.busy=false;});
}
function values(form){var result={};new FormData(form).forEach(function(v,k){result[k]=String(v||"").trim();});return result;}
function advanceTask(id){var t=(state.workspace.tasks||[]).find(function(x){return x.id===id;});if(!t)return;var i=statuses.indexOf(t.status);submitAction("task_update",{id:id,status:statuses[Math.min(statuses.length-1,Math.max(0,i)+1)]});}
function handleForm(form){
 var type=form.getAttribute("data-form"),v=values(form),action="",payload=v;
 if(type==="asset"){
  var selected=form.querySelector('[name="assetFile"]'),file=selected&&selected.files&&selected.files[0],status=form.querySelector("#fsAssetUploadStatus"),assetType=String(v.type||"Image"),imageRequired=["Image","Logo","Icon"].indexOf(assetType)>=0,videoRequired=assetType==="Video";
  if(file){
   if(imageRequired&&!/^image\//i.test(file.type||"")){toast("Choose an image file for this asset type.");return;}
   if(videoRequired&&!/^video\//i.test(file.type||"")){toast("Choose a video file for this asset type.");return;}
   uploadDeviceFile(file,status).then(function(media){return submitAction("asset_create",{name:v.name,type:assetType,mediaId:media.id,notes:v.notes||""});}).then(function(){if(form.isConnected)form.reset();}).catch(function(error){if(status)status.textContent=error.message||"Asset upload failed.";});
   return;
  }
  if(imageRequired||videoRequired){toast("Import this image or video from your device before saving.");return;}
  if(!/^https:\/\//i.test(v.url||"")){toast("Import a file or enter an HTTPS reference URL.");return;}
  submitAction("asset_create",{name:v.name,type:assetType,url:v.url,notes:v.notes||""}).then(function(){if(form.isConnected)form.reset();}).catch(function(){});
  return;
 }
 if(type==="task")action="task_create";
 else if(type==="brief")action="brief_create";
 else if(type==="component")action="component_create";
 else if(type==="qa")action="review_create";
 else if(type==="note")action="note_create";
 else if(type==="release")action="release_create";
 else if(type==="tokens")action="tokens_update";
 else if(type==="profile-design")action="profile_design_create";
 else if(type==="feature")action="feature_create";
 else if(type==="implementation")action="implementation_create";
 else if(type==="wireframe"){action="component_create";payload={name:"Wireframe · "+(v.title||"Untitled"),category:"Wireframe",description:"Headline: "+(v.title||"")+"\nSupporting copy: "+(v.copy||"")+"\nAction: "+(v.action||""),tokenNotes:"Accent "+(v.accent||"")+" · "+state.device+" preview"};}
 else return;
 submitAction(action,payload).then(function(){if(form.isConnected)form.reset();}).catch(function(){});
}
function updateWireframe(){
 var title=document.getElementById("wfTitle"),copy=document.getElementById("wfCopy"),action=document.getElementById("wfAction"),accent=document.getElementById("wfAccent"),tp=document.getElementById("wfTitlePreview"),cp=document.getElementById("wfCopyPreview"),ap=document.getElementById("wfActionPreview"),frame=document.getElementById("wfPreview");
 if(tp&&title)tp.textContent=title.value||"Untitled screen";if(cp&&copy)cp.textContent=copy.value||"Supporting copy";if(ap&&action)ap.textContent=action.value||"Continue";if(frame&&accent)frame.style.setProperty("--wf-accent",accent.value);
}
function bind(){
 root.addEventListener("click",function(event){var back=event.target.closest("[data-back-workspace]");if(back){var ref=document.referrer;try{if(ref&&history.length>1&&new URL(ref).origin===location.origin&&new URL(ref).pathname!==location.pathname){event.preventDefault();history.back();return;}}catch(_){}event.preventDefault();location.href="/?open=home";return;}
  var el=event.target.closest("[data-view],[data-refresh],[data-task-next],[data-device],[data-logout],[data-profile-design-delete]");
  if(!el)return;
  if(el.hasAttribute("data-view")){state.view=el.getAttribute("data-view");render();}
  else if(el.hasAttribute("data-refresh"))getWorkspace().then(function(){render();toast("Workspace refreshed.");}).catch(function(e){toast(e.message);});
  else if(el.hasAttribute("data-task-next"))advanceTask(el.getAttribute("data-task-next"));
  else if(el.hasAttribute("data-device")){state.device=el.getAttribute("data-device");render();}
  else if(el.hasAttribute("data-profile-design-delete")){if(window.confirm("Delete this saved profile design concept?"))submitAction("profile_design_delete",{id:el.getAttribute("data-profile-design-delete")}).catch(function(){});}
  else if(el.hasAttribute("data-logout"))request("/api/auth/logout",{method:"POST",body:"{}"}).catch(function(){}).finally(function(){location.replace("/");});
 });
 root.addEventListener("submit",function(event){
  var updateForm=event.target.closest("form[data-implementation-update]");
  if(updateForm){
   event.preventDefault();var data=new FormData(updateForm);
   submitAction("implementation_update",{id:updateForm.getAttribute("data-id"),status:String(data.get("status")||"draft"),pullRequestUrl:String(data.get("pullRequestUrl")||"").trim()}).catch(function(){});
   return;
  }
  var form=event.target.closest("form[data-form]");if(form){event.preventDefault();handleForm(form);}
 });
 root.addEventListener("input",function(event){
  var el=event.target;
  if(el&&/^wf(Title|Copy|Action|Accent)$/.test(el.id))updateWireframe();
  if(el&&/^fsProfile(DisplayName|Tagline|Bio|Accent)$/.test(el.id)){
   var name=root.querySelector("#fsProfileNamePreview"),tag=root.querySelector("#fsProfileTaglinePreview"),bio=root.querySelector("#fsProfileBioPreview"),initial=root.querySelector("#fsProfileInitial"),button=root.querySelector("#fsProfileButtonPreview"),preview=root.querySelector("#fsProfilePreview");
   var display=root.querySelector("#fsProfileDisplayName"),tagline=root.querySelector("#fsProfileTagline"),bioField=root.querySelector("#fsProfileBio"),accent=root.querySelector("#fsProfileAccent"),label=root.querySelector('[data-form="profile-design"] [name="buttonLabel"]');
   if(name&&display)name.textContent=display.value||"Your Creator Name";
   if(tag&&tagline)tag.textContent=tagline.value||"Creator on RIZORA";
   if(bio&&bioField)bio.textContent=bioField.value||"Your profile introduction will appear here.";
   if(initial&&display)initial.textContent=(display.value||"Y").slice(0,1).toUpperCase();
   if(preview&&accent)preview.style.setProperty("--fs-live-accent",accent.value);
   if(button&&label)button.textContent=label.value||"Follow";
  }
 });
 root.addEventListener("change",function(event){
  var el=event.target;
  if(el&&el.id==="fsAssetType"){var file=root.querySelector("#fsAssetFile");if(file){var type=el.value;file.accept=type==="Video"?"video/mp4,video/webm":(["Image","Logo","Icon"].indexOf(type)>=0?"image/jpeg,image/png,image/webp,image/gif":"image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf");}}
  if(el&&el.hasAttribute("data-release-check"))submitAction("release_check",{id:el.getAttribute("data-release-check"),key:el.getAttribute("data-check-key"),checked:el.checked}).catch(function(){});
  if(el&&el.hasAttribute("data-feature-status"))submitAction("feature_update",{id:el.getAttribute("data-feature-status"),status:el.value}).catch(function(){});
 });
}
function gate(title,message){root.innerHTML='<main style="min-height:100dvh;display:grid;place-items:center;padding:30px"><section style="max-width:420px;width:100%;padding:26px;border:1px solid rgba(236,225,255,.12);border-radius:18px;background:#171320"><img src="/rizora-mark.webp" alt="RIZORA" style="width:48px;height:48px;object-fit:contain"><h1 style="font-size:20px">'+esc(title)+'</h1><p style="font-size:12px;line-height:1.7;color:#b9afc6">'+esc(message)+'</p><a href="/" style="color:#c4b5fd;font-size:12px">Back to RIZORA</a></section></main>';}
function boot(){
 if("serviceWorker" in navigator)navigator.serviceWorker.register("/service-worker.js").catch(function(){});
 request("/api/auth/me").then(function(data){
  var user=data.user||{};
  if(String(user.username||"").trim().toLowerCase()!=="favour"||user.role!=="admin"||user.restrictedAdmin!==true||user.status!=="active"){gate("Workspace access is restricted","This private design and implementation workspace is assigned to its designated Favour account.");return;}
  state.user=user;return getWorkspace().then(function(){render();bind();});
 }).catch(function(error){if(error.status===401){location.replace("/login?next=%2Ffavour-studio");return;}gate("Workspace unavailable",error.message||"The private workspace could not be opened. Refresh and try again.");});
}
boot();
})();