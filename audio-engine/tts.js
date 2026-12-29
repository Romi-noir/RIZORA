"use strict";

const fs=require("fs");

const SAMPLE_RATE=22050;
const VOWELS={
  AA:[730,1090,2440],AE:[660,1720,2410],AH:[520,1190,2390],AO:[570,840,2410],
  AW:[570,1100,2450],AY:[520,1750,2650],EH:[530,1840,2480],ER:[490,1350,1690],
  EY:[430,2000,2600],IH:[390,1990,2550],IY:[270,2290,3010],OW:[500,1000,2400],
  OY:[500,1500,2500],UH:[440,1020,2240],UW:[300,870,2240]
};
const GLIDES={
  AW:["AA","UW"],AY:["AH","IY"],EY:["EH","IY"],OW:["AO","UW"],OY:["AO","IY"]
};
const WORDS={
  a:"AH",about:"AH B AW T",after:"AE F T ER",again:"AH G EH N",all:"AO L",also:"AO L S OW",
  am:"AE M",an:"AE N",and:"AE N D",are:"AA R",as:"AE Z",at:"AE T",audio:"AO D IY OW",
  beat:"B IY T",beats:"B IY T S",build:"B IH L D",by:"B AY",can:"K AE N",caption:"K AE P SH AH N",
  create:"K R IY EY T",creator:"K R IY EY T ER",creators:"K R IY EY T ER Z",connect:"K AH N EH K T",
  could:"K UH D",day:"D EY",do:"D UW",dream:"D R IY M",for:"F AO R",from:"F R AH M",
  generate:"JH EH N ER EY T",go:"G OW",good:"G UH D",grow:"G R OW",has:"HH AE Z",have:"HH AE V",
  hello:"HH AH L OW",help:"HH EH L P",here:"HH IH R",hey:"HH EY",how:"HH AW",i:"AY",
  idea:"AY D IY AH",ideas:"AY D IY AH Z",in:"IH N",is:"IH Z",it:"IH T",just:"JH AH S T",
  keep:"K IY P",know:"N OW",lagos:"L EY G AO S",life:"L AY F",like:"L AY K",make:"M EY K",
  me:"M IY",message:"M EH S AH JH",mix:"M IH K S",more:"M AO R",morning:"M AO R N IH NG",
  music:"M Y UW Z IH K",my:"M AY",need:"N IY D",new:"N UW",night:"N AY T",no:"N OW",
  noir:"N W AA R",of:"AH V",on:"AA N",one:"W AH N",our:"AW R",out:"AW T",play:"P L EY",
  please:"P L IY Z",record:"R EH K ER D",rizora:"R IH Z AO R AH",room:"R UW M",say:"S EY",
  song:"S AO NG",sound:"S AW N D",studio:"S T UW D IY OW",take:"T EY K",thank:"TH AE NG K",
  that:"DH AE T",the:"DH AH",their:"DH EH R",them:"DH EH M",there:"DH EH R",these:"DH IY Z",
  this:"DH IH S",time:"T AY M",to:"T UW",today:"T AH D EY",track:"T R AE K",tracks:"T R AE K S",
  voice:"V OY S",voiceover:"V OY S OW V ER",want:"W AA N T",we:"W IY",welcome:"W EH L K AH M",
  what:"W AH T",when:"W EH N",where:"W EH R",with:"W IH DH",work:"W ER K",world:"W ER L D",
  would:"W UH D",you:"Y UW",your:"Y AO R",nigeria:"N AY JH IH R IY AH"
};
const LETTER_VOWELS={A:"AE",E:"EH",I:"IH",O:"AO",U:"AH"};
const LETTER_CONSONANTS={B:"B",C:"K",D:"D",F:"F",G:"G",H:"HH",J:"JH",K:"K",L:"L",M:"M",N:"N",P:"P",Q:"K",R:"R",S:"S",T:"T",V:"V",W:"W",X:"K S",Y:"Y",Z:"Z"};
const FORMANT_WIDTHS=[125,190,290];

