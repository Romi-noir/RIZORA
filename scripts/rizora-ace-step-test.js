"use strict";

const assert = require("node:assert/strict");
const {
  isAceStepConfigured,
  submitAceStepRequest,
  getAceStepRequestStatus,
  getAceStepRequestResult,
  downloadAceStepAudio,
  allowFalAudioUrl
} = require("../rizora-ace-step");

const requestId = "764cabcf-b745-4b3e-ae38-1200304cf45b";
const apiKey = "RIZORA_TEST_FAL_KEY";

function jsonResponse(payload, status) {
  return {
    ok: status >= 200 && status < 300,
    status: status || 200,
    json: async function () { return payload; }
  };
}

async function main() {
  assert.equal(isAceStepConfigured({FAL_KEY:apiKey}), true);
  assert.equal(isAceStepConfigured({}), false);
  await assert.rejects(
    submitAceStepRequest({prompt:"A test instrumental",durationSeconds:15},{env:{}}),
    error => error.status === 503
  );
  assert.equal(allowFalAudioUrl("https://storage.googleapis.com/falserverless/test.wav"), true);
  assert.equal(allowFalAudioUrl("https://files.fal.media/test.wav"), true);
  assert.equal(allowFalAudioUrl("https://example.com/test.wav"), false);
  assert.equal(allowFalAudioUrl("http://storage.googleapis.com/test.wav"), false);

  const calls = [];
  const audioBuffer = Buffer.from("RIZORA ACE STEP TEST AUDIO");
  const settings = {
    env: {FAL_KEY:apiKey},
    fetch: async function (url, options) {
      calls.push({url,options});
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio") {
        return jsonResponse({request_id:requestId,queue_position:2},202);
      }
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+requestId+"/status") {
        return jsonResponse({status:"IN_PROGRESS",queue_position:1},200);
      }
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+requestId) {
        return jsonResponse({audio:{url:"https://storage.googleapis.com/falserverless/test.wav",file_name:"test.wav",content_type:"audio/wav"}},200);
      }
      if (url === "https://storage.googleapis.com/falserverless/test.wav") {
        return {
          ok:true,
          status:200,
          url,
          headers:{get:function(name){return name.toLowerCase()==="content-type"?"application/octet-stream":(name.toLowerCase()==="content-length"?String(audioBuffer.length):null);}},
          arrayBuffer:async function(){return audioBuffer.buffer.slice(audioBuffer.byteOffset,audioBuffer.byteOffset+audioBuffer.byteLength);}
        };
      }
      throw new Error("Unexpected URL in ACE-Step test: "+url);
    }
  };

  const submitted = await submitAceStepRequest({
    prompt:"Warm Afrobeats instrumental with mellow bass",
    durationSeconds:30,
    instrumental:true
  },settings);
  assert.equal(submitted.requestId,requestId);
  assert.equal(submitted.queuePosition,2);
  assert.equal(calls[0].options.method,"POST");
  assert.equal(calls[0].options.headers.Authorization,"Key "+apiKey);
  const input = JSON.parse(calls[0].options.body);
  assert.equal(input.prompt,"Warm Afrobeats instrumental with mellow bass");
  assert.equal(input.duration,30);
  assert.equal(input.instrumental,true);
  assert.equal(input.enable_safety_checker,true);

  const status = await getAceStepRequestStatus(requestId,settings);
  assert.equal(status.status,"IN_PROGRESS");
  const result = await getAceStepRequestResult(requestId,settings);
  assert.equal(result.audio.file_name,"test.wav");
  const downloaded = await downloadAceStepAudio(result.audio,settings);
  assert.deepEqual(downloaded.buffer,audioBuffer);
  assert.equal(downloaded.mimeType,"audio/wav");
  assert.equal(downloaded.filename,"test.wav");

  // Lyrics-aware generation supports creator-written vocals.
  const lyricsCalls = [];
  const lyricsSettings = {
    env:{FAL_KEY:apiKey},
    fetch:async function(url,options){
      lyricsCalls.push({url,options});
      return jsonResponse({request_id:requestId,queue_position:0},202);
    }
  };
  const lyricsJob = await submitAceStepRequest({
    prompt:"Afrobeats, warm male lead, log drums, 115 BPM",
    lyrics:"[Verse] We dey rise every day\\n[Chorus] We no go stop",
    durationSeconds:60,
    instrumental:false,
    modelId:"noir-lyrics"
  },lyricsSettings);
  assert.equal(lyricsJob.modelId,"noir-lyrics");
  assert.equal(lyricsCalls[0].url,"https://queue.fal.run/fal-ai/ace-step");
  const lyricsInput=JSON.parse(lyricsCalls[0].options.body);
  assert.equal(lyricsInput.tags,"Afrobeats, warm male lead, log drums, 115 BPM");
  assert.equal(lyricsInput.lyrics,"[Verse] We dey rise every day\\n[Chorus] We no go stop");
  assert.equal(lyricsInput.duration,60);

  // Full-song mode uses MiniMax Music 2.6 and can create lyrics from a prompt.
  const songCalls=[];
  const songSettings={env:{FAL_KEY:apiKey},fetch:async function(url,options){songCalls.push({url,options});return jsonResponse({request_id:requestId},202);}};
  const songJob=await submitAceStepRequest({
    prompt:"Nigerian Afrobeats, joyful street-pop, soulful male vocal, bright piano and log drums",
    lyrics:"",
    durationSeconds:60,
    instrumental:false,
    modelId:"noir-song-pro"
  },songSettings);
  assert.equal(songJob.falModelId,"fal-ai/minimax-music/v2.6");
  assert.equal(songCalls[0].url,"https://queue.fal.run/fal-ai/minimax-music/v2.6");
  const songInput=JSON.parse(songCalls[0].options.body);
  assert.equal(songInput.lyrics_optimizer,true);
  assert.equal(songInput.is_instrumental,false);
  assert.equal(songInput.enable_safety_checker,true);

  await assert.rejects(
    getAceStepRequestStatus("invalid",settings),
    error => error.status === 400
  );
  await assert.rejects(
    downloadAceStepAudio({url:"https://example.com/unsafe.wav"},settings),
    error => error.status === 502
  );

  assert.equal(calls.length,4,"Only the expected submit, status, result and media requests should be made.");
  await testMusicGenerationRoute();
  console.log("RIZORA ACE-Step integration tests: PASS");
}



