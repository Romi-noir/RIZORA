"use strict";

const crypto = require("crypto");
const { STEM_KEYS, createStemPrediction, getStemPrediction, normalizeStemOutputs, downloadStemFile } = require("./rizora-stem-separation");
const { createPrivateDownloadUrl, integrationsConfig, integrationStatus } = require("./rizora-integrations");
const { isAceStepConfigured, resolveMusicModel, submitMusicRequest, getMusicRequestStatus, getMusicRequestResult, downloadAceStepAudio } = require("./rizora-ace-step");
const { handleRizoraMusicServices } = require("./rizora-v2-music-services");


function uid(prefix){
  return prefix + "_" + crypto.randomBytes(8).toString("hex");
}


async function readBody(req){
  let raw="";

  for await(const chunk of req){
    raw += chunk;
  }

  try{
    return JSON.parse(raw || "{}");
  }catch{
    return {};
  }
}


function ensureMusic(db){

  db.musicProjects = db.musicProjects || [];
  db.musicTracks = db.musicTracks || [];
  db.musicBeats = db.musicBeats || [];
  db.musicStems = db.musicStems || [];
  db.musicAIJobs = db.musicAIJobs || [];
  db.musicCredits = db.musicCredits || [];
  db.musicContributors = db.musicContributors || [];
  db.musicOutputs = db.musicOutputs || [];
  db.musicDistributions = db.musicDistributions || [];
  db.musicMarketplace = db.musicMarketplace || [];
  db.musicUsage = db.musicUsage || [];
  db.musicLicenses = db.musicLicenses || [];
  db.musicRights = db.musicRights || [];
  db.musicCatalog = db.musicCatalog || [];
  db.musicPlatformReleases = db.musicPlatformReleases || [];
  db.musicRoyalties = db.musicRoyalties || [];

}



function createCredits(user,body={}){
  return {

    distributor:"RIZORA",
    catalog:"RIZORA",

    label:
      (user.username === "romi" || user.username === "RoMi") && body.labelChoice
        ? body.labelChoice
        : "Royal Saents Records",

    ownerChoice:user.username === "romi" || user.username === "RoMi"

  };

}




function addContributor(db,data){

 db.musicContributors.push({

  id:uid("contributor"),

  trackId:
   data.trackId || null,

  userId:
   data.userId || null,

  name:
   data.name || "Unknown",

  role:
   data.role || "artist",

  percentage:
   Number(data.percentage || 0),

  createdAt:
   new Date().toISOString()

 });

}


function createLicense(db,data){

 const license={

  id:uid("license"),

  beatId:
   data.beatId || null,

  ownerId:
   data.ownerId || null,

  type:
   data.type || "free",

  commercial:
   Boolean(data.commercial),

  exclusive:
   Boolean(data.exclusive),

  allowedUses:
   Number(data.allowedUses || 0),

  createdAt:
   new Date().toISOString()

 };


 db.musicLicenses.push(license);

 return license;

}


function createReleaseMetadata(data,user,db){

 const release={

  id:uid("release_meta"),

  userId:user.id,

  title:
   String(data.title || "Untitled Release"),

  artist:
   data.artist || user.username,

  featuring:
   data.featuring || [],

  artwork:
   data.artwork || null,

  audioUrl:
   data.audioUrl || null,

  videoUrl:
   data.videoUrl || null,

  visualUrl:
   data.visualUrl || null,

  genre:
   data.genre || "Afrobeats",

  mood:
   data.mood || "modern",

  language:
   data.language || "English",

  releaseDate:
   data.releaseDate ||
   new Date().toISOString(),

  trackIds:
   data.trackIds || [],

  contributors:
   db.musicContributors.filter(
    c =>
    data.trackIds &&
    data.trackIds.includes(c.trackId)
   ),

  licenses:
   db.musicLicenses.filter(
    l =>
    data.trackIds &&
    data.trackIds.includes(l.beatId)
   ),

  credits:
   createCredits(
    user,
    data
   ),

  status:"draft",
  deliveryState:"not_sent",

  createdAt:
   new Date().toISOString()

 };


 return release;

}