function pronounceWord(raw){
  let word=String(raw||"").toLowerCase().replace(/[^a-z']/g,"").replace(/'/g,"");
  if(!word)return [];
  if(WORDS[word])return WORDS[word].split(/\s+/);
  let w=word.toUpperCase(),out=[],i=0;
  if(/^KN/.test(w)){out.push("N");i=2;}
  else if(/^WR/.test(w)){out.push("R");i=2;}
  else if(/^GN/.test(w)){out.push("N");i=2;}
  else if(/^PS/.test(w)){out.push("S");i=2;}
  while(i<w.length){
    const rest=w.slice(i);
    const rules=[
      ["TION",["SH","AH","N"]],["SION",["ZH","AH","N"]],["TCH",["CH"]],["DGE",["JH"]],
      ["IGH",["AY"]],["CH",["CH"]],["SH",["SH"]],["TH",["DH"]],["PH",["F"]],
      ["NG",["NG"]],["CK",["K"]],["QU",["K","W"]],["WH",["W"]],["WR",["R"]],
      ["EE",["IY"]],["EA",["IY"]],["OO",["UW"]],["AI",["EY"]],["AY",["EY"]],
      ["OA",["OW"]],["OW",["AW"]],["OU",["AW"]],["OI",["OY"]],["OY",["OY"]],
      ["AR",["AA","R"]],["ER",["ER"]],["IR",["ER"]],["UR",["ER"]],["OR",["AO","R"]]
    ];
    let matched=false;
    for(const [pattern,phones] of rules){if(rest.startsWith(pattern)){out.push(...phones);i+=pattern.length;matched=true;break;}}
    if(matched)continue;
    const ch=w[i],next=w[i+1]||"";
    if(ch==="E"&&i===w.length-1){i++;continue;}
    if(ch==="A"||ch==="E"||ch==="I"||ch==="O"||ch==="U"){
      const silentE=w.endsWith("E")&&i===w.length-2;
      if(silentE){out.push(({A:"EY",E:"IY",I:"AY",O:"OW",U:"UW"})[ch]||LETTER_VOWELS[ch]);i++;continue;}
      out.push(LETTER_VOWELS[ch]);i++;continue;
    }
    if(ch==="C"&&/[EIY]/.test(next)){out.push("S");i++;continue;}
    if(ch==="G"&&/[EIY]/.test(next)){out.push("JH");i++;continue;}
    if(ch==="X"){out.push("K","S");i++;continue;}
    if(ch==="Q"){out.push("K","W");i++;continue;}
    const mapped=LETTER_CONSONANTS[ch];
    if(mapped)out.push(...mapped.split(" "));
    i++;
  }
  return out.length?out:["AH"];
}
function tokenize(text){
  const tokens=String(text||"").slice(0,5000).match(/[A-Za-z']+|[,;:.!?\n]/g)||[];
  const phones=[];
  for(const token of tokens){
    if(/^[A-Za-z']+$/.test(token)){
      phones.push(...pronounceWord(token),"WORD_GAP");
    }else if(token===","||token===";"||token===":"){
      phones.push("PAUSE_SHORT");
    }else if(token==="."||token==="!"||token==="?"||token==="\n"){
      phones.push("PAUSE_LONG");
    }
  }
  while(phones.length&&phones[phones.length-1]==="WORD_GAP")phones.pop();
  return phones;
}
function seededNoise(seed){
  let state=(seed>>>0)||1;
  return function(){state=(state*1664525+1013904223)>>>0;return (state/4294967296)*2-1;};
}
function vowelFrames(phone,duration,basePitch,voice,seed){
  const target=GLIDES[phone];
  if(!target)return [VOWELS[phone]||VOWELS.AH];
  const a=VOWELS[target[0]],b=VOWELS[target[1]];
  const frames=Math.max(2,Math.round(duration*SAMPLE_RATE/220));
  const output=[];
  for(let i=0;i<frames;i++){
    const p=i/(frames-1);
    output.push(a.map((v,j)=>v+(b[j]-v)*p));
  }
  return output;
}
function durationOf(phone,speed){
  if(phone==="WORD_GAP")return 0.045/speed;
  if(phone==="PAUSE_SHORT")return 0.16/speed;
  if(phone==="PAUSE_LONG")return 0.32/speed;
  if(VOWELS[phone]||GLIDES[phone])return 0.125/speed;
  if(["M","N","NG","L","R","W","Y"].includes(phone))return 0.075/speed;
  if(["S","Z","SH","ZH","F","V","TH","DH","HH"].includes(phone))return 0.085/speed;
  return 0.055/speed;
}
function renderVoiced(phone,sampleCount,basePitch,voice,seed){
  const data=new Float32Array(sampleCount),duration=sampleCount/SAMPLE_RATE;
  const frames=vowelFrames(phone,duration,basePitch,voice,seed);
  const noise=seededNoise(seed);
  const consonant={M:[300,1000,2200],N:[330,1400,2400],NG:[280,1200,2200],L:[400,1300,2600],R:[420,1300,1650],W:[350,800,2100],Y:[300,2100,2900]}[phone];
  const frameCount=frames.length;
  const harmonicCount=22;
  for(let h=1;h<=harmonicCount;h++){
    let weight=0;
    for(let f=0;f<3;f++){
      const formants=consonant||frames[Math.floor((frameCount-1)*0.55)];
      const delta=(basePitch*h-formants[f])/FORMANT_WIDTHS[f];
      weight+=Math.exp(-0.5*delta*delta)*(f===0?1.0:f===1?0.78:0.52);
    }
    const amplitude=weight/(h*1.8);
    if(amplitude<0.0003)continue;
    for(let i=0;i<sampleCount;i++){
      const t=i/SAMPLE_RATE;
      const glide=Math.min(frameCount-1,Math.floor(t/duration*Math.max(0,frameCount-1)));
      const formants=consonant||frames[glide];
      const freq=basePitch*h*(1+0.012*Math.sin(2*Math.PI*4.2*t));
      const env=Math.pow(Math.max(0,Math.sin(Math.PI*t/duration)),0.58);
      const phase=2*Math.PI*freq*t;
      data[i]+=Math.sin(phase)*amplitude*env;
    }
  }
  if(consonant){
    for(let i=0;i<sampleCount;i++)data[i]+=noise()*0.025*Math.sin(Math.PI*i/sampleCount);
  }
  return data;
}
function renderFricative(phone,sampleCount,seed){
  const data=new Float32Array(sampleCount),noise=seededNoise(seed);
  const centers={S:5200,Z:5000,SH:2900,ZH:2700,F:3900,V:3600,TH:3400,DH:3200,HH:1800};
  const center=centers[phone]||3000;
  const voiced=["Z","ZH","V","DH"].includes(phone);
  const pitch=voiced?125:0;
  let last=0;
  for(let i=0;i<sampleCount;i++){
    const n=noise(),high=n-last*0.88;last=n;
    const t=i/SAMPLE_RATE,env=Math.pow(Math.max(0,Math.sin(Math.PI*t/(sampleCount/SAMPLE_RATE))),0.6);
    const tone=voiced?Math.sin(2*Math.PI*pitch*t)*0.04:0;
    data[i]=(high*0.16+tone)*env*(center>4200?0.8:1);
  }
  return data;
}
function renderStop(phone,sampleCount,seed){
  const data=new Float32Array(sampleCount),noise=seededNoise(seed);
  const voiced=["B","D","G","JH"].includes(phone);
  const burst=Math.max(1,Math.floor(sampleCount*0.28));
  for(let i=0;i<sampleCount;i++){
    if(i<burst){const env=Math.exp(-i/(SAMPLE_RATE*0.006));data[i]=noise()*0.34*env;}
    else if(voiced){const t=(i-burst)/SAMPLE_RATE;data[i]=Math.sin(2*Math.PI*120*t)*0.06*Math.exp(-t*40);}
  }
  return data;
}
function normalize(samples){
  let peak=0;for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
  const gain=peak>0?Math.min(2.0,0.9/peak):1;
  for(let i=0;i<samples.length;i++)samples[i]=Math.max(-0.98,Math.min(0.98,samples[i]*gain));
}
function createWav(samples){
  const bytes=samples.length*2,header=Buffer.alloc(44);
  header.write("RIFF",0);header.writeUInt32LE(36+bytes,4);header.write("WAVE",8);header.write("fmt ",12);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
  header.writeUInt32LE(SAMPLE_RATE,24);header.writeUInt32LE(SAMPLE_RATE*2,28);
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write("data",36);header.writeUInt32LE(bytes,40);
  const pcm=Buffer.allocUnsafe(bytes);
  for(let i=0;i<samples.length;i++)pcm.writeInt16LE(Math.round(samples[i]*32767),i*2);
  return Buffer.concat([header,pcm]);
}
function renderSpeech(text,outputPath,options){
  const settings=options||{},voice=String(settings.voice||"male").toLowerCase();
  const speed=Math.max(0.75,Math.min(1.55,(Number(settings.speed)||155)/155));
  const basePitch=voice==="female"?185:voice==="en-gb"?132:voice==="en-ng"?140:122;
  const phones=tokenize(text);
  if(!phones.length)throw new Error("Write a voiceover script before generating.");
  const durations=phones.map(phone=>durationOf(phone,speed));
  const totalSamples=durations.reduce((sum,d)=>sum+Math.ceil(d*SAMPLE_RATE),0);
  if(totalSamples>SAMPLE_RATE*360)throw new Error("Voiceover exceeds the six-minute render limit.");
  const output=new Float32Array(totalSamples);
  let offset=0,seed=Array.from(String(text)).reduce((n,ch)=>(n*33+ch.charCodeAt(0))>>>0,5381);
  phones.forEach((phone,index)=>{
    const length=Math.ceil(durations[index]*SAMPLE_RATE);
    let part;
    if(phone==="WORD_GAP"||phone==="PAUSE_SHORT"||phone==="PAUSE_LONG")part=new Float32Array(length);
    else if(VOWELS[phone]||GLIDES[phone]||["M","N","NG","L","R","W","Y"].includes(phone))part=renderVoiced(phone,length,basePitch,voice,seed+index*97);
    else if(["S","Z","SH","ZH","F","V","TH","DH","HH"].includes(phone))part=renderFricative(phone,length,seed+index*97);
    else part=renderStop(phone,length,seed+index*97);
    output.set(part,offset);offset+=length;
  });
  normalize(output);
  const wav=createWav(output);
  fs.writeFileSync(outputPath,wav);
  return {outputPath,durationSeconds:Number((output.length/SAMPLE_RATE).toFixed(2)),sampleRate:SAMPLE_RATE,bytes:wav.length,engine:"RIZORA built-in formant voice"};
}
module.exports={SAMPLE_RATE,pronounceWord,tokenize,renderSpeech,createWav};
