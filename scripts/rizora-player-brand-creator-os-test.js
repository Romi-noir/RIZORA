"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const player=read("rizora-v2-player.js");
const core=read("rizora-v2.js");
const musicUi=read("rizora-v2-music-ui.js");
const music=read("rizora-v2-music.js");
const musicServices=read("rizora-v2-music-services.js");
const layout=read("rizora-v2-layout-repair.css");
const playerCss=read("rizora-v2-player-responsive.css");
const landingCss=read("rizora-v2-landing-mobile.css");
const index=read("index.html");
const sw=read("service-worker.js");
const server=read("server.js");

assert.ok(player.includes("/api/music/search"),"Keep the read-only streaming endpoint wired to the player.");
assert.match(server,/if \(!\(providerAuthEnabled && user\.supabaseId && supabaseAuthCaptchaEnabled\)\) \{\s*try \{\s*await verifyTurnstile\(body\.turnstileToken, getRequestIP\(req\)\);/,"Password login must verify the single-use Cloudflare token directly unless Supabase CAPTCHA is explicitly enabled for the same widget.");
assert.match(server,/signInWithPassword\(providerIdentity, password, supabaseAuthCaptchaEnabled \? body\.turnstileToken : undefined\)/,"Do not forward Cloudflare's single-use token to Supabase when Supabase CAPTCHA is disabled.");
assert.ok(player.includes("function trackAttributionHtml")&&player.includes("providerTrackUrl")&&player.includes("copyrightNotice")&&player.includes("licenseLabel"),"Track credits, source backlinks and licence details must remain available.");
assert.ok(player.includes('<details class="rzp-track-credit"><summary>Credits &amp; licensing</summary>')&&player.includes("var license=trackAttributionHtml(track)"),"Credits must be tucked into a collapsed disclosure in track details, not displayed in the normal player.");
assert.doesNotMatch(player.slice(player.indexOf("function renderTracks"),player.indexOf("function shuffleArray")),/trackAttributionHtml\(track\)/,"Search results and queue rows must not show provider or licence attribution inline.");
assert.doesNotMatch(player.slice(player.indexOf("function renderNow"),player.indexOf("function userGetsAdFree")),/trackAttributionHtml\(track\)/,"The now-playing and dock rows must not show provider or licence attribution inline.");
assert.ok(music.includes("handleRizoraMusicServices")&&musicServices.includes('path === "/api/music/audius/search"')&&musicServices.includes("https://api.audius.co/v1/tracks/search"),"Keep one normalized, rights-aware Audius search handler for the player and legacy API route.");
assert.doesNotMatch(player,/Audius|Jamendo|LRCLIB|MusicBrainz/i,"The public player source must contain no music-provider branding.");
assert.ok(player.includes('source==="external"')&&player.includes('"/api/music/search?q="'),"All external catalogue streams must use the unified RIZORA API without provider names.");
assert.ok(core.includes('id="rzpLyrics"')&&core.includes('id="rzpMetadata"')&&player.includes('/api/music/lyrics?')&&player.includes('/api/music/metadata/search?'),"Lyrics and track details must be active inside RIZORA PLAY.");
assert.ok(playerCss.includes(".rzp-detail-panel")&&playerCss.includes(".rzp-lyric-line.active"),"Lyrics and metadata panels must have responsive styles.");
for(const [name,source] of [["player",player],["public shell",core],["music studio",musicUi]]){
  assert.doesNotMatch(source,/Audius results|No Audius tracks|Audius search|Searching RIZORA and Audius|No matching RIZORA or Audius|Playing from Audius|· Audius/i,name+" must not show provider-branded player copy.");
}
for(const [name,source] of [["player",player],["public shell",core],["music studio",musicUi],["player styles",playerCss]]){
  assert.doesNotMatch(source,/Jamendo|MusicBrainz|LRCLIB/i,name+" must not render external catalogue names or logos in RIZORA PLAY.");
}
assert.ok(player.includes("Playing from RIZORA streaming."),"Streaming playback must use RIZORA status copy.");
assert.ok(player.includes("Search RIZORA releases and music tracks."),"Player search must use RIZORA-branded caption copy.");
assert.ok(musicUi.includes("Music search and playback are available in RIZORA PLAY."),"Music Studio help copy must use RIZORA branding.");
assert.ok(layout.includes(".rz-public-carousel{display:none}"),"Keep the landing carousel hidden on larger screens.");
assert.doesNotMatch(layout,/#rzPublicLanding \.rz-public-stage,#rzPublicLanding \.rz-public-proof,#rzPublicLanding \.rz-public-feature-section,#rzPublicLanding \.rz-public-trust,#rzPublicLanding \.rz-public-cta,#rzPublicLanding \.rz-public-footer\{display:none!important\}/,"Do not hide the landing feature sections or supporting sections.");
assert.ok(landingCss.includes("#rzPublicLanding .rz-public-feature-section")&&landingCss.includes("display: flex !important"),"Mobile landing feature sections must be visible.");
assert.ok(landingCss.includes("#rzPublicLanding .rz-public-carousel")&&landingCss.includes("display: none !important"),"Keep the mobile carousel hidden so the four feature tiles can breathe.");
assert.ok(core.includes('eyebrow:"CREATOR OS"')&&!core.includes('eyebrow:"CREATOR GROWTH"'),"The Creator OS label must not be mislabeled Creator Growth.");
assert.ok(playerCss.includes(".rzp-shell")&&playerCss.includes(".rzp-track-row")&&playerCss.includes(".rzp-dock"),"Supplied responsive RIZORA PLAY player layouts must be present.");
assert.ok(playerCss.includes(".rzp-track-credit")&&playerCss.includes(".rzp-track-main-wrap"),"Provider and licence attribution must remain readable in the responsive player.");
assert.ok(playerCss.includes("#rzsMusicPlayer .rzp-search")&&playerCss.includes("border-radius: 16px !important")&&playerCss.includes("height: 64px !important")&&playerCss.includes("box-shadow: none !important")&&playerCss.includes("#353535"),"RIZORA PLAY search must match the neutral rounded reference without a purple focus ring.");
assert.ok(core.includes('class="rzp-search"><span class="rzp-search-icon"'),"Search icon should be styled independently from the input text.");
assert.ok(index.includes("/rizora-v2-player-responsive.css?v=20261212-credits-collapsed")&&index.includes("/rizora-v2-landing-mobile.css?v=20261218-system-white-glass-select"),"Keep the responsive player stylesheet and restore the previous dedicated mobile landing layout.");
assert.ok(index.includes("/rizora-v2-player.js?v=20261223-creator-workspace-live-ai")&&index.includes("/rizora-v2.js?v=20261223-private-voice-history-ui-v2"),"Updated player and public shell scripts must be cache-busted.");
assert.ok(sw.includes("rizora-v2-shell-v111-your-studio-system-mark-controls")&&sw.includes("rizora-v2-player-responsive.css")&&sw.includes("rizora-v2-landing-mobile.css"),"Service worker must cache the current mobile landing shell and responsive player.");
console.log("RIZORA player branding and Creator OS landing tests: PASS");
