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
const core = read("rizora-v2.js");
const mediaUi = read("rizora-v2-community-fixes.js");

assert.ok(studioPage.includes("Manual Production"), "Manual Production should be the user-facing hands-on workspace.");
assert.ok(studioPage.includes("data-rzs-open-manual-production"), "Song creation screen should open the Manual Production desk.");
assert.ok(studioPage.includes("noir-song-pro") && studioPage.includes("noir-lyrics") && studioPage.includes("noir-fast"), "The song creator should expose all supported NOIR engines.");
assert.ok(studioPage.includes("Generate full song"), "Full song generation should be the default creator action.");
assert.ok(studioPage.includes('window.RIZORA_API_CALL("/api/audio/jobs"') && studioPage.includes('"/api/audio/jobs/"+encodeURIComponent(jobId)') && studioPage.includes('"/api/audio/tracks/"+encodeURIComponent(completed.trackId)'), "NOIR UI must create, poll and load audio jobs from the self-hosted RIZORA library.");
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
const aiMedia = read("rizora-ai-media.js");
assert.ok(aiMedia.includes("fal-ai/flux-2/klein/9b") && aiMedia.includes("generateRizoraImage") && aiMedia.includes("generateMuseImage") && aiMedia.includes("generatePollinationsImage"), "NOIR image generation must use tested Muse, Pollinations and FAL fallback providers.");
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
assert.ok(aiMedia.includes("NOIR image generation is busy") && server.includes("NOIR video generation is busy") && !/Pollinations is busy|AIAPI-Pro is busy/i.test(server+aiMedia+mediaUi), "Image and video generation errors must use RIZORA/NOIR wording.");

assert.ok(server.includes('imageConfigured:Boolean(String(process.env.MODEL_API_KEY||process.env.POLLINATIONS_API_KEY||process.env.FAL_KEY||"").trim())') && server.includes('videoConfigured:Boolean(String(process.env.MODEL_API_KEY||process.env.NOVAI_API_KEY||"").trim())'), "AI media readiness must report configured Muse, Pollinations, FAL and legacy video capabilities.");

const noirAudioStart=core.indexOf("audioInput.onchange=async function(){");
const noirAudioEnd=core.indexOf("function creatorWorkflowMarkup",noirAudioStart);
const noirAudioUi=noirAudioStart>=0&&noirAudioEnd>noirAudioStart?core.slice(noirAudioStart,noirAudioEnd):"";
assert.ok(noirAudioUi.includes('RIZORA_UPLOAD_FILE(uploadFile,status,{purpose:"private"})') && noirAudioUi.includes("state.aiVoiceNoteId=String(media.id)") && noirAudioUi.includes("Please listen to my attached voice note") && !noirAudioUi.includes("/api/ai/transcribe"), "NOIR must upload and send the MIME-normalized original voice note privately without requiring a separate transcription request.");
assert.ok(core.includes('title="Attach file from device"') && core.includes("ATTACH FILE FROM DEVICE") && core.includes('data-ai-attach="video"'), "The composer + menu must clearly attach files from the device.");
assert.ok(core.includes("function armRizoraHistory") && core.includes("history.replaceState") && core.includes("state.user)armRizoraHistory()"), "Browser Back must remain anchored inside the signed-in RIZORA app.");
assert.ok(mediaUi.includes('providerName=isVideo?"NOIR video generation":"NOIR image generation"') && mediaUi.includes("RIZORA could not connect to media generation") && !mediaUi.includes("AIAPI-Pro") && !mediaUi.includes("Pollinations"), "Image/video progress and network errors must be provider-neutral.");
const visionStart=server.indexOf('pathname === "/api/ai/vision"');
const visionEnd=server.indexOf('pathname === "/api/ai/chat"',visionStart);
const visionRoute=visionStart>=0&&visionEnd>visionStart?server.slice(visionStart,visionEnd):"";
assert.ok(visionRoute.includes("GROQ_API_KEY") && visionRoute.includes("qwen/qwen3.8-27b") && visionRoute.includes("image_url"), "NOIR vision must have a multimodal fallback.");
assert.ok(visionRoute.includes("sendJSON(res, 200, { success: true, reply: reply })") && !visionRoute.includes("{ success: true, provider:") && !visionRoute.includes("{ success: true, model:"), "NOIR vision responses must remain provider-neutral.");
assert.ok(core.includes("rz-ai-image-attachment") && core.includes("imagePreviewDataUrl") && core.includes("delete copy.imagePreviewDataUrl"), "NOIR image previews must not persist base64 in recent history.");
assert.ok(core.includes("rz-ai-attachment-preview") && core.includes("Selected image preview for NOIR"), "NOIR must preview an image before sending.");

assert.ok(mediaUi.includes('id="rzVisualizerAudio"') && mediaUi.includes('id="rzVisualizerTitle"') && mediaUi.includes('id="rzVisualizerDuration"'), "Create visualizer must allow selecting a source track, naming the video and setting a recording duration.");
assert.ok(mediaUi.includes("createMediaElementSource") && mediaUi.includes("getByteFrequencyData") && mediaUi.includes("getByteTimeDomainData") && mediaUi.includes("createMediaStreamDestination"), "Create visualizer must react to the actual selected audio and include its sound in the recorded video.");
assert.ok(mediaUi.includes("videoBitsPerSecond:1600000") && mediaUi.includes("audioBitsPerSecond:96000") && mediaUi.includes('data-rz-post-video') && mediaUi.includes('RIZORA_UPLOAD_FILE(fileOut,status,{purpose:"public"})'), "Visualizer exports must be compressed for uploads and save through RIZORA's own media flow.");
assert.ok(!mediaUi.includes("function drawArtwork(") && !mediaUi.includes("drawArtwork(prompt,frame,canvas)"), "The placeholder six-second static visualizer must stay removed.");

assert.ok(mediaUi.includes('id="rzVisualizerAudio"') && mediaUi.includes('id="rzVisualizerTitle"') && mediaUi.includes('id="rzVisualizerDuration"'), "Create visualizer must allow selecting a source track, naming the video and setting a recording duration.");
assert.ok(mediaUi.includes("createMediaElementSource") && mediaUi.includes("getByteFrequencyData") && mediaUi.includes("getByteTimeDomainData") && mediaUi.includes("createMediaStreamDestination"), "Create visualizer must react to the actual selected audio and include its sound in the recorded video.");
assert.ok(mediaUi.includes("videoBitsPerSecond:1600000") && mediaUi.includes("audioBitsPerSecond:96000") && mediaUi.includes('data-rz-post-video') && mediaUi.includes('RIZORA_UPLOAD_FILE(fileOut,status,{purpose:"public"})'), "Visualizer exports must be compressed for uploads and saved through RIZORA media.");
assert.ok(!mediaUi.includes("drawArtwork(prompt,frame,canvas)") && !mediaUi.includes("6000"), "The placeholder six-second static visualizer must stay removed.");
console.log("RIZORA NOIR songs, manual production and cover fallback tests: PASS");