async function testMusicGenerationRoute() {
  const { Readable } = require("node:stream");
  const { handleRizoraMusic } = require("../rizora-v2-music");
  const previousKey = process.env.FAL_KEY;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFetch = global.fetch;
  const apiKeyForTest = "RIZORA_ROUTE_TEST_FAL_KEY";
  const routeRequestId = "5b9f4e2a-8db4-4f82-9a1c-22f8f5ea7f11";
  const audioBuffer = Buffer.from("ACE_STEP_WAV_SAMPLE_FOR_ROUTE_TEST");
  let statusChecks = 0;
  let storedMimeType = "";
  const db = {};
  const user = {id:"music-user-1",username:"test-creator",displayName:"Test Creator"};

  function responseJson(payload, status) {
    return {ok:status>=200&&status<300,status:status||200,json:async function(){return payload;}};
  }
  async function call(path, method, body) {
    const request = Readable.from(method==="POST"?[Buffer.from(JSON.stringify(body||{}))]:[]);
    request.url = path;
    request.method = method;
    const response = {};
    const handled = await handleRizoraMusic({
      req:request,
      res:response,
      db,
      saveDB:function(){},
      getCurrentUser:function(){return user;},
      sendJSON:function(res,status,payload){res.statusCode=status;res.payload=payload;return payload;},
      sendError:function(res,status,message){res.statusCode=status;res.payload={error:message};return res.payload;},
      storeGeneratedAudio:async function(_db,_userId,buffer,_filename,mimeType){
        assert.ok(Buffer.isBuffer(buffer));
        storedMimeType=mimeType;
        return {id:"media-ace-step-1",url:"/api/v2/media/media-ace-step-1.wav",mimeType:mimeType,bytes:buffer.length};
      },
      musicAudioConfigured:function(){return false;},
      musicAudioRequirements:function(){return [];}
    });
    return {handled,response};
  }

  try {
    process.env.FAL_KEY = apiKeyForTest;
    process.env.NODE_ENV = "test";
    global.fetch = async function(url, options) {
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio") {
        assert.equal(options.headers.Authorization,"Key "+apiKeyForTest);
        return responseJson({request_id:routeRequestId,queue_position:0},202);
      }
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+routeRequestId+"/status") {
        statusChecks += 1;
        return responseJson(statusChecks===1?{status:"IN_PROGRESS",queue_position:1}:{status:"COMPLETED"},200);
      }
      if (url === "https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+routeRequestId) {
        return responseJson({audio:{url:"https://storage.googleapis.com/falserverless/route-test.wav",file_name:"route-test.wav",content_type:"audio/wav"}},200);
      }
      if (url === "https://storage.googleapis.com/falserverless/route-test.wav") {
        return {
          ok:true,status:200,url,
          headers:{get:function(name){return name.toLowerCase()==="content-type"?"audio/wav":(name.toLowerCase()==="content-length"?String(audioBuffer.length):null);}},
          arrayBuffer:async function(){return audioBuffer.buffer.slice(audioBuffer.byteOffset,audioBuffer.byteOffset+audioBuffer.byteLength);}
        };
      }
      throw new Error("Unexpected route-test URL: "+url);
    };

    const started=await call("/api/music/generate-audio","POST",{
      prompt:"A warm Afrobeats instrumental with soft keys",
      genre:"Afrobeats",
      mood:"Warm",
      format:"Full track",
      durationMs:15000,
      forceInstrumental:true
    });
    assert.equal(started.handled,true);
    assert.equal(started.response.statusCode,202);
    assert.equal(started.response.payload.pending,true);
    const jobId=started.response.payload.job.id;
    assert.ok(jobId);
    assert.equal(db.musicAIJobs[0].status,"queued");

    const inProgress=await call("/api/music/generate-audio-status?jobId="+encodeURIComponent(jobId),"GET");
    assert.equal(inProgress.response.statusCode,200);
    assert.equal(inProgress.response.payload.done,false);
    assert.equal(inProgress.response.payload.status,"IN_PROGRESS");

    const completed=await call("/api/music/generate-audio-status?jobId="+encodeURIComponent(jobId),"GET");
    assert.equal(completed.response.statusCode,200);
    assert.equal(completed.response.payload.done,true);
    assert.equal(completed.response.payload.media.mimeType,"audio/wav");
    assert.equal(storedMimeType,"audio/wav");
    assert.equal(db.musicAIJobs[0].status,"ready");
    assert.equal(db.musicOutputs.length,1);
  } finally {
    if(previousKey===undefined)delete process.env.FAL_KEY;else process.env.FAL_KEY=previousKey;
    if(previousNodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previousNodeEnv;
    global.fetch=previousFetch;
  }
}

main().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
