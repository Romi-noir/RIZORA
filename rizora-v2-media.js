"use strict";
(function(){
  const API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,"");
  const MAX=25*1024*1024;
  const TYPES=new Set(["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","audio/mpeg","audio/mp4","audio/wav","audio/ogg","audio/webm","application/pdf"]);

  function dataURL(blob){
    return new Promise(function(resolve,reject){
      const r=new FileReader();
      r.onload=function(){resolve(String(r.result||""));};
      r.onerror=function(){reject(new Error("Could not read the media file."));};
      r.readAsDataURL(blob);
    });
  }

  async function request(path,opt){
    opt=opt||{};
    const options=Object.assign({
      credentials:"include",
      headers:window.RIZORA_AUTH_HEADERS?window.RIZORA_AUTH_HEADERS({"Content-Type":"application/json"}):{"Content-Type":"application/json"}
    },opt);
    const method=String(options.method||"GET").toUpperCase();
    if(["POST","PUT","PATCH","DELETE"].indexOf(method)>=0&&window.RIZORA_CSRF_HEADERS){
      options.headers=await window.RIZORA_CSRF_HEADERS(Object.assign({},options.headers||{}));
    }
    let res;try{res=await fetch(API+path,options);}catch(networkError){var mediaNetworkError=new Error(networkError&&networkError.name==="AbortError"?"RIZORA media upload took too long. Try again.":"RIZORA could not reach media storage. Check your connection and try again.");mediaNetworkError.code=networkError&&networkError.name==="AbortError"?"RIZORA_MEDIA_TIMEOUT":"RIZORA_MEDIA_NETWORK_ERROR";throw mediaNetworkError;}
    const text=await res.text();
    let data={};
    try{data=text?JSON.parse(text):{};}catch(_){data={error:text};}
    if(!res.ok){var apiError=new Error(data.message||data.error||"Media upload failed.");apiError.code=data.code||"";apiError.status=res.status;throw apiError;}
    return data;
  }

  function setStatus(el,msg){
    if(!el)return;
    el.textContent=msg||"";
    el.hidden=!msg;
  }

  function uploadProviderFile(url,method,body,headers,statusEl){
    return new Promise(function(resolve,reject){
      var xhr=new XMLHttpRequest();xhr.open(method,url,true);xhr.timeout=120000;
      Object.keys(headers||{}).forEach(function(key){xhr.setRequestHeader(key,headers[key]);});
      xhr.upload.onprogress=function(event){if(event.lengthComputable)setStatus(statusEl,"Uploading "+Math.min(99,Math.round(event.loaded/event.total*100))+"%…");};
      xhr.onerror=function(){reject(new Error("RIZORA could not reach secure media storage. Your file is still on this device; retry when storage is available."));};
      xhr.ontimeout=function(){reject(new Error("Upload took too long. Try again on a stronger connection."));};
      xhr.onload=function(){var result={};try{result=xhr.responseText?JSON.parse(xhr.responseText):{};}catch(_){}
        if(xhr.status<200||xhr.status>=300){reject(new Error(result.message||result.error||"The media provider could not save this file."));return;}
        resolve(result);
      };
      xhr.send(body);
    });
  }

  async function upload(file,statusEl,options){
    if(!file)throw new Error("Choose a media file first.");
    if(!TYPES.has(file.type))throw new Error("That media type is not supported on RIZORA.");
    if(file.size<=0)throw new Error("The selected file is empty.");
    if(file.size>MAX)throw new Error("Media files must be 25 MB or smaller.");
    options=options||{};
    if(!options.purpose&&window.state&&window.state.view==="messages")options.purpose="private";
    setStatus(statusEl,"Preparing a secure upload…");
    const session=await request("/api/v2/media/uploads/sign",{method:"POST",body:JSON.stringify({
      filename:file.name,mimeType:file.type,size:file.size,purpose:options.purpose==="private"?"private":"public"
    })});
    var providerResult;
    if(session.provider==="cloudinary"){
      var form=new FormData();form.append("file",file);form.append("api_key",session.upload.apiKey);form.append("timestamp",String(session.upload.timestamp));form.append("public_id",session.upload.publicId);form.append("overwrite","false");form.append("signature",session.upload.signature);
      providerResult=await uploadProviderFile(session.upload.uploadUrl,"POST",form,{},statusEl);
    }else if(session.provider==="supabase"){
      await uploadProviderFile(session.upload.uploadUrl,"PUT",file,{"Content-Type":file.type},statusEl);
      providerResult={bytes:file.size,mimeType:file.type};
    }else throw new Error("RIZORA could not choose a secure media provider.");
    setStatus(statusEl,"Confirming upload…");
    const done=await request("/api/v2/media/uploads/complete",{
      method:"POST",body:JSON.stringify({uploadId:session.uploadId,providerResponse:providerResult,bytes:file.size,mimeType:file.type})
    });
    setStatus(statusEl,"Upload complete.");
    return done.media;
  }

  async function objectUrl(url){
    var raw=String(url||"");
    if(!raw)return "";
    var parsed;
    try{parsed=new URL(raw,API);}catch(_){throw new Error("Invalid media URL.");}
    var path=parsed.origin===new URL(API).origin?parsed.pathname+parsed.search:parsed.pathname+parsed.search;
    var headers=window.RIZORA_AUTH_HEADERS?window.RIZORA_AUTH_HEADERS({}):{};
    var res=await fetch(API+path,{credentials:"include",headers:headers});
    if(!res.ok)throw new Error("Media could not be loaded.");
    var blob=await res.blob();
    return URL.createObjectURL(blob);
  }

  function bindPlayback(root){
    root=root||document;
    var elements=[];
    if(root.matches&&root.matches("[data-rz-media-src]"))elements.push(root);
    root.querySelectorAll("[data-rz-media-src]").forEach(function(el){elements.push(el);});
    elements.forEach(function(el){
      if(el.getAttribute("data-rz-media-ready")==="1")return;
      el.setAttribute("data-rz-media-ready","1");
      var raw=el.getAttribute("data-rz-media-src");
      objectUrl(raw).then(function(src){el.src=src;}).catch(function(){
        el.removeAttribute("data-rz-media-ready");
        var s=document.createElement("span");s.className="rz-error";s.textContent="Media unavailable.";el.replaceWith(s);
      });
      el.addEventListener("emptied",function(){
        if(el.src&&el.src.indexOf("blob:")===0){try{URL.revokeObjectURL(el.src);}catch(_){}}
      });
    });
  }

  function bind(fileId,statusId,urlId){
    const file=document.getElementById(fileId);
    const status=document.getElementById(statusId);
    const url=document.getElementById(urlId);
    if(!file)return;
    file.classList.add("rz-modern-native-file");
    if(!file.getAttribute("aria-label"))file.setAttribute("aria-label","Choose a file from this device");
    file.addEventListener("change",async function(){
      if(!file.files||!file.files[0])return;
      try{
        const media=await upload(file.files[0],status);
        if(url){url.value=API+media.url;url.dispatchEvent(new Event("change",{bubbles:true}));}
      }catch(e){
        setStatus(status,e.message);
        if(url)url.value="";
      }
    });
  }

  var uploadFieldRules={
    coverUrl:{accept:"image/jpeg,image/png,image/webp,image/gif",label:"Upload a series cover image"},
    mediaA:{accept:"image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm",label:"Upload media for variant A"},
    mediaB:{accept:"image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm",label:"Upload media for variant B"}
  };
  var uploadFieldIndex=0;

  function uploadRuleForField(field){
    if(!field||field.tagName!=="INPUT"||field.type==="hidden"||field.type==="file")return null;
    if(field.getAttribute("data-rz-file-first")==="1"||field.getAttribute("data-rz-upload-managed")==="1")return null;
    if(!["text","url","search",""].includes(String(field.type||"").toLowerCase()))return null;
    var direct=uploadFieldRules[field.name];
    if(direct)return direct;
    var formId=String(field.form&&field.form.id||"");
    if(/^rzGrowth(Draft|Schedule|Poll)Form$/i.test(formId))return null;
    var context=[field.name,field.id,field.placeholder,field.getAttribute("aria-label"),field.parentElement&&field.parentElement.textContent||""].join(" ");
    if(!/(image|video|media|cover|thumbnail|avatar|banner|artwork|poster|visual|logo)/i.test(context))return null;
    if(/(stream|destination|website|social|source|permission|attribution|meeting|zoom|youtube|external link)/i.test(context))return null;
    var videoOnly=/video/i.test(context)&&!/image/i.test(context);
    var imageOnly=/(image|avatar|banner|cover|thumbnail|artwork|poster|logo)/i.test(context)&&!/video/i.test(context)&&!/media/i.test(context);
    var accept=videoOnly
      ?"video/mp4,video/webm"
      :imageOnly
        ?"image/jpeg,image/png,image/webp,image/gif"
        :"image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";
    return {accept:accept,label:videoOnly?"Upload a video from this device":imageOnly?"Upload an image from this device":"Upload an image or video from this device"};
  }

  function formatFileSize(bytes){
    var size=Number(bytes)||0;
    if(size<1024)return size+" B";
    if(size<1024*1024)return (size/1024).toFixed(1)+" KB";
    return (size/(1024*1024)).toFixed(1)+" MB";
  }

  function enhanceUploadField(field){
    var rule=uploadRuleForField(field);
    if(!rule||!field.parentNode)return;
    field.setAttribute("data-rz-file-first","1");field.type="hidden";field.removeAttribute("placeholder");field.value="";
    var picker=document.createElement("section");picker.className="rz-device-picker";picker.setAttribute("aria-label",rule.label);
    var input=document.createElement("input");input.type="file";input.accept=rule.accept;input.id="rzUploadField"+(++uploadFieldIndex);
    input.className="rz-device-picker-input";input.setAttribute("aria-label",rule.label);
    var drop=document.createElement("label");drop.className="rz-device-picker-drop";drop.setAttribute("for",input.id);
    drop.innerHTML='<span class="rz-device-picker-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15.5v3A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="rz-device-picker-copy"><strong>Select from this device</strong><span>Or drag and drop a file here</span><small>'+String(rule.label).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")+'</small></span><span class="rz-device-picker-cta">Browse files</span>';drop.prepend(input);
    var details=document.createElement("div");details.className="rz-device-picker-details";
    details.innerHTML='<span class="rz-device-picker-file" aria-live="polite">No file selected</span><span class="rz-device-picker-actions"><button type="button" class="rz-device-picker-retry" hidden>Retry upload</button><button type="button" class="rz-device-picker-remove" hidden>Remove</button></span>';
    var status=document.createElement("div");status.className="rz-device-picker-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    status.textContent="Files stay on this device until you choose to upload.";
    var preview=document.createElement("div");preview.className="rz-device-picker-preview";
    picker.appendChild(drop);picker.appendChild(details);picker.appendChild(status);picker.appendChild(preview);field.parentNode.insertBefore(picker,field);
    var fileLabel=details.querySelector(".rz-device-picker-file"),retry=details.querySelector(".rz-device-picker-retry"),remove=details.querySelector(".rz-device-picker-remove");
    var selectedFile=null,objectUrl="",version=0,busy=false;
    function clearPreview(){if(objectUrl){try{URL.revokeObjectURL(objectUrl);}catch(_){}objectUrl="";}preview.replaceChildren();}
    function setMessage(message,kind){status.textContent=message||"";status.className="rz-device-picker-status"+(kind?" is-"+kind:"");status.hidden=!message;}
    function showPreview(file){
      clearPreview();if(!file||(!/^image\//i.test(file.type||"")&&!/^video\//i.test(file.type||"")))return;
      try{objectUrl=URL.createObjectURL(file);}catch(_){return;}
      var visual=document.createElement(/^video\//i.test(file.type)?"video":"img");visual.className="rz-device-picker-preview-media";visual.src=objectUrl;
      if(visual.tagName==="VIDEO"){visual.controls=true;visual.muted=true;visual.playsInline=true;visual.preload="metadata";}else visual.alt="Selected media preview";
      preview.appendChild(visual);
    }
    function processFile(file){
      if(!file||busy)return;selectedFile=file;version+=1;var current=version;field.value="";
      picker.classList.remove("is-complete","has-error");picker.classList.add("has-file");fileLabel.textContent=file.name+" · "+formatFileSize(file.size);
      retry.hidden=true;remove.hidden=false;showPreview(file);setMessage("Preparing secure upload…","working");
      var form=field.form,buttons=form?Array.prototype.slice.call(form.querySelectorAll('button[type="submit"],button:not([type])')):[];
      busy=true;input.disabled=true;buttons.forEach(function(button){button.disabled=true;});
      upload(file,status).then(function(media){
        if(current!==version)return;field.value=API+media.url;field.dispatchEvent(new Event("change",{bubbles:true}));
        picker.classList.add("is-complete");picker.classList.remove("has-error");setMessage("Upload complete · ready to use.","success");
      }).catch(function(error){
        if(current!==version)return;field.value="";picker.classList.add("has-error");picker.classList.remove("is-complete");
        retry.hidden=false;setMessage(error&&error.message||"Upload failed. Your selected file is still available here.","error");
      }).finally(function(){if(current!==version)return;busy=false;input.disabled=false;buttons.forEach(function(button){button.disabled=false;});});
    }
    input.addEventListener("change",function(){if(input.files&&input.files[0])processFile(input.files[0]);});
    retry.addEventListener("click",function(){if(selectedFile)processFile(selectedFile);});
    remove.addEventListener("click",function(){version+=1;selectedFile=null;input.value="";field.value="";picker.classList.remove("has-file","has-error","is-complete");fileLabel.textContent="No file selected";retry.hidden=true;remove.hidden=true;clearPreview();setMessage("Choose a file when you are ready","");});
    ["dragenter","dragover"].forEach(function(name){drop.addEventListener(name,function(event){event.preventDefault();if(!busy)picker.classList.add("is-dragging");});});
    ["dragleave","dragend"].forEach(function(name){drop.addEventListener(name,function(event){event.preventDefault();picker.classList.remove("is-dragging");});});
    drop.addEventListener("drop",function(event){event.preventDefault();picker.classList.remove("is-dragging");var file=event.dataTransfer&&event.dataTransfer.files&&event.dataTransfer.files[0];if(!file)return;try{var transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;}catch(_){}processFile(file);});
  }

  function enhanceFileFirstUploads(root){
    if(!root)return;
    if(root.matches&&root.matches("input"))enhanceUploadField(root);
    if(root.querySelectorAll)root.querySelectorAll("input").forEach(enhanceUploadField);
  }

  async function audioToWav(blob){if(!blob||!/^audio\//i.test(blob.type||""))throw new Error("Choose an audio recording first.");if(/^audio\/(x-)?wav$/i.test(blob.type))return blob;var AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)throw new Error("This browser cannot convert audio to WAV.");var context=new AudioContextClass();try{var decoded=await context.decodeAudioData(await blob.arrayBuffer());if(decoded.duration>600)throw new Error("Voice WAV files must be 10 minutes or shorter.");var rate=16000,frames=Math.max(1,Math.ceil(decoded.duration*rate)),channels=[];for(var c=0;c<decoded.numberOfChannels;c++)channels.push(decoded.getChannelData(c));var buffer=new ArrayBuffer(44+frames*2),view=new DataView(buffer);function write(offset,value){for(var i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));}write(0,"RIFF");view.setUint32(4,36+frames*2,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,frames*2,true);var samples=new Int16Array(buffer,44,frames);for(var n=0;n<frames;n++){var pos=n*decoded.sampleRate/rate,left=Math.floor(pos),mix=0;for(var ch=0;ch<channels.length;ch++){var data=channels[ch],a=data[left]||0,b=data[Math.min(left+1,data.length-1)]||0;mix+=(a+(b-a)*(pos-left))/channels.length;}var sample=Math.max(-1,Math.min(1,mix));samples[n]=sample<0?sample*32768:sample*32767;}return new Blob([buffer],{type:"audio/wav"});}finally{if(context.close)context.close().catch(function(){});}}

  window.RIZORA_AUDIO_TO_WAV=audioToWav;
  window.RIZORA_MEDIA_OBJECT_URL=objectUrl;
  window.RIZORA_MEDIA_BIND_PLAYBACK=bindPlayback;
  bindPlayback(document);
  enhanceFileFirstUploads(document);
  var observer=new MutationObserver(function(records){
    records.forEach(function(record){
      record.addedNodes.forEach(function(node){
        if(!node||node.nodeType!==1)return;
        bindPlayback(node);
        enhanceFileFirstUploads(node);
      });
    });
  });
  observer.observe(document.documentElement,{childList:true,subtree:true});
  window.RIZORA_UPLOAD_FILE=upload;
  window.RIZORA_MEDIA_BIND=bind;
})();

