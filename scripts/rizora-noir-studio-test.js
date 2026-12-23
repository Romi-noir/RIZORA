"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

const studioPage = read("rizora-v2-studio-page.js");
const studioTools = read("rizora-v2-studio-tools.js");
const studioDaw = read("rizora-v2-studio-daw.js");
const musicBackend = read("rizora-v2-music.js");
const musicEngine = read("rizora-ace-step.js");
const server = read("server.js");

assert.ok(studioPage.includes("Manual Production"), "Manual Production should be the user-facing hands-on workspace.");
assert.ok(studioPage.includes("data-rzs-open-manual-production"), "Song creation screen should open the Manual Production desk.");
assert.ok(studioPage.includes("noir-song-pro") && studioPage.includes("noir-lyrics") && studioPage.includes("noir-fast"), "The song creator should expose all supported NOIR engines.");
assert.ok(studioPage.includes("Generate full song"), "Full song generation should be the default creator action.");
assert.ok(studioPage.includes("generate-audio-status?jobId="), "NOIR UI must poll queue jobs before reporting generated audio.");
assert.ok(studioPage.includes("rzsLyricsInput"), "Creators should be able to provide their own lyrics.");
assert.ok(!studioPage.includes("AI beat unavailable"), "The queue-start response must not be treated as an unavailable AI beat.");
assert.doesNotMatch(studioPage, /RIZORA ORGANIC|Organic beat|Organic alignment|Organic still works/i, "The Studio page should not label manual creation as Organic.");

assert.ok(studioTools.includes("rzsAlignOffset"), "Manual vocal alignment must expose a real timing offset control.");
assert.ok(studioTools.includes("data-tool=\"align-manual\""), "Manual alignment action should be wired.");
assert.ok(studioTools.includes("Import a beat or export one from Manual Production"), "Mixing must require an actual beat source.");
assert.ok(studioTools.includes("Pitch correction") && studioTools.includes("Master track"), "Local voice processing should be labelled accurately.");
assert.ok(studioTools.includes("async function secureFetch") && studioTools.includes("RIZORA_CSRF_HEADERS"), "Studio media and processing requests must use the authenticated CSRF flow.");
assert.ok(studioTools.includes('await musicApi("/api/music/distribute"'), "Studio release publishing must use the shared authenticated API helper.");
assert.ok(studioPage.includes('X-RIZORA-CSRF-Token'), "Cover generation must retry once with a refreshed CSRF token.");
assert.ok(!studioTools.includes("Organic align") && !studioTools.includes("AI ARRANGEMENT"), "Obsolete Organic/AI arrangement labels must be removed.");
assert.ok(studioDaw.includes("data-rzda-action=\"add-drums\"") && studioDaw.includes("data-rzda-action=\"add-instrument\""), "Manual Production must support drums and instrument tracks.");
assert.ok(studioDaw.includes("data-rzda-action=\"export\"") && studioDaw.includes("data-rzda-action=\"toggle-step\""), "Manual Production must support step programming and WAV export.");

assert.ok(musicBackend.includes("/api/music/generate-audio-status"), "The backend must expose job polling.");
assert.ok(musicBackend.includes("modelId:submitted.modelId"), "Queued generations must remember the selected engine.");
assert.ok(musicEngine.includes("fal-ai/minimax-music/v2.6"), "The complete song engine must route to the verified full-song model.");
assert.ok(musicEngine.includes("lyrics_optimizer"), "The full-song model should draft lyrics when none are supplied.");
assert.ok(server.includes("fal-ai/flux-2/klein/9b"), "NOIR cover art must have a FAL_KEY-backed image fallback.");
assert.ok(server.includes('imageConfigured:Boolean(String(process.env.POLLINATIONS_API_KEY || process.env.FAL_KEY || "").trim())'),"AI media status should recognize the FAL image fallback key.");
assert.ok(server.includes('generateMusicAI: async function(options)')&&server.includes('responseMimeType:"application/json"'),"Music AI must use the configured private text-model fallback for beat and arrangement tools.");
assert.ok(musicBackend.includes("fallbackJobAudio(job)")&&musicBackend.includes("generateLegacyAudio"),"Full-song generation must have a server-side alternate route when the primary queue fails.");
assert.ok(server.includes('const audioDataUrl = String(body.audio || "").trim();')&&server.includes("Voice note transcript")&&server.includes("respond to the spoken meaning"),"NOIR must listen to voice notes and answer their meaning, not only transcribe them.");
const noirChatStart=server.indexOf('pathname === "/api/ai/chat"');
const noirChatEnd=server.indexOf("const aiMediaRoute",noirChatStart);
const noirChatRoute=noirChatStart>=0&&noirChatEnd>noirChatStart?server.slice(noirChatStart,noirChatEnd):"";
assert.ok(noirChatRoute.length>0,"The NOIR chat route must exist.");
assert.ok(!noirChatRoute.includes('provider:"groq"')&&!noirChatRoute.includes('provider:"gemini"')&&!noirChatRoute.includes("model:model"),"NOIR chat responses must not disclose backend provider or model identifiers.");

console.log("RIZORA NOIR songs, manual production and cover fallback tests: PASS");
