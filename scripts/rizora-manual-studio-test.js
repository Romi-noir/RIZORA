"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");

function read(name) {
  return fs.readFileSync(path.join(root,name),"utf8");
}

const studioPage=read("rizora-v2-studio-page.js");
const studioTools=read("rizora-v2-studio-tools.js");
const daw=read("rizora-v2-studio-daw.js");
const musicUi=read("rizora-v2-music-ui.js");
const musicBackend=read("rizora-v2-music.js");
const mediaBackend=read("rizora-v2-media-backend.js");

assert.ok(studioPage.includes("function manualCard()"),"The beat creator must present a real Manual Studio entry.");
assert.ok(studioPage.includes('data-action="manual-open"'),"Manual Studio must have a working open action.");
assert.ok(studioPage.includes('id="rzsManualAudioFile"'),"Manual Studio must allow importing audio from the device.");
assert.ok(studioPage.includes("window.RIZORA_STUDIO_DAW.importAudio(file)"),"Imported files must be passed into the DAW.");
assert.ok(studioPage.includes('id="rzsGenerationMode"'),"Creators must be able to choose instrumentals or full songs.");
assert.ok(studioPage.includes('id="rzsSongLyrics"'),"Full-song generation must accept editable lyrics.");
assert.ok(studioPage.includes('/api/music/write-lyrics'),"NOIR lyric drafting must be wired to the backend.");
assert.ok(studioPage.includes("/api/music/generate-audio-status?jobId="),"The NOIR page must poll queued audio jobs before reporting failure.");
assert.ok(!studioPage.includes('card("organic"'),"The pre-rendered Organic player must be removed.");
assert.ok(!/RIZORA ORGANIC|Organic beat|Organic still works|Organic WAV/i.test(studioPage),"The old Organic mode must not appear in the user-facing Studio page.");

assert.ok(daw.includes("importAudio:function(file)"),"The DAW must expose device-audio import.");
assert.ok(daw.includes("Math.min(64,Number(value.bars)||4)"),"Manual sessions must support arrangements longer than an 8-bar loop.");
assert.ok(daw.includes('<option value="64">64 bars</option>'),"Creators must be able to choose up to 64 bars.");
assert.ok(daw.includes('data-rzda-action="add-drums"'),"Manual Studio must include a drum machine.");
assert.ok(daw.includes('data-rzda-action="add-instrument"'),"Manual Studio must allow instrument tracks.");
assert.ok(daw.includes('data-rzda-action="export"'),"Manual Studio must export a WAV master.");
assert.ok(daw.includes("function exportMix()"),"WAV mixdown must be implemented.");
assert.ok(daw.includes("IndexedDB")||daw.includes("indexedDB"),"Local audio sessions must persist their imported source media.");

assert.ok(!/Organic autotune|Organic master|Organic align|Organic pitch correction|Organic alignment|organicBeat/i.test(studioTools),"Legacy Organic labels and procedural beat fallback must be removed from Voice Tools.");
assert.ok(studioTools.includes("Studio autotune"),"Local voice processing must be labelled Studio autotune.");
assert.ok(studioTools.includes("Studio master"),"Local voice mastering must be labelled Studio master.");
assert.ok(studioTools.includes("Manual Studio"),"Voice alignment guidance must direct users to the manual production workspace.");

assert.ok(musicUi.includes('value="minimax_music_3"'),"Music Studio must offer complete vocal-song generation.");
assert.ok(musicUi.includes('value="ace_step_song"'),"Music Studio must offer ACE-Step lyrics-to-song generation.");
assert.ok(musicUi.includes("/api/music/write-lyrics"),"Music Studio must let NOIR draft lyrics.");
assert.ok(musicUi.includes("pollCount<300"),"The Music Studio poller must allow long-form song generation.");
assert.ok(musicBackend.includes('path==="/api/music/write-lyrics"'),"The backend must expose the NOIR lyric endpoint.");
assert.ok(musicBackend.includes('type==="fal_music_audio"'),"The backend must track jobs for both instrumental and song models.");
assert.ok(mediaBackend.includes("MAX_GENERATED_AUDIO_BYTES = 64 * 1024 * 1024"),"Full-length generated WAV songs must be allowed into media storage.");

console.log("RIZORA Manual Studio and full-song UI tests: PASS");
