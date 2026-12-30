"use strict";

const crypto=require("crypto");
const fs=require("fs");
const path=require("path");
const os=require("os");
const {spawn}=require("child_process");
const {Readable}=require("stream");
const {Pool}=require("pg");
const Synth=require("./audio-engine/synth");

const DATABASE_URL=String(process.env.DATABASE_URL||"").trim();
const SUPABASE_URL=String(process.env.SUPABASE_URL||"").replace(/\/+$/,"");
const SUPABASE_SERVICE_ROLE_KEY=String(process.env.SUPABASE_SERVICE_ROLE_KEY||"").trim();
const BUCKETS={
  audio:String(process.env.RIZORA_AUDIO_BUCKET||"rizora-audio"),
  stems:String(process.env.RIZORA_AUDIO_STEMS_BUCKET||"rizora-stems"),
  voiceovers:String(process.env.RIZORA_AUDIO_VOICEOVERS_BUCKET||"rizora-voiceovers"),
  artwork:String(process.env.RIZORA_AUDIO_ARTWORK_BUCKET||"rizora-artwork"),
  waveforms:String(process.env.RIZORA_AUDIO_WAVEFORMS_BUCKET||"rizora-waveforms")
};
const DEFAULT_MAX_UPLOAD_BYTES=50*1024*1024;
const configuredMaxUploadBytes=Number(process.env.RIZORA_AUDIO_MAX_UPLOAD_BYTES||DEFAULT_MAX_UPLOAD_BYTES);
const MAX_UPLOAD_BYTES=Number.isSafeInteger(configuredMaxUploadBytes)&&configuredMaxUploadBytes>0
  ?Math.min(configuredMaxUploadBytes,120*1024*1024)
  :DEFAULT_MAX_UPLOAD_BYTES;
const AUDIO_TYPES=new Set(["audio/mpeg","audio/mp3","audio/wav","audio/x-wav","audio/flac","audio/ogg","audio/aac","audio/mp4","audio/x-m4a","audio/webm"]);
const IMAGE_TYPES=new Set(["image/jpeg","image/png","image/webp"]);
const pool=DATABASE_URL?new Pool({connectionString:DATABASE_URL,max:5,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,ssl:/neon\.tech|render\.com/i.test(DATABASE_URL)?{rejectUnauthorized:false}:undefined}):null;
let schemaPromise=null;
let storagePromise=null;
let workerStarted=false;
let workerStopping=false;
let workerTimer=null;
let workerLastRun=null;
let workerActiveJob=null;
let workerError="";
let workerFailureCount=0;
let workerRetryDelayMs=1400;

function uid(){return crypto.randomUUID();}
function clamp(value,min,max){const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;}
function safeFilename(value){
  const name=String(value||"audio").normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^\.+/,"").slice(0,90);
  return name||"audio";
}
function safeTags(value){
  const input=Array.isArray(value)?value:String(value||"").split(",");
  return Array.from(new Set(input.map(x=>String(x||"").trim().toLowerCase().replace(/[^a-z0-9 _-]/g,"").replace(/\s+/g," ").slice(0,32)).filter(Boolean))).slice(0,24);
}
function safeLicense(value){
  const allowed=new Set(["all-rights-reserved","royalty-free","non-exclusive","exclusive","creative-commons-by","creative-commons-by-sa","public-domain"]);
  const name=String(value||"all-rights-reserved").toLowerCase();
  return allowed.has(name)?name:"all-rights-reserved";
}
function bucketPath(bucket,objectPath){return String(bucket)+"/"+String(objectPath).split("/").map(encodeURIComponent).join("/");}
function storageReady(){
  if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY)throw new Error("RIZORA private audio storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the Render service.");
  let parsed;
  try{parsed=new URL(SUPABASE_URL);}catch(_){throw new Error("SUPABASE_URL is not a valid absolute URL. Use the Supabase project URL from Project Settings → API.");}
  if(parsed.protocol!=="https:"&&parsed.hostname!=="localhost")throw new Error("SUPABASE_URL must use HTTPS.");
}
function storageHost(){
  try{return new URL(SUPABASE_URL).host;}catch(_){return "the configured Supabase host";}
}
async function storageRequest(endpoint,options){
  storageReady();
  const settings=Object.assign({},options||{});
  settings.headers=Object.assign({apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:"Bearer "+SUPABASE_SERVICE_ROLE_KEY},options&&options.headers||{});
  try{return await fetch(SUPABASE_URL+endpoint,settings);}
  catch(error){
    const cause=error&&error.cause||error||{};
    const code=String(cause.code||cause.name||"network error").replace(/[^A-Za-z0-9_-]/g,"").slice(0,48);
    throw new Error("RIZORA could not reach private storage at "+storageHost()+" ("+(code||"network error")+"). Check the Supabase project URL and Render outbound connectivity.");
  }
}
async function ensureStorageBuckets(){
  if(storagePromise)return storagePromise;
  storagePromise=(async()=>{
    for(const bucket of Object.values(BUCKETS)){
      const response=await storageRequest("/storage/v1/bucket/"+encodeURIComponent(bucket));
      if(response.ok){await response.body?.cancel();continue;}
      await response.body?.cancel();
      if(response.status===401||response.status===403)throw new Error("Supabase rejected RIZORA's private-storage credentials (HTTP "+response.status+"). Verify that SUPABASE_SERVICE_ROLE_KEY is the service_role secret from this same Supabase project.");
      const allowedMimeTypes=bucket===BUCKETS.artwork?Array.from(IMAGE_TYPES):bucket===BUCKETS.waveforms?["application/json"]:Array.from(AUDIO_TYPES);
      const created=await storageRequest("/storage/v1/bucket",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:bucket,public:false,file_size_limit:MAX_UPLOAD_BYTES,allowed_mime_types:allowedMimeTypes})});
      if(!created.ok&&created.status!==409){
        if(created.status===401||created.status===403)throw new Error("Supabase rejected RIZORA's private-storage credentials (HTTP "+created.status+"). Verify SUPABASE_SERVICE_ROLE_KEY in Render.");
        const message=await created.text().catch(()=>"");
        if(!/already exists|duplicate/i.test(message))throw new Error("RIZORA could not prepare its private audio storage (HTTP "+created.status+"). Check the Supabase Storage API and bucket permissions.");
      }
      await created.body?.cancel();
    }
    return true;
  })().catch(error=>{storagePromise=null;throw error;});
  return storagePromise;
}
async function ensureAudioSchema(){
  if(!pool)throw new Error("RIZORA audio database is not connected.");
  if(schemaPromise)return schemaPromise;
  schemaPromise=(async()=>{
    const sql=fs.readFileSync(path.join(__dirname,"database/migrations/20261229_rizora_audio.sql"),"utf8");
    await pool.query(sql);
    return true;
  })().catch(error=>{schemaPromise=null;throw error;});
  return schemaPromise;
}
async function uploadObject(bucket,objectPath,buffer,mimeType){
  const response=await storageRequest("/storage/v1/object/"+bucketPath(bucket,objectPath),{
    method:"POST",
    headers:{"Content-Type":mimeType,"x-upsert":"true","cache-control":"3600"},
    body:buffer
  });
  if(!response.ok){
    const message=await response.text().catch(()=>"");
    throw new Error("RIZORA could not store this audio file ("+response.status+"). "+String(message).slice(0,220));
  }
  await response.body?.cancel();
  return {bucket,path:objectPath};
}
async function removeObject(bucket,objectPath){
  if(!objectPath)return;
  await storageRequest("/storage/v1/object/"+bucketPath(bucket,objectPath),{method:"DELETE"}).then(async response=>{await response.body?.cancel();if(!response.ok&&response.status!==404)throw new Error("Stored audio could not be removed.");});
}
async function downloadObject(bucket,objectPath){
  const response=await storageRequest("/storage/v1/object/"+bucketPath(bucket,objectPath));
  if(!response.ok)throw new Error("A source audio file could not be read from RIZORA storage.");
  return Buffer.from(await response.arrayBuffer());
}
async function readRequestBuffer(req,maxBytes){
  const chunks=[];let total=0;
  for await(const chunk of req){
    total+=chunk.length;
    if(total>maxBytes)throw Object.assign(new Error("The audio upload exceeds the 120 MB limit."),{status:413});
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks,total);
}
async function readJson(req){
  let raw="";
  for await(const chunk of req){raw+=chunk.toString("utf8");if(raw.length>1024*1024)throw Object.assign(new Error("The request is too large."),{status:413});}
  try{return raw?JSON.parse(raw):{};}catch(_){throw Object.assign(new Error("The request body is not valid JSON."),{status:400});}
}
function responseError(res,sendError,status,message){if(typeof sendError==="function")sendError(res,status,message);else{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify({error:message}));}}
function responseJson(res,sendJSON,status,data){if(typeof sendJSON==="function")sendJSON(res,status,data);else{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));}}
function trackAccess(row,userId){return row&&(row.user_id===String(userId)||row.is_public===true);}
function shapeTrack(row){
  return {
    id:row.id,title:row.title,artist:row.artist,kind:row.kind,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes||0),
    durationSeconds:row.duration_seconds===null?null:Number(row.duration_seconds),bpm:row.bpm,musicalKey:row.musical_key,
    swing:Number(row.swing||0),tags:row.tags||[],license:row.license,isPublic:row.is_public===true,
    waveform:row.waveform_json||[],coverUrl:row.cover_path?"/api/audio/tracks/"+row.id+"/artwork":null,
    streamUrl:"/api/audio/tracks/"+row.id+"/stream",createdAt:row.created_at,
    metadata:row.metadata||{},likeCount:Number(row.like_count||0),liked:row.liked===true
  };
}