function normalizeDistributionIdentity(value){
 return String(value||"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
}

function sameDistributionRelease(candidate,release){
 if(!candidate||!release||candidate.userId!==release.userId)return false;
 if(candidate.releaseId&&release.releaseId&&String(candidate.releaseId)===String(release.releaseId))return true;
 return Boolean(normalizeDistributionIdentity(candidate.title)&&normalizeDistributionIdentity(candidate.artist)&&
  normalizeDistributionIdentity(candidate.title)===normalizeDistributionIdentity(release.title)&&
  normalizeDistributionIdentity(candidate.artist)===normalizeDistributionIdentity(release.artist));
}

function createDistributionPackage(data,user,db){
 const isRomi=normalizeDistributionIdentity(user.username)==="romi";
 const allowedPlatforms=new Set(["audius","apple_music","youtube_music","tiktok","tiktok_music"]);
 const requestedPlatforms=Array.isArray(data.platforms)?data.platforms:["audius","apple_music","youtube_music","tiktok_music"];
 const platforms=Array.from(new Set(["rizora",...requestedPlatforms.map(function(platform){return String(platform||"").trim().toLowerCase();}).filter(function(platform){return allowedPlatforms.has(platform);})]));
 const releaseTitle=musicText(data.title||data.releaseTitle,"Untitled Release",160)||"Untitled Release";
 const releaseArtist=musicText(data.artist,user.username||"Unknown artist",120)||"Unknown artist";
 const releaseId=musicText(data.releaseId,"",160)||null;
 const identity={userId:user.id,releaseId:releaseId,title:releaseTitle,artist:releaseArtist};
 const existing=db.musicPlatformReleases.find(function(release){return sameDistributionRelease(release,identity);});
 const label=isRomi&&data.labelChoice?musicText(data.labelChoice,"Royal Saents Records",120):"Royal Saents Records";

 if(existing){
  existing.releaseId=existing.releaseId||releaseId||uid("release");
  existing.title=releaseTitle;
  existing.artist=releaseArtist;
  existing.genre=musicText(data.genre,existing.genre||"Afrobeats",80);
  existing.mood=musicText(data.mood,existing.mood||"Modern",80);
  existing.distributor="RIZORA";
  existing.catalog="RIZORA";
  existing.label=isRomi&&data.labelChoice?label:(existing.label||"Royal Saents Records");
  existing.platforms=platforms;
  if(data.artwork!==undefined)existing.artwork=data.artwork||null;
  if(data.audioUrl!==undefined)existing.audioUrl=data.audioUrl||null;
  if(data.videoUrl!==undefined)existing.videoUrl=data.videoUrl||null;
  if(data.visualUrl!==undefined)existing.visualUrl=data.visualUrl||null;
  if(data.visibility!==undefined)existing.visibility=data.visibility==="public"?"public":"private";
  existing.status="draft";
  existing.deliveryState="not_sent";
  existing.deliveryProvider=null;
  existing.updatedAt=new Date().toISOString();
  return existing;
 }

 return {
  id:uid("distribution"),
  userId:user.id,
  releaseId:releaseId||uid("release"),
  artist:releaseArtist,
  title:releaseTitle,
  genre:musicText(data.genre,"Afrobeats",80),
  mood:musicText(data.mood,"Modern",80),
  distributor:"RIZORA",
  catalog:"RIZORA",
  label:label,
  platforms:platforms,
  artwork:data.artwork||null,
  audioUrl:data.audioUrl||null,
  videoUrl:data.videoUrl||null,
  visualUrl:data.visualUrl||null,
  visibility:data.visibility==="public"?"public":"private",
  status:"draft",
  deliveryState:"not_sent",
  deliveryProvider:null,
  createdAt:new Date().toISOString()
 };
}

function upsertDistributionCatalog(db,release){
 const duplicateReleases=db.musicPlatformReleases.filter(function(candidate){return sameDistributionRelease(candidate,release)&&candidate!==release;});
 const distributionIds=new Set([release.id,...duplicateReleases.map(function(candidate){return candidate.id;})].filter(Boolean));
 if(!db.musicPlatformReleases.includes(release))db.musicPlatformReleases.push(release);
 for(let index=db.musicPlatformReleases.length-1;index>=0;index--){
  const candidate=db.musicPlatformReleases[index];
  if(candidate!==release&&sameDistributionRelease(candidate,release))db.musicPlatformReleases.splice(index,1);
 }

 const catalogEntries=db.musicCatalog.filter(function(entry){
  const linked=distributionIds.has(entry.releaseId);
  const owned=entry.userId===release.userId||(!entry.userId&&linked);
  const releaseTitle=normalizeDistributionIdentity(release.title);
  const releaseArtist=normalizeDistributionIdentity(release.artist);
  const sameIdentity=Boolean(releaseTitle&&releaseArtist&&normalizeDistributionIdentity(entry.title)===releaseTitle&&normalizeDistributionIdentity(entry.artist)===releaseArtist);
  return owned&&(linked||sameIdentity);
 });
 let catalogEntry=catalogEntries[0];
 if(!catalogEntry){
  catalogEntry={id:uid("catalog"),createdAt:new Date().toISOString()};
  db.musicCatalog.push(catalogEntry);
 }
 catalogEntry.userId=release.userId;
 catalogEntry.releaseId=release.id;
 catalogEntry.title=release.title||"Untitled Release";
 catalogEntry.artist=release.artist;
 catalogEntry.genre=release.genre||"Afrobeats";
 catalogEntry.mood=release.mood||"Modern";
 catalogEntry.platforms=release.platforms||["rizora"];
 catalogEntry.artwork=release.artwork||null;
 catalogEntry.audioUrl=release.audioUrl||null;
 catalogEntry.videoUrl=release.videoUrl||null;
 catalogEntry.visualUrl=release.visualUrl||null;
 catalogEntry.visibility=release.visibility||"public";
 catalogEntry.distributor="RIZORA";
 catalogEntry.catalog="RIZORA";
 catalogEntry.label=release.label||"Royal Saents Records";
 catalogEntry.status="draft";
 catalogEntry.updatedAt=release.updatedAt||new Date().toISOString();
 for(let index=db.musicCatalog.length-1;index>=0;index--){
  const candidate=db.musicCatalog[index];
  if(candidate!==catalogEntry&&catalogEntries.includes(candidate))db.musicCatalog.splice(index,1);
 }
 return release;
}

function createAIJob(type,user,target,extra={}){

  return {

    id:uid("ai_job"),

    type,

    userId:user.id,

    targetId:target || null,

    status:"queued",

    instructions:extra.instructions || "",

    createdAt:new Date().toISOString()

  };

}

function musicError(status,message){
  return Object.assign(new Error(message),{status});
}

function parseMusicResult(content){
  const text=String(content||"").trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/i,"");
  const start=text.indexOf("{");
  const end=text.lastIndexOf("}");
  if(start<0||end<=start)throw musicError(502,"Music AI returned an incomplete result. Try again.");
  try{return JSON.parse(text.slice(start,end+1));}
  catch(_){throw musicError(502,"Music AI returned an unreadable result. Try again.");}
}

function musicText(value,fallback,maxLength){
  return String(value||fallback||"").trim().slice(0,maxLength||300);
}

function musicList(value,fallback,maxItems){
  const items=Array.isArray(value)&&value.length?value:fallback;
  return items.slice(0,maxItems).map(item=>musicText(item,"",240)).filter(Boolean);
}

