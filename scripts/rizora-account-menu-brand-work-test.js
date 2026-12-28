"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const core=read("rizora-v2.js");
const server=read("server.js");
const worker=read("service-worker.js");
const index=read("index.html");
const info=read("info.html");
const verification=read("verification.html");
const verificationMirror=read("www/verification/index.html");
const experience=read("rizora-v2-creator-experience.css");
const work=read("work-with-rizora.html");
const vercel=JSON.parse(read("vercel.json"));
const sitemap=read("sitemap.xml");
const packageJson=JSON.parse(read("package.json"));
const notifications=read("rizora-snap-notifications.js");
const manifest=JSON.parse(read("manifest.json"));

assert.ok(core.includes('function openRizoraAccountMenu(anchor)'),"The signed-in avatar must open a real account menu.");
assert.ok(core.includes('aria-haspopup="menu"')&&core.includes('data-rz-account-action="settings"'),"The account dropdown must expose accessible menu actions.");
assert.ok(core.includes('id="rzProfileMore"')&&core.includes('openRizoraAccountMenu(profileMore)'),"The Profile screen must provide a More menu entry.");
assert.ok(core.includes('data-rz-account-action="logout"')&&core.includes('function renderLogoutConfirmation()'),"The account menu must ask for confirmation before signing out.");
assert.ok(core.includes("Log out of RIZORA?")&&core.includes('await api("/api/auth/logout",{method:"POST",body:"{}"})'),"Sign-out must call the authenticated logout endpoint after confirmation.");
assert.ok(core.includes('setRizoraAuthToken("");rizoraCsrfToken="";window.RIZORA_CSRF_TOKEN=""')&&core.includes('location.replace("/login")'),"Successful logout must clear local auth state and return to sign-in.");
assert.ok(core.includes('$("rzTopProfile").onclick=function(){openRizoraAccountMenu($("rzTopProfile"));}')&&core.includes('$("rzMiniProfile").onclick=function(){openRizoraAccountMenu($("rzMiniProfile"));}'),"Both top-bar and sidebar account controls must open the dropdown.");
assert.ok(!core.includes("/rizora-mark.webp"),"Core app and NOIR messages must not display the retired WebP logo.");
const aiMarkup=core.slice(core.indexOf("function aiMessageMarkup("),core.indexOf("function noirRecentKey("));
assert.ok(aiMarkup.includes("/assets/rizora-r-emblem.svg?v=20261228-brand-v2")&&!aiMarkup.includes("rizora-mark.webp"),"NOIR message identity must use the current RIZORA emblem.");
assert.ok(core.includes('href="/work-with-rizora.html">Work with RIZORA</a>')&&!core.includes('mailto:official@rizora.com.ng?subject=Work%20with%20RIZORA">Work with RIZORA'),"Work with RIZORA must open the new destination, not stop at a mailto link.");

for(const [name,html] of [["Info Hub",info],["Verification page",verification],["Verification mirror",verificationMirror]]){
  assert.ok(html.includes("/assets/rizora-r-emblem.svg?v=20261228-brand-v2"),name+" must show the current RIZORA emblem.");
  assert.ok(!html.includes("rizora-cover.png")&&!html.includes("/rizora-mark.webp"),name+" must not retain the old logos.");
}
assert.ok(verification.includes("getVerificationCsrfToken()")&&verification.includes('"X-CSRF-Token":csrfToken'),"Verification submissions must include a valid CSRF token.");
assert.ok(verification.includes('res.status===403')&&verification.includes('res.headers.get("X-RIZORA-CSRF-Token")'),"Verification must retry once with a fresh server-issued CSRF token.");
assert.ok(verification.includes("requestCard.replaceChildren()")&&!verification.includes("requestCard.innerHTML"),"Verification status must be rendered as text, not injected HTML.");
assert.ok(verificationMirror.includes("getVerificationCsrfToken()")&&verificationMirror.includes("requestCard.replaceChildren()"),"The mirrored verification page must receive the same security and rendering fixes.");

assert.ok(work.includes("Work with RIZORA.")&&work.includes("official@rizora.com.ng"),"The collaboration page must clearly identify RIZORA and its official contact address.");
assert.ok(work.includes('id="copyEmail"')&&work.includes("navigator.clipboard.writeText")&&work.includes("fallbackCopy()"),"The contact address must be copyable with a browser fallback.");
assert.ok(work.includes('href="mailto:official@rizora.com.ng?subject=Work%20with%20RIZORA'),"The collaboration page must offer a pre-addressed enquiry action.");
assert.ok(server.includes('"work-with-rizora.html"')&&server.includes('requestedPath === "/work-with-rizora"'),"The static server must expose the collaboration route.");
assert.ok(vercel.rewrites.some(rule=>rule.source==="/work-with-rizora"&&rule.destination==="/work-with-rizora.html"),"Vercel must rewrite the clean collaboration route.");
assert.ok(sitemap.includes("https://rizora.com.ng/work-with-rizora"),"The collaboration page must be included in the sitemap.");
assert.ok(worker.includes("v126-messages-groups-studio")&&worker.includes('"/work-with-rizora.html"'),"The new page must be available to the PWA shell.");
assert.ok(worker.includes("/assets/rizora-r-emblem.svg?v=20261228-brand-v3")&&!worker.includes("/rizora-mark.webp")&&!worker.includes("/rizora-icon-32.png")&&!worker.includes("/assets/logo-neon.png"),"The PWA must precache the current emblem, not the retired logo.");
assert.ok(experience.includes(".rz-account-menu-card")&&experience.includes(".rz-account-menu-confirm-actions"),"The account dropdown and sign-out confirmation must be styled.");
assert.ok(index.includes("rizora-v2.js?v=20261228-messages-groups-v2")&&index.includes("rizora-v2-creator-experience.css?v=20261228-messages-glass-studio-v2")&&index.includes("manifest.json?v=20261228-brand-v3")&&index.includes("rizora-snap-notifications.js?v=20261228-current-brand"),"The main app must load the cache-busted account and brand fixes.");
assert.ok(packageJson.scripts.test.includes("rizora-account-menu-brand-work-test.js"),"This regression test must be part of npm test.");


assert.equal(manifest.icons[0].src,"/assets/rizora-r-emblem.svg?v=20261228-brand-v3","Installed RIZORA apps must use the current emblem.");
assert.equal(manifest.icons[0].type,"image/svg+xml","Installed app icon type must match the current SVG emblem.");
assert.ok(notifications.includes('DEFAULT_AVATAR="/assets/rizora-r-emblem.svg?v=20261228-brand-v3"'),"Message notifications must never fall back to the retired icon.");
assert.ok(notifications.includes('badge:"/assets/rizora-r-emblem.svg?v=20261228-brand-v3"'),"System notification badges must use the current emblem.");
assert.ok(!notifications.includes("/rizora-icon-32.png"),"Message notifications must not reference the retired icon.");
assert.ok(notifications.includes("rizora-mark\\.webp")&&notifications.includes("return DEFAULT_AVATAR"),"Notification avatars must reject legacy RIZORA logo URLs even when passed by callers.");
assert.ok(info.includes('href="/work-with-rizora.html"'),"Info Hub collaboration navigation must resolve directly to the page file.");

console.log("RIZORA account menu/logout, message branding, Verification CSRF and Work with RIZORA: PASS");
