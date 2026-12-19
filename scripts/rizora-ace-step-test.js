"use strict";

const assert = require("node:assert/strict");
const {
  MUSIC_MODELS,
  isAceStepConfigured,
  resolveMusicModel,
  submitMusicRequest,
  getMusicRequestStatus,
  getMusicRequestResult,
  downloadAceStepAudio,
  allowFalAudioUrl
} = require("../rizora-ace-step");

function jsonResponse(payload, status) {
  return {
    ok: status >= 200 && status < 300,
    status: status || 200,
    json: async function () { return payload; }
  };
}

async function main() {
  const apiKey = "RIZORA_TEST_FAL_KEY";
  const beatId = "764cabcf-b745-4b3e-ae38-1200304cf45b";
  const aceSongId = "5b9f4e2a-8db4-4f82-9a1c-22f8f5ea7f11";
  const miniMaxId = "f19da243-35d4-4428-9d41-a10a9c5b8a9c";
  const audioBuffer = Buffer.from("RIZORA ACE STEP TEST AUDIO");
  const calls = [];
  assert.equal(MUSIC_MODELS.ace_step_beat,"fal-ai/ace-step/prompt-to-audio");
  assert.equal(MUSIC_MODELS.ace_step_song,"fal-ai/ace-step");
  assert.equal(MUSIC_MODELS.minimax_music_3,"minimax/music-3");
  assert.equal(isAceStepConfigured({FAL_KEY:apiKey}),true);
  assert.equal(isAceStepConfigured({}),false);
  assert.equal(resolveMusicModel("ace_step_song").id,"fal-ai/ace-step");
  assert.equal(resolveMusicModel("minimax_music_3").id,"minimax/music-3");
  assert.equal(allowFalAudioUrl("https://storage.googleapis.com/falserverless/test.wav"),true);
  assert.equal(allowFalAudioUrl("https://files.fal.media/test.wav"),true);
  assert.equal(allowFalAudioUrl("https://example.com/test.wav"),false);
  assert.equal(allowFalAudioUrl("http://storage.googleapis.com/test.wav"),false);

  const settings = {
    env:{FAL_KEY:apiKey},
    fetch:async function(url,options){
      calls.push({url,options});
      if(url==="https://queue.fal.run/fal-ai/ace-step/prompt-to-audio"){
        return jsonResponse({request_id:beatId,queue_position:2},202);
      }
      if(url==="https://queue.fal.run/fal-ai/ace-step"){
        return jsonResponse({request_id:aceSongId,queue_position:1},202);
      }
      if(url==="https://queue.fal.run/minimax/music-3"){
        return jsonResponse({request_id:miniMaxId,queue_position:0},202);
      }
      if(url==="https://queue.fal.run/minimax/music-3/requests/"+miniMaxId+"/status"){
        return jsonResponse({status:"IN_PROGRESS",queue_position:1},200);
      }
      if(url==="https://queue.fal.run/minimax/music-3/requests/"+miniMaxId){
        return jsonResponse({audio:{url:"https://storage.googleapis.com/falserverless/full-song.wav",file_name:"full-song.wav",content_type:"audio/wav"},duration:180},200);
      }
      if(url==="https://storage.googleapis.com/falserverless/full-song.wav"){
        return {
          ok:true,status:200,url,
          headers:{get:function(name){return name.toLowerCase()==="content-type"?"application/octet-stream":(name.toLowerCase()==="content-length"?String(audioBuffer.length):null);}},
          arrayBuffer:async function(){return audioBuffer.buffer.slice(audioBuffer.byteOffset,audioBuffer.byteOffset+audioBuffer.byteLength);}
        };
      }
      throw new Error("Unexpected URL in ACE-Step test: "+url);
    }
  };

  const beat=await submitMusicRequest({modelKey:"ace_step_beat",prompt:"A warm Afrobeats instrumental with mellow bass",durationSeconds:30,instrumental:true},settings);
  assert.equal(beat.requestId,beatId);
  assert.equal(beat.modelKey,"ace_step_beat");
  assert.equal(JSON.parse(calls[0].options.body).instrumental,true);

  const aceSong=await submitMusicRequest({modelKey:"ace_step_song",prompt:"Warm Afrobeats with a rich live band",lyrics:"[verse]\nWalking through the city lights\n[chorus]\nWe keep moving through the night",durationSeconds:120},settings);
  assert.equal(aceSong.requestId,aceSongId);
  const aceSongInput=JSON.parse(calls[1].options.body);
  assert.equal(aceSongInput.tags,"Afrobeats. Warm Afrobeats with a rich live band" .replace("Afrobeats. ",""));
  assert.ok(aceSongInput.lyrics.includes("[chorus]"));
  assert.equal(aceSongInput.duration,120);

  const miniMax=await submitMusicRequest({modelKey:"minimax_music_3",prompt:"Afrobeats, lush piano, live drums, warm bass, expressive vocal, catchy melodic hook",lyrics:"[verse]\nWalking through the city lights\n[chorus]\nWe keep moving through the night",durationSeconds:180},settings);
  assert.equal(miniMax.requestId,miniMaxId);
  const miniMaxInput=JSON.parse(calls[2].options.body);
  assert.ok(miniMaxInput.prompt.includes("expressive vocal"));
  assert.ok(miniMaxInput.lyrics.includes("[chorus]"));
  assert.equal(miniMaxInput.duration,180);
  assert.equal(miniMaxInput.num_inference_steps,30);
  assert.equal(calls[2].options.headers.Authorization,"Key "+apiKey);

  const status=await getMusicRequestStatus("minimax_music_3",miniMaxId,settings);
  assert.equal(status.status,"IN_PROGRESS");
  const result=await getMusicRequestResult("minimax_music_3",miniMaxId,settings);
  assert.equal(result.duration,180);
  const downloaded=await downloadAceStepAudio(result.audio,settings);
  assert.deepEqual(downloaded.buffer,audioBuffer);
  assert.equal(downloaded.mimeType,"audio/wav");
  assert.equal(downloaded.filename,"full-song.wav");

  await assert.rejects(
    submitMusicRequest({modelKey:"minimax_music_3",prompt:"Short prompt",lyrics:"not enough",durationSeconds:30},settings),
    error=>error.status===400
  );
  await assert.rejects(
    getMusicRequestStatus("minimax_music_3","bad-request-id",settings),
    error=>error.status===400
  );
  await assert.rejects(
    downloadAceStepAudio({url:"https://example.com/unsafe.wav"},settings),
    error=>error.status===502
  );
  assert.equal(calls.length,6,"Only the expected beat, two song submit, poll, result and media calls should be made.");
  console.log("RIZORA music model tests: PASS");
}

main().catch(function(error){console.error(error);process.exitCode=1;});