async function generateMusicResult(body,generateAI,type,userId){
  if(typeof generateAI!=="function")throw musicError(503,"RIZORA Music AI is not configured right now.");
  const genre=musicText(body.genre,"Afrobeats",80);
  const mood=musicText(body.mood,"Modern",80);
  const prompt=musicText(body.prompt,"",1200);
  const format=musicText(body.format,"Full track",80);
  const schema=type==="beat_concept"
    ? "Return JSON only with type, title, tempoBpm, key, groove, bass, palette, structure (array of strings), and producerNote."
    : "Return JSON only with type, title, tempoBpm, key, sections (array of objects with name, bars, focus), layers (array of strings), vocalDirection, and mixNotes (array of strings).";
  let response;
  try{
    response=await generateAI({userId,messages:[
      {role:"system",content:"You are RIZORA Music AI, a practical producer and vocal-arrangement partner. Turn the creator's idea into a specific, original production direction. Respect their genre and mood. For short social formats, start with the strongest hook and fit the chosen duration. Never claim you rendered audio, mastered a track, or delivered music to an external platform. " + schema},
      {role:"user",content:JSON.stringify({genre,mood,format,idea:prompt})}
    ]});
  }catch(error){if(error&&error.status)throw error;throw musicError(503,"RIZORA Music AI could not connect. Try again shortly.");}
  if(!response)throw musicError(503,"RIZORA Music AI is not configured right now.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===429)throw musicError(429,"Music AI is busy right now. Try again in a moment.");
    throw musicError(503,"Music AI is temporarily unavailable. Try again shortly.");
  }
  const generated=parseMusicResult(data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content);
  if(!generated||typeof generated!=="object"||Array.isArray(generated))throw musicError(502,"Music AI returned an incomplete result. Try again.");
  const title=musicText(generated.title,type==="beat_concept"?"Beat concept":"Arrangement direction",100);
  const result={
    type,
    title:format+" · "+title,
    prompt,
    format,
    genre,
    mood,
    tempoBpm:Math.max(40,Math.min(220,Math.round(Number(generated.tempoBpm)||100))),
    key:musicText(generated.key,"Key not specified",40)
  };
  if(type==="beat_concept"){
    result.groove=musicText(generated.groove,"Build a pocket that supports the hook.",240);
    result.bass=musicText(generated.bass,"Shape a bass line around the kick.",240);
    result.palette=musicText(generated.palette,"Keep the instrumental palette focused.",240);
    result.structure=musicList(generated.structure,["8-bar loop","Hook variation","Drop and vocal space"],6);
    result.producerNote=musicText(generated.producerNote,"Build an eight-bar loop, then shape its energy around the strongest phrase.",400);
  }else{
    const sections=Array.isArray(generated.sections)?generated.sections.slice(0,8):[];
    if(!sections.length)throw musicError(502,"Music AI returned an incomplete arrangement. Try again.");
    result.sections=sections.map(section=>({
      name:musicText(section&&section.name,"Section",50),
      bars:Math.max(1,Math.min(64,Math.round(Number(section&&section.bars)||8))),
      focus:musicText(section&&section.focus,"Develop the musical idea.",240)
    }));
    result.layers=musicList(generated.layers,["Drums","Bass","Lead texture"],6);
    result.vocalDirection=musicText(generated.vocalDirection,"Leave clear space for the lead vocal.",300);
    result.mixNotes=musicList(generated.mixNotes,["Keep headroom before mastering.","Make room for the lead vocal."],5);
  }
  return result;
}

function musicDirection(body={},generateAI,userId){
  return generateMusicResult(body,generateAI,"arrangement",userId);
}

function beatConcept(body={},generateAI,userId){
  return generateMusicResult(body,generateAI,"beat_concept",userId);
}

const REGISTERED_MUSIC_PATCHES = new Set();
const AUDIUS_SEARCH_LIMITS = new Map();
const ACE_STEP_RATE_LIMITS = new Map();

function allowAceStepGeneration(userId) {
  const key = String(userId || "");
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const limit = 5;
  let state = ACE_STEP_RATE_LIMITS.get(key);
  if (!state || now >= state.resetAt) state = { count: 0, resetAt: now + windowMs };
  if (state.count >= limit) return false;
  state.count += 1;
  ACE_STEP_RATE_LIMITS.set(key, state);
  if (ACE_STEP_RATE_LIMITS.size > 3000) {
    for (const [id, item] of ACE_STEP_RATE_LIMITS.entries()) {
      if (!item || now >= item.resetAt) ACE_STEP_RATE_LIMITS.delete(id);
    }
  }
  return true;
}

function musicGenerationStorageReady() {
  const storage = integrationStatus();
  return String(process.env.NODE_ENV || "").toLowerCase() !== "production" ||
    Boolean(storage.publicStorage || storage.privateStorage);
}

async function handleRizoraMusic(ctx){

const {
 req,
 res,
 db,
 saveDB,
 getCurrentUser,
 sendJSON,
 sendError,
 generateMusicAI,
 generateMusicAudio,
 generateVoiceAudio,
 listMusicVoices,
 musicAudioConfigured,
 musicAudioRequirements,
 storeGeneratedAudio
}=ctx;



const url=new URL(req.url,"http://localhost");

const path=url.pathname;

const method=req.method;

if(!path.startsWith("/api/music/")){
 return false;
}

if (await handleRizoraMusicServices(Object.assign({}, ctx, { url: url }))) return true;

ensureMusic(db);

if(method==="GET" && path==="/api/music/public-catalog"){
 const publicCatalog=db.musicCatalog
  .filter(c=>c.visibility!=="private")
  .slice()
  .sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0))
  .slice(0,100)
  .map(c=>({
   id:c.id,
   releaseId:c.releaseId,
   title:c.title||"Untitled Release",
   artist:c.artist||"Unknown artist",
   artwork:c.artwork||null,
   audioUrl:c.audioUrl||null,
   videoUrl:c.videoUrl||null,
   visualUrl:c.visualUrl||null,
   platforms:Array.isArray(c.platforms)?c.platforms:[],
  distributor:"RIZORA",
  catalog:"RIZORA",
   label:c.label||"Royal Saents Records",
  status:c.deliveryState==="delivered"?(c.status||"delivered"):"RIZORA catalog",
  deliveryState:c.deliveryState||"not_sent",
   createdAt:c.createdAt||null
  }));
 sendJSON(res,200,{success:true,catalog:publicCatalog});
 return true;
}



const user=getCurrentUser(db,req);

const sendJSONResponse=sendJSON;
const sendErrorResponse=sendError;
const writeJSON=(payload)=>{sendJSONResponse(res,200,payload);return true;};
const writeError=(status,message)=>{sendErrorResponse(res,status,message);return true;};



if(!user){

 return writeError(401,
  "Authentication required."
 );

}



ensureMusic(db);


