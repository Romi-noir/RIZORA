"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","rizora-v2-player.js"),"utf8");
const core=fs.readFileSync(path.join(__dirname,"..","rizora-v2.js"),"utf8");
const css=fs.readFileSync(path.join(__dirname,"..","rizora-v2-player-responsive.css"),"utf8");
const index=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
const sw=fs.readFileSync(path.join(__dirname,"..","service-worker.js"),"utf8");

class FakeAudio {
  constructor(){this.paused=true;this.currentTime=0;this.duration=180;this.volume=.75;this.src="";this.handlers={};}
  load(){}
  play(){this.paused=false;if(typeof this.onplay==="function")this.onplay();return Promise.resolve();}
  pause(){this.paused=true;if(typeof this.onpause==="function")this.onpause();}
  removeAttribute(name){if(name==="src")this.src="";}
}
class FakeNode {
  constructor(){this.frequency={value:0};this.Q={value:0};this.gain={value:0};this.threshold={value:0};this.knee={value:0};this.ratio={value:0};this.attack={value:0};this.release={value:0};}
  connect(node){return node;}
}
class FakeAudioContext {
  constructor(){this.state="running";this.destination=new FakeNode();this.createdSource=null;FakeAudioContext.instances.push(this);}
  createMediaElementSource(audio){this.createdSource=audio;return new FakeNode();}
  createBiquadFilter(){return new FakeNode();}
  createDynamicsCompressor(){return new FakeNode();}
  createGain(){return new FakeNode();}
  resume(){this.state="running";return Promise.resolve();}
}
FakeAudioContext.instances=[];
const saved={};
const window={AudioContext:FakeAudioContext,addEventListener(){},RIZORA_CURRENT_USER:{ownerAccount:true},RIZORA_API_CALL:async()=>({catalog:[]})};
const context={window,location:{origin:"https://rizora.test",hostname:"rizora.test"},document:{querySelectorAll(){return[];}},localStorage:{getItem(key){return saved[key]??null;},setItem(key,value){saved[key]=value;}},Audio:FakeAudio,URL,Set,Map,Date,Math,Promise,console,setTimeout,clearTimeout};
vm.runInNewContext(source,context,{filename:"rizora-v2-player.js"});
const player=window.RIZORA_PLAYER;
const nativeAudio=player.audio;
const external={id:"external",title:"External",artist:"Artist",audioUrl:"https://stream.example/track.mp3",source:"audius"};
const unifiedExternal={id:"unified-external",title:"Unified external",artist:"Artist",audioUrl:"https://stream.example/unified.mp3",source:"external"};
const owned={id:"owned",title:"RIZORA release",artist:"Artist",audioUrl:"/api/v2/media/media_owned.mp3",source:"rizora"};
(async()=>{
  assert.equal(player.soundEnhance,true,"Clarity should be enabled by default unless the listener has disabled it.");
  await player.playTrack(external);
  assert.equal(player.audio,nativeAudio,"External streaming should stay on the native path.");
  assert.equal(FakeAudioContext.instances.length,0,"External streaming must not be routed through a cross-origin audio graph.");
  await player.playTrack(unifiedExternal);
  assert.equal(player.audio,nativeAudio,"Unified external catalogue streams must retain native playback.");
  assert.equal(FakeAudioContext.instances.length,0,"Unified external streams must also bypass Web Audio processing.");
  await player.playTrack(owned);
  const enhanced=player.audio;
  assert.notEqual(enhanced,nativeAudio,"RIZORA-hosted audio should use the enhancement audio element.");
  assert.equal(enhanced.src,owned.audioUrl);
  assert.equal(FakeAudioContext.instances.length,1,"The sound graph should be created once.");
  assert.equal(FakeAudioContext.instances[0].createdSource,enhanced);
  await player.setSoundEnhance(false);
  assert.equal(player.audio,nativeAudio,"Turning Clarity off should restore original audio.");
  assert.equal(nativeAudio.src,owned.audioUrl);
  assert.equal(saved.rizora_player_sound_enhance,"0","The preference should persist.");
  await player.setSoundEnhance(true);
  assert.equal(player.audio,enhanced,"Turning Clarity on should restore the processed path.");
  assert.equal(saved.rizora_player_sound_enhance,"1","The enabled preference should persist.");
  assert.ok(core.includes('id="rzpEnhance"'),"The player UI must expose the Clarity control.");
  assert.ok(css.includes("#rzpEnhance.active"),"The active state must be styled.");
  assert.ok(index.includes("/rizora-v2-player.js?v=20261223-creator-workspace-live-ai"),"The updated player script must be cache-busted.");
  assert.ok(sw.includes("rizora-v2-shell-v111-your-studio-system-mark-controls"),"The service worker shell cache must be refreshed.");
  console.log("RIZORA Clarity audio tests: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
