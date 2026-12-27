(function(){
"use strict";
var API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,"");
function toast(s){var t=document.getElementById("toast");if(!t)return;t.textContent=String(s||"");t.classList.add("show");clearTimeout(window.__rzLocalToast);window.__rzLocalToast=setTimeout(function(){t.classList.remove("show");},2600);}function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
async function api(path,opt){return window.RIZORA_API_CALL(path,opt||{});}
function close(){var x=document.getElementById("rzModernOverlay");if(x)x.remove();}
function modal(title,sub,body){close();var m=document.createElement("div");m.id="rzModernOverlay";m.className="rz-modern-overlay";m.innerHTML='<div class="rz-modern-panel"><div class="rz-modern-head"><div><div class="rz-kicker">RIZORA CONTROL CENTER</div><h2>'+esc(title)+'</h2><p>'+esc(sub||"")+'</p></div><button class="rz-btn" id="rzModernClose">Close</button></div><div id="rzModernBody">'+body+'</div></div>';document.body.appendChild(m);document.getElementById("rzModernClose").onclick=close;m.addEventListener("click",function(e){if(e.target===m)close();});return m;}
function notify(s){if(window.RIZORA_ENTERPRISE&&window.RIZORA_ENTERPRISE.toast)return window.RIZORA_ENTERPRISE.toast(s);alert(s);}
async function loadPreferences(){return (await api("/api/v2/preferences")).preferences||{};}
async function preferences(){
  var s=await loadPreferences(),n=s.notifications||{},currentTheme=(localStorage.getItem("rizora_app_theme")||localStorage.getItem("rizora_profile_theme")||"system"),currentWallpaper=document.documentElement.getAttribute("data-rizora-wallpaper")==="soft"?"soft":"plain";if(currentTheme==="dark")currentTheme="black";if(currentTheme==="light")currentTheme="white";if(["system","white","black"].indexOf(currentTheme)<0)currentTheme="system";
  var body='<div class="rz-modern-grid rz-modern-grid-2">'+
    '<section class="rz-modern-card rz-appearance-settings"><div class="rz-kicker">APPEARANCE</div><h3>Appearance</h3><p class="rz-modern-note">System follows your device. White keeps RIZORA light. Black enables the dark appearance.</p><div class="rz-profile-theme-buttons"><button type="button" data-rz-settings-theme="system" '+(currentTheme==="system"?'class="active" aria-pressed="true"':'aria-pressed="false"')+'>System</button><button type="button" data-rz-settings-theme="white" '+(currentTheme==="white"?'class="active" aria-pressed="true"':'aria-pressed="false"')+'>White</button><button type="button" data-rz-settings-theme="black" '+(currentTheme==="black"?'class="active" aria-pressed="true"':'aria-pressed="false"')+'>Black</button></div><p class="rz-modern-note">Wallpaper</p><div class="rz-profile-wallpaper-buttons"><button type="button" data-rz-settings-wallpaper="plain" '+(currentWallpaper==="plain"?'class="active" aria-pressed="true"':'aria-pressed="false"')+'>Plain</button><button type="button" data-rz-settings-wallpaper="soft" '+(currentWallpaper==="soft"?'class="active" aria-pressed="true"':'aria-pressed="false"')+'>Soft texture</button></div></section>'+
    '<section class="rz-modern-card"><div class="rz-kicker">NOTIFICATIONS</div><h3>Choose what reaches you</h3>'+
    ['all','likes','comments','follows','mentions','tags','messages','collaboration','support','verification','moderation'].map(function(k){return '<label class="rz-modern-check"><input type="checkbox" data-pref-notify="'+k+'" '+(n[k]!==false?"checked":"")+'><span>'+k.charAt(0).toUpperCase()+k.slice(1)+'</span></label>';}).join("")+
    '</section><section class="rz-modern-card"><div class="rz-kicker">DISCOVERY</div><h3>Control your feed</h3>'+
    '<label class="rz-modern-check"><input id="rzPrefPersonalized" type="checkbox" '+(s.personalizedFeed!==false?"checked":"")+'><span>Personalized For You feed</span></label>'+
    '<label class="rz-modern-check"><input id="rzPrefDiscoverable" type="checkbox" '+(s.discoverable!==false?"checked":"")+'><span>Allow your profile to be recommended</span></label>'+
    '<label class="rz-modern-check"><input id="rzPrefActivity" type="checkbox" '+(s.showActivityStatus!==false?"checked":"")+'><span>Show activity status</span></label>'+
    '<p class="rz-modern-note">For You now uses recent activity, creator relationships, engagement and category signals. Mutes and blocks are removed from the feed.</p></section>'+
    '<section class="rz-modern-card"><div class="rz-kicker">PRIVACY / TAGS</div><h3>Who can tag you</h3><label class="rz-label" for="rzTagPolicy">Photo and video tags</label><select class="rz-input" id="rzTagPolicy"><option value="everyone" '+((s.tagPolicy||"everyone")==="everyone"?"selected":"")+'>Everyone</option><option value="followers" '+(s.tagPolicy==="followers"?"selected":"")+'>Followers only</option><option value="none" '+(s.tagPolicy==="none"?"selected":"")+'>No one</option></select><p class="rz-modern-note">Blocked accounts cannot tag you. This setting also controls tags shown on your profile.</p></section></div>'+
    '<div class="rz-modern-actions"><button class="rz-btn primary" id="rzPrefSave">Save preferences</button><button class="rz-btn" type="button" id="rzDeleteFromSettings">Delete my account</button></div>';
  var m=modal("Settings","Personalize your RIZORA experience.",body);
  m.querySelectorAll("[data-rz-settings-theme]").forEach(function(button){button.onclick=function(){var preference=button.getAttribute("data-rz-settings-theme");if(["system","white","black"].indexOf(preference)<0)return;try{localStorage.setItem("rizora_app_theme",preference);localStorage.setItem("rizora_profile_theme",preference);}catch(_){}if(window.RIZORA_SYNC_THEME)window.RIZORA_SYNC_THEME();else{var mode=preference==="black"?"dark":"light";document.documentElement.setAttribute("data-rizora-theme",mode);if(document.body)document.body.setAttribute("data-rizora-theme",mode);}m.querySelectorAll("[data-rz-settings-theme]").forEach(function(item){var active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-pressed",active?"true":"false");});};});
  m.querySelectorAll("[data-rz-settings-wallpaper]").forEach(function(button){button.onclick=function(){var mode=button.getAttribute("data-rz-settings-wallpaper"),root=document.documentElement;if(mode==="soft"){root.setAttribute("data-rizora-wallpaper","soft");if(document.body)document.body.setAttribute("data-rizora-wallpaper","soft");}else{root.removeAttribute("data-rizora-wallpaper");if(document.body)document.body.removeAttribute("data-rizora-wallpaper");}try{localStorage.setItem("rizora_app_wallpaper",mode==="soft"?"soft":"plain");}catch(_){}m.querySelectorAll("[data-rz-settings-wallpaper]").forEach(function(item){var active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-pressed",active?"true":"false");});};});
  m.querySelector("#rzDeleteFromSettings").onclick=deleteAccount;
  m.querySelector("#rzPrefSave").onclick=async function(){try{
    var updates={notifications:{}};m.querySelectorAll("[data-pref-notify]").forEach(function(x){updates.notifications[x.getAttribute("data-pref-notify")]=x.checked;});
    updates.personalizedFeed=m.querySelector("#rzPrefPersonalized").checked;updates.discoverable=m.querySelector("#rzPrefDiscoverable").checked;updates.showActivityStatus=m.querySelector("#rzPrefActivity").checked;updates.tagPolicy=m.querySelector("#rzTagPolicy").value;
    await api("/api/v2/preferences",{method:"PATCH",body:JSON.stringify(updates)});notify("Preferences saved.");close();
  }catch(e){notify(e.message);}};
}
async function security(){
  var s=await api("/api/v2/security/sessions"),sessions=s.sessions||[];
  var twoFactorEnabled=window.RIZORA_CURRENT_USER&&window.RIZORA_CURRENT_USER.twoFactorEnabled===true;
  var passwordCard='<div class="rz-modern-card"><div class="rz-kicker">PASSWORD</div><h3>Change your password</h3><form id="rzPasswordForm" class="rz-modern-form"><input name="currentPassword" type="password" class="rz-input" placeholder="Current password" required><input name="newPassword" type="password" class="rz-input" placeholder="New password" required><button class="rz-btn primary">Update password</button><div id="rzPasswordStatus"></div></form></div>';
  var twoFactorCard='<div class="rz-modern-card"><div class="rz-kicker">TWO-FACTOR</div><h3>Authenticator protection</h3><p class="rz-modern-note">Use an authenticator app to require a 6-digit code when signing in with your RIZORA password.</p>' +
    (twoFactorEnabled ?
      '<form id="rz2faDisableForm" class="rz-modern-form"><input name="currentPassword" type="password" class="rz-input" placeholder="Current password" required><input name="code" inputmode="numeric" class="rz-input" placeholder="6-digit authenticator code" required><button class="rz-btn" type="submit">Disable two-factor</button><div id="rz2faStatus"></div></form>' :
      '<form id="rz2faSetupForm" class="rz-modern-form"><input name="currentPassword" type="password" class="rz-input" placeholder="Current password" required><button class="rz-btn" type="submit">Start setup</button><div id="rz2faSecret"></div><input name="code" inputmode="numeric" class="rz-input" placeholder="Enter the 6-digit code from your authenticator" style="display:none"><button id="rz2faConfirm" class="rz-btn primary" type="button" style="display:none">Confirm and enable</button><div id="rz2faStatus"></div></form>') +
    '</div>';
  var sessionsCard='<div class="rz-modern-card"><div class="rz-kicker">SESSIONS</div><h3>Where your RIZORA account is signed in</h3><p class="rz-modern-note">Revoke old sessions after using a shared computer or changing your password.</p>' +
    sessions.map(function(x){return '<div class="rz-modern-row"><div><strong>'+(x.current?"Current session":"RIZORA session")+'</strong><span>Started '+new Date(x.createdAt).toLocaleString()+' - Expires '+new Date(x.expiresAt).toLocaleString()+'</span></div>'+(x.current?'':'<button class="rz-btn" data-rz-revoke="'+esc(x.id)+'">Revoke</button>')+'</div>';}).join("") +
    '<div class="rz-modern-actions"><button class="rz-btn" id="rzRevokeOthers">Revoke all other sessions</button></div></div>';
  var m=modal("Security","Password, two-factor authentication and active-session controls.",passwordCard+twoFactorCard+sessionsCard);
  var setupForm=m.querySelector("#rz2faSetupForm"),disableForm=m.querySelector("#rz2faDisableForm");
  if(setupForm){
    setupForm.onsubmit=async function(e){e.preventDefault();try{
      var d=await api("/api/v2/security/2fa/setup",{method:"POST",body:JSON.stringify({currentPassword:setupForm.currentPassword.value})});
      setupForm.dataset.secret=d.secret;
      m.querySelector("#rz2faSecret").innerHTML='<div class="rz-modern-note">Secret: <strong>'+esc(d.secret)+'</strong><br>Authenticator URI: <a href="'+esc(d.otpauthUri)+'" target="_blank" rel="noopener">Open URI</a></div>';
      setupForm.querySelector('[name="code"]').style.display="block";
      m.querySelector("#rz2faConfirm").style.display="inline-block";
      m.querySelector("#rz2faStatus").textContent="Setup generated. Add it to your authenticator, then enter the code.";
    }catch(err){m.querySelector("#rz2faStatus").textContent=err.message;}};
    m.querySelector("#rz2faConfirm").onclick=async function(){try{
      await api("/api/v2/security/2fa/confirm",{method:"POST",body:JSON.stringify({code:setupForm.querySelector('[name="code"]').value})});
      m.querySelector("#rz2faStatus").textContent="Two-factor authentication enabled.";
      if(window.RIZORA_CURRENT_USER) window.RIZORA_CURRENT_USER.twoFactorEnabled=true;
      setTimeout(security,700);
    }catch(err){m.querySelector("#rz2faStatus").textContent=err.message;}};
  }
  if(disableForm){
    disableForm.onsubmit=async function(e){e.preventDefault();try{
      await api("/api/v2/security/2fa/disable",{method:"POST",body:JSON.stringify({currentPassword:disableForm.currentPassword.value,code:disableForm.code.value})});
      m.querySelector("#rz2faStatus").textContent="Two-factor authentication disabled.";
      if(window.RIZORA_CURRENT_USER) window.RIZORA_CURRENT_USER.twoFactorEnabled=false;
      setTimeout(security,700);
    }catch(err){m.querySelector("#rz2faStatus").textContent=err.message;}};
  }
  m.querySelector("#rzPasswordForm").onsubmit=async function(e){e.preventDefault();var f=e.target,o=m.querySelector("#rzPasswordStatus");try{await api("/api/v2/security/password",{method:"POST",body:JSON.stringify({currentPassword:f.currentPassword.value,newPassword:f.newPassword.value})});f.reset();o.textContent="Password updated. Other sessions were signed out.";}catch(err){o.textContent=err.message;}};
  m.querySelectorAll("[data-rz-revoke]").forEach(function(b){b.onclick=async function(){try{await api("/api/v2/security/sessions/revoke",{method:"POST",body:JSON.stringify({sessionId:b.getAttribute("data-rz-revoke")})});security();}catch(e){notify(e.message);}};});
  m.querySelector("#rzRevokeOthers").onclick=async function(){try{await api("/api/v2/security/sessions/revoke",{method:"POST",body:JSON.stringify({allOther:true})});security();}catch(e){notify(e.message);}};
}
async function safety(){
  var b=await Promise.all([api("/api/v2/blocks"),api("/api/v2/mutes")]),blocks=b[0].users||[],mutes=b[1].users||[];

  var reportCreator='<div class="rz-modern-card"><div class="rz-kicker">REPORT A CREATOR</div><h3>Report an account</h3><form id="rzCreatorReportForm" class="rz-modern-form"><input class="rz-input" id="rzCreatorReportTarget" placeholder="@username" maxlength="40" required><select class="rz-input" id="rzCreatorReportReason"><option value="harassment">Harassment or bullying</option><option value="hate_or_abuse">Hate or abusive behaviour</option><option value="sexual_content">Sexual content</option><option value="violence">Violence or threats</option><option value="spam_or_scam">Spam or scams</option><option value="impersonation">Impersonation</option><option value="privacy">Privacy violation</option><option value="copyright">Copyright concern</option><option value="other">Other</option></select><textarea class="rz-input" id="rzCreatorReportDetails" maxlength="1200" placeholder="Add details (optional)"></textarea><button class="rz-btn primary" type="submit">Submit account report</button><div id="rzCreatorReportStatus" role="status"></div></form></div>';
  var body=reportCreator+'<div class="rz-modern-card"><div class="rz-kicker">SAFETY</div><h3>Block or mute a creator</h3><form id="rzRelationForm" class="rz-modern-actions"><input class="rz-input" id="rzRelationUser" placeholder="@username" required><select class="rz-input" id="rzRelationType"><option value="mutes">Mute</option><option value="blocks">Block</option></select><button class="rz-btn primary">Apply</button></form><p class="rz-modern-note">Blocked and muted creators are removed from your For You feed. Blocking also cancels the mute relationship.</p></div>'+
    '<div class="rz-modern-grid rz-modern-grid-2"><section class="rz-modern-card"><div class="rz-kicker">BLOCKED</div>'+(blocks.length?blocks.map(function(u){return '<div class="rz-modern-row"><div><strong>@'+esc(u.publicUsername||u.username)+'</strong><span>'+esc(u.displayName)+'</span></div><button class="rz-btn" data-rz-unblock="'+esc(u.publicUsername||u.username)+'">Unblock</button></div>';}).join(""):'<div class="rz-modern-note">No blocked creators.</div>')+'</section>'+
    '<section class="rz-modern-card"><div class="rz-kicker">MUTED</div>'+(mutes.length?mutes.map(function(u){return '<div class="rz-modern-row"><div><strong>@'+esc(u.publicUsername||u.username)+'</strong><span>'+esc(u.displayName)+'</span></div><button class="rz-btn" data-rz-unmute="'+esc(u.publicUsername||u.username)+'">Unmute</button></div>';}).join(""):'<div class="rz-modern-note">No muted creators.</div>')+'</section></div>';
  var m=modal("Safety Controls","Keep your feed useful and your space comfortable.",body);
  m.querySelector("#rzCreatorReportForm").onsubmit=async function(e){e.preventDefault();var status=m.querySelector("#rzCreatorReportStatus");try{var target=m.querySelector("#rzCreatorReportTarget").value.trim().replace(/^@/,"");await api("/api/v2/reports",{method:"POST",body:JSON.stringify({targetType:"user",targetId:target,reason:m.querySelector("#rzCreatorReportReason").value,details:m.querySelector("#rzCreatorReportDetails").value})});status.textContent="Report submitted. Our moderation team will review it.";m.querySelector("#rzCreatorReportForm").reset();}catch(error){status.textContent=error.message||"Your report could not be submitted.";}};
  m.querySelector("#rzRelationForm").onsubmit=async function(e){e.preventDefault();var key=m.querySelector("#rzRelationUser").value.trim().replace(/^@/,""),type=m.querySelector("#rzRelationType").value;try{await api("/api/v2/"+type+"/"+encodeURIComponent(key),{method:"POST",body:"{}"});safety();}catch(err){notify(err.message);}};
  m.querySelectorAll("[data-rz-unblock]").forEach(function(b){b.onclick=async function(){try{await api("/api/v2/blocks/"+encodeURIComponent(b.getAttribute("data-rz-unblock")),{method:"DELETE"});safety();}catch(e){notify(e.message);}};});
  m.querySelectorAll("[data-rz-unmute]").forEach(function(b){b.onclick=async function(){try{await api("/api/v2/mutes/"+encodeURIComponent(b.getAttribute("data-rz-unmute")),{method:"DELETE"});safety();}catch(e){notify(e.message);}};});
}

async function reportItem(targetType,targetId,summary,content){
  var reasons=[["harassment","Harassment or bullying"],["hate_or_abuse","Hate or abusive behaviour"],["sexual_content","Sexual content"],["violence","Violence or threats"],["spam_or_scam","Spam or scams"],["impersonation","Impersonation"],["privacy","Privacy violation"],["copyright","Copyright concern"],["other","Other"]];
  var preview=content?'<div class="rz-modern-note"><strong>Reported AI output</strong><p>'+esc(String(content).slice(0,700))+'</p></div>':'';var body='<form id="rzReportItemForm" class="rz-modern-form"><p class="rz-modern-note">Reporting: '+esc(summary||targetType)+' · Your report is private and sent to the moderation team.</p>'+preview+'<label class="rz-label" for="rzReportReason">Reason</label><select id="rzReportReason" class="rz-input">'+reasons.map(function(x){return '<option value="'+x[0]+'">'+x[1]+'</option>';}).join("")+'</select><label class="rz-label" for="rzReportDetails">Details (optional)</label><textarea id="rzReportDetails" class="rz-input" maxlength="1200" placeholder="Describe the issue and add relevant context."></textarea><button class="rz-btn primary" type="submit">Submit report</button><div id="rzReportItemStatus" role="status"></div></form>';
  var m=modal("Report "+(targetType==="user"?"creator":"content"),"Help keep RIZORA safe and respectful.",body);
  m.querySelector("#rzReportItemForm").onsubmit=async function(e){e.preventDefault();var status=m.querySelector("#rzReportItemStatus");try{await api("/api/v2/reports",{method:"POST",body:JSON.stringify({targetType:targetType,targetId:targetId,reason:m.querySelector("#rzReportReason").value,details:m.querySelector("#rzReportDetails").value,content:targetType==="ai_output"?String(content||"").slice(0,700):undefined})});status.textContent="Report submitted. Our moderation team will review it.";setTimeout(close,900);}catch(error){status.textContent=error.message||"The report could not be submitted.";}}
}
async function moderation(){
  try{
    var data=await api("/api/v2/admin/reports"),reports=data.reports||[];
    var body=reports.length?reports.map(function(r){
      var target=r.target?(r.target.displayName+" (@"+r.target.username+")"):r.targetSummary;
      return '<article class="rz-modern-card"><div class="rz-kicker">'+esc(r.targetType)+' · '+esc(r.status)+'</div><h3>'+esc(target||r.targetId)+'</h3><p class="rz-modern-note">Reason: '+esc(r.reason.replace(/_/g," "))+' · Reported '+esc(new Date(r.createdAt).toLocaleString())+'</p><p>'+esc(r.details||r.targetSummary||"No additional details supplied.")+'</p><p class="rz-modern-note">From: '+esc(r.reporter&&("@"+r.reporter.username)||"Deleted account")+'</p><div class="rz-modern-actions"><button class="rz-btn" data-report-review="reviewing" data-report-id="'+esc(r.id)+'">Mark reviewing</button><button class="rz-btn" data-report-review="dismissed" data-report-id="'+esc(r.id)+'">Dismiss</button>'+(r.targetType==="post"||r.targetType==="comment"||r.targetType==="message"?'<button class="rz-btn" data-report-review="remove_content" data-report-id="'+esc(r.id)+'">Remove content</button>':r.targetType==="ai_output"?'<button class="rz-btn" data-report-review="escalate_ai" data-report-id="'+esc(r.id)+'">Escalate AI safety</button>':'')+(r.targetType==="ai_output"?'':'<button class="rz-btn" data-report-review="warn_user" data-report-id="'+esc(r.id)+'">Warn creator</button>')+(window.RIZORA_CURRENT_USER&&window.RIZORA_CURRENT_USER.role==="super_admin"&&r.targetType!=="ai_output"?'<button class="rz-btn" data-report-review="restrict_user" data-report-id="'+esc(r.id)+'">Restrict posting</button>':'')+'</div></article>';
    }).join(""):'<div class="rz-modern-card">No community reports are waiting for review.</div>';
    var m=modal("Community reports","Review reported accounts and content, then record the action taken.",body);
    m.querySelectorAll("[data-report-review]").forEach(function(button){button.onclick=async function(){button.disabled=true;try{await api("/api/v2/admin/reports/"+encodeURIComponent(button.getAttribute("data-report-id")),{method:"PATCH",body:JSON.stringify({decision:button.getAttribute("data-report-review")})});moderation();}catch(error){button.disabled=false;notify(error.message);}};});
  }catch(error){notify(error.message);}
}

async function deleteAccount(){
  var user=window.RIZORA_CURRENT_USER||{},body='<div class="rz-modern-card"><div class="rz-kicker">PERMANENT ACTION</div><h3>Delete your RIZORA account</h3><p class="rz-modern-note">Your profile, posts, messages and associated account data will be removed. Financial or security records may be retained where required by law. We will email a confirmation code before anything is deleted.</p><form id="rzDeleteAccountForm" class="rz-modern-form"><label class="rz-label" for="rzDeleteAccountUsername">Confirm your username</label><input class="rz-input" id="rzDeleteAccountUsername" required value="'+esc(user.username||"")+'" autocomplete="username"><button class="rz-btn primary" id="rzDeleteAccountRequest" type="submit">Email me a confirmation code</button><div id="rzDeleteAccountCodeWrap" hidden><label class="rz-label" for="rzDeleteAccountCode">Email confirmation code</label><input class="rz-input" id="rzDeleteAccountCode" inputmode="numeric" maxlength="6" placeholder="6-digit code"><button class="rz-btn primary" id="rzDeleteAccountConfirm" type="button">Permanently delete my account</button></div><div id="rzDeleteAccountStatus" role="status"></div></form><p class="rz-modern-note">Cannot access your account? Use the public <a href="/delete-account" target="_blank" rel="noopener">account deletion page</a>.</p></div>';
  var m=modal("Delete account","Confirm by email before permanent deletion.",body),requestId="";
  m.querySelector("#rzDeleteAccountForm").onsubmit=async function(e){e.preventDefault();var button=m.querySelector("#rzDeleteAccountRequest"),status=m.querySelector("#rzDeleteAccountStatus");button.disabled=true;try{var d=await api("/api/account-deletion/request",{method:"POST",body:JSON.stringify({username:m.querySelector("#rzDeleteAccountUsername").value.trim()})});requestId=d.requestId;m.querySelector("#rzDeleteAccountCodeWrap").hidden=false;status.textContent=d.message;}catch(error){status.textContent=error.message||"The verification code could not be sent.";}finally{button.disabled=false;}};
  m.querySelector("#rzDeleteAccountConfirm").onclick=async function(){var button=this,status=m.querySelector("#rzDeleteAccountStatus"),code=m.querySelector("#rzDeleteAccountCode").value.trim();if(!requestId||!/^\d{6}$/.test(code)){status.textContent="Enter the 6-digit email code.";return;}if(!window.confirm("This permanently deletes your account and cannot be undone. Continue?"))return;button.disabled=true;try{await api("/api/account-deletion/confirm",{method:"POST",body:JSON.stringify({requestId:requestId,code:code})});status.textContent="Your RIZORA account has been deleted.";setTimeout(function(){close();location.href="/";},900);}catch(error){status.textContent=error.message||"Account deletion could not be completed.";}finally{button.disabled=false;}};
}
async function exportData(){
  try{var d=await api("/api/v2/data/export"),blob=new Blob([JSON.stringify(d.data,null,2)],{type:"application/json"}),name="rizora-data-export-"+new Date().toISOString().slice(0,10)+".json";if(window.RIZORA_DOWNLOAD&&window.RIZORA_DOWNLOAD.blob)window.RIZORA_DOWNLOAD.blob(blob,name,"account-export");else{var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);}notify("Your RIZORA data export is ready.");}catch(e){notify(e.message);}
}
function inject(){
  var aside=document.querySelector(".rz-sidebar"),nav=aside&&aside.querySelector(".rz-nav");
  if(aside&&nav&&!document.getElementById("rzModernControls")){
    var box=document.createElement("div");box.id="rzModernControls";box.className="rz-modern-tools";
    box.innerHTML='<div class="rz-enterprise-heading">ACCOUNT CONTROLS</div><button class="rz-btn" data-modern="preferences">Preferences</button><button class="rz-btn" data-modern="security">Security</button><button class="rz-btn" data-modern="safety">Safety & Privacy</button><button class="rz-btn" data-modern="export">Export my data</button><button class="rz-btn" data-modern="delete">Delete my account</button>'+((window.RIZORA_CURRENT_USER&&["super_admin","admin"].includes(window.RIZORA_CURRENT_USER.role))?'<button class="rz-btn" data-modern="moderation">Community reports</button>':'');
    aside.appendChild(box);
    box.querySelector('[data-modern="preferences"]').onclick=preferences;
    box.querySelector('[data-modern="security"]').onclick=security;
    box.querySelector('[data-modern="safety"]').onclick=safety;
    box.querySelector('[data-modern="export"]').onclick=exportData;
    box.querySelector('[data-modern="delete"]').onclick=deleteAccount;
    var moderationButton=box.querySelector('[data-modern="moderation"]');if(moderationButton)moderationButton.onclick=moderation;
  }
  if(!document.getElementById("rzModernFloat")){
    var f=document.createElement("button");f.id="rzModernFloat";f.className="rz-modern-float";f.textContent="Controls";f.onclick=preferences;document.body.appendChild(f);
  }
}
window.RIZORA_CONTROL_CENTER={preferences:preferences,security:security,safety:safety,exportData:exportData,moderation:moderation,report:reportItem,deleteAccount:deleteAccount};
setTimeout(inject,300);setInterval(inject,1400);
})();