if(method==="GET" && path==="/api/music/audio-status"){
 const missingSettings=typeof musicAudioRequirements==="function"?musicAudioRequirements():[];
 const storageReady=musicGenerationStorageReady();
 const falReady=isAceStepConfigured()&&storageReady;
 const legacyReady=typeof musicAudioConfigured==="function"&&musicAudioConfigured()&&missingSettings.length===0;
 const lyricWriterReady=Boolean(String(process.env.GROQ_API_KEY||"").trim());
 const missing=[];
 if(!isAceStepConfigured())missing.push("FAL_KEY");
 if(!storageReady)missing.push("persistent RIZORA media storage (Cloudinary or Supabase private storage)");
 return writeJSON({
  success:true,
  provider:"RIZORA Music",
  configured:falReady||legacyReady,
  generator:falReady?"RIZORA AI":(legacyReady?"legacy":"unavailable"),
  fullSongConfigured:falReady,
  instrumentalConfigured:falReady||legacyReady,
  lyricWriterConfigured:lyricWriterReady,
  missingSettings:falReady||legacyReady?[]:(missing.length?missing:missingSettings),
  durationOptionsSeconds:[15,30,60,120,180,240,300]
 });
}


if(method==="GET" && path==="/api/music/generate-audio-status"){
 const jobId=musicText(url.searchParams.get("jobId"),"",160);
 const job=db.musicAIJobs.find(item=>item&&item.id===jobId&&item.userId===user.id&&(item.type==="fal_music_audio"||item.type==="ace_step_audio"));
 if(!job)return writeError(404,"Music generation job was not found.");
 if(job.status==="ready")return writeJSON({success:true,done:true,output:job.output,media:job.media});
 if(job.status==="failed")return writeJSON({success:true,done:true,failed:true,error:job.error||"Music generation failed. Try again."});
 if(job.status==="finalizing"){
  const finalizingAge=Date.now()-new Date(job.updatedAt||job.createdAt||0).getTime();
  if(Number.isFinite(finalizingAge)&&finalizingAge<90000)return writeJSON({success:true,done:false,status:"FINALIZING",queuePosition:null});
  job.status="processing";
 }

 const modelKey=job.modelKey||"ace_step_beat";
 let queueStatus;
 try{
  queueStatus=await getMusicRequestStatus(modelKey,job.requestId);
 }catch(error){
  return writeError(error.status||503,error.message||"Music generation status could not be checked.");
 }
 const providerStatus=String(queueStatus&&queueStatus.status||"").toUpperCase();
 job.queuePosition=Number.isFinite(Number(queueStatus&&queueStatus.queue_position))?Number(queueStatus.queue_position):null;
 job.updatedAt=new Date().toISOString();

 if(providerStatus==="IN_QUEUE"||providerStatus==="IN_PROGRESS"){
  job.status=providerStatus==="IN_QUEUE"?"queued":"processing";
  saveDB(db);
  return writeJSON({success:true,done:false,status:providerStatus,queuePosition:job.queuePosition});
 }
 if(providerStatus==="FAILED"||(queueStatus&&queueStatus.error)){
  job.status="failed";
  job.error="The music service could not generate this track. Please adjust the prompt and try again.";
  job.failedAt=new Date().toISOString();
  saveDB(db);
  return writeJSON({success:true,done:true,failed:true,error:job.error});
 }
 if(providerStatus!=="COMPLETED"){
  return writeError(502,"The music service returned an unrecognized generation status. Try again shortly.");
 }

 job.status="finalizing";
 job.updatedAt=new Date().toISOString();
 saveDB(db);
 try{
  const result=await getMusicRequestResult(modelKey,job.requestId);
  const audioFile=result&&(result.audio||result.output&&result.output.audio);
  if(!audioFile)throw Object.assign(new Error("The music model completed without returning an audio file."),{status:502});
  const generated=await downloadAceStepAudio(audioFile);
  const media=await storeGeneratedAudio(db,user.id,generated.buffer,generated.filename,generated.mimeType);
  const actualDurationMs=Math.round(Number(result.duration||0)*1000)||job.durationMs;
  const output={
   id:uid("music_output"),
   userId:user.id,
   mediaId:media.id,
   audioUrl:media.url,
   provider:"RIZORA",
   modelId:job.modelId||resolveMusicModel(modelKey).id,
   modelKey:modelKey,
   generationType:job.generationType||"instrumental",
   durationMs:actualDurationMs,
   requestedDurationMs:job.durationMs,
   forceInstrumental:job.forceInstrumental===true,
   prompt:job.prompt,
   lyrics:job.lyrics||"",
   status:"ready",
   createdAt:new Date().toISOString()
  };
  db.musicOutputs.push(output);
  job.status="ready";
  job.output=output;
  job.media=media;
  job.mimeType=generated.mimeType;
  job.completedAt=new Date().toISOString();
  job.updatedAt=job.completedAt;
  saveDB(db);
  return writeJSON({success:true,done:true,output,media});
 }catch(error){
  job.status="failed";
  job.error=error&&error.message?String(error.message).slice(0,240):"The generated track could not be saved.";
  job.failedAt=new Date().toISOString();
  job.updatedAt=job.failedAt;
  saveDB(db);
  return writeJSON({success:true,done:true,failed:true,error:job.error});
 }
}


