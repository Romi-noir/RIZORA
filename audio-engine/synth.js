"use strict";
const fs = require("fs");
const path = require("path");

const SAMPLE_RATE = 22050;
const NOTES = { C:0, "C#":1, Db:1, D:2, "D#":3, Eb:3, E:4, F:5, "F#":6, Gb:6, G:7, "G#":8, Ab:8, A:9, "A#":10, Bb:10, B:11 };
const SCALES = {
  minor:[0,2,3,5,7,8,10],
  major:[0,2,4,5,7,9,11],
  dorian:[0,2,3,5,7,9,10],
  pentatonic:[0,3,5,7,10]
};

function clamp(value,min,max){return Math.max(min,Math.min(max,value));}
function midiFrequency(note){return 440*Math.pow(2,(note-69)/12);}
function keyRoot(value){
  const match=String(value||"C minor").trim().match(/^([A-G](?:#|b)?)/i);
  return NOTES[match?match[1].replace(/^([a-g])/,(_,x)=>x.toUpperCase()):"C"]||0;
}
function defaultPattern(){
  return {
    kick:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],
    snare:[0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    hat:[1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
    bass:[1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],
    melody:[1,0,0,1,0,0,1,0,0,1,0,0,1,0,0,0]
  };
}
function normalizePattern(input){
  const fallback=defaultPattern(),output={};
  for(const track of Object.keys(fallback)){
    const raw=Array.isArray(input&&input[track])?input[track]:fallback[track];
    output[track]=Array.from({length:16},(_,index)=>raw[index]?1:0);
  }
  return output;
}
function addVoice(target,start,duration,fn,gain){
  const first=Math.max(0,Math.floor(start*SAMPLE_RATE));
  const count=Math.max(0,Math.min(target.length-first,Math.floor(duration*SAMPLE_RATE)));
  for(let index=0;index<count;index++){
    const t=index/SAMPLE_RATE;
    target[first+index]+=fn(t,duration)*gain;
  }
}
function seededNoise(seed){
  let state=(seed>>>0)||1;
  return function(){
    state=(state*1664525+1013904223)>>>0;
    return ((state/4294967296)*2)-1;
  };
}
function drumTone(kind,target,start,gain,seed){
  const duration=kind==="kick"?0.22:(kind==="snare"?0.18:0.055);
  const noise=seededNoise(seed);
  addVoice(target,start,duration,function(t){
    const envelope=kind==="kick"?Math.exp(-t*18):Math.exp(-t*(kind==="snare"?23:62));
    if(kind==="kick"){
      const frequency=48+92*Math.exp(-t*28);
      return Math.sin(2*Math.PI*frequency*t)*envelope;
    }
    if(kind==="snare"){
      return (noise()*0.72+Math.sin(2*Math.PI*185*t)*0.28)*envelope;
    }
    return noise()*envelope;
  },gain);
}
function createWav(samples){
  const dataBytes=samples.length*2;
  const header=Buffer.alloc(44);
  header.write("RIFF",0);header.writeUInt32LE(36+dataBytes,4);header.write("WAVE",8);
  header.write("fmt ",12);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);
  header.writeUInt16LE(1,22);header.writeUInt32LE(SAMPLE_RATE,24);
  header.writeUInt32LE(SAMPLE_RATE*2,28);header.writeUInt16LE(2,32);
  header.writeUInt16LE(16,34);header.write("data",36);header.writeUInt32LE(dataBytes,40);
  const pcm=Buffer.allocUnsafe(dataBytes);
  for(let i=0;i<samples.length;i++)pcm.writeInt16LE(Math.round(clamp(samples[i],-0.98,0.98)*32767),i*2);
  return Buffer.concat([header,pcm]);
}
function waveform(samples,bins=128){
  const output=[];
  for(let bin=0;bin<bins;bin++){
    const start=Math.floor(bin*samples.length/bins),end=Math.max(start+1,Math.floor((bin+1)*samples.length/bins));
    let peak=0;
    for(let i=start;i<end;i++)peak=Math.max(peak,Math.abs(samples[i]||0));
    output.push(Number(peak.toFixed(3)));
  }
  return output;
}
function renderPattern(payload,outputDir){
  const bpm=clamp(Number(payload.bpm)||112,60,180);
  const duration=clamp(Number(payload.durationSeconds)||30,8,60);
  const swing=clamp(Number(payload.swing)||0,0,0.48);
  const pattern=normalizePattern(payload.pattern);
  const scaleName=String(payload.scale||"minor").toLowerCase();
  const scale=SCALES[scaleName]||SCALES.minor;
  const root=keyRoot(payload.musicalKey||payload.key);
  const length=Math.ceil(duration*SAMPLE_RATE);
  const drums=new Float32Array(length),bass=new Float32Array(length),melody=new Float32Array(length);
  const beatSeconds=60/bpm,stepSeconds=beatSeconds/4,steps=Math.ceil(duration/stepSeconds);
  let eventIndex=0;
  for(let step=0;step<steps;step++){
    const local=step%16,bar=Math.floor(step/16),swingOffset=(local%2?swing*stepSeconds*0.55:0);
    const start=step*stepSeconds+swingOffset;
    if(start>=duration)continue;
    if(pattern.kick[local])drumTone("kick",drums,start,0.9,eventIndex+7);
    if(pattern.snare[local])drumTone("snare",drums,start,0.48,eventIndex+23);
    if(pattern.hat[local])drumTone("hat",drums,start,0.2,eventIndex+61);
    if(pattern.bass[local]){
      const degree=scale[(bar+local/4|0)%scale.length]||0;
      const midi=36+root+degree;
      const frequency=midiFrequency(midi);
      addVoice(bass,start,Math.min(stepSeconds*0.92,0.42),function(t,d){
        const envelope=Math.min(1,t*70)*Math.exp(-t*3.2);
        const phase=2*Math.PI*frequency*t;
        return (Math.sin(phase)*0.72+Math.sin(phase*2)*0.15+Math.sin(phase*0.5)*0.13)*envelope;
      },0.55);
    }
    if(pattern.melody[local]){
      const degree=scale[(local+bar*2)%scale.length]||0;
      const midi=60+root+degree+(bar%2?12:0);
      const frequency=midiFrequency(midi);
      addVoice(melody,start,Math.min(stepSeconds*1.8,0.7),function(t){
        const envelope=Math.min(1,t*50)*Math.exp(-t*4.2);
        const phase=2*Math.PI*frequency*t;
        return (Math.sin(phase)*0.8+Math.sin(phase*2)*0.12+Math.sin(phase*3)*0.08)*envelope;
      },0.34);
    }
    eventIndex++;
  }
  const full=new Float32Array(length);
  for(let i=0;i<length;i++)full[i]=drums[i]*0.72+bass[i]*0.85+melody[i]*0.72;
  let peak=0;for(let i=0;i<length;i++)peak=Math.max(peak,Math.abs(full[i]));
  const normalizer=peak>0?Math.min(0.92,0.92/peak):1;
  for(let i=0;i<length;i++){drums[i]*=normalizer;bass[i]*=normalizer;melody[i]*=normalizer;full[i]*=normalizer;}
  fs.mkdirSync(outputDir,{recursive:true});
  const outputs={
    full:{path:path.join(outputDir,"full.wav"),samples:full},
    drums:{path:path.join(outputDir,"drums.wav"),samples:drums},
    bass:{path:path.join(outputDir,"bass.wav"),samples:bass},
    melody:{path:path.join(outputDir,"melody.wav"),samples:melody}
  };
  for(const output of Object.values(outputs))fs.writeFileSync(output.path,createWav(output.samples));
  return {outputs,waveform:waveform(full),durationSeconds:duration,bpm,musicalKey:String(payload.musicalKey||payload.key||"C minor"),swing};
}
module.exports={SAMPLE_RATE,defaultPattern,normalizePattern,renderPattern,waveform,createWav,midiFrequency};
