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
      if (url === "https://queue.fal.run/fal-ai/ace-step/requests/"+requestId+"/status") {
        return jsonResponse({status:"IN_PROGRESS",queue_position:1},200);
      }
      if (url === "https://queue.fal.run/fal-ai/ace-step/requests/"+requestId) {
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

  await assert.rejects(
    getAceStepRequestStatus("invalid",settings),
    error => error.status === 400
  );
  await assert.rejects(
    downloadAceStepAudio({url:"https://example.com/unsafe.wav"},settings),
    error => error.status === 502
  );

  assert.equal(calls.length,4,"Only the expected submit, status, result and media requests should be made.");
  console.log("RIZORA ACE-Step integration tests: PASS");
}

main().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