const BRAND_KIT_FONTS=new Set(["Inter","DM Sans","Manrope","Space Grotesk","Plus Jakarta Sans","Montserrat","Lora"]);
const BRAND_KIT_CAPTIONS=new Set(["clean","bold","editorial","outline","boxed"]);
function validBrandColor(value){const color=String(value||"").trim();return /^#[0-9a-f]{6}$/i.test(color)?color.toUpperCase():null;}
function shapeBrandKit(row){return {id:row.id,name:row.name,primaryColor:row.primary_color,secondaryColor:row.secondary_color,accentColor:row.accent_color,fontFamily:row.font_family,captionStyle:row.caption_style,createdAt:row.created_at,updatedAt:row.updated_at};}

async function findReadableTrack(id,userId){
  const result=await pool.query("SELECT * FROM rizora_audio_tracks WHERE id=$1",[id]);
  const row=result.rows[0];
  if(!trackAccess(row,userId))return null;
  return row;
}
async function createJob(userId,kind,payload){
  const id=uid();
  const result=await pool.query(
    "INSERT INTO rizora_audio_jobs(id,user_id,kind,payload,status,progress,status_message) VALUES($1,$2,$3,$4::jsonb,'queued',0,'Waiting for an audio worker') RETURNING id,kind,status,progress,status_message,created_at",
    [id,String(userId),kind,JSON.stringify(payload||{})]
  );
  return result.rows[0];
}
async function routeStream(req,res,bucket,objectPath,mimeType,filename){
  const range=String(req.headers.range||"").trim();
  const headers={"Accept":"*/*"};
  if(range)headers.Range=range;
  const upstream=await storageRequest("/storage/v1/object/"+bucketPath(bucket,objectPath),{method:"GET",headers});
  const outHeaders={
    "Content-Type":mimeType||upstream.headers.get("content-type")||"application/octet-stream",
    "Accept-Ranges":upstream.headers.get("accept-ranges")||"bytes",
    "Cache-Control":"private, max-age=60",
    "X-Content-Type-Options":"nosniff",
    "Content-Disposition":'inline; filename="'+safeFilename(filename||"rizora-audio")+'"'
  };
  ["content-length","content-range","etag","last-modified"].forEach(name=>{const value=upstream.headers.get(name);if(value)outHeaders[name]=value;});
  if(upstream.status===416){
    res.writeHead(416,outHeaders);res.end();return;
  }
  if(!upstream.ok){
    await upstream.body?.cancel();
    responseError(res,null,upstream.status===404?404:502,"This audio file is not available right now.");
    return;
  }
  res.writeHead(upstream.status===206?206:200,outHeaders);
  if(!upstream.body){res.end();return;}
  Readable.fromWeb(upstream.body).pipe(res);
}
async function createTrack(userId,data){
  const id=uid();
  const result=await pool.query(
    `INSERT INTO rizora_audio_tracks(id,user_id,title,artist,kind,bucket,object_path,mime_type,size_bytes,duration_seconds,bpm,musical_key,swing,tags,license,is_public,waveform_json,metadata,cover_bucket,cover_path,waveform_bucket,waveform_path)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20,$21,$22) RETURNING *`,
    [id,String(userId),String(data.title||"Untitled audio").slice(0,120),String(data.artist||"RIZORA Creator").slice(0,120),data.kind,data.bucket,data.objectPath,data.mimeType,Number(data.sizeBytes||0),data.durationSeconds||null,data.bpm||null,data.musicalKey||null,Number(data.swing||0),safeTags(data.tags),safeLicense(data.license),data.isPublic===true,JSON.stringify(data.waveform||[]),JSON.stringify(data.metadata||{}),data.coverBucket||null,data.coverPath||null,data.waveformBucket||null,data.waveformPath||null]
  );
  return result.rows[0];
}
async function attachGeneratedTrack(job,output,metadata){
  const userId=job.user_id,trackId=uid(),kind=metadata.kind||"song",bucket=kind==="voiceover"?BUCKETS.voiceovers:BUCKETS.audio;
  const objectPath="users/"+userId+"/"+trackId+"/"+kind+"."+metadata.extension;
  const buffer=fs.readFileSync(output);
  await uploadObject(bucket,objectPath,buffer,metadata.mimeType);
  let waveform=metadata.waveform||[];
  const waveformPath="users/"+userId+"/"+trackId+"/waveform.json";
  let waveformBucket=null,waveformObjectPath=null;
  if(waveform.length){
    await uploadObject(BUCKETS.waveforms,waveformPath,Buffer.from(JSON.stringify(waveform)),"application/json");
    waveformBucket=BUCKETS.waveforms;waveformObjectPath=waveformPath;
  }
  const row=await createTrack(userId,{
    title:metadata.title,artist:metadata.artist||"RIZORA Creator",kind,bucket,objectPath,mimeType:metadata.mimeType,
    sizeBytes:buffer.length,durationSeconds:metadata.durationSeconds,bpm:metadata.bpm,musicalKey:metadata.musicalKey,
    swing:metadata.swing,tags:metadata.tags,license:metadata.license,isPublic:false,waveform,metadata:metadata.metadata||{},
    waveformBucket,waveformPath:waveformObjectPath
  });
  const stems=metadata.stems||[];
  for(const stem of stems){
    const stemId=uid(),stemBuffer=fs.readFileSync(stem.path),stemPath="users/"+userId+"/"+trackId+"/"+stem.name+".wav";
    await uploadObject(BUCKETS.stems,stemPath,stemBuffer,"audio/wav");
    await pool.query("INSERT INTO rizora_audio_stems(id,track_id,user_id,stem_type,bucket,object_path,mime_type,size_bytes) VALUES($1,$2,$3,$4,$5,$6,'audio/wav',$7)",[stemId,trackId,String(userId),stem.name,BUCKETS.stems,stemPath,stemBuffer.length]);
  }
  await pool.query("UPDATE rizora_audio_jobs SET track_id=$2,status='ready',progress=100,status_message='Saved to your RIZORA library',updated_at=NOW(),finished_at=NOW() WHERE id=$1",[job.id,trackId]);
  return row;
}
function runProgram(program,args,timeoutMs){
  return new Promise((resolve,reject)=>{
    const child=spawn(program,args,{stdio:["ignore","ignore","pipe"]});
    let stderr="";
    const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error(program+" timed out."));},timeoutMs||180000);
    child.stderr.on("data",chunk=>{stderr=(stderr+chunk.toString()).slice(-4000);});
    child.on("error",error=>{clearTimeout(timer);reject(error);});
    child.on("close",code=>{clearTimeout(timer);if(code===0)resolve(stderr);else reject(new Error(program+" failed: "+stderr.slice(-900)));});
  });
}
async function updateJob(jobId,progress,message){
  await pool.query("UPDATE rizora_audio_jobs SET progress=$2,status_message=$3,updated_at=NOW() WHERE id=$1 AND status='processing'",[jobId,clamp(progress,0,99),String(message).slice(0,180)]);
}
async function generateVoiceover(job,dir){
  const script=String(job.payload.text||"").trim().slice(0,5000);
  if(!script)throw new Error("Write a voiceover script before generating.");
  const output=path.join(dir,"voiceover.wav");
  const voice=String(job.payload.voice||"male").toLowerCase().replace(/[^a-z0-9+_-]/g,"").slice(0,32)||"male";
  const speed=clamp(job.payload.speed||155,105,225);
  await updateJob(job.id,18,"Preparing RIZORA's local voice engine");
  const speech=require("./audio-engine/tts");
  const rendered=speech.renderSpeech(script,output,{voice,speed});
  await updateJob(job.id,72,"Rendering your voiceover");
  return {output,metadata:{title:job.payload.title||"NOIR voiceover",kind:"voiceover",extension:"wav",mimeType:"audio/wav",durationSeconds:rendered.durationSeconds,tags:["voiceover","noir"],metadata:{voice,speed,speechEngine:rendered.engine,script}}};
}
async function inspectAudio(file){
  try{
    const output=await new Promise((resolve,reject)=>{
      const child=spawn("ffprobe",["-v","error","-show_entries","format=duration:format_tags=title,artist","-of","json",file],{stdio:["ignore","pipe","ignore"]});
      let data="";child.stdout.on("data",chunk=>data+=chunk.toString());child.on("error",reject);child.on("close",code=>code===0?resolve(data):reject(new Error("ffprobe failed")));
    });
    const parsed=JSON.parse(output),duration=Number(parsed.format&&parsed.format.duration||0);
    return {durationSeconds:Number.isFinite(duration)&&duration>0?Number(duration.toFixed(2)):null,tags:parsed.format&&parsed.format.tags||{}};
  }catch(_){return {durationSeconds:null,tags:{}};}
}
async function mixdown(job,dir){
  const beatId=String(job.payload.beatTrackId||""),voiceId=String(job.payload.voiceTrackId||"");
  const [beat,voice]=await Promise.all([pool.query("SELECT * FROM rizora_audio_tracks WHERE id=$1 AND user_id=$2",[beatId,job.user_id]),pool.query("SELECT * FROM rizora_audio_tracks WHERE id=$1 AND user_id=$2",[voiceId,job.user_id])]);
  if(!beat.rows[0]||!voice.rows[0])throw new Error("Choose a beat and a voiceover from your library.");
  const beatFile=path.join(dir,"beat-source"),voiceFile=path.join(dir,"voice-source"),output=path.join(dir,"mixdown.wav");
  fs.writeFileSync(beatFile,await downloadObject(beat.rows[0].bucket,beat.rows[0].object_path));
  fs.writeFileSync(voiceFile,await downloadObject(voice.rows[0].bucket,voice.rows[0].object_path));
  const vocalGain=clamp(job.payload.vocalGain===undefined?1:job.payload.vocalGain,0,2.5);
  const beatGain=clamp(job.payload.beatGain===undefined?0.82:job.payload.beatGain,0,2.5);
  const pan=clamp(job.payload.pan||0,-1,1);
  const low=clamp(job.payload.lowGain||0,-12,12),mid=clamp(job.payload.midGain||0,-12,12),high=clamp(job.payload.highGain||0,-12,12);
  const compression=clamp(job.payload.compression===undefined?2:job.payload.compression,1,12);
  const filters="[0:a]volume="+beatGain.toFixed(2)+"[beat];[1:a]volume="+vocalGain.toFixed(2)+",pan=stereo|c0=c0*"+(pan>0?1-pan:1).toFixed(3)+"|c1=c0*"+(pan<0?1+pan:1).toFixed(3)+",equalizer=f=120:t=q:w=1:g="+low.toFixed(1)+",equalizer=f=1000:t=q:w=1:g="+mid.toFixed(1)+",equalizer=f=8000:t=q:w=1:g="+high.toFixed(1)+",acompressor=threshold=-"+(18+compression).toFixed(1)+"dB:ratio="+compression.toFixed(1)+":attack=15:release=120[vocal];[beat][vocal]amix=inputs=2:duration=longest:dropout_transition=0,alimiter=limit=0.96[out]";
  await updateJob(job.id,28,"Balancing the beat and vocal");
  await runProgram("ffmpeg",["-hide_banner","-loglevel","error","-y","-i",beatFile,"-i",voiceFile,"-filter_complex",filters,"-map","[out]","-c:a","pcm_s16le",output],240000);
  const stats=await inspectAudio(output);
  return {output,metadata:{title:job.payload.title||"RIZORA mixdown",kind:"mixdown",extension:"wav",mimeType:"audio/wav",durationSeconds:stats.durationSeconds,bpm:beat.rows[0].bpm,musicalKey:beat.rows[0].musical_key,tags:["mixdown","vocal","beat"],metadata:{beatTrackId:beatId,voiceTrackId:voiceId,levels:{vocalGain,beatGain,pan,low,mid,high,compression}}}};
}
async function processJob(job){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rizora-audio-"));
  workerActiveJob=job.id;
  try{
    await updateJob(job.id,8,"Starting audio processing");
    if(job.kind==="beat"||job.kind==="music"){
      await updateJob(job.id,16,"Building the beat grid");
      const rendered=Synth.renderPattern(job.payload,dir);
      const kind=job.kind==="beat"?"beat":"song";
      const stemFiles=job.payload.includeStems===false?[]:[
        {name:"drums",path:rendered.outputs.drums.path},
        {name:"bass",path:rendered.outputs.bass.path},
        {name:"melody",path:rendered.outputs.melody.path}
      ];
      await updateJob(job.id,78,"Saving the mix and stems to your library");
      return await attachGeneratedTrack(job,rendered.outputs.full.path,{
        title:job.payload.title||(kind==="beat"?"Untitled beat":"Untitled track"),kind,extension:"wav",mimeType:"audio/wav",
        durationSeconds:rendered.durationSeconds,bpm:rendered.bpm,musicalKey:rendered.musicalKey,swing:rendered.swing,
        waveform:rendered.waveform,tags:job.payload.tags||[kind,"self-hosted"],license:job.payload.license,stems:stemFiles,
        metadata:{engine:"RIZORA built-in sequencer",pattern:Synth.normalizePattern(job.payload.pattern),prompt:String(job.payload.prompt||"").slice(0,1200),lyrics:String(job.payload.lyrics||"").slice(0,3500),requestedEngine:String(job.payload.modelId||"self-hosted").slice(0,48)}
      });
    }
    if(job.kind==="voiceover"){
      const generated=await generateVoiceover(job,dir);
      await updateJob(job.id,82,"Saving your voiceover to the library");
      return await attachGeneratedTrack(job,generated.output,Object.assign(generated.metadata,{tags:safeTags(job.payload.tags||["voiceover","noir"])}));
    }
    if(job.kind==="mixdown"){
      const mixed=await mixdown(job,dir);
      await updateJob(job.id,82,"Saving your mixdown to the library");
      return await attachGeneratedTrack(job,mixed.output,mixed.metadata);
    }
    if(job.kind==="analyze"){
      const result=await pool.query("SELECT * FROM rizora_audio_tracks WHERE id=$1 AND user_id=$2",[job.payload.trackId,job.user_id]);
      if(!result.rows[0])throw new Error("The uploaded audio is no longer in your library.");
      const track=result.rows[0],file=path.join(dir,safeFilename(track.object_path.split("/").pop()));
      fs.writeFileSync(file,await downloadObject(track.bucket,track.object_path));
      await updateJob(job.id,40,"Reading audio tags and duration");
      const stats=await inspectAudio(file);
      await pool.query("UPDATE rizora_audio_tracks SET duration_seconds=COALESCE($2,duration_seconds),metadata=metadata||$3::jsonb,updated_at=NOW() WHERE id=$1",[track.id,stats.durationSeconds,JSON.stringify({extractedTags:stats.tags})]);
      await pool.query("UPDATE rizora_audio_jobs SET status='ready',progress=100,status_message='Audio tags extracted',track_id=$2,updated_at=NOW(),finished_at=NOW() WHERE id=$1",[job.id,track.id]);
      return result.rows[0];
    }
    throw new Error("This audio job type is not supported.");
  }finally{
    workerActiveJob=null;
    try{fs.rmSync(dir,{recursive:true,force:true});}catch(_){}
  }
}
async function claimNextJob(){
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const found=await client.query("SELECT * FROM rizora_audio_jobs WHERE status='queued' AND available_at<=NOW() ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED");
    const job=found.rows[0];
    if(!job){await client.query("COMMIT");return null;}
    const updated=await client.query("UPDATE rizora_audio_jobs SET status='processing',progress=3,attempts=attempts+1,started_at=COALESCE(started_at,NOW()),updated_at=NOW(),status_message='Worker claimed this job' WHERE id=$1 RETURNING *",[job.id]);
    await client.query("COMMIT");
    return updated.rows[0];
  }catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}
  finally{client.release();}
}
async function runWorkerCycle(){
  if(!pool)return;
  const job=await claimNextJob();
  if(!job)return;
  try{await processJob(job);}
  catch(error){
    const message=String(error&&error.message||"Audio rendering failed.").slice(0,500);
    await pool.query("UPDATE rizora_audio_jobs SET status='failed',progress=0,status_message='Audio job failed',error_message=$2,updated_at=NOW(),finished_at=NOW() WHERE id=$1",[job.id,message]);
    workerError=message;
    console.error("RIZORA audio job failed:",job.id,message);
  }
  workerLastRun=new Date().toISOString();
}
async function workerLoop(){
  if(workerStopping)return;
  try{
    await ensureAudioSchema();
    await ensureStorageBuckets();
    await runWorkerCycle();
    workerError="";
    workerFailureCount=0;
    workerRetryDelayMs=workerActiveJob?1000:2000;
  }catch(error){
    workerError=String(error&&error.message||error);
    workerFailureCount=Math.min(workerFailureCount+1,8);
    workerRetryDelayMs=Math.min(60000,1400*Math.pow(2,workerFailureCount-1));
    console.error("RIZORA audio worker:",workerError,"Retrying in",workerRetryDelayMs,"ms");
  }
  if(!workerStopping)workerTimer=setTimeout(workerLoop,workerError?workerRetryDelayMs:(workerActiveJob?1000:2000));
}
function startAudioWorker(){
  if(workerStarted)return {started:true};
  workerStarted=true;workerStopping=false;
  workerLoop().catch(error=>{workerError=String(error&&error.message||error);});
  console.log("RIZORA self-hosted audio worker started.");
  return {started:true};
}
function stopAudioWorker(){
  workerStopping=true;
  if(workerTimer)clearTimeout(workerTimer);
  workerStarted=false;
}
function audioWorkerStatus(){
  return {running:workerStarted&&!workerStopping,activeJob:workerActiveJob,lastRunAt:workerLastRun,error:workerError||null,retryAfterMs:workerError?workerRetryDelayMs:0};
}
async function handleRizoraAudio(context){
  const {req,res,db,getCurrentUser,sendJSON,sendError}=context;
  const url=new URL(req.url,"http://localhost");
  const pathname=url.pathname;
  if(!pathname.startsWith("/api/audio/"))return false;
  if(req.method==="GET"&&pathname==="/api/audio/health"){
    responseJson(res,sendJSON,200,{ok:true,engine:"self-hosted",worker:audioWorkerStatus(),database:!!pool,storage:!!(SUPABASE_URL&&SUPABASE_SERVICE_ROLE_KEY)});
    return true;
  }
  let user=null;
  try{user=typeof getCurrentUser==="function"?getCurrentUser(db,req):null;}catch(_){}
  if(!user){responseError(res,sendError,401,"Sign in to use the RIZORA audio library.");return true;}
  try{
    await ensureAudioSchema();

    if(pathname==="/api/audio/brand-kits"&&req.method==="GET"){
      const result=await pool.query("SELECT * FROM rizora_audio_brand_kits WHERE user_id=$1 ORDER BY updated_at DESC,created_at DESC",[String(user.id)]);
      responseJson(res,sendJSON,200,{kits:result.rows.map(shapeBrandKit)});
      return true;
    }
    if(pathname==="/api/audio/brand-kits"&&req.method==="POST"){
      const body=await readJson(req),name=String(body.name||"").trim().slice(0,64);
      if(!name){responseError(res,sendError,400,"Give your Brand Kit a name.");return true;}
      const primary=validBrandColor(body.primaryColor),secondary=validBrandColor(body.secondaryColor),accent=validBrandColor(body.accentColor);
      if(!primary||!secondary||!accent){responseError(res,sendError,400,"Choose valid colours for all three Brand Kit colour fields.");return true;}
      const font=String(body.fontFamily||"Inter"),caption=String(body.captionStyle||"clean");
      if(!BRAND_KIT_FONTS.has(font)||!BRAND_KIT_CAPTIONS.has(caption)){responseError(res,sendError,400,"Choose a supported font and caption style.");return true;}
      const result=await pool.query(
        "INSERT INTO rizora_audio_brand_kits(id,user_id,name,primary_color,secondary_color,accent_color,font_family,caption_style) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
        [uid(),String(user.id),name,primary,secondary,accent,font,caption]
      );
      responseJson(res,sendJSON,201,{kit:shapeBrandKit(result.rows[0])});
      return true;
    }
    const brandKitMatch=pathname.match(/^\/api\/audio\/brand-kits\/([0-9a-f-]{36})$/i);
    if(brandKitMatch&&req.method==="PATCH"){
      const body=await readJson(req),name=body.name===undefined?null:String(body.name||"").trim().slice(0,64);
      if(name!==null&&!name){responseError(res,sendError,400,"A Brand Kit name cannot be empty.");return true;}
      const primary=body.primaryColor===undefined?null:validBrandColor(body.primaryColor);
      const secondary=body.secondaryColor===undefined?null:validBrandColor(body.secondaryColor);
      const accent=body.accentColor===undefined?null:validBrandColor(body.accentColor);
      if((body.primaryColor!==undefined&&!primary)||(body.secondaryColor!==undefined&&!secondary)||(body.accentColor!==undefined&&!accent)){responseError(res,sendError,400,"Choose valid hexadecimal colours for your Brand Kit.");return true;}
      const font=body.fontFamily===undefined?null:String(body.fontFamily),caption=body.captionStyle===undefined?null:String(body.captionStyle);
      if((font!==null&&!BRAND_KIT_FONTS.has(font))||(caption!==null&&!BRAND_KIT_CAPTIONS.has(caption))){responseError(res,sendError,400,"Choose a supported font and caption style.");return true;}
      const result=await pool.query(
        "UPDATE rizora_audio_brand_kits SET name=COALESCE($3,name),primary_color=COALESCE($4,primary_color),secondary_color=COALESCE($5,secondary_color),accent_color=COALESCE($6,accent_color),font_family=COALESCE($7,font_family),caption_style=COALESCE($8,caption_style),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *",
        [brandKitMatch[1],String(user.id),name,primary,secondary,accent,font,caption]
      );
      if(!result.rows[0]){responseError(res,sendError,404,"Brand Kit not found.");return true;}
      responseJson(res,sendJSON,200,{kit:shapeBrandKit(result.rows[0])});
      return true;
    }
    if(brandKitMatch&&req.method==="DELETE"){
      const result=await pool.query("DELETE FROM rizora_audio_brand_kits WHERE id=$1 AND user_id=$2 RETURNING id",[brandKitMatch[1],String(user.id)]);
      if(!result.rows[0]){responseError(res,sendError,404,"Brand Kit not found.");return true;}
      responseJson(res,sendJSON,200,{deleted:true,id:result.rows[0].id});
      return true;
    }

    if(pathname==="/api/audio/storage/ready"&&req.method==="GET"){
      await ensureStorageBuckets();
      responseJson(res,sendJSON,200,{ok:true,buckets:Object.values(BUCKETS)});
      return true;
    }
    if(pathname==="/api/audio/library"&&req.method==="GET"){
      const query=String(url.searchParams.get("q")||"").trim().slice(0,120),kind=String(url.searchParams.get("kind")||"").trim();
      const limit=clamp(url.searchParams.get("limit")||40,1,100),offset=clamp(url.searchParams.get("offset")||0,0,5000);
      const values=[String(user.id)],clauses=["(user_id=$1 OR is_public=true)"];
      if(kind&&["beat","song","voiceover","recording","mixdown"].includes(kind)){values.push(kind);clauses.push("kind=$"+values.length);}
      if(query){values.push(query);clauses.push("search_vector @@ websearch_to_tsquery('simple',$"+values.length+")");}
      values.push(limit,offset);
      const result=await pool.query(
        "SELECT t.*,COALESCE((SELECT COUNT(*) FROM rizora_audio_likes l WHERE l.track_id=t.id),0)::int AS like_count,EXISTS(SELECT 1 FROM rizora_audio_likes l WHERE l.track_id=t.id AND l.user_id=$1) AS liked FROM rizora_audio_tracks t WHERE "+clauses.join(" AND ")+" ORDER BY t.created_at DESC LIMIT $"+(values.length-1)+" OFFSET $"+values.length,values
      );
      responseJson(res,sendJSON,200,{tracks:result.rows.map(shapeTrack),worker:audioWorkerStatus()});
      return true;
    }
    if(pathname==="/api/audio/uploads"&&req.method==="POST"){
      const mime=String(req.headers["content-type"]||"application/octet-stream").split(";")[0].toLowerCase();
      if(!AUDIO_TYPES.has(mime)){responseError(res,sendError,415,"Choose an MP3, WAV, FLAC, AAC, OGG or supported audio file.");return true;}
      const length=Number(req.headers["content-length"]||0);
      if(length>MAX_UPLOAD_BYTES){responseError(res,sendError,413,"The audio upload exceeds RIZORA\'s "+Math.ceil(MAX_UPLOAD_BYTES/(1024*1024))+" MB limit.");return true;}
      const buffer=await readRequestBuffer(req,MAX_UPLOAD_BYTES);
      if(!buffer.length){responseError(res,sendError,400,"Choose an audio file to upload.");return true;}
      await ensureStorageBuckets();
      const id=uid(),filename=safeFilename(decodeURIComponent(String(req.headers["x-audio-filename"]||"audio.wav")));
      const objectPath="users/"+String(user.id)+"/"+id+"/"+filename,bucket=BUCKETS.audio;
      await uploadObject(bucket,objectPath,buffer,mime);
      const tags=safeTags(req.headers["x-audio-tags"]||"");
      const row=await createTrack(user.id,{
        title:decodeURIComponent(String(req.headers["x-audio-title"]||filename.replace(/\.[^.]+$/,""))).slice(0,120),
        artist:decodeURIComponent(String(req.headers["x-audio-artist"]||user.displayName||user.username||"RIZORA Creator")).slice(0,120),
        kind:["beat","song","voiceover","recording"].includes(String(req.headers["x-audio-kind"]||""))?String(req.headers["x-audio-kind"]):"song",
        bucket,objectPath,mimeType:mime,sizeBytes:buffer.length,bpm:clamp(req.headers["x-audio-bpm"]||0,0,240)||null,
        musicalKey:String(req.headers["x-audio-key"]||"").slice(0,20)||null,tags,license:safeLicense(req.headers["x-audio-license"]),
        isPublic:false,metadata:{source:"creator-upload",originalFilename:filename}
      });
      const job=await createJob(user.id,"analyze",{trackId:row.id});
      responseJson(res,sendJSON,201,{track:shapeTrack(row),analysisJobId:job.id});
      return true;
    }
    if(pathname==="/api/audio/artwork"&&req.method==="POST"){
      const trackId=String(url.searchParams.get("trackId")||"");
      const existing=await pool.query("SELECT id FROM rizora_audio_tracks WHERE id=$1 AND user_id=$2",[trackId,String(user.id)]);
      if(!existing.rows[0]){responseError(res,sendError,404,"Choose a track in your library first.");return true;}
      const mime=String(req.headers["content-type"]||"").split(";")[0].toLowerCase();
      if(!IMAGE_TYPES.has(mime)){responseError(res,sendError,415,"Cover art must be PNG, JPG or WebP.");return true;}
      const buffer=await readRequestBuffer(req,12*1024*1024);
      const extension=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
      const objectPath="users/"+String(user.id)+"/"+trackId+"/cover."+extension;
      await ensureStorageBuckets();await uploadObject(BUCKETS.artwork,objectPath,buffer,mime);
      await pool.query("UPDATE rizora_audio_tracks SET cover_bucket=$2,cover_path=$3,updated_at=NOW() WHERE id=$1",[trackId,BUCKETS.artwork,objectPath]);
      responseJson(res,sendJSON,200,{success:true,coverUrl:"/api/audio/tracks/"+trackId+"/artwork"});
      return true;
    }
    if(req.method==="GET"&&pathname==="/api/audio/jobs"){
      const result=await pool.query("SELECT id,kind,status,progress,status_message,track_id,error_message,created_at,updated_at,finished_at FROM rizora_audio_jobs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 40",[String(user.id)]);
      responseJson(res,sendJSON,200,{jobs:result.rows.map(row=>({id:row.id,kind:row.kind,status:row.status,progress:row.progress,message:row.status_message,trackId:row.track_id,error:row.error_message,createdAt:row.created_at,updatedAt:row.updated_at,finishedAt:row.finished_at}))});
      return true;
    }
    if(req.method==="POST"&&pathname==="/api/audio/jobs"){
      const body=await readJson(req);
      const kind=String(body.kind||"");
      if(!["beat","music","voiceover","mixdown"].includes(kind)){responseError(res,sendError,400,"Choose a beat, music, voiceover or mixdown job.");return true;}
      if(kind==="voiceover"&&!String(body.text||"").trim()){responseError(res,sendError,400,"Write your voiceover script before generating.");return true;}
      if(kind==="mixdown"&&(!body.beatTrackId||!body.voiceTrackId)){responseError(res,sendError,400,"Choose a beat and a voiceover to mix.");return true;}
      const payload=Object.assign({},body,{
        bpm:clamp(body.bpm||112,60,180),swing:clamp(body.swing||0,0,0.48),
        durationSeconds:clamp(body.durationSeconds||30,8,60),
        tags:safeTags(body.tags||[kind]),license:safeLicense(body.license)
      });
      delete payload.kind;
      const job=await createJob(user.id,kind,payload);
      responseJson(res,sendJSON,202,{job:{id:job.id,kind:job.kind,status:job.status,progress:job.progress,message:job.status_message,createdAt:job.created_at},engine:"RIZORA self-hosted audio worker"});
      return true;
    }
    const jobMatch=pathname.match(/^\/api\/audio\/jobs\/([0-9a-f-]{36})$/i);
    if(jobMatch&&req.method==="GET"){
      const result=await pool.query("SELECT * FROM rizora_audio_jobs WHERE id=$1 AND user_id=$2",[jobMatch[1],String(user.id)]);
      if(!result.rows[0]){responseError(res,sendError,404,"Audio job not found.");return true;}
      const job=result.rows[0];
      responseJson(res,sendJSON,200,{job:{id:job.id,kind:job.kind,status:job.status,progress:job.progress,message:job.status_message,trackId:job.track_id,error:job.error_message,createdAt:job.created_at,updatedAt:job.updated_at,finishedAt:job.finished_at}});
      return true;
    }
    if(jobMatch&&req.method==="DELETE"){
      const result=await pool.query("UPDATE rizora_audio_jobs SET status='cancelled',status_message='Cancelled by creator',updated_at=NOW(),finished_at=NOW() WHERE id=$1 AND user_id=$2 AND status='queued' RETURNING id",[jobMatch[1],String(user.id)]);
      responseJson(res,sendJSON,200,{cancelled:result.rowCount===1});
      return true;
    }
    const streamMatch=pathname.match(/^\/api\/audio\/tracks\/([0-9a-f-]{36})\/stream$/i);
    if(streamMatch&&req.method==="GET"){
      const row=await findReadableTrack(streamMatch[1],user.id);
      if(!row){responseError(res,sendError,404,"Audio track not found.");return true;}
      await routeStream(req,res,row.bucket,row.object_path,row.mime_type,row.title+"."+String(row.mime_type).split("/")[1]);
      return true;
    }
    const artMatch=pathname.match(/^\/api\/audio\/tracks\/([0-9a-f-]{36})\/artwork$/i);
    if(artMatch&&req.method==="GET"){
      const row=await findReadableTrack(artMatch[1],user.id);
      if(!row||!row.cover_path){responseError(res,sendError,404,"Cover art not found.");return true;}
      await routeStream(req,res,row.cover_bucket,row.cover_path,row.cover_path.toLowerCase().endsWith(".png")?"image/png":row.cover_path.toLowerCase().endsWith(".webp")?"image/webp":"image/jpeg","cover-art");
      return true;
    }
    const stemMatch=pathname.match(/^\/api\/audio\/stems\/([0-9a-f-]{36})\/stream$/i);
    if(stemMatch&&req.method==="GET"){
      const result=await pool.query("SELECT s.*,t.is_public,t.user_id AS track_owner FROM rizora_audio_stems s JOIN rizora_audio_tracks t ON t.id=s.track_id WHERE s.id=$1",[stemMatch[1]]);
      const stem=result.rows[0];
      if(!stem||!(stem.user_id===String(user.id)||stem.is_public===true)){responseError(res,sendError,404,"Audio stem not found.");return true;}
      await routeStream(req,res,stem.bucket,stem.object_path,stem.mime_type,stem.stem_type+".wav");
      return true;
    }
    const trackMatch=pathname.match(/^\/api\/audio\/tracks\/([0-9a-f-]{36})$/i);
    if(trackMatch&&req.method==="GET"){
      const row=await findReadableTrack(trackMatch[1],user.id);
      if(!row){responseError(res,sendError,404,"Audio track not found.");return true;}
      const stems=await pool.query("SELECT id,stem_type,mime_type,size_bytes FROM rizora_audio_stems WHERE track_id=$1 ORDER BY stem_type",[row.id]);
      const likes=await pool.query("SELECT COUNT(*)::int AS count,EXISTS(SELECT 1 FROM rizora_audio_likes WHERE track_id=$1 AND user_id=$2) AS liked FROM rizora_audio_likes WHERE track_id=$1",[row.id,String(user.id)]);
      const shaped=shapeTrack(Object.assign({},row,{like_count:likes.rows[0].count,liked:likes.rows[0].liked}));
      shaped.stems=stems.rows.map(stem=>({id:stem.id,type:stem.stem_type,mimeType:stem.mime_type,sizeBytes:Number(stem.size_bytes),streamUrl:"/api/audio/stems/"+stem.id+"/stream"}));
      responseJson(res,sendJSON,200,{track:shaped});
      return true;
    }
    const likeMatch=pathname.match(/^\/api\/audio\/tracks\/([0-9a-f-]{36})\/like$/i);
    if(likeMatch&&(req.method==="POST"||req.method==="DELETE")){
      const track=await findReadableTrack(likeMatch[1],user.id);
      if(!track){responseError(res,sendError,404,"Audio track not found.");return true;}
      if(req.method==="POST")await pool.query("INSERT INTO rizora_audio_likes(user_id,track_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[String(user.id),track.id]);
      else await pool.query("DELETE FROM rizora_audio_likes WHERE user_id=$1 AND track_id=$2",[String(user.id),track.id]);
      responseJson(res,sendJSON,200,{liked:req.method==="POST"});
      return true;
    }
    if(req.method==="PATCH"&&trackMatch){
      const body=await readJson(req);
      const update=await pool.query("UPDATE rizora_audio_tracks SET title=COALESCE($3,title),tags=COALESCE($4,tags),license=COALESCE($5,license),is_public=COALESCE($6,is_public),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *",[trackMatch[1],String(user.id),body.title?String(body.title).slice(0,120):null,Array.isArray(body.tags)?safeTags(body.tags):null,body.license?safeLicense(body.license):null,typeof body.isPublic==="boolean"?body.isPublic:null]);
      if(!update.rows[0]){responseError(res,sendError,404,"Audio track not found.");return true;}
      responseJson(res,sendJSON,200,{track:shapeTrack(update.rows[0])});
      return true;
    }
    if(req.method==="POST"&&pathname==="/api/audio/history"){
      const body=await readJson(req),track=await findReadableTrack(String(body.trackId||""),user.id);
      if(!track){responseError(res,sendError,404,"Audio track not found.");return true;}
      await pool.query("INSERT INTO rizora_audio_history(user_id,track_id,position_seconds,completed) VALUES($1,$2,$3,$4)",[String(user.id),track.id,clamp(body.positionSeconds||0,0,86400),body.completed===true]);
      responseJson(res,sendJSON,202,{saved:true});
      return true;
    }
    if(req.method==="GET"&&pathname==="/api/audio/history"){
      const result=await pool.query("SELECT t.*,h.listened_at,h.position_seconds,h.completed FROM rizora_audio_history h JOIN rizora_audio_tracks t ON t.id=h.track_id WHERE h.user_id=$1 ORDER BY h.listened_at DESC LIMIT 60",[String(user.id)]);
      responseJson(res,sendJSON,200,{history:result.rows.map(shapeTrack)});
      return true;
    }
    if(req.method==="GET"&&pathname==="/api/audio/queue"){
      const result=await pool.query("SELECT t.* FROM rizora_audio_queue_items q JOIN rizora_audio_tracks t ON t.id=q.track_id WHERE q.user_id=$1 ORDER BY q.position ASC",[String(user.id)]);
      responseJson(res,sendJSON,200,{queue:result.rows.map(shapeTrack)});
      return true;
    }
    if(req.method==="PUT"&&pathname==="/api/audio/queue"){
      const body=await readJson(req),ids=Array.isArray(body.trackIds)?body.trackIds.slice(0,200):[];
      const existing=ids.length?await pool.query("SELECT id FROM rizora_audio_tracks WHERE id=ANY($1::uuid[]) AND (user_id=$2 OR is_public=true)",[ids,String(user.id)]):{rows:[]};
      const allowed=new Set(existing.rows.map(row=>row.id));
      await pool.query("DELETE FROM rizora_audio_queue_items WHERE user_id=$1",[String(user.id)]);
      for(let index=0;index<ids.length;index++)if(allowed.has(ids[index]))await pool.query("INSERT INTO rizora_audio_queue_items(user_id,track_id,position) VALUES($1,$2,$3) ON CONFLICT(user_id,track_id) DO UPDATE SET position=EXCLUDED.position",[String(user.id),ids[index],index]);
      responseJson(res,sendJSON,200,{saved:true,count:allowed.size});
      return true;
    }
    if(req.method==="GET"&&pathname==="/api/audio/playlists"){
      const lists=await pool.query("SELECT * FROM rizora_audio_playlists WHERE user_id=$1 OR is_public=true ORDER BY updated_at DESC",[String(user.id)]);
      responseJson(res,sendJSON,200,{playlists:lists.rows.map(row=>({id:row.id,title:row.title,description:row.description,isPublic:row.is_public,createdAt:row.created_at}))});
      return true;
    }
    if(req.method==="POST"&&pathname==="/api/audio/playlists"){
      const body=await readJson(req),id=uid(),title=String(body.title||"Untitled playlist").trim().slice(0,80);
      const result=await pool.query("INSERT INTO rizora_audio_playlists(id,user_id,title,description,is_public) VALUES($1,$2,$3,$4,$5) RETURNING *",[id,String(user.id),title,String(body.description||"").slice(0,300),body.isPublic===true]);
      responseJson(res,sendJSON,201,{playlist:{id:result.rows[0].id,title:result.rows[0].title,description:result.rows[0].description,isPublic:result.rows[0].is_public}});
      return true;
    }
    const playlistMatch=pathname.match(/^\/api\/audio\/playlists\/([0-9a-f-]{36})\/items$/i);
    if(playlistMatch&&req.method==="POST"){
      const body=await readJson(req),playlist=await pool.query("SELECT id FROM rizora_audio_playlists WHERE id=$1 AND user_id=$2",[playlistMatch[1],String(user.id)]);
      const track=await findReadableTrack(String(body.trackId||""),user.id);
      if(!playlist.rows[0]||!track){responseError(res,sendError,404,"Playlist or audio track not found.");return true;}
      await pool.query("INSERT INTO rizora_audio_playlist_items(playlist_id,track_id,position) VALUES($1,$2,COALESCE((SELECT MAX(position)+1 FROM rizora_audio_playlist_items WHERE playlist_id=$1),0)) ON CONFLICT DO NOTHING",[playlistMatch[1],track.id]);
      responseJson(res,sendJSON,201,{added:true});
      return true;
    }
    const deleteTrack=pathname.match(/^\/api\/audio\/tracks\/([0-9a-f-]{36})$/i);
    if(deleteTrack&&req.method==="DELETE"){
      const track=await pool.query("SELECT * FROM rizora_audio_tracks WHERE id=$1 AND user_id=$2",[deleteTrack[1],String(user.id)]);
      if(!track.rows[0]){responseError(res,sendError,404,"Audio track not found.");return true;}
      const stems=await pool.query("SELECT bucket,object_path FROM rizora_audio_stems WHERE track_id=$1",[deleteTrack[1]]);
      for(const stem of stems.rows)await removeObject(stem.bucket,stem.object_path);
      await removeObject(track.rows[0].bucket,track.rows[0].object_path);
      if(track.rows[0].cover_bucket&&track.rows[0].cover_path)await removeObject(track.rows[0].cover_bucket,track.rows[0].cover_path);
      if(track.rows[0].waveform_bucket&&track.rows[0].waveform_path)await removeObject(track.rows[0].waveform_bucket,track.rows[0].waveform_path);
      await pool.query("DELETE FROM rizora_audio_tracks WHERE id=$1",[deleteTrack[1]]);
      responseJson(res,sendJSON,200,{deleted:true});
      return true;
    }
    responseError(res,sendError,404,"RIZORA audio route not found.");
    return true;
  }catch(error){
    const status=Number(error&&error.status)||(/not connected|not configured/i.test(String(error&&error.message))?503:500);
    console.error("RIZORA audio API error:",error&&error.message||error);
    responseError(res,sendError,status,status===500?"RIZORA could not complete this audio request. Try again shortly.":String(error.message||"Audio request failed."));
    return true;
  }
}

module.exports={
  handleRizoraAudio,ensureAudioSchema,ensureStorageBuckets,startAudioWorker,stopAudioWorker,audioWorkerStatus
};
