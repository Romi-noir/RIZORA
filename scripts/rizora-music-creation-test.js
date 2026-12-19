"use strict";

const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { handleRizoraMusic } = require("../rizora-v2-music");

const beatRequestId = "ab784cb9-15f2-4e77-b00c-bc3d7d7a9101";
const songRequestId = "cd874cb9-15f2-4e77-b00c-bc3d7d7a9102";
const apiKey = "RIZORA_MUSIC_ROUTE_TEST_KEY";
const audioBytes = Buffer.from("RIZORA FULL SONG WAV TEST");

function jsonResponse(payload,status) {
  return {ok:status>=200&&status<300,status:status||200,json:async function(){return payload;}};
}

async function main() {
  const oldKey=process.env.FAL_KEY,oldNodeEnv=process.env.NODE_ENV,oldFetch=global.fetch;
  const user={id:"music-test-user",username:"studio-creator",displayName:"Studio Creator"};
  const db={};
  const requests=[];
  const stored=[];
  let lyricCalls=0;

  async function call(path,method,body) {
    const req=Readable.from(method==="POST"?[Buffer.from(JSON.stringify(body||{}))]:[]);
    req.url=path;
    req.method=method;
    const res={};
    const handled=await handleRizoraMusic({
      req,res,db,
      saveDB:function(){},
      getCurrentUser:function(){return user;},
      sendJSON:function(response,status,payload){response.statusCode=status;response.payload=payload;return payload;},
      sendError:function(response,status,message){response.statusCode=status;response.payload={error:message};return response.payload;},
      storeGeneratedAudio:async function(_db,_userId,buffer,filename,mimeType){
        assert.ok(Buffer.isBuffer(buffer));
        const media={id:"media_"+(stored.length+1),url:"/api/v2/media/generated-"+(stored.length+1)+".wav",mimeType:mimeType,filename:filename,bytes:buffer.length};
        stored.push(media);
        return media;
      },
      musicAudioConfigured:function(){return false;},
      musicAudioRequirements:function(){return [];},
      generateMusicAI:async function(options){
        lyricCalls+=1;
        assert.equal(options.messages[0].role,"system");
        return {ok:true,status:200,json:async function(){return {choices:[{message:{content:"[verse]\nCity lights are calling me\nWe keep moving wild and free\n[chorus]\nTonight we rise, tonight we shine"}}]};}};
      }
    });
    return {handled,res};
  }

  try {
    process.env.FAL_KEY=apiKey;
    process.env.NODE_ENV="test";
    global.fetch=async function(url,options){
      requests.push({url,options});
      if(url==="https://queue.fal.run/fal-ai/ace-step/prompt-to-audio"){
        const input=JSON.parse(options.body);
        assert.equal(input.instrumental,true);
        assert.equal(input.duration,30);
        return jsonResponse({request_id:beatRequestId,queue_position:0},202);
      }
      if(url==="https://queue.fal.run/minimax/music-3"){
        const input=JSON.parse(options.body);
        assert.ok(input.lyrics.includes("[chorus]"));
        assert.ok(input.prompt.includes("Afrobeats"));
        assert.equal(input.duration,180);
        return jsonResponse({request_id:songRequestId,queue_position:1},202);
      }
      if(url==="https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+beatRequestId+"/status" ||
         url==="https://queue.fal.run/minimax/music-3/requests/"+songRequestId+"/status"){
        return jsonResponse({status:"COMPLETED",queue_position:0},200);
      }
      if(url==="https://queue.fal.run/fal-ai/ace-step/prompt-to-audio/requests/"+beatRequestId ||
         url==="https://queue.fal.run/minimax/music-3/requests/"+songRequestId){
        return jsonResponse({audio:{url:"https://storage.googleapis.com/falserverless/music-route-test.wav",file_name:"music-route-test.wav",content_type:"audio/wav"},duration:180},200);
      }
      if(url==="https://storage.googleapis.com/falserverless/music-route-test.wav"){
        return {
          ok:true,status:200,url,
          headers:{get:function(name){return name.toLowerCase()==="content-type"?"audio/wav":(name.toLowerCase()==="content-length"?String(audioBytes.length):null);}},
          arrayBuffer:async function(){return audioBytes.buffer.slice(audioBytes.byteOffset,audioBytes.byteOffset+audioBytes.byteLength);}
        };
      }
      throw new Error("Unexpected provider request: "+url);
    };

    const beatStart=await call("/api/music/generate-audio","POST",{
      prompt:"Afrobeats instrumental with warm piano and bass",
      genre:"Afrobeats",mood:"Warm",format:"Instrumental beat",
      durationSeconds:30,modelKey:"ace_step_beat",forceInstrumental:true
    });
    assert.equal(beatStart.res.statusCode,202);
    assert.equal(beatStart.res.payload.pending,true);
    const beatJobId=beatStart.res.payload.job.id;
    const beatResult=await call("/api/music/generate-audio-status?jobId="+encodeURIComponent(beatJobId),"GET");
    assert.equal(beatResult.res.statusCode,200);
    assert.equal(beatResult.res.payload.done,true);
    assert.equal(db.musicAIJobs[0].status,"ready");
    assert.equal(db.musicAIJobs[0].generationType,"instrumental");

    const lyrics=" [verse]\nWalking through the city lights\n[chorus]\nWe keep moving through the night";
    const songStart=await call("/api/music/generate-audio","POST",{
      prompt:"A melodic Afrobeats song about late nights and new beginnings",
      genre:"Afrobeats",mood:"Hopeful",format:"Full song",
      durationSeconds:180,modelKey:"minimax_music_3",generationType:"song",lyrics:lyrics
    });
    assert.equal(songStart.res.statusCode,202);
    assert.equal(songStart.res.payload.pending,true);
    const songJobId=songStart.res.payload.job.id;
    const songResult=await call("/api/music/generate-audio-status?jobId="+encodeURIComponent(songJobId),"GET");
    assert.equal(songResult.res.statusCode,200);
    assert.equal(songResult.res.payload.done,true);
    assert.equal(songResult.res.payload.output.generationType,"song");
    assert.equal(songResult.res.payload.output.modelKey,"minimax_music_3");
    assert.equal(songResult.res.payload.output.lyrics,lyrics);
    assert.equal(db.musicAIJobs.find(function(item){return item.id===songJobId;}).status,"ready");
    assert.equal(stored.length,2);

    const lyricsDraft=await call("/api/music/write-lyrics","POST",{
      prompt:"A song about returning home after a hard year",
      genre:"Afrobeats",mood:"Reflective",language:"English"
    });
    assert.equal(lyricsDraft.res.statusCode,200);
    assert.ok(lyricsDraft.res.payload.lyrics.includes("[chorus]"));
    assert.equal(lyricCalls,1);
    assert.equal(requests.length,8);

    const otherUser={id:"another-user"};
    const unauthorisedReq=Readable.from([]);
    unauthorisedReq.url="/api/music/generate-audio-status?jobId="+encodeURIComponent(songJobId);
    unauthorisedReq.method="GET";
    const unauthorisedRes={};
    await handleRizoraMusic({
      req:unauthorisedReq,res:unauthorisedRes,db,saveDB:function(){},
      getCurrentUser:function(){return otherUser;},
      sendJSON:function(response,status,payload){response.statusCode=status;response.payload=payload;},
      sendError:function(response,status,message){response.statusCode=status;response.payload={error:message};}
    });
    assert.equal(unauthorisedRes.statusCode,404,"A creator must not read another user's generation job.");

    console.log("RIZORA beat, full-song and NOIR lyrics route tests: PASS");
  } finally {
    if(oldKey===undefined)delete process.env.FAL_KEY;else process.env.FAL_KEY=oldKey;
    if(oldNodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldNodeEnv;
    global.fetch=oldFetch;
  }
}

main().catch(function(error){console.error(error);process.exitCode=1;});
