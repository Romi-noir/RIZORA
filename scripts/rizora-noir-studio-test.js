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
assert.ok(server.includes("function groqTranscriptionFallback") && server.includes("Voice note transcript (respond to the spoken meaning") && server.includes("NOIR could not understand that voice note"), "NOIR must understand voice notes and must not silently answer from text alone when audio understanding fails.");
const chatStart=server.indexOf('pathname === "/api/ai/chat"');
const chatEnd=server.indexOf("const aiMediaRoute",chatStart);
const chatRoute=chatStart>=0&&chatEnd>chatStart?server.slice(chatStart,chatEnd):"";
assert.ok(chatRoute && !chatRoute.includes('provider:"groq"') && !chatRoute.includes('provider:"gemini"') && !chatRoute.includes('provider:response.headers') && !chatRoute.includes('model:response.headers'), "NOIR chat responses must not disclose provider or model identifiers.");
const transcriptionStart=server.indexOf('pathname === "/api/ai/transcribe"');
const transcriptionEnd=server.indexOf('pathname === "/api/ai/status"',transcriptionStart);
const transcriptionRoute=transcriptionStart>=0&&transcriptionEnd>transcriptionStart?server.slice(transcriptionStart,transcriptionEnd):"";
assert.ok(transcriptionRoute && !transcriptionRoute.includes('provider:"groq"') && !transcriptionRoute.includes('provider:"gemini"') && !transcriptionRoute.includes("model:geminiModel"), "Voice transcription responses must not disclose providers or models.");
const aiStatusStart=server.indexOf('pathname === "/api/ai/status"');
const aiStatusEnd=server.indexOf('pathname === "/robots.txt"',aiStatusStart);
const aiStatusRoute=aiStatusStart>=0&&aiStatusEnd>aiStatusStart?server.slice(aiStatusStart,aiStatusEnd):"";
assert.ok(aiStatusRoute && !aiStatusRoute.includes("provider:") && !aiStatusRoute.includes("imageModel") && !aiStatusRoute.includes("videoModel") && !aiStatusRoute.includes("GROQ_MODEL"), "Public AI readiness should expose capability booleans, not provider or model names.");
assert.ok(server.includes("NOIR image generation is busy") && server.includes("NOIR video generation is busy") && !server.includes("Pollinations is busy") && !server.includes("AIAPI-Pro is busy"), "Image and video generation errors must use RIZORA/NOIR wording.");

assert.ok(server.includes('imageConfigured:Boolean(String(process.env.POLLINATIONS_API_KEY||process.env.FAL_KEY||"").trim())'), "AI media status should recognize the FAL image fallback key.");

console.log("RIZORA NOIR songs, manual production and cover fallback tests: PASS");
