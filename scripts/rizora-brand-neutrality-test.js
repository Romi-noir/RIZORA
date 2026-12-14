"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const info = read("info.html");
const index = read("index.html");
const studioPage = read("rizora-v2-studio-page.js");
const musicUi = read("rizora-v2-music-ui.js");
const musicServices = read("rizora-v2-music-services.js");
const core = read("rizora-v2.js");
const suite = read("rizora-v2-suite.js");
const mediaTools = read("rizora-v2-community-fixes.js");
const eventUi = read("rizora-v2-events-ui.js");
const enterpriseUi = read("rizora-v2-enterprise-ui.js");
const enterprise = read("rizora-v2-enterprise.js");

function section(source, id, nextId) {
  const start = source.indexOf('<section id="' + id + '"');
  assert.notEqual(start, -1, "Info Hub section is present: " + id);
  const end = nextId ? source.indexOf('<section id="' + nextId + '"', start + 1) : -1;
  assert.ok(!nextId || end > start, "Info Hub section boundary is present: " + nextId);
  return source.slice(start, end > start ? end : source.length);
}

const pillars = section(info, "pillars", "handles");
const handles = section(info, "handles", "founder");
const founder = section(info, "founder", "tech");
const architecture = section(info, "tech", "legal");

assert.doesNotMatch(pillars, /BandLab|Audius|Spotify|TikTok|Snapchat|WhatsApp/i,
  "RIZORA feature descriptions must describe RIZORA, not compare it with other brands.");
assert.doesNotMatch(founder, /TikTok|Instagram|GitHub|Twitter|tiktok\.com|instagram\.com|github\.com|x\.com/i,
  "The founder spotlight must not advertise unrelated third-party platforms.");
assert.doesNotMatch(architecture, /Vercel|Render|Resend|Cloudflare|Cloudinary|Supabase/i,
  "Public infrastructure copy must not promote implementation vendors.");
assert.ok(handles.includes("https://www.instagram.com/rizora.hq") &&
          handles.includes("@rizora.hq") &&
          handles.includes("https://www.tiktok.com/@official_rizora.hq") &&
          handles.includes("https://x.com/Rizora_hq"),
  "The official RIZORA handles remain available.");
assert.ok(!handles.includes("https://www.instagram.com/rizora.com.ng") && !handles.includes("<div class=\"rz-handle-sub\">@rizora.com.ng</div>"), "The stale Instagram handle is not displayed.");

assert.doesNotMatch(musicUi, /ACE-Step|ACE_STEP_API_URL/i, "Studio UI must not expose provider branding or configuration keys.");
assert.doesNotMatch(studioPage, /Audius tracks/i,
  "RIZORA PLAY search copy must remain provider-neutral.");
for (const oldLabel of [
  "TikTok hook",
  "Instagram Reel",
  "YouTube Short",
  "Snapchat Spotlight",
  "TikTok / CapCut",
  "Audius</label>",
  "Apple Music</label>",
  "YouTube Music</label>",
  "TikTok Music</label>"
]) {
  assert.ok(!musicUi.includes(oldLabel), "Music Studio must not display third-party brand label: " + oldLabel);
}
for (const neutralLabel of [
  "External audio catalogue",
  "Music stores",
  "Video and audio services",
  "Short-form audio services",
  "Short-form video services"
]) {
  assert.ok(musicUi.includes(neutralLabel), "Music Studio neutral label is missing: " + neutralLabel);
}
assert.ok(!musicServices.includes('providerName: "Audius"') &&
          !musicServices.includes('providerName: "Jamendo"') &&
          (musicServices.match(/providerName: "External audio catalogue"/g) || []).length >= 2,
  "External track credits retain neutral source wording without provider promotion.");

const boostSelect = core.match(/<select id='boostPlatform' class='rz-input'>([\s\S]*?)<\/select>/);
assert.ok(boostSelect, "Creator Boost channel selector remains available.");
const boostLabels = boostSelect[1].replace(/value='[^']*'/g, "");
assert.doesNotMatch(boostLabels, /TikTok|Instagram|YouTube|Facebook|<option>x<\/option>/i,
  "Creator Boost uses generic visible channel labels.");
assert.ok(boostSelect[1].includes("value='tiktok'") &&
          boostSelect[1].includes("value='instagram'") &&
          boostSelect[1].includes("value='youtube'"),
  "Creator Boost retains compatible internal platform values.");
assert.doesNotMatch(core, /Cloudflare security check|Cloudflare check|Turnstile site key|Cloudflare dashboard|RIZORA Render service/i,
  "Visible security-verification messages must use RIZORA-neutral wording.");

assert.doesNotMatch(suite, /placeholder="TikTok|placeholder="TikTok \/ Instagram|TikTok \/ CapCut/i,
  "Creator Suite campaign forms must not display external platform brand lists.");
assert.ok(suite.includes("Short-form video, photo sharing, video channels") &&
          suite.includes("value=\"tiktok\">Short-form video"),
  "Creator Suite keeps generic channel labels and stable internal values.");
assert.doesNotMatch(mediaTools, /AIAPI-Pro|Pollinations/, "Image/video generation status copy must use RIZORA names.");
assert.ok(!eventUi.includes("YouTube / Zoom"), "Event streaming input must use generic external-stream copy.");
assert.doesNotMatch(enterpriseUi, /Paystack/, "Payment interface must use RIZORA-neutral secure-checkout wording.");
assert.doesNotMatch(suite, /Paystack|Provider:/, "Premium billing copy must not advertise payment providers.");
assert.doesNotMatch(enterprise, /Paystack is not configured/i, "Payment error copy must stay neutral.");
assert.ok(!suite.includes("https://www.tiktok.com/@romi.noir"),
  "The RIZORA creator shortcut points to the RIZORA creator profile, not an external platform.");
assert.ok(!index.includes(">TikTok @romi.noir</a>"),
  "The public RIZORA landing copy does not promote a non-RIZORA platform.");

console.log("RIZORA third-party brand neutrality tests: PASS");