if(method==="POST" && path==="/api/music/write-lyrics"){
 const body=await readBody(req);
 const idea=musicText(body.prompt,"",1000);
 const genre=musicText(body.genre,"Afrobeats",80);
 const mood=musicText(body.mood,"Modern",80);
 const language=musicText(body.language,"English",50);
 const theme=musicText(body.theme,"",240);
 if(idea.length<4)return writeError(400,"Describe the song idea before drafting lyrics.");
 if(typeof generateMusicAI!=="function")return writeError(503,"NOIR lyric writing is not available right now.");
 let response;
 try{
  response=await generateMusicAI({userId:user.id,messages:[
   {role:"system",content:"You are NOIR, RIZORA's original-song lyric writer. Write fresh, singable lyrics from the creator's brief. Do not imitate, quote, or name another artist. Use section tags on their own lines exactly where helpful: [intro], [verse], [pre-chorus], [chorus], [post-chorus], [bridge], [instrumental], [outro]. Aim for a memorable hook, natural phrasing, and a complete short song. Return lyrics only, without commentary or markdown fences."},
   {role:"user",content:JSON.stringify({genre,mood,language,theme,idea})}
  ]});
 }catch(error){
  return writeError(error.status||503,error.message||"NOIR could not draft the lyrics. Try again.");
 }
 if(!response)return writeError(503,"NOIR lyric writing is not configured right now.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok)return writeError(response.status===429?429:503,response.status===429?"NOIR is busy. Try again shortly.":"NOIR could not draft these lyrics.");
 let lyrics=String(data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content||"").trim();
 lyrics=lyrics.replace(/^\x60{3}(?:[a-z]+)?\s*/i,"").replace(/\s*\x60{3}$/,"").trim().slice(0,7000);
 if(lyrics.length<30)return writeError(502,"NOIR returned an incomplete lyric draft. Try a more detailed song idea.");
 return writeJSON({success:true,lyrics:lyrics,genre,mood});
}


if(method==="GET" && path==="/api/music/voice-options"){
 if(typeof musicAudioConfigured!=="function"||!musicAudioConfigured())return writeJSON({success:true,configured:false,voices:[]});
 if(typeof listMusicVoices!=="function")return writeError(503,"Voiceover generation is not available right now.");
 try{
  const voices=await listMusicVoices();
  return writeJSON({success:true,configured:true,voices:Array.isArray(voices)?voices:[]});
 }catch(error){
  return writeError(error.status||503,error.message||"Voice options could not be loaded.");
 }
}


if(method==="POST" && path==="/api/music/generate-voice"){
 const body=await readBody(req);
 const text=musicText(body.text,"",2400);
 const voiceId=musicText(body.voiceId,"",100);
 if(text.length<8)return writeError(400,"Write at least 8 characters for the voiceover.");
 if(!/^[A-Za-z0-9_-]{5,100}$/.test(voiceId))return writeError(400,"Choose a voice from the available voice list.");
 if(typeof musicAudioConfigured!=="function"||!musicAudioConfigured())return writeError(503,"Voiceover generation is not ready. Connect the voice provider and persistent media storage first.");
 if(typeof generateVoiceAudio!=="function"||typeof storeGeneratedAudio!=="function")return writeError(503,"Voiceover generation is not available right now.");
 let generated;
 try{generated=await generateVoiceAudio({userId:user.id,voiceId,text});}
 catch(error){return writeError(error.status||503,error.message||"Voiceover generation failed. Try again shortly.");}
 try{
  const media=await storeGeneratedAudio(db,user.id,generated&&generated.buffer,"rizora-voiceover.mp3");
  const output={id:uid("voice_output"),userId:user.id,mediaId:media.id,audioUrl:media.url,provider:"ElevenLabs",modelId:generated&&generated.modelId||"eleven_multilingual_v2",voiceId,text,status:"ready",createdAt:new Date().toISOString()};
  db.musicOutputs.push(output);
  saveDB(db);
  return writeJSON({success:true,output,media});
 }catch(error){return writeError(error.status||500,error.status?error.message:"The generated voiceover could not be saved.");}
}


if(method==="POST" && path==="/api/music/generate-audio"){
 const body=await readBody(req);
 const prompt=musicText(body.prompt,"",1200);
 const durationSeconds=Math.round(Number(body.durationSeconds)||Number(body.durationMs)/1000||0);
 const durationMs=durationSeconds*1000;
 const genre=musicText(body.genre,"Afrobeats",80);
 const mood=musicText(body.mood,"Modern",80);
 const format=musicText(body.format,"Full song",80);
 const lyrics=String(body.lyrics||"").trim().slice(0,7000);
 const requestedModel=String(body.modelKey||"").trim();
 const instrumental=body.forceInstrumental===true||requestedModel==="ace_step_beat"||body.generationType==="instrumental";
 const modelKey=requestedModel||(instrumental?"ace_step_beat":"minimax_music_3");
 let model;
 try{model=resolveMusicModel(modelKey);}catch(error){return writeError(error.status||400,error.message||"Choose a supported music generation mode.");}
 const fullPrompt=[genre,mood,format,prompt].filter(Boolean).join(". ");

 if(prompt.length<8)return writeError(400,"Describe the music you want in at least 8 characters.");
 if(typeof storeGeneratedAudio!=="function")return writeError(503,"RIZORA media storage is not available right now.");
 if(model.key!=="ace_step_beat"&&lyrics.length<20)return writeError(400,"Add your lyrics or use NOIR to draft them before generating a song.");
 const maxDuration=model.key==="minimax_music_3"?300:240;
 const minDuration=model.key==="minimax_music_3"?1:5;
 if(!Number.isFinite(durationSeconds)||durationSeconds<minDuration||durationSeconds>maxDuration){
  return writeError(400,"Choose a duration between "+minDuration+" and "+maxDuration+" seconds for this creation mode.");
 }

 if(isAceStepConfigured()&&musicGenerationStorageReady()){
  if(!allowAceStepGeneration(user.id))return writeError(429,"You've reached the music generation limit. Try again later.");
  try{
   const submitted=await submitMusicRequest({modelKey:model.key,prompt:fullPrompt,lyrics:lyrics,durationSeconds:durationSeconds,instrumental:instrumental});
   const job={
    id:uid("music_job"),
    type:"fal_music_audio",
    userId:user.id,
    requestId:submitted.requestId,
    modelKey:submitted.modelKey,
    modelId:submitted.modelId,
    generationType:instrumental?"instrumental":"song",
    queuePosition:submitted.queuePosition,
    status:"queued",
    durationMs:durationMs,
    forceInstrumental:instrumental,
    prompt:fullPrompt,
    lyrics:lyrics,
    createdAt:new Date().toISOString(),
    updatedAt:new Date().toISOString()
   };
   db.musicAIJobs.unshift(job);
   if(db.musicAIJobs.length>1000)db.musicAIJobs=db.musicAIJobs.slice(0,1000);
   saveDB(db);
   sendJSONResponse(res,202,{success:true,pending:true,job:{id:job.id,status:job.status,queuePosition:job.queuePosition,generationType:job.generationType}});
   return true;
  }catch(error){
   return writeError(error.status||503,error.message||"RIZORA music generation could not be started.");
  }
 }

 if(model.key!=="ace_step_beat")return writeError(503,"Full-song generation needs the configured RIZORA song engine. Check FAL_KEY and media storage.");
 if(typeof musicAudioConfigured!=="function"||!musicAudioConfigured())return writeError(503,"Audio generation is not ready. Configure FAL_KEY and durable RIZORA media storage.");
 if(typeof generateMusicAudio!=="function")return writeError(503,"RIZORA audio generation is not available right now.");

 let generated;
 try{generated=await generateMusicAudio({userId:user.id,prompt:fullPrompt,durationMs:durationMs,forceInstrumental:true});}
 catch(error){return writeError(error.status||503,error.message||"Audio generation failed. Try again shortly.");}
 try{
  const media=await storeGeneratedAudio(db,user.id,generated&&generated.buffer,"rizora-generated-track.mp3","audio/mpeg");
  const output={id:uid("music_output"),userId:user.id,mediaId:media.id,audioUrl:media.url,provider:"ElevenLabs",modelId:"music_v2_5",modelKey:"legacy",generationType:"instrumental",durationMs:durationMs,forceInstrumental:true,prompt:fullPrompt,status:"ready",createdAt:new Date().toISOString()};
  db.musicOutputs.push(output);saveDB(db);return writeJSON({success:true,output,media});
 }catch(error){return writeError(error.status||500,error.status?error.message:"Generated audio could not be saved.");}
}


/*
 AI MUSIC DIRECTOR

 User uploads vocal,
 chooses beat,
 writes instruction,
 AI controls arrangement,
 effects, mix direction.
*/


if(
 method==="POST" &&
 path==="/api/music/ai-direct"
){

 const body=await readBody(req);


 const project={

  id:uid("project"),

  userId:user.id,

  vocal:
   body.vocal || null,

  beat:
   body.beat || null,

  prompt:
   musicText(body.prompt,"",1200),

  genre:
   body.genre || "Afrobeats",

  mood:
   body.mood || "modern",

  format:
   musicText(body.format,"Full track",80),

  status:"processing",

  createdAt:
   new Date().toISOString()

 };


 const job=createAIJob(
  "music_director",
  user,
  project.id,
  {
   instructions:
    project.prompt
  }
 );

 let result;
 try{result=await musicDirection(body,generateMusicAI,user.id);}
 catch(error){return writeError(error.status||503,error.message||"Music AI is unavailable.");}
 db.musicProjects.push(project);
 project.status="ready";
 project.arrangement=result;
 job.status="ready";
 job.result=result;
 job.completedAt=new Date().toISOString();


 db.musicAIJobs.push(job);


 saveDB(db);



 return writeJSON({

  success:true,

  project,
  job,
  result

 });


}





/*
 AI BEAT CREATOR
*/


if(
 method==="POST" &&
 path==="/api/music/create-beat"
){

 const body=await readBody(req);


 const beat={

 id:uid("beat"),

 owner:user.id,

 type:"beat",

 source:"rizora_ai",

 genre:
  body.genre || "Afrobeats",

 style:
  body.style ||
  "modern afro fusion",

 bpm:
  body.bpm || 105,

 rhythm:
  body.rhythm ||
  "afrobeats groove",

 mood:
  body.mood ||
  "energetic",

 format:
  musicText(body.format,"Full track",80),

 prompt:
  musicText(body.prompt,"",1200),

 status:"processing",

 createdAt:
  new Date().toISOString()

 };


 let result;
 try{result=await beatConcept(body,generateMusicAI,user.id);}
 catch(error){return writeError(error.status||503,error.message||"Music AI is unavailable.");}

 db.musicBeats.push(beat);
 db.musicAIJobs.push(
  createAIJob(
   "beat_generation",
   user,
   beat.id,
   {
    instructions:
     beat.prompt
   }
  )
 );

 beat.status="ready";
 beat.concept=result;
 const beatJob=db.musicAIJobs[db.musicAIJobs.length-1];
 beatJob.status="ready";
 beatJob.result=result;
 beatJob.completedAt=new Date().toISOString();


 saveDB(db);



 return writeJSON({

  success:true,

  beat,
  result

 });


}




/*
 UPLOAD BEAT FROM DEVICE
*/


if(
 method==="POST" &&
 path==="/api/music/upload-beat"
){

 const body=await readBody(req);


 const beat={

 id:uid("beat"),

 owner:user.id,

 type:"beat",

 source:"device_upload",

 title:
  String(body.title || "Untitled Beat"),

 url:
  body.url || null,

 genre:
  body.genre || null,

 bpm:
  body.bpm || null,

 license:
  body.license || "free",

publicUse:
 Boolean(body.publicUse),

 createdAt:
  new Date().toISOString()

 };


 db.musicBeats.push(beat);


 saveDB(db);



 return writeJSON({

 success:true,

 beat

 });


}




/*
 COMMUNITY BEAT MARKETPLACE
*/


if(
 method==="POST" &&
 path==="/api/music/publish-beat"
){

 const body=await readBody(req);


 const beat=db.musicBeats.find(
  b=>b.id===body.beatId
 );


 if(!beat){

  return writeError(404,
   "Beat not found."
  );

 }


 if(beat.owner !== user.id){

  return writeError(403,
   "You can only publish your own beats."
  );

 }


 const item={

 id:uid("market"),

 beatId:
  beat.id,

 owner:user.id,

 title:
  beat.title ||
  "Untitled Beat",

 price:
  Number(body.price || 0),

 license:
  body.license ||
  "free",

 uses:0,

 createdAt:
  new Date().toISOString()

 };


 db.musicMarketplace.push(item);


 saveDB(db);


 return writeJSON({

 success:true,

 item

 });


}

/*
 AI VOCAL ENHANCEMENT
*/
if(
 method==="POST" &&
 path==="/api/music/enhance-vocal"
){

 const body=await readBody(req);

 const job=createAIJob(
   "vocal_enhancement",
   user,
   body.projectId || null,
   {
     instructions:
       body.prompt ||
       "enhance vocal quality"
   }
 );


 job.features=[
   "noise removal",
   "pitch correction",
   "vocal clarity",
   "voice balance",
   "professional tone"
 ];


 db.musicAIJobs.push(job);

 saveDB(db);

 return writeJSON({
   success:true,
   job
 });

}


/*
 AI MASTERING
*/
if(
 method==="POST" &&
 path==="/api/music/master"
){

 const body=await readBody(req);

 const job=createAIJob(
   "ai_mastering",
   user,
   body.projectId || null,
   {
     instructions:
       body.prompt ||
       "professional studio mastering"
   }
 );


 job.features=[
   "loudness balancing",
   "EQ correction",
   "compression",
   "stereo enhancement",
   "streaming optimization"
 ];


 db.musicAIJobs.push(job);

 saveDB(db);


 return writeJSON({
   success:true,
   job
 });

}


/*
 REAL FOUR-STEM SEPARATION — Replicate Demucs
*/
if(method==="POST" && path==="/api/music/split"){
 const user=getCurrentUser(db,req);
 if(!user){sendError(res,401,"Sign in to separate a track.");return true;}
 const body=await readBody(req);
 const mediaId=String(body.mediaId||"").trim().slice(0,120);
 const media=(db.rzV2&&Array.isArray(db.rzV2.media)?db.rzV2.media:[]).find(item=>item&&item.id===mediaId&&item.ownerId===user.id);
 if(!media){sendError(res,404,"Source audio was not found in your secure media library.");return true;}
 if(!String(media.mimeType||"").toLowerCase().startsWith("audio/")){sendError(res,415,"Choose an audio file to separate.");return true;}
 if(Number(media.bytes||0)>25*1024*1024){sendError(res,413,"Source audio must be 25 MB or smaller.");return true;}
 let sourceAudioUrl="";
 try{
  if(media.provider==="cloudinary"&&media.remoteUrl){
   sourceAudioUrl=String(media.remoteUrl);
  }else if(media.provider==="supabase"&&media.objectPath){
   const config=integrationsConfig();
   if(media.bucket&&media.bucket!==config.supabasePrivateBucket){sendError(res,403,"The source audio is not in your RIZORA private media bucket.");return true;}
   sourceAudioUrl=await createPrivateDownloadUrl(media.objectPath,900);
  }else{
   sendError(res,503,"This source file is not stored in a supported RIZORA media provider. Upload it again to your media library.");
   return true;
  }
 }catch(error){sendError(res,error.status||503,error.message||"RIZORA could not create a secure source-audio link.");return true;}
 const now=Date.now();
 db.musicStemRateLimits=Array.isArray(db.musicStemRateLimits)?db.musicStemRateLimits:[];
 let limit=db.musicStemRateLimits.find(entry=>entry&&entry.userId===user.id);
 if(!limit){limit={userId:user.id,count:0,resetAt:now+10*60*1000};db.musicStemRateLimits.push(limit);}
 if(now>=Number(limit.resetAt||0)){limit.count=0;limit.resetAt=now+10*60*1000;}
 if(Number(limit.count||0)>=3){saveDB(db);sendError(res,429,"You have reached the NOIR stem separation limit. Try again in 10 minutes.");return true;}
 limit.count=Number(limit.count||0)+1;
 saveDB(db);
 try{
  const prediction=await createStemPrediction(sourceAudioUrl);
  const stem={id:uid("stem"),owner:user.id,sourceMediaId:media.id,provider:"replicate",predictionId:prediction.id,model:"htdemucs",parts:STEM_KEYS.slice(),outputs:{},status:prediction.status||"starting",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  db.musicStems.push(stem);saveDB(db);
  sendJSON(res,202,{success:true,stem:{id:stem.id,status:stem.status,parts:stem.parts}});
 }catch(error){sendError(res,error.status||502,error.message||"NOIR could not start stem separation.");}
 return true;
}

const stemStatusMatch=path.match(/^\/api\/music\/stems\/([^/]+)$/);
if(method==="GET" && stemStatusMatch){
 const user=getCurrentUser(db,req);
 if(!user){sendError(res,401,"Sign in to view your separated stems.");return true;}
 const stem=db.musicStems.find(item=>item&&item.id===stemStatusMatch[1]&&item.owner===user.id);
 if(!stem){sendError(res,404,"Stem separation job was not found.");return true;}
 if(!["succeeded","failed","canceled"].includes(stem.status)){
  try{
   const prediction=await getStemPrediction(stem.predictionId);
   const providerStatus=String(prediction.status||"processing");
   stem.status=providerStatus==="succeeded"?"saving":providerStatus;
   stem.updatedAt=new Date().toISOString();
   if(providerStatus==="succeeded"){
    const outputs=normalizeStemOutputs(prediction.output);
    if(!outputs)throw Object.assign(new Error("The stem provider did not return all four audio stems."),{status:502});
    for(const part of STEM_KEYS){
     if(stem.outputs&&stem.outputs[part])continue;
     const buffer=await downloadStemFile(outputs[part]);
     const media=await storeGeneratedAudio(db,user.id,buffer,"noir-"+part+"-"+stem.id+".mp3");
     stem.outputs=stem.outputs||{};
     stem.outputs[part]={id:media.id,url:media.url,filename:media.filename,mimeType:media.mimeType,bytes:media.bytes};
     saveDB(db);
    }
    stem.status="succeeded";
    stem.completedAt=new Date().toISOString();
   }else if(stem.status==="failed"||stem.status==="canceled"){
    stem.error="The source separation job did not complete. Please try again with another audio file.";
   }
   saveDB(db);
  }catch(error){
   if(error.status===413||error.status===503||error.status===502){
    sendError(res,error.status,error.message||"Separated audio could not be saved.");
    return true;
   }
   stem.status="failed";stem.error="NOIR could not retrieve the separated audio files.";stem.updatedAt=new Date().toISOString();saveDB(db);
  }
 }
 sendJSON(res,200,{success:true,stem:{id:stem.id,status:stem.status,parts:stem.parts,outputs:stem.outputs||{},error:stem.error||null,createdAt:stem.createdAt,completedAt:stem.completedAt||null}});
 return true;
}

/*
 CREATE SONG ENTRY
*/
if(
 method==="POST" &&
 path==="/api/music/create-song"
){

 const body=await readBody(req);


 const song={

 id:uid("song"),

 owner:user.id,

 type:"song",

 title:
   body.title ||
   "Untitled Song",

 audio:
   body.audio || null,


 beatId:
   body.beatId || null,


 createdWith:
   body.beatId
    ?
    "rizora_or_user_beat"
    :
    "upload",


 createdAt:
   new Date().toISOString()

 };


 db.musicTracks.push(song);

 saveDB(db);


 return writeJSON({
   success:true,
   song
 });

}


/*
 LIBRARY PUBLIC VIEW
*/
if(
 method==="GET" &&
 path==="/api/music/library/public"
){

 return writeJSON({

 success:true,


 songs:
  db.musicTracks
  .filter(t=>t.type==="song"),


 beats:
  db.musicBeats
  .filter(b=>b.type==="beat")

 });

}


/*
 USE COMMUNITY BEAT
*/
if(
 method==="POST" &&
 path==="/api/music/use-beat"
){

 const body=await readBody(req);


 const beat=
 db.musicBeats.find(
  b=>b.id===body.beatId
 );


 if(!beat){

  return writeError(404,
   "Beat not found."
  );

 }


 db.musicUsage.push({

 id:uid("usage"),

 beatId:
   beat.id,

 usedBy:
   user.id,

 createdAt:
   new Date().toISOString()

 });


 beat.uses =
 (beat.uses || 0)+1;


 saveDB(db);


 return writeJSON({
   success:true,
   beat
 });

}


/*
 AI JOB RESULT UPDATE
*/

if(
 method==="POST" &&
 path==="/api/music/ai-result"
){

 const body=await readBody(req);


 const job=db.musicAIJobs.find(
  j=>j.id===body.jobId
 );


 if(!job){

  return writeError(404,
   "AI job not found."
  );

 }


 job.status =
  body.status || "completed";


 job.output =
  body.output || null;


 job.preview =
  body.preview || null;


 job.error =
  body.error || null;


 db.musicOutputs.push({

  id:uid("output"),

  jobId:job.id,

  userId:user.id,

  file:
   body.output || null,

  createdAt:
   new Date().toISOString()

 });


 saveDB(db);


 return writeJSON({
  success:true,
  job
 });

}


/*
 CONTRIBUTOR MANAGEMENT
*/

if(
 method==="POST" &&
 path==="/api/music/contributor"
){

 const body=await readBody(req);


 addContributor(db,{

  trackId:
   body.trackId,

  userId:
   body.userId,

  name:
   body.name,

  role:
   body.role,

  percentage:
   body.percentage

 });


 saveDB(db);


 return writeJSON({
  success:true,
  contributors:
   db.musicContributors
 });

}


/*
 LICENSE MANAGEMENT
*/

if(
 method==="POST" &&
 path==="/api/music/license"
){

 const body=await readBody(req);


 const beat=db.musicBeats.find(
  b=>b.id===body.beatId
 );


 if(!beat){

  return writeError(404,
   "Beat not found."
  );

 }


 if(beat.owner !== user.id){

  return writeError(403,
   "Only beat owner can create license."
  );

 }


 const license=createLicense(db,{

  beatId:
   beat.id,

  ownerId:
   user.id,

  type:
   body.type,

  commercial:
   body.commercial,

  exclusive:
   body.exclusive,

  allowedUses:
   body.allowedUses

 });


 saveDB(db);


 return writeJSON({
  success:true,
  license
 });

}


/*
 RELEASE METADATA
*/

if(
 method==="POST" &&
 path==="/api/music/release-metadata"
){

 const body=await readBody(req);


 const release=createReleaseMetadata(
  body,
  user,
  db
 );


 db.musicDistributions.push(
  release
 );


 saveDB(db);


 return writeJSON({
  success:true,
  release
 });

}


/*
 RIZORA DISTRIBUTION ENGINE
*/

if(
 method==="POST" &&
 path==="/api/music/distribute"
){

 const body=await readBody(req);


 const release=createDistributionPackage(
  body,
  user,
  db
 );

 upsertDistributionCatalog(db,release);
 db.notifications=db.notifications||[];
 const followers=(db.rzV2&&db.rzV2.follows||[]).filter(function(f){return f.followingId===user.id&&f.followerId!==user.id;}).slice(-100);
 followers.forEach(function(f){db.notifications.push({id:uid("notif"),userId:f.followerId,title:"New release from @"+(user.username||"creator"),message:(release.title||"A new release")+" is now in the RIZORA catalog.",type:"publish",read:false,createdAt:new Date().toISOString()});});
 saveDB(db);


 return writeJSON({
  success:true,
  distribution:release
 });

}


if(
 method==="GET" &&
 path==="/api/music/catalog"
){

 return writeJSON({
  success:true,

  catalog:
   db.musicCatalog.filter(
    c =>
     c.userId === user.id ||
     (
      !c.userId &&
      db.musicPlatformReleases.some(
       r =>
        r.id === c.releaseId &&
        r.userId === user.id
      )
     )
   ).map(function(entry){
    const delivered=entry.deliveryState==="delivered";
    return Object.assign({},entry,{
     distributor:"RIZORA",
     catalog:"RIZORA",
     status:delivered?(entry.status||"delivered"):"draft",
     deliveryState:entry.deliveryState||"not_sent"
    });
   })

 });

}


if(
 method==="GET" &&
 path.startsWith("/api/music/distribution-status/")
){

 const id =
 path.split("/").pop();


 const release =
 db.musicPlatformReleases.find(
  r=>r.id===id && r.userId===user.id
 );


 if(!release){
  return writeError(404,
   "Distribution not found."
  );
 }


 return writeJSON({
  success:true,
  release:Object.assign({},release,{
   distributor:"RIZORA",
   catalog:"RIZORA",
   status:release.deliveryState==="delivered"?(release.status||"delivered"):"draft",
   deliveryState:release.deliveryState||"not_sent"
  })
 });

}


return false;

}


module.exports={
  handleRizoraMusic
};
























