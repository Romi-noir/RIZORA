(function(){
"use strict";
var api=function(path,options){
  if(typeof window.RIZORA_API_CALL!=="function")return Promise.reject(new Error("RIZORA API is still loading. Refresh and try again."));
  return window.RIZORA_API_CALL(path,options||{});
};
var state={root:null,tab:"overview",dashboard:null,verification:[],ads:[],providers:null,health:null,missionReviews:[],support:[],reports:[],query:"",status:"all",busy:false};
function esc(value){return String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
function n(value){var x=Number(value||0);return Number.isFinite(x)?x.toLocaleString():"0";}
function date(value){var d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString();}
function toast(message){if(typeof window.RIZORA_TOAST==="function")window.RIZORA_TOAST(message);else if(typeof window.RIZORA_POPUP==="function")window.RIZORA_POPUP("RIZORA",message,"info");}
function safeUrl(value){
  var raw=String(value||"").trim();if(!raw)return "";
  if(/^\/(?!\/)/.test(raw)&&!raw.includes("\\"))return raw;
  try{var u=new URL(raw);if(u.protocol==="https:"&&!u.username&&!u.password)return u.href;}catch(_){}
  return "";
}
function setStatus(message){var el=state.root&&state.root.querySelector("[data-cmd-message]");if(el)el.textContent=message||"";}
function canManage(){var user=window.state&&window.state.user;return Boolean(user&&(user.role==="super_admin"||(String(user.username||"").toLowerCase()==="favour"&&user.role==="admin"&&user.restrictedAdmin===true)));}
function kpi(label,value,sub){return '<article class="rz-cmd-kpi"><span class="rz-cmd-kpi-label">'+esc(label)+'</span><strong class="rz-cmd-kpi-value">'+esc(value)+'</strong><span class="rz-cmd-kpi-sub">'+esc(sub||"Live platform data")+'</span></article>';}
function tabButton(id,label){return '<button type="button" class="rz-cmd-tab '+(state.tab===id?"is-active":"")+'" data-cmd-tab="'+id+'" aria-selected="'+(state.tab===id?"true":"false")+'">'+esc(label)+'</button>';}
function statusPill(value){
  var v=String(value||"active").toLowerCase(),cls=(v==="active"||v==="connected")?"active":v==="suspended"||v==="paused"?"suspended":v==="blocked"||v==="banned"||v==="error"||v==="not_configured"?"banned":"warned";
  return '<span class="rz-pill '+cls+'">'+esc(v.replace(/_/g," "))+'</span>';
}
function overview(){
  var d=state.dashboard||{},stats=d.stats||{},users=d.users||[],ads=state.ads||[];
  var active=users.filter(function(u){return u.status==="active";}).length;
  var review=state.verification.filter(function(x){return x.status==="pending";}).length;
  var activeAds=ads.filter(function(x){return x.active!==false;}).length;
  var productOperator=!!(window.state&&window.state.user&&String(window.state.user.username||"").toLowerCase()==="favour");
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="overview">'+
    '<div class="rz-cmd-kpis">'+kpi("Creator accounts",n(stats.totalUsers||users.length),"Directory access")+kpi("Active creators",n(active),"Current active status")+kpi("Referrals",n(stats.totalReferrals||((d.referrals||[]).length)),"Referral records")+kpi("Pending verification",n(review),"Awaiting review")+kpi("Open support & reports",n(state.support.filter(function(x){return x.status!=="resolved";}).length+state.reports.filter(function(x){return x.status==="open";}).length),"Creator support queues")+'</div>'+
    '<div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Platform control overview</h3><button class="rz-btn-sm" data-cmd-refresh>Refresh data</button></div><p class="rz-cmd-note">This command center reads RIZORA’s saved backend records. Account changes, ad creation and verification reviews are submitted to protected server routes; this screen does not grant permissions by itself.</p>'+
    '<div class="rz-cmd-integration"><div><strong>Authentication</strong><small>Supabase password and one-time-code sign-in</small></div>'+statusPill(state.providers&&state.providers.auth?"active":"unavailable")+'</div>'+
    '<div class="rz-cmd-integration"><div><strong>Cloudflare challenge</strong><small>Required in production; not disabled by this dashboard</small></div>'+statusPill(state.providers&&state.providers.challenge?"active":"unavailable")+'</div>'+
    '<div class="rz-cmd-integration"><div><strong>Private media storage</strong><small>Secure uploads use the configured private provider</small></div>'+statusPill(state.providers&&state.providers.privateStorage?"active":"unavailable")+'</div>'+
    '<div class="rz-cmd-integration"><div><strong>Optional third-party catalogues</strong><small>Optional licensed catalogues remain off until the required rights and access are documented.</small></div>'+statusPill("warned")+'</div></div>'+
    '<div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Recent activity</h3><button class="rz-btn-sm" data-cmd-open-tab="audit">Open audit log</button></div>'+recentAudit(d.audit||[])+'</div></section>';
}
function recentAudit(rows){
  rows=(rows||[]).slice(0,6);
  if(!rows.length)return '<div class="rz-cmd-empty">No audit events have been recorded yet.</div>';
  return '<div class="rz-cmd-table-wrap"><table class="rz-cmd-table"><thead><tr><th>Event</th><th>Actor</th><th>Time</th></tr></thead><tbody>'+rows.map(function(x){return '<tr><td>'+esc(x.action||x.event||"Platform activity")+'</td><td>'+esc(x.actorUsername||x.actor||x.username||"System")+'</td><td>'+esc(date(x.createdAt||x.timestamp))+'</td></tr>';}).join("")+'</tbody></table></div>';
}
function usersPanel(){
  var rows=(state.dashboard&&state.dashboard.users)||[];
  var query=state.query.toLowerCase(),filter=state.status,operator=window.state&&window.state.user||{},isFavour=String(operator.username||"").toLowerCase()==="favour";
  rows=rows.filter(function(u){
    var hay=[u.username,u.displayName,u.email,u.id].join(" ").toLowerCase();
    return (!query||hay.includes(query))&&(filter==="all"||String(u.status||"active")===filter);
  });
  var body=rows.map(function(u){
    var safeId=esc(u.id),username=esc(u.username||"unknown"),role=esc(u.role||"user");
    var protectedRow=String(u.role||"user")!=="user"||(isFavour&&String(u.id)===String(operator.id));
    var actions=protectedRow?'<span class="rz-cmd-note">Protected administrator</span>':'<div class="rz-cmd-actions"><button class="rz-btn-sm warning" data-cmd-user-action="warn" data-user-id="'+safeId+'">Warn</button><button class="rz-btn-sm warning" data-cmd-user-action="suspend" data-user-id="'+safeId+'">Suspend</button><button class="rz-btn-sm danger" data-cmd-user-action="ban" data-user-id="'+safeId+'">Ban</button><button class="rz-btn-sm primary" data-cmd-user-action="activate" data-user-id="'+safeId+'">Activate</button></div>';
    return '<tr><td><strong>'+esc(u.displayName||u.username)+'</strong><div class="rz-cmd-note">@'+username+'</div></td><td>'+statusPill(u.status)+'</td><td>'+role+'</td><td>'+n(u.warningCount)+'</td><td>'+esc(date(u.createdAt))+'</td><td>'+actions+'</td></tr>';
  }).join("");
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="users"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Creator accounts</h3><span class="rz-cmd-note">'+n(rows.length)+' matching accounts</span></div>'+
    '<div class="rz-cmd-bar"><input class="rz-cmd-input" data-cmd-search placeholder="Search creator username or display name" value="'+esc(state.query)+'"><select class="rz-cmd-select" data-cmd-status-filter><option value="all" '+(filter==="all"?"selected":"")+'>All statuses</option><option value="active" '+(filter==="active"?"selected":"")+'>Active</option><option value="suspended" '+(filter==="suspended"?"selected":"")+'>Suspended</option><option value="blocked" '+(filter==="blocked"?"selected":"")+'>Blocked</option></select><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+
    (body?'<div class="rz-cmd-table-wrap"><table class="rz-cmd-table"><thead><tr><th>Creator</th><th>Status</th><th>Role</th><th>Warnings</th><th>Joined</th><th>Moderation</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="rz-cmd-empty">No accounts match this search.</div>')+
    '<p class="rz-cmd-note">Product operators can moderate creator accounts. Administrator and owner accounts are protected. Personal contact details are not displayed here.</p></div></section>';
}
function verificationPanel(){
  var items=state.verification.filter(function(r){return r.status==="pending";});
  var html=items.map(function(r){
    var identity=r.user||{};
    var proof=safeUrl(r.proofUrl||"");
    return '<article class="rz-ad-card"><strong>'+esc(identity.displayName||identity.username||"Creator")+'</strong><span class="rz-cmd-note">@'+esc(identity.username||"unknown")+'</span><span class="rz-cmd-note">Submitted '+esc(date(r.createdAt))+'</span><p class="rz-cmd-note">'+esc(r.note||r.reason||"No additional note.")+'</p>'+(proof?'<a class="rz-btn-sm" href="'+esc(proof)+'" target="_blank" rel="noopener noreferrer">Open proof</a>':'')+'<div class="rz-cmd-actions"><button class="rz-btn-sm primary" data-cmd-verify="'+esc(r.userId||identity.id||"")+'">Approve verification</button><button class="rz-btn-sm danger" data-cmd-verify-reject="'+esc(r.userId||identity.id||"")+'">Reject request</button></div></article>';
  }).join("");
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="verification"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Verification review queue</h3><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(html?'<div class="rz-ads-grid">'+html+'</div>':'<div class="rz-cmd-empty">No pending verification requests.</div>')+'<p class="rz-cmd-note">Only approve identities that have been reviewed against RIZORA’s verification criteria. Each decision is recorded in the audit log.</p></div></section>';
}
function adsPanel(){
  var rows=state.ads.map(function(ad){
    var media=ad.videoUrl||ad.imageUrl||ad.mediaUrl||"";
    var preview=media?(ad.videoUrl||String(ad.mediaType||"").toLowerCase()==="video"?'<video class="rz-ad-preview" src="'+esc(safeUrl(media))+'" controls playsinline preload="metadata"></video>':'<img class="rz-ad-preview" src="'+esc(safeUrl(media))+'" alt="" loading="lazy">'):'<div class="rz-ad-preview" aria-hidden="true"></div>';
    return '<article class="rz-ad-card">'+preview+'<strong>'+esc(ad.title||"Untitled campaign")+'</strong><span class="rz-cmd-note">'+esc(ad.brand||ad.advertiserName||"Advertiser")+' · '+esc(ad.placement||"feed_banner")+'</span><span class="rz-cmd-note">Impressions: '+n(ad.impressions)+' · Clicks: '+n(ad.clicks)+'</span>'+statusPill(ad.active===false?"suspended":"active")+'</article>';
  }).join("");
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="ads"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Create an in-app campaign</h3></div>'+
    '<form class="rz-cmd-form" data-cmd-ad-form><label>Campaign title<input name="title" maxlength="120" required></label><label>Brand / advertiser<input name="brand" maxlength="80" required></label><label>Placement<select name="placement"><option value="feed_banner">Feed banner</option><option value="feed_video">Feed video</option><option value="creator_card">Creator card</option></select></label><label class="span-2">Import campaign image or video<input name="mediaFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"></label><small class="span-2" data-cmd-ad-upload-status role="status" aria-live="polite">Choose the campaign media from this device. It will be saved in your RIZORA media library.</small><label class="span-2">Destination URL<input name="destinationUrl" type="text" inputmode="url" maxlength="1200" placeholder="https://…" required></label><label class="span-2">Description<textarea name="description" maxlength="500"></textarea></label><label>Call-to-action label<input name="ctaLabel" maxlength="40" value="Learn More"></label><div class="span-2"><button class="rz-btn-sm primary" type="submit">Create campaign</button></div></form><p class="rz-cmd-note">External media and destinations must use HTTPS. This creates a campaign record; third-party ad-network approval and any advertiser billing must be handled separately.</p><div class="rz-cmd-status" data-cmd-message role="status" aria-live="polite"></div></div><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Campaign inventory</h3><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(rows?'<div class="rz-ads-grid">'+rows+'</div>':'<div class="rz-cmd-empty">No campaigns have been created.</div>')+'</div></section>';
}
function auditPanel(){
  var rows=(state.dashboard&&state.dashboard.audit)||[];
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="audit"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Security and moderation audit</h3><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(rows.length?'<div class="rz-cmd-table-wrap"><table class="rz-cmd-table"><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Details</th><th>Time</th></tr></thead><tbody>'+rows.slice(0,200).map(function(x){return '<tr><td>'+esc(x.action||x.event||"Event")+'</td><td>'+esc(x.actorUsername||x.actor||"System")+'</td><td>'+esc(x.targetUsername||x.targetUserId||"—")+'</td><td>'+esc(JSON.stringify(x.metadata||x.details||{}).slice(0,220))+'</td><td>'+esc(date(x.createdAt||x.timestamp))+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="rz-cmd-empty">No audit events are available.</div>')+'</div></section>';
}
function communityPanel(){
 var rows=state.missionReviews.map(function(item){
  var proof=item.proofMedia&&safeUrl(item.proofMedia.url),media=proof?(String(item.proofMedia.mimeType||"").startsWith("video/")?'<video controls playsinline preload="metadata" src="'+esc(proof)+'" class="rz-ad-preview"></video>':'<img src="'+esc(proof)+'" alt="Mission proof" class="rz-ad-preview">'):'<span class="rz-cmd-note">No proof file attached</span>';
  return '<article class="rz-ad-card"><strong>'+esc(item.taskTitle||"Growth mission")+'</strong><span class="rz-cmd-note">@'+esc(item.user&&item.user.username||"creator")+' · '+n(item.reward)+' points · '+esc(date(item.createdAt))+'</span>'+media+'<div class="rz-cmd-actions"><button type="button" class="rz-btn-sm primary" data-cmd-mission="'+esc(item.id)+'" data-decision="approve">Approve proof</button><button type="button" class="rz-btn-sm danger" data-cmd-mission="'+esc(item.id)+'" data-decision="reject">Reject proof</button></div></article>';
 }).join("");
 return '<section class="rz-cmd-panel is-active" data-cmd-panel="community"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Growth mission reviews</h3><span class="rz-cmd-note">'+state.missionReviews.length+' waiting</span><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(rows?'<div class="rz-ads-grid">'+rows+'</div>':'<div class="rz-cmd-empty">No growth mission proofs need review.</div>')+'<p class="rz-cmd-note">Approvals credit the mission reward to the creator and are written to the audit log. Check the screenshot or video proof before deciding.</p></div></section>';
}
function supportPanel(){
 var rows=state.support.map(function(ticket){
  var replies=(ticket.replies||[]).slice(-3).map(function(reply){return '<div class="rz-cmd-note">'+(reply.fromAdmin?'RIZORA team':'Creator')+': '+esc(reply.message||"")+'</div>';}).join("");
  return '<article class="rz-ad-card"><div class="rz-cmd-actions">'+statusPill(ticket.status||"open")+'<span class="rz-cmd-note">'+esc(ticket.category||ticket.topic||"Support")+' · '+esc(date(ticket.createdAt))+'</span></div><strong>'+esc(ticket.subject||ticket.title||"Support request")+'</strong><p class="rz-cmd-note">@'+esc(ticket.username||ticket.creatorUsername||"creator")+' · '+esc(ticket.userId||"")+'</p><p>'+esc(ticket.message||ticket.description||"No initial message")+'</p>'+replies+'<form class="rz-cmd-form" data-cmd-support-form data-ticket-id="'+esc(ticket.id)+'"><label>Reply<textarea name="message" maxlength="3000" placeholder="Write a useful response or request clarification."></textarea></label><label>Status<select name="status"><option value="open" '+(ticket.status==="open"?"selected":"")+'>Open</option><option value="in_progress" '+(ticket.status==="in_progress"?"selected":"")+'>In progress</option><option value="resolved" '+(ticket.status==="resolved"?"selected":"")+'>Resolved</option></select></label><button class="rz-btn-sm primary" type="submit">Save reply and status</button></form></article>';
 }).join("");
 return '<section class="rz-cmd-panel is-active" data-cmd-panel="support"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Creator support inbox</h3><span class="rz-cmd-note">'+state.support.length+' tickets</span><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(rows?'<div class="rz-ads-grid">'+rows+'</div>':'<div class="rz-cmd-empty">No creator support tickets are waiting.</div>')+'</div></section>';
}
function reportsPanel(){
 var isFavour=String((window.state&&window.state.user&&window.state.user.username)||"").toLowerCase()==="favour";
 var users=(state.dashboard&&state.dashboard.users)||[];
 var rows=state.reports.map(function(report){
  var target=report.targetType==="user"?users.find(function(u){return String(u.id)===String(report.targetId);}):null;
  var protectedAccount=!!(isFavour&&target&&String(target.role||"user")!=="user");
  var userActions=report.targetType==="user"&&!protectedAccount?'<button type="button" class="rz-btn-sm warning" data-cmd-report="'+esc(report.id)+'" data-action="warn_user">Warn creator</button><button type="button" class="rz-btn-sm danger" data-cmd-report="'+esc(report.id)+'" data-action="suspend_user">Suspend creator</button>':"";
  return '<article class="rz-ad-card"><div class="rz-cmd-actions">'+statusPill(report.status||"open")+'<span class="rz-cmd-note">'+esc(report.targetType||"content")+' · '+esc(report.reason||"Report")+' · '+esc(date(report.createdAt))+'</span></div><strong>Reported '+esc(report.targetType||"content")+' · '+esc(report.targetId||"")+'</strong><p>'+esc(report.details||"No details supplied.")+'</p>'+(report.status==="open"?'<div class="rz-cmd-actions"><button type="button" class="rz-btn-sm" data-cmd-report="'+esc(report.id)+'" data-action="dismiss">Dismiss</button>'+(report.targetType==="post"?'<button type="button" class="rz-btn-sm danger" data-cmd-report="'+esc(report.id)+'" data-action="remove_post">Remove content</button>':userActions)+'</div>'+(protectedAccount?'<p class="rz-cmd-note">This administrator account is protected from product-operator moderation.</p>':''):'<p class="rz-cmd-note">Reviewed · '+esc(report.action||report.status)+'</p>')+'</article>';
 }).join("");
 return '<section class="rz-cmd-panel is-active" data-cmd-panel="reports"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Content and account reports</h3><span class="rz-cmd-note">'+state.reports.filter(function(x){return x.status==="open";}).length+' open</span><button class="rz-btn-sm" data-cmd-refresh>Refresh</button></div>'+(rows?'<div class="rz-ads-grid">'+rows+'</div>':'<div class="rz-cmd-empty">No reports have been submitted.</div>')+'<p class="rz-cmd-note">Use removal or suspension only after reviewing the reported content and relevant community rules. Owner and administrator accounts are protected from product-operator actions.</p></div></section>';
}
function updatesPanel(){
 return '<section class="rz-cmd-panel is-active" data-cmd-panel="updates"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Publish a RIZORA announcement</h3></div><form class="rz-cmd-form" data-cmd-update-form><label>Announcement title<input name="title" maxlength="140" required placeholder="What is new in RIZORA?"></label><label>Message<textarea name="message" maxlength="3000" placeholder="Explain the change, who it affects and what creators should do next."></textarea></label><label>Optional image or video<input name="mediaFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"></label><small data-cmd-upload-status role="status" aria-live="polite">Choose media from this device. It will be saved to your RIZORA media library.</small><button class="rz-btn-sm primary" type="submit">Publish announcement</button></form><p class="rz-cmd-note">Publishing sends a notification to active creators. Check the title and message carefully before posting.</p></div></section>';
}
function integrationsPanel(){
  var health=state.health||{};
  var items=Array.isArray(health.items)?health.items:[];
  var rows=items.map(function(item){
    return '<div class="rz-cmd-integration"><div><strong>'+esc(item.label||item.key)+'</strong><small>'+esc(item.message||"No health detail is available.")+'</small></div>'+statusPill(item.status||"unknown")+'</div>';
  }).join("");
  var checked=health.checkedAt?date(health.checkedAt):"Not checked yet";
  var connected=items.filter(function(x){return x.status==="connected";}).length;
  var total=items.length;
  return '<section class="rz-cmd-panel is-active" data-cmd-panel="integrations"><div class="rz-cmd-box"><div class="rz-cmd-box-header"><h3 class="rz-cmd-box-title">Connected services & live health</h3><button class="rz-btn-sm" data-cmd-health-refresh>Check services</button></div><p class="rz-cmd-note">Read-only provider checks. No payment, email, media generation or user content is created during these checks.</p><div class="rz-cmd-integration"><div><strong>Verified connections</strong><small>'+esc(String(connected))+' of '+esc(String(total))+' responding services · Last checked '+esc(checked)+'</small></div>'+statusPill(total&&connected===total?"connected":connected?"configured":"error")+'</div>'+(rows||'<div class="rz-cmd-empty">Live integration health is not available yet. '+esc(health.error||"Refresh to retry.")+'</div>')+'<p class="rz-cmd-note">“Configured” means the credential is present but the provider cannot be validated safely without a real user action. “Paused” means a provider feature is intentionally disabled pending licensing or rights approval. Optional Cloudinary storage falls back to Supabase private storage.</p></div></section>';
}
function render(){
  if(!state.root)return;
  if(!canManage()){state.root.innerHTML='<div class="rz-cmd-empty">Product operations access is required.</div>';return;}
  var user=window.state&&window.state.user||{},favour=String(user.username||"").toLowerCase()==="favour";
  var tabs=[["overview","Overview"],["users","Creators"],["verification","Verification"],["ads","Campaigns"],["community","Growth missions"],["support","Support"],["reports","Reports"],["updates","Announcements"],["audit","Audit log"],["integrations","Service health"]];
  var panel=state.tab==="overview"?overview():state.tab==="users"?usersPanel():state.tab==="verification"?verificationPanel():state.tab==="ads"?adsPanel():state.tab==="community"?communityPanel():state.tab==="support"?supportPanel():state.tab==="reports"?reportsPanel():state.tab==="updates"?updatesPanel():state.tab==="audit"?auditPanel():integrationsPanel();
  var title=favour?"RIZORA Product Operations":"RIZORA Owner Command Center";
  state.root.innerHTML='<div class="rz-cmd-suite"><header class="rz-cmd-hero"><div><span class="rz-cmd-hero-badge">✦ '+(favour?"Product operator · Favour":"Owner control · Super Admin")+'</span><h2 class="rz-cmd-hero-title">'+title+'</h2><p class="rz-cmd-hero-sub">'+(favour?"CREATOR OS · Creator experience, community and product operations":"CREATOR OS · Executive platform controls")+'</p></div><div class="rz-cmd-hero-actions"><span class="rz-cmd-note">Signed in as @'+esc(user.username||"admin")+'</span><button type="button" class="rz-btn-sm" data-cmd-refresh>Refresh all</button><a class="rz-btn-sm" href="/favour-studio">Design workspace</a></div></header>'+
    '<nav class="rz-cmd-tabs" aria-label="Product operations tabs">'+tabs.map(function(t){return tabButton(t[0],t[1]);}).join("")+'</nav>'+panel+'<div class="rz-cmd-status" data-cmd-message role="status" aria-live="polite"></div></div>';
  bind();
}
async function refreshIntegrationHealth(forceRefresh){
  var endpoint="/api/superadmin/integrations/health"+(forceRefresh?"?refresh=1":"");
  try{
    var result=await api(endpoint);
    state.health=result&&result.success?result:{success:false,items:[],error:"The health service returned an incomplete response."};
    if(state.root){render();setStatus("Provider health checks completed.");}
  }catch(error){
    state.health={success:false,items:[],error:error.message||"Integration health is unavailable."};
    if(state.root){render();setStatus("Platform data loaded, but provider health checks failed.");}
  }
}
async function load(){
  if(!canManage())throw new Error("Super Admin access is required.");
  setStatus("Refreshing saved platform data…");
  var results=await Promise.all([
    api("/api/superadmin/dashboard"),
    api("/api/superadmin/verification"),
    api("/api/v2/ads?admin=1"),
    api("/api/auth/provider-config"),
    api("/api/social/tasks/review-queue"),
    api("/api/v2/admin/support"),
    api("/api/v2/admin/reports")
  ]);
  state.dashboard=results[0]||{};
  state.verification=Array.isArray(results[1].requests)?results[1].requests:[];
  state.ads=Array.isArray(results[2].ads)?results[2].ads:[];
  state.providers=(results[3]&&results[3].providers)||{};
  state.missionReviews=Array.isArray(results[4].reviews)?results[4].reviews:[];
  state.support=Array.isArray(results[5].tickets)?results[5].tickets:[];
  state.reports=Array.isArray(results[6].reports)?results[6].reports:[];
  render();
  setStatus("Platform data loaded. Checking connected services…");
  refreshIntegrationHealth(false);
}
async function runAction(button,fn){
  if(state.busy)return;
  state.busy=true;button.disabled=true;
  try{await fn();await load();toast("Saved successfully.");}
  catch(error){setStatus(error.message||"The action could not be completed.");toast(error.message||"The action could not be completed.");}
  finally{state.busy=false;if(button.isConnected)button.disabled=false;}
}
function bind(){
  if(!state.root)return;
  state.root.querySelectorAll("[data-cmd-tab]").forEach(function(button){button.addEventListener("click",function(){state.tab=button.getAttribute("data-cmd-tab");render();});});
  state.root.querySelectorAll("[data-cmd-open-tab]").forEach(function(button){button.addEventListener("click",function(){state.tab=button.getAttribute("data-cmd-open-tab");render();});});
  state.root.querySelectorAll("[data-cmd-refresh]").forEach(function(button){button.addEventListener("click",function(){load().catch(function(e){setStatus(e.message);});});});
  state.root.querySelectorAll("[data-cmd-health-refresh]").forEach(function(button){button.addEventListener("click",function(){refreshIntegrationHealth(true);});});
  var search=state.root.querySelector("[data-cmd-search]");if(search)search.addEventListener("input",function(){state.query=search.value;var start=search.selectionStart;render();var next=state.root.querySelector("[data-cmd-search]");if(next){next.focus();next.setSelectionRange(start,start);}});
  var statusFilter=state.root.querySelector("[data-cmd-status-filter]");if(statusFilter)statusFilter.addEventListener("change",function(){state.status=statusFilter.value;render();});
  state.root.querySelectorAll("[data-cmd-user-action]").forEach(function(button){
    button.addEventListener("click",function(){
      var action=button.getAttribute("data-cmd-user-action"),userId=button.getAttribute("data-user-id");
      var reason=action==="warn"?window.prompt("Reason for this official warning:"):"Owner moderation action: "+action;
      if(action==="warn"&&!reason)return;
      if(action!=="warn"&&!window.confirm("Confirm "+action+" for this account?"))return;
      runAction(button,function(){return api("/api/v2/admin/users/"+encodeURIComponent(userId)+"/status",{method:"POST",body:JSON.stringify({action:action,reason:reason||""})});});
    });
  });
  state.root.querySelectorAll("[data-cmd-verify]").forEach(function(button){
    button.addEventListener("click",function(){
      var userId=button.getAttribute("data-cmd-verify");
      if(!userId||!window.confirm("Approve verification for this creator?"))return;
      runAction(button,function(){return api("/api/superadmin/verification/grant",{method:"POST",body:JSON.stringify({userId:userId})});});
    });
  });
  state.root.querySelectorAll("[data-cmd-verify-reject]").forEach(function(button){
    button.addEventListener("click",function(){
      var userId=button.getAttribute("data-cmd-verify-reject");
      if(!userId||!window.confirm("Reject this pending creator verification request?"))return;
      runAction(button,function(){return api("/api/superadmin/verification/revoke",{method:"POST",body:JSON.stringify({userId:userId})});});
    });
  });
  state.root.querySelectorAll("[data-cmd-mission]").forEach(function(button){
    button.addEventListener("click",function(){
      var decision=button.getAttribute("data-decision"),completionId=button.getAttribute("data-cmd-mission");
      if(!window.confirm((decision==="approve"?"Approve":"Reject")+" this mission proof?"))return;
      runAction(button,function(){return api("/api/social/tasks/review",{method:"POST",body:JSON.stringify({completionId:completionId,decision:decision,note:decision==="reject"?"Please submit clearer proof that meets the mission requirements.":""})});});
    });
  });
  state.root.querySelectorAll("[data-cmd-report]").forEach(function(button){
    button.addEventListener("click",function(){
      var action=button.getAttribute("data-action"),id=button.getAttribute("data-cmd-report");
      if(!window.confirm("Confirm report action: "+action.replace(/_/g," ")+"?"))return;
      runAction(button,function(){return api("/api/v2/admin/reports/"+encodeURIComponent(id),{method:"POST",body:JSON.stringify({action:action})});});
    });
  });
  state.root.querySelectorAll("[data-cmd-support-form]").forEach(function(form){
    form.addEventListener("submit",function(event){
      event.preventDefault();var values=new FormData(form),payload={message:String(values.get("message")||"").trim(),status:String(values.get("status")||"open")};
      if(!payload.message&&!payload.status){setStatus("Add a reply or change the ticket status.");return;}
      var button=form.querySelector('button[type="submit"]');
      runAction(button,function(){return api("/api/v2/admin/support/"+encodeURIComponent(form.getAttribute("data-ticket-id")),{method:"POST",body:JSON.stringify(payload)});});
    });
  });
  var updateForm=state.root.querySelector("[data-cmd-update-form]");
  if(updateForm)updateForm.addEventListener("submit",function(event){
    event.preventDefault();var fd=new FormData(updateForm),title=String(fd.get("title")||"").trim(),message=String(fd.get("message")||"").trim(),file=fd.get("mediaFile"),status=updateForm.querySelector("[data-cmd-upload-status]"),button=updateForm.querySelector('button[type="submit"]');
    if(!title||(!message&&!(file&&file.size))){setStatus("Add a title and a message or image/video.");return;}
    button.disabled=true;
    var upload=async function(){if(file&&file.size){if(typeof window.RIZORA_UPLOAD_FILE!=="function")throw new Error("Device uploads are still loading. Refresh and try again.");if(status)status.textContent="Uploading announcement media…";var media=await window.RIZORA_UPLOAD_FILE(file,status);return media&&media.id||"";}return "";};
    upload().then(function(mediaId){return api("/api/v2/admin/updates",{method:"POST",body:JSON.stringify({title:title,message:message,mediaId:mediaId})});}).then(function(){setStatus("Announcement published and creator notifications queued.");load().catch(function(e){setStatus(e.message);});}).catch(function(error){setStatus(error.message||"Announcement could not be published.");}).finally(function(){button.disabled=false;});
  });
  var form=state.root.querySelector("[data-cmd-ad-form]");
  if(form)form.addEventListener("submit",function(event){
    event.preventDefault();var fd=new FormData(form),values={},file=fd.get("mediaFile"),status=form.querySelector("[data-cmd-ad-upload-status]");
    fd.forEach(function(value,key){if(key!=="mediaFile")values[key]=String(value||"").trim();});
    if(!safeUrl(values.destinationUrl)){setStatus("Destination must be a valid HTTPS URL or same-site path.");return;}
    var submit=form.querySelector('button[type="submit"]');
    runAction(submit,async function(){
      if(file&&file.size){
        if(typeof window.RIZORA_UPLOAD_FILE!=="function")throw new Error("Device uploads are still loading. Refresh and try again.");
        if(status)status.textContent="Uploading campaign media…";
        var media=await window.RIZORA_UPLOAD_FILE(file,status);
        if(!media||!media.id)throw new Error("RIZORA could not confirm the uploaded media. Try again.");
        values.mediaId=media.id;
        values.mediaType=String(media.mimeType||file.type||"").toLowerCase().indexOf("video/")===0?"video":"image";
        if(status)status.textContent="Media uploaded. Creating campaign…";
      }
      return api("/api/v2/ads",{method:"POST",body:JSON.stringify(values)});
    }).then(function(){state.tab="ads";}).catch(function(){});
  });
}
function mount(selector){
  var node=document.querySelector(selector||"#rzAdminRootMount");
  if(!node)return false;
  state.root=node;
  if(!canManage()){render();return false;}
  load().catch(function(error){node.innerHTML='<div class="rz-cmd-empty">'+esc(error.message||"The command center could not load. Try refreshing.")+'</div>';});
  return true;
}
window.RizoraOwnerCommandCenter={mount:mount,refresh:load};
})();