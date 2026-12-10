"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"..","rizora-v2-player.js"),"utf8");
class FakeAudio{
  constructor(){this.paused=true;this.currentTime=0;this.duration=100;this.volume=.75;this.src="";this.handlers={};}
  load(){}
  play(){this.paused=false;return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(name){if(name==="src")this.src="";}
}
const window={addEventListener(){},RIZORA_CURRENT_USER:{ownerAccount:true},RIZORA_API_CALL:async()=>({catalog:[]})};
const context={window,location:{origin:"https://rizora.test",hostname:"rizora.test"},document:{querySelectorAll(){return[];}},localStorage:{getItem(){return"[]";},setItem(){}},Audio:FakeAudio,URL:{revokeObjectURL(){}},Set,Map,Date,Math,Promise,console,setTimeout,clearTimeout};
vm.runInNewContext(source,context,{filename:"rizora-v2-player.js"});
const player=window.RIZORA_PLAYER;
const tracks=[
  {id:"a",title:"A",artist:"Artist",audioUrl:"/a.mp3"},
  {id:"b",title:"B",artist:"Artist",audioUrl:"/b.mp3"},
  {id:"c",title:"C",artist:"Artist",audioUrl:"/c.mp3"}
].map(x=>Object.assign({},x));
(async()=>{
  player.queue.push(...tracks);
  assert.equal(player.moveQueue(2,0),true);
  assert.deepEqual(Array.from(player.queue,x=>x.id),["c","a","b"]);
  assert.equal(player.removeQueue(1),true);
  assert.deepEqual(Array.from(player.queue,x=>x.id),["c","b"]);
  assert.equal(player.removeQueue(9),false);
  player.clearQueue();
  assert.equal(player.queue.length,0);
  assert.equal(player.cycleRepeat(),"all");
  assert.equal(player.cycleRepeat(),"one");
  assert.equal(player.cycleRepeat(),"off");
  assert.equal(player.toggleShuffle(),true);
  assert.equal(player.shuffle,true);
  assert.equal(player.toggleShuffle(),false);
  player.catalog=tracks;
  await player.playTrack(tracks[0]);
  await player.playTrack(tracks[1]);
  assert.deepEqual(Array.from(player.history,x=>x.id),["a"]);
  player.previousTrack();
  await Promise.resolve();
  assert.equal(player.current.id,"a");
  assert.equal(player.queue[0].id,"b");
  player.clearQueue();
  player.repeatMode="one";
  player.current=tracks[0];
  player.audio.currentTime=42;
  player.handleEnded();
  assert.equal(player.audio.currentTime,0);
  console.log("RIZORA player queue regression tests: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
