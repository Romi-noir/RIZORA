"use strict";
(function(){
  var API=String(window.RIZORA_API_BASE||location.origin).replace(/\/+$/,'');
  var mediaState={imageUrl:"",videoUrl:"",imageBlob:null,videoBlob:null};
  var seenNotifications=null;

  function esc(value){return String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function call(path,opt){return window.RIZORA_API_CALL?window.RIZORA_API_CALL(path,opt):fetch(API+path,Object.assign({credentials:"include",headers:{"Content-Type":"application/json","Accept":"application/json"}},opt||{})).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.message||d.error||"Request failed.");return d;});});}
  async function mediaRequest(path,payload,onProgress){
    var isVideo=path==="/api/ai/video",providerName=isVideo?"NOIR video generation":"NOIR image generation",waitLimit=isVideo?8*60*1000:3*60*1000,deadline=Date.now()+waitLimit;
    function authHeaders(accept){var headers={"Accept":accept};if(window.RIZORA_AUTH_HEADERS)headers=window.RIZORA_AUTH_HEADERS(headers);return headers;}
    async function request(url,options){
      options=options||{};
      var method=String(options.method||"GET").toUpperCase(),headers=Object.assign({},authHeaders("application/json"),options.headers||{});
      if(["POST","PUT","PATCH","DELETE"].indexOf(method)>=0){
        if(window.RIZORA_CSRF_HEADERS)headers=await window.RIZORA_CSRF_HEADERS(headers);
        else if(window.RIZORA_CSRF_TOKEN)headers["X-CSRF-Token"]=String(window.RIZORA_CSRF_TOKEN);
      }
      async function send(headersToUse){
        var controller=typeof AbortController!=="undefined"?new AbortController():null,timer=controller?setTimeout(function(){controller.abort();},isVideo?25000:130000):null;
        try{return await fetch(url,Object.assign({},options,{credentials:"include",cache:"no-store",headers:headersToUse},controller?{signal:controller.signal}:{}));}
        catch(error){if(error&&error.name==="AbortError")throw new Error(providerName+" took too long to respond. Try again in a moment.");throw new Error("RIZORA could not connect to media generation. Check your connection and try again.");}
        finally{if(timer)clearTimeout(timer);}
      }
      var response=await send(headers),refreshedToken=response.headers&&response.headers.get("X-RIZORA-CSRF-Token");
      if(response.status===403&&refreshedToken&&/^[a-f0-9]{64}$/i.test(refreshedToken)){
        window.RIZORA_CSRF_TOKEN=String(refreshedToken);
        var retryHeaders=Object.assign({},headers,{"X-CSRF-Token":String(refreshedToken)});
        response=await send(retryHeaders);
      }
      return response;
    }
    async function requestError(response){var data={};try{data=await response.json();}catch(_){}var error=new Error(data.error||data.message||(response.status===503?providerName+" is not configured for this workspace.":"Media generation failed."));error.code=data.code||"";error.status=response.status;return error;}
    function binary(response){return /^image\//i.test(response.headers.get("content-type")||"")||/^video\//i.test(response.headers.get("content-type")||"");}
    async function completedBlob(response){var blob=await response.blob();if(!blob.size)throw new Error(providerName+" returned an empty media file.");return blob;}
    var response=await request(API+path,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload)});
    if(!response.ok)throw await requestError(response);
    if(binary(response))return completedBlob(response);
    var queued=await response.json().catch(function(){return {};});
    if(!queued.jobId)throw new Error("NOIR ® could not start the media job.");
    var delayMs=isVideo?15000:2200,lastUpdate=Date.now();
    while(Date.now()<deadline){
      if(onProgress)onProgress(isVideo?"NOIR is rendering your video…":"NOIR is rendering your image…");
      await new Promise(function(resolve){setTimeout(resolve,delayMs);});
      response=await request(API+path+"/"+encodeURIComponent(queued.jobId),{method:"GET",headers:{"Accept":"image/*,video/*,application/json"}});
      if(!response.ok)throw await requestError(response);
      if(binary(response))return completedBlob(response);
      var state=await response.json().catch(function(){return {};});
      if(state.status==="failed")throw new Error(state.error||providerName+" could not complete this generation. Try another prompt.");
      if(Date.now()-lastUpdate>30000){lastUpdate=Date.now();if(onProgress)onProgress(isVideo?"Still rendering your video. This can take a few minutes…":"Still rendering your image…");}
    }
    throw new Error(isVideo?"Video generation is taking longer than expected. Try again from your recent media jobs.":"Image generation is taking longer than expected. Try again shortly.");
  }
  function current(){return window.state&&window.state.user||window.RIZORA_CURRENT_USER||null;}
  function profileBadge(user){var type=String(user&&user.verificationBadgeType||"");var path={early:"/assets/rizora_verified_early.svg",premium:"/assets/rizora_verified_premium.svg",premium_plus:"/assets/rizora_verified_premium_plus.svg"}[type],label={early:"Early member",premium:"Premium",premium_plus:"Premium+"}[type];return path?'<img class="rz-verified" src="'+path+'" alt="'+label+' verified badge" title="'+label+' verified badge">':'';}
  function currentView(){var content=document.getElementById("content");return content&&content.getAttribute("data-rizora-view")||"";}
  function hash(text){var n=0;String(text||"").split("").forEach(function(ch){n=((n<<5)-n)+ch.charCodeAt(0);n|=0;});return Math.abs(n);}
  function revoke(name){if(mediaState[name]){try{URL.revokeObjectURL(mediaState[name]);}catch(_){ }mediaState[name]="";}}
  function download(blob,name){if(!blob)return;var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(url);},1500);}
  function imageFilename(blob){var type=String(blob&&blob.type||"").toLowerCase();return "rizora-ai-artwork."+(type==="image/jpeg"?"jpg":type==="image/webp"?"webp":"png");}
  function videoFilename(blob,base){var type=String(blob&&blob.type||"").toLowerCase();var extension=type.indexOf("video/webm")===0?"webm":type.indexOf("video/quicktime")===0?"mov":"mp4";return String(base||"rizora-video")+"."+extension;}

  function drawArtwork(prompt,frame,existingCanvas){
    var canvas=existingCanvas||document.createElement("canvas"),size=1024;if(canvas.width!==size)canvas.width=size;if(canvas.height!==size)canvas.height=size;
    var ctx=canvas.getContext("2d"),seed=hash(prompt),hue=seed%360;
    var gradient=ctx.createLinearGradient(0,0,size,size);gradient.addColorStop(0,"hsl("+hue+",75%,10%)");gradient.addColorStop(.52,"#10071d");gradient.addColorStop(1,"hsl("+((hue+90)%360)+",80%,18%)");ctx.fillStyle=gradient;ctx.fillRect(0,0,size,size);
    var glow=ctx.createRadialGradient(size*.72,size*.25,10,size*.72,size*.25,size*.75);glow.addColorStop(0,"rgba(255,205,102,.45)"),glow.addColorStop(1,"rgba(255,80,210,0)");ctx.fillStyle=glow;ctx.fillRect(0,0,size,size);
    ctx.globalAlpha=.18;ctx.strokeStyle="#f5c76c";ctx.lineWidth=2;for(var i=0;i<18;i++){var y=90+i*54;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y+Math.sin(i+seed)*70);ctx.stroke();}ctx.globalAlpha=1;
    ctx.fillStyle="#f8d48c";ctx.textAlign="center";ctx.font="800 76px system-ui, sans-serif";ctx.fillText("RIZORA",size/2,180);
    ctx.font="500 26px system-ui, sans-serif";ctx.fillStyle="#f4e7ca";ctx.fillText("AI CREATOR RELEASE",size/2,226);
    ctx.font="700 34px system-ui, sans-serif";ctx.fillStyle="#fff";var words=String(prompt||"Your next release").trim().slice(0,54);var lines=[];for(var j=0;j<words.length;j+=26)lines.push(words.slice(j,j+26));lines.slice(0,2).forEach(function(line,index){ctx.fillText(line.toUpperCase(),size/2,760+index*48);});
    ctx.font="500 22px system-ui, sans-serif";ctx.fillStyle="#e8bcff";ctx.fillText("CREATE · CONNECT · GROW",size/2,920);
    if(frame){ctx.strokeStyle="rgba(255,211,111,.85)";ctx.lineWidth=5;ctx.beginPath();for(var x=0;x<=size;x+=8){var wave=Math.sin(x/30+frame)*22+Math.sin(x/9+frame*2)*8;var yy=550+wave; if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy);}ctx.stroke();}
    return canvas;
  }
  async function generateImage(root){
    var input=root.querySelector("#rzMediaPrompt"),status=root.querySelector("#rzMediaStatus"),preview=root.querySelector("#rzMediaPreview");
    var prompt=String(input&&input.value||"").trim();if(!prompt){if(status)status.textContent="Describe the release first.";return;}
    if(status)status.textContent="NOIR ® is creating your image…";
    try{var blob=await mediaRequest("/api/ai/image",{prompt:prompt},function(message){if(status)status.textContent=message;});revoke("imageUrl");mediaState.imageBlob=blob;mediaState.imageUrl=URL.createObjectURL(blob);if(preview){preview.innerHTML='<img src="'+mediaState.imageUrl+'" alt="AI generated RIZORA artwork"><div class="rz-media-actions"><button type="button" class="rz-btn" data-rz-download-image>Download image</button><button type="button" class="rz-btn" data-rz-post-image>Use in a post</button></div><div class="rz-media-send"><label>Send to <input type="text" maxlength="30" data-rz-send-handle placeholder="creator username"></label><button type="button" class="rz-btn" data-rz-send-image>Send image</button></div>';preview.querySelector("[data-rz-download-image]").onclick=function(){download(mediaState.imageBlob,imageFilename(mediaState.imageBlob));};preview.querySelector("[data-rz-post-image]").onclick=async function(){try{if(!window.RIZORA_UPLOAD_FILE)throw new Error("Media upload is still loading. Try again.");var file=new File([mediaState.imageBlob],imageFilename(mediaState.imageBlob),{type:mediaState.imageBlob.type||"image/png"}),media=await window.RIZORA_UPLOAD_FILE(file,status);if(window.RIZORA_GOTO)window.RIZORA_GOTO("flow");setTimeout(function(){var field=document.getElementById("postMedia");if(field)field.value=media.url?(/^https?:\/\//i.test(media.url)?media.url:API+media.url):"";var postStatus=document.getElementById("postMediaStatus");if(postStatus)postStatus.textContent="AI image attached to your post.";},300);}catch(error){if(status)status.textContent=error.message||"Image could not be attached to a post.";}};preview.querySelector("[data-rz-send-image]").onclick=async function(){var handle=String(preview.querySelector("[data-rz-send-handle]").value||"").trim().replace(/^@/,"");if(!handle){if(status)status.textContent="Enter the creator's username first.";return;}try{if(!window.RIZORA_UPLOAD_FILE)throw new Error("Media upload is still loading. Try again.");var file=new File([mediaState.imageBlob],imageFilename(mediaState.imageBlob),{type:mediaState.imageBlob.type||"image/png"}),media=await window.RIZORA_UPLOAD_FILE(file,status);await call("/api/v2/messages/"+encodeURIComponent(handle),{method:"POST",body:JSON.stringify({mediaId:media.id,messageType:"image"})});if(status)status.textContent="AI image sent to @"+handle+".";}catch(error){if(status)status.textContent=error.message||"Image could not be sent.";}};}if(status)status.textContent="AI image ready. Download it, attach it to a post, or send it to a creator.";}catch(error){if(status)status.textContent=error.message||"AI image generation failed.";}
  }
  async function generateAiVideo(root){var input=root.querySelector("#rzMediaPrompt"),status=root.querySelector("#rzMediaStatus"),preview=root.querySelector("#rzMediaPreview"),prompt=String(input&&input.value||"").trim();if(!prompt){if(status)status.textContent="Describe the video first.";return;}if(status)status.textContent="NOIR is creating your video…";try{var blob=await mediaRequest("/api/ai/video",{prompt:prompt},function(message){if(status)status.textContent=message;});revoke("videoUrl");mediaState.videoBlob=blob;mediaState.videoUrl=URL.createObjectURL(blob);if(preview){preview.innerHTML='<video controls playsinline src="'+mediaState.videoUrl+'"></video><div class="rz-media-actions"><button type="button" class="rz-btn" data-rz-download-video>Download AI video</button><button type="button" class="rz-btn" data-rz-post-video>Use in a post</button></div>';preview.querySelector("[data-rz-download-video]").onclick=function(){download(mediaState.videoBlob,videoFilename(mediaState.videoBlob,"rizora-ai-video"));};preview.querySelector("[data-rz-post-video]").onclick=async function(){try{if(!window.RIZORA_UPLOAD_FILE)throw new Error("Media upload is still loading. Try again.");var file=new File([mediaState.videoBlob],videoFilename(mediaState.videoBlob,"rizora-ai-video"),{type:mediaState.videoBlob.type||"video/mp4"}),media=await window.RIZORA_UPLOAD_FILE(file,status);if(window.RIZORA_GOTO)window.RIZORA_GOTO("flow");setTimeout(function(){var field=document.getElementById("postMedia");if(field)field.value=media.url?(/^https?:\/\//i.test(media.url)?media.url:API+media.url):"";var postStatus=document.getElementById("postMediaStatus");if(postStatus)postStatus.textContent="AI video attached to your post.";},300);}catch(error){if(status)status.textContent=error.message||"Video could not be attached.";}};}if(status)status.textContent="AI video ready. Download it or attach it to a post.";}catch(error){if(status)status.textContent=error.message||"AI video generation failed.";}}
  function generateVideo(root){
    var input=root.querySelector("#rzMediaPrompt"),status=root.querySelector("#rzMediaStatus"),preview=root.querySelector("#rzMediaPreview"),prompt=String(input&&input.value||"").trim();
    if(!prompt){if(status)status.textContent="Describe the visualizer first.";return;}
    if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){if(status)status.textContent="This browser cannot record a visualizer. Try a current version of Chrome or Edge.";return;}
    if(status)status.textContent="Rendering your local visualizer…";
    var canvas,stream,recorder,frame=0,timer=null,stopTimer=null,chunks=[],mimeCandidates=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"];
    function cleanup(){if(timer)clearInterval(timer);if(stopTimer)clearTimeout(stopTimer);if(stream)stream.getTracks().forEach(function(track){try{track.stop();}catch(_){}});}
    function showResult(blob){
      if(!blob||!blob.size){if(status)status.textContent="The visualizer did not produce a video. Try again.";return;}
      revoke("videoUrl");mediaState.videoBlob=blob;mediaState.videoUrl=URL.createObjectURL(blob);
      if(preview){
        preview.innerHTML='<video controls playsinline preload="metadata" src="'+mediaState.videoUrl+'"></video><div class="rz-media-actions"><button type="button" class="rz-btn" data-rz-download-video>Download visualizer</button><button type="button" class="rz-btn" data-rz-post-video>Use in a post</button></div>';
        preview.querySelector("[data-rz-download-video]").onclick=function(){download(mediaState.videoBlob,videoFilename(mediaState.videoBlob,"rizora-visualizer"));};
        preview.querySelector("[data-rz-post-video]").onclick=async function(){
          try{
            if(!window.RIZORA_UPLOAD_FILE)throw new Error("Media upload is still loading. Try again.");
            var file=new File([mediaState.videoBlob],videoFilename(mediaState.videoBlob,"rizora-visualizer"),{type:mediaState.videoBlob.type||"video/webm"});
            var media=await window.RIZORA_UPLOAD_FILE(file,status);
            if(window.RIZORA_GOTO)window.RIZORA_GOTO("flow");
            setTimeout(function(){var field=document.getElementById("postMedia");if(field)field.value=media.url?(/^https?:\/\//i.test(media.url)?media.url:API+media.url):"";var postStatus=document.getElementById("postMediaStatus");if(postStatus)postStatus.textContent="Visualizer attached to your post.";},300);
          }catch(error){if(status)status.textContent=error.message||"Visualizer could not be attached.";}
        };
      }
      if(status)status.textContent="Visualizer ready. Download it or attach it to a post.";
    }
    try{
      canvas=drawArtwork(prompt,0);
      stream=canvas.captureStream(30);
      var mime=mimeCandidates.find(function(type){return !MediaRecorder.isTypeSupported||MediaRecorder.isTypeSupported(type);})||"";
      recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
      recorder.ondataavailable=function(event){if(event.data&&event.data.size)chunks.push(event.data);};
      recorder.onerror=function(){cleanup();if(status)status.textContent="The visualizer recorder stopped unexpectedly. Try again."};
      recorder.onstop=function(){cleanup();var blob=new Blob(chunks,{type:recorder.mimeType||mime||"video/webm"});showResult(blob);};
      recorder.start(250);
      timer=setInterval(function(){frame+=.12;drawArtwork(prompt,frame,canvas);},33);
      stopTimer=setTimeout(function(){if(recorder&&recorder.state!=="inactive")recorder.stop();},6000);
    }catch(error){cleanup();if(status)status.textContent=error&&error.message?error.message:"The visualizer could not be rendered in this browser.";}
  }
  function mediaLab(){return '<details class="rz-ai-media-details"><summary>Image and video tools</summary><section class="rz-card rz-ai-media-lab" id="rzAiMediaLab"><div class="rz-section-title"><div><div class="rz-kicker">RIZORA VISUAL LAB</div><h3>Create an image or video with AI</h3><p class="rz-muted">Download your work, attach it to a post, or send an image directly to a creator. Make a local visualizer when you want motion graphics.</p></div><span class="rz-badge ok">NOIR ®</span></div><textarea id="rzMediaPrompt" class="rz-textarea" maxlength="500" placeholder="Describe the image or video: Amapiano artwork, warm gold light, Lagos night"></textarea><div class="rz-actions"><button type="button" class="rz-btn primary" data-rz-generate-image>Generate image</button><button type="button" class="rz-btn" data-rz-generate-ai-video>Generate AI video</button><button type="button" class="rz-btn" data-rz-generate-video>Create visualizer</button></div><div id="rzMediaStatus" class="rz-mini" role="status" aria-live="polite"></div><div id="rzMediaPreview" class="rz-media-lab-preview"><div class="rz-empty">Your generated media will appear here.</div></div></section></details>';}
  function mountMediaLab(){
    if(currentView()!=="ai")return;
    var content=document.getElementById("content");if(!content||document.getElementById("rzAiMediaLab"))return;
    var mount=document.getElementById("rzAiMediaMount"),form=document.getElementById("aiForm");if(mount)mount.insertAdjacentHTML("beforeend",mediaLab());else if(form)form.insertAdjacentHTML("afterend",mediaLab());else content.insertAdjacentHTML("beforeend",mediaLab());
    var root=document.getElementById("rzAiMediaLab");root.querySelector("[data-rz-generate-image]").onclick=function(){generateImage(root);};root.querySelector("[data-rz-generate-ai-video]").onclick=function(){generateAiVideo(root);};root.querySelector("[data-rz-generate-video]").onclick=function(){generateVideo(root);};
  }

  function upgradeMessageMedia(root){
    (root||document).querySelectorAll("audio[data-rz-media-src]").forEach(function(audio){var raw=audio.getAttribute("data-rz-media-src")||"",clean=raw.split("?")[0].toLowerCase(),replacement=null;
      if(/\.(png|jpe?g|webp|gif)$/.test(clean)){replacement=document.createElement("img");replacement.alt="Message image";replacement.loading="lazy";}
      else if(/\.(mp4|webm|mov)$/.test(clean)){replacement=document.createElement("video");replacement.controls=true;replacement.playsInline=true;replacement.preload="metadata";}
      else if(/\.pdf$/.test(clean)){replacement=document.createElement("a");replacement.className="rz-chat-document";replacement.textContent="Open shared PDF";replacement.target="_blank";replacement.rel="noopener noreferrer";replacement.href=raw;}
      if(replacement){replacement.setAttribute("data-rz-media-src",raw);audio.replaceWith(replacement);if(window.RIZORA_MEDIA_BIND_PLAYBACK)window.RIZORA_MEDIA_BIND_PLAYBACK(replacement.parentNode||document);}
    });
  }
  function enhanceChatForm(form){
    if(!form||form.getAttribute("data-rz-community-chat")==="1")return;
    form.setAttribute("data-rz-community-chat","1");
    var input=document.createElement("input");input.type="file";input.accept="image/*,video/*,audio/*,application/pdf";input.className="rz-chat-file";input.setAttribute("aria-label","Attach photo, video, audio or PDF");
    var attach=document.createElement("button");attach.type="button";attach.className="rz-btn rz-chat-attach";attach.textContent="+";attach.setAttribute("aria-label","Choose an attachment");attach.setAttribute("aria-expanded","false");
    var menu=document.createElement("div");menu.className="rz-chat-attachment-menu";menu.hidden=true;menu.innerHTML='<button type="button" data-chat-attach="image/*">Photo / Gallery</button><button type="button" data-chat-attach="image/*" data-chat-camera="1">Camera</button><button type="button" data-chat-attach="video/*">Video</button><button type="button" data-chat-attach="audio/*">Audio</button><button type="button" data-chat-attach="application/pdf">Document (PDF)</button><button type="button" data-chat-location>Location</button><button type="button" data-chat-contact>Contact</button>';
    var status=document.createElement("span");status.className="rz-chat-upload-status rz-mini";status.setAttribute("role","status");
    var onceLabel=document.createElement("label");onceLabel.className="rz-chat-view-once-toggle";
    var onceToggle=document.createElement("input");onceToggle.type="checkbox";onceToggle.setAttribute("aria-label","Send this photo or video as view once");
    var onceText=document.createElement("span");onceText.textContent="View once photo / video";
    onceLabel.appendChild(onceToggle);onceLabel.appendChild(onceText);
    form.insertBefore(attach,form.querySelector("button"));form.insertBefore(menu,form.querySelector("button"));form.insertBefore(input,form.querySelector("button"));form.insertBefore(status,form.querySelector("button"));
    var messageInput=form.querySelector("#messageText");if(messageInput)form.insertBefore(onceLabel,messageInput);else form.appendChild(onceLabel);
    attach.onclick=function(){menu.hidden=!menu.hidden;attach.setAttribute("aria-expanded",menu.hidden?"false":"true");};
    menu.querySelectorAll("[data-chat-attach]").forEach(function(option){option.onclick=function(){input.accept=option.getAttribute("data-chat-attach");if(option.hasAttribute("data-chat-camera"))input.setAttribute("capture","environment");else input.removeAttribute("capture");menu.hidden=true;attach.setAttribute("aria-expanded","false");input.click();};});
    var media=null;
    async function sendInfo(text){try{await call("/api/v2/messages/"+encodeURIComponent(form.getAttribute("data-chat-target")),{method:"POST",body:JSON.stringify({text:text})});if(window.openChat)window.openChat(form.getAttribute("data-chat-target"));}catch(error){status.textContent=error.message||"Message could not be sent.";}}
    menu.querySelector("[data-chat-location]").onclick=function(){menu.hidden=true;attach.setAttribute("aria-expanded","false");if(!navigator.geolocation){status.textContent="Location sharing is not available in this browser.";return;}status.textContent="Getting your location…";navigator.geolocation.getCurrentPosition(function(position){var lat=position.coords.latitude.toFixed(5),lon=position.coords.longitude.toFixed(5);sendInfo("Location: https://maps.google.com/?q="+lat+","+lon);},function(){status.textContent="Location permission was not granted.";},{timeout:10000,maximumAge:60000});};
    menu.querySelector("[data-chat-contact]").onclick=function(){menu.hidden=true;attach.setAttribute("aria-expanded","false");var name=window.prompt("Contact name");if(name===null)return;var phone=window.prompt("Phone number");if(phone===null)return;name=String(name).trim();phone=String(phone).trim();if(!name||!phone){status.textContent="Enter a name and phone number to share a contact.";return;}sendInfo("Contact: "+name+" · "+phone);};
    onceToggle.addEventListener("change",function(){
      if(!media)return;
      if(onceToggle.checked&&!/^(image|video)\\//i.test(media.mimeType||"")){
        onceToggle.checked=false;
        status.textContent="View once is available only for photos and videos.";
        return;
      }
      media.isViewOnce=onceToggle.checked;
      status.textContent=media.isViewOnce?"View-once snap ready: "+String(media.filename||"photo/video"):"Attachment ready: "+String(media.filename||"media");
    });
    input.addEventListener("change",async function(){
      var file=input.files&&input.files[0];if(!file)return;
      try{
        var viewOnce=onceToggle.checked;
        if(viewOnce&&!/^(image|video)\//i.test(file.type||""))throw new Error("View once is available only for photos and videos.");
        status.textContent="Preparing audio…";
        if(/^audio\//i.test(file.type||"")&&!/^audio\/(x-)?wav$/i.test(file.type||"")){
          if(!window.RIZORA_AUDIO_TO_WAV)throw new Error("WAV converter is still loading. Try again.");
          var wav=await window.RIZORA_AUDIO_TO_WAV(file);
          file=new File([wav],file.name.replace(/\.[^.]+$/,"")+".wav",{type:"audio/wav"});
        }
        status.textContent="Uploading to private storage…";
        media=await window.RIZORA_UPLOAD_FILE(file,status,{purpose:"private"});
        media.isViewOnce=viewOnce;
        status.textContent=(viewOnce?"View-once snap ready: ":"Attached: ")+file.name;
      }catch(e){media=null;status.textContent=e.message||"Upload failed.";}
    });
    form.onsubmit=async function(e){e.preventDefault();var text=(form.querySelector("#messageText")||{}).value||"",target=form.getAttribute("data-chat-target");text=String(text).trim();if(!text&&!media){status.textContent="Write a message or attach media.";return;}var button=form.querySelector("button[type=submit],button:not([type])");if(button)button.disabled=true;try{await call("/api/v2/messages/"+encodeURIComponent(target),{method:"POST",body:JSON.stringify({text:text,mediaId:media&&media.id||"",replyTo:form.getAttribute("data-rz-reply-to")||null,isViewOnce:!!(media&&media.isViewOnce)})});if(window.openChat)window.openChat(target);}catch(err){status.textContent=err.message||"Message could not be sent.";}finally{if(button)button.disabled=false;}};
  }
  function patchOpenChat(){
    if(typeof window.openChat!=="function"||window.openChat.__rzCommunity)return;
    var original=window.openChat;
    function wrapped(target){return Promise.resolve(original(target)).then(function(result){setTimeout(function(){enhanceChatForm(document.getElementById("messageForm"));upgradeMessageMedia(document.getElementById("chatBox"));},0);return result;});}
    wrapped.__rzCommunity=true;window.openChat=wrapped;window.RIZORA_OPEN_CHAT=wrapped;
  }
  function decorateDiscover(){
    document.querySelectorAll("[data-profile-user]").forEach(function(button){if(button.getAttribute("data-rz-bound")==="1")return;button.setAttribute("data-rz-bound","1");button.onclick=function(){openPublicProfilePage(button.getAttribute("data-profile-user"));};});
    document.querySelectorAll("[data-profile-follow]").forEach(function(button){if(button.getAttribute("data-rz-follow-bound")==="1")return;button.setAttribute("data-rz-follow-bound","1");button.onclick=async function(){var handle=button.getAttribute("data-profile-follow"),wasFollowing=button.getAttribute("aria-pressed")==="true";button.disabled=true;try{var result=await call("/api/v2/users/"+encodeURIComponent(handle)+"/follow",{method:"POST",body:"{}"}),following=result.following===true;button.textContent=following?"Following":"Follow";button.classList.toggle("primary",!following);button.setAttribute("aria-pressed",following?"true":"false");var count=button.closest(".rz-discover-profile")&&button.closest(".rz-discover-profile").querySelector(".rz-discover-stats span:nth-child(2)");if(count){var number=Math.max(0,Number((count.textContent||"").match(/\d+/)&&count.textContent.match(/\d+/)[0]||0)+(following?1:-1));count.textContent=number+" followers";} }catch(error){if(window.RIZORA_TOAST)window.RIZORA_TOAST(error.message||"Follow could not be updated.");else button.title=error.message||"Follow could not be updated.";}finally{button.disabled=false;}};});
  }
  async function openPublicProfile(username){
    var overlay=document.createElement("div");overlay.className="rz-overlay rz-public-profile-overlay";overlay.innerHTML='<section class="rz-modal rz-public-profile-modal"><button type="button" class="rz-btn rz-public-profile-close">Close</button><div class="rz-public-profile-loading">Loading profile…</div></section>';document.body.appendChild(overlay);overlay.querySelector(".rz-public-profile-close").onclick=function(){overlay.remove();};
    try{var data=await call("/api/public/creator/"+encodeURIComponent(username));var c=data.creator||{},p=c.profile||{},modal=overlay.querySelector(".rz-public-profile-modal");
      function summary(){modal.innerHTML='<button type="button" class="rz-btn rz-public-profile-close">Close</button><div class="rz-public-profile-head">'+(c.avatarUrl||p.avatarUrl?'<img src="'+safeMediaUrl(c.avatarUrl||p.avatarUrl)+'" alt="">':'<div class="rz-avatar">'+esc((c.displayName||c.username||"R").slice(0,2).toUpperCase())+'</div>')+'<div><div class="rz-kicker">RIZORA CREATOR</div><h2>'+esc(c.displayName||c.username||"Creator")+'</h2><div class="rz-mini rz-profile-handle">@'+esc(c.publicUsername||c.username||username)+profileBadge(c)+'</div></div></div><p class="rz-public-profile-bio">'+esc(p.bio||"Creator on RIZORA")+'</p><div class="rz-enterprise-stats"><span><b>'+Number(c.posts||0)+'</b> posts</span><span><b>'+Number(c.followers||0)+'</b> followers</span><span><b>'+Number(c.following||0)+'</b> following</span><span><b>'+Number(c.likes||0)+'</b> likes</span></div><div class="rz-actions"><button class="rz-btn primary" data-rz-profile-full>Open full profile</button><button type="button" class="rz-btn" data-rz-profile-message>Message</button></div>';modal.querySelector(".rz-public-profile-close").onclick=function(){overlay.remove();};modal.querySelector("[data-rz-profile-full]").onclick=function(){full();};modal.querySelector("[data-rz-profile-message]").onclick=function(){overlay.remove();if(window.RIZORA_GOTO)window.RIZORA_GOTO("messages");setTimeout(function(){if(window.RIZORA_OPEN_CHAT)window.RIZORA_OPEN_CHAT(c.username||username);},250);};}
      function full(){modal.innerHTML='<button type="button" class="rz-btn rz-public-profile-close">← Back</button><div class="rz-public-profile-head">'+(c.avatarUrl||p.avatarUrl?'<img src="'+safeMediaUrl(c.avatarUrl||p.avatarUrl)+'" alt="">':'<div class="rz-avatar">'+esc((c.displayName||c.username||"R").slice(0,2).toUpperCase())+'</div>')+'<div><div class="rz-kicker">FULL CREATOR PROFILE</div><h2>'+esc(c.displayName||c.username||"Creator")+'</h2><div class="rz-mini rz-profile-handle">@'+esc(c.publicUsername||c.username||username)+profileBadge(c)+'</div></div></div><p class="rz-public-profile-bio">'+esc(p.bio||"Creator on RIZORA")+'</p><div class="rz-enterprise-stats"><span><b>'+Number(c.posts||0)+'</b> posts</span><span><b>'+Number(c.followers||0)+'</b> followers</span><span><b>'+Number(c.following||0)+'</b> following</span><span><b>'+Number(c.likes||0)+'</b> likes</span></div><div class="rz-actions"><button class="rz-btn" data-rz-profile-message>Message</button></div><div class="rz-mini">This profile is available directly inside RIZORA. Use Back to return to Discover.</div>';modal.querySelector(".rz-public-profile-close").onclick=summary;modal.querySelector("[data-rz-profile-message]").onclick=function(){overlay.remove();if(window.RIZORA_GOTO)window.RIZORA_GOTO("messages");setTimeout(function(){if(window.RIZORA_OPEN_CHAT)window.RIZORA_OPEN_CHAT(c.username||username);},250);};}
      summary();
    }catch(error){overlay.querySelector(".rz-public-profile-loading").textContent=error.message||"Profile could not be loaded.";}
  }
  function safeMediaUrl(value){var url=String(value||"").trim();try{var parsed=new URL(url,API);if(parsed.hostname==="rizora-guse.onrender.com"&&!/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)&&/^\/api\/v2\/media\//i.test(parsed.pathname))url=location.origin+parsed.pathname+parsed.search;}catch(_){}return /^https?:\/\//i.test(url)||/^\/(?!\/)/.test(url)?esc(url):"";}
  function profileMedia(post){
    var url=safeMediaUrl(post.mediaUrl),raw=String(post.mediaUrl||"").split("?")[0].toLowerCase();if(!url)return "";
    if(/\.(png|jpe?g|webp|gif)$/.test(raw))return '<img class="rz-profile-post-media" loading="lazy" src="'+url+'" alt="Creator post">';
    if(/\.(mp4|webm|mov)$/.test(raw))return '<video class="rz-profile-post-media" controls playsinline preload="metadata" src="'+url+'"></video>';
    if(/\.(mp3|m4a|wav|ogg|aac)$/.test(raw))return '<audio class="rz-profile-post-audio" controls preload="metadata" src="'+url+'"></audio>';
    return '<a class="rz-btn" href="'+url+'" target="_blank" rel="noopener noreferrer">Open post media</a>';
  }
  async function openPublicProfilePage(username){
    var overlay=document.createElement("div");overlay.className="rz-overlay rz-public-profile-overlay";overlay.innerHTML='<section class="rz-modal rz-public-profile-modal" role="dialog" aria-modal="true" aria-label="Creator profile"><div class="rz-public-profile-loading">Loading creator profile…</div></section>';document.body.appendChild(overlay);
    var close=function(){overlay.remove();};overlay.onclick=function(event){if(event.target===overlay)close();};
    try{
      var data=await call("/api/v2/profiles/"+encodeURIComponent(String(username||"").replace(/^@/,""))),c=data.profile||{},posts=Array.isArray(data.posts)?data.posts:[],releases=Array.isArray(data.releases)?data.releases:[],viewer=current(),isOwn=!!(viewer&&viewer.id===c.id),following=data.viewerFollowing===true,activeTab="posts",modal=overlay.querySelector(".rz-public-profile-modal");
      function releaseCard(item){var cover=safeMediaUrl(item.artwork),audio=safeMediaUrl(item.audioUrl),visual=safeMediaUrl(item.videoUrl);return '<article class="rz-profile-release">'+(cover?'<img src="'+cover+'" alt="'+esc(item.title)+' cover art">':'<div class="rz-profile-release-art">♫</div>')+'<div class="rz-profile-release-info"><strong>'+esc(item.title||"Untitled release")+'</strong><span>'+esc(item.artist||c.displayName)+((item.genre||item.mood)?' · '+esc([item.genre,item.mood].filter(Boolean).join(" · ")):"")+'</span>'+(audio?'<audio controls preload="none" src="'+audio+'"></audio>':"")+(visual?'<video controls playsinline preload="metadata" src="'+visual+'"></video>':"")+'</div></article>';}
      function postCard(post){var metrics=post.metrics||{};return '<article class="rz-profile-post">'+(post.mediaUrl?profileMedia(post):'<div class="rz-profile-post-text">'+esc(post.text||"Creator post")+'</div>')+'<div class="rz-profile-post-meta"><span>♥ '+Number(metrics.likes||0)+'</span><span>◌ '+Number(metrics.comments||0)+'</span><time>'+esc(post.createdAt?new Date(post.createdAt).toLocaleDateString():"")+'</time></div>'+(post.text&&post.mediaUrl?'<p>'+esc(post.text)+'</p>':"")+'</article>';}
      function about(){var links=Array.isArray(c.links)?c.links.map(function(item){var href=typeof item==="string"?item:(item&& (item.url||item.href)||""),label=typeof item==="string"?item:(item&&(item.label||item.title)||href),safe=safeMediaUrl(href);return safe?'<a href="'+safe+'" target="_blank" rel="noopener noreferrer">'+esc(label||href)+' ↗</a>':"";}).filter(Boolean).join(""):"";return '<div class="rz-profile-about">'+(c.category?'<div><span>Category</span><strong>'+esc(c.category)+'</strong></div>':"")+(c.location?'<div><span>Location</span><strong>'+esc(c.location)+'</strong></div>':"")+(links?'<div class="rz-profile-links"><span>Links</span>'+links+'</div>':"")+'<p>'+(c.bio?esc(c.bio):'This creator has not added a bio yet.')+'</p></div>';}
      function panel(){if(activeTab==="media"){var mediaPosts=posts.filter(function(item){return !!item.mediaUrl;}).map(postCard),allMedia=mediaPosts.concat(releases.map(releaseCard));return allMedia.length?'<div class="rz-profile-post-grid">'+allMedia.join("")+'</div>':'<div class="rz-empty">No media posts or releases yet.</div>';}if(activeTab==="bio")return about();return posts.length?'<div class="rz-profile-post-grid">'+posts.map(postCard).join("")+'</div>':'<div class="rz-empty">No public posts yet.</div>';}
      function render(){modal.innerHTML='<button type="button" class="rz-btn rz-public-profile-close" aria-label="Back to search">← Back</button><div class="rz-public-profile-scroll"><div class="rz-public-profile-cover"><img src="'+safeMediaUrl(c.bannerUrl||"/assets/rizora-creator-banner.svg")+'" alt="Creator banner"></div><header class="rz-public-profile-header"><div class="rz-public-profile-avatar">'+'<img src="'+safeMediaUrl(c.avatarUrl||"/assets/rizora-default-avatar.svg")+'" alt="'+esc((c.displayName||c.username||"Creator")+" profile")+'">'+'</div><div class="rz-public-profile-identity"><div class="rz-kicker">RIZORA CREATOR'+(c.verified?' · VERIFIED':'')+'</div><h2>'+esc(c.displayName||c.username||"Creator")+'</h2><div class="rz-mini rz-profile-handle">@'+esc(c.publicUsername||c.username||username)+profileBadge(c)+'</div><p>'+esc(c.bio||"Creator on RIZORA")+'</p></div><div class="rz-public-profile-actions">'+(isOwn?'':'<button type="button" class="rz-btn '+(following?'':'primary')+'" data-rz-profile-follow>'+(following?'Following':'Follow')+'</button>')+'<button type="button" class="rz-btn" data-rz-profile-message>Message</button></div></header><div class="rz-public-profile-stats"><div><strong>'+Number(c.posts||0)+'</strong><span>Posts</span></div><div><strong>'+Number(c.followers||0)+'</strong><span>Followers</span></div><div><strong>'+Number(c.following||0)+'</strong><span>Following</span></div><div><strong>'+Number(c.likes||0)+'</strong><span>Likes</span></div></div><nav class="rz-public-profile-tabs" aria-label="Profile sections">'+[['posts','Posts'],['media','Media'],['bio','Bio']].map(function(item){return '<button type="button" data-rz-profile-tab="'+item[0]+'" class="'+(activeTab===item[0]?'active':'')+'" aria-current="'+(activeTab===item[0]?'page':'false')+'">'+item[1]+'</button>';}).join("")+'</nav><section class="rz-public-profile-panel" aria-live="polite">'+panel()+'</section></div>';
        modal.querySelector(".rz-public-profile-close").onclick=close;
        modal.querySelectorAll("[data-rz-profile-tab]").forEach(function(button){button.onclick=function(){activeTab=button.getAttribute("data-rz-profile-tab");render();};});
        var followButton=modal.querySelector("[data-rz-profile-follow]");if(followButton)followButton.onclick=async function(){followButton.disabled=true;try{var response=await call("/api/v2/users/"+encodeURIComponent(c.username||username)+"/follow",{method:"POST",body:"{}"});following=response.following===true;c.followers=Math.max(0,Number(c.followers||0)+(following?1:-1));render();}catch(error){followButton.disabled=false;followButton.textContent=error.message||"Follow failed";}};
        var messageButton=modal.querySelector("[data-rz-profile-message]");if(messageButton)messageButton.onclick=function(){close();if(window.RIZORA_GOTO)window.RIZORA_GOTO("messages");setTimeout(function(){if(window.RIZORA_OPEN_CHAT)window.RIZORA_OPEN_CHAT(c.username||username);},500);};
      }
      render();
    }catch(error){var loading=overlay.querySelector(".rz-public-profile-loading");if(loading)loading.textContent=error.message||"Profile could not be loaded.";}
  }
  function theme(){try{var value=localStorage.getItem("rizora_app_theme")||localStorage.getItem("rizora_profile_theme")||"system";if(value==="dark")value="black";if(value==="light")value="white";if(["system","white","black"].indexOf(value)<0)value="system";localStorage.setItem("rizora_app_theme",value);localStorage.setItem("rizora_profile_theme",value);return value;}catch(_){return "system";}}
  function wallpaper(){try{return localStorage.getItem("rizora_app_wallpaper")==="soft"?"soft":"plain";}catch(_){return "plain";}}
  function applyTheme(root,value,save){var preference=["system","white","black"].indexOf(value)>=0?value:"black";if(save!==false)try{localStorage.setItem("rizora_app_theme",preference);localStorage.setItem("rizora_profile_theme",preference);}catch(_){}if(window.RIZORA_SYNC_THEME)window.RIZORA_SYNC_THEME();else{var mode=preference==="black"?"dark":"light";document.documentElement.setAttribute("data-rizora-theme",mode);if(document.body)document.body.setAttribute("data-rizora-theme",mode);}return preference;}
  function applyWallpaper(root,value,save){var mode=value==="soft"?"soft":"plain",app=document.documentElement;if(mode==="soft"){app.setAttribute("data-rizora-wallpaper","soft");if(document.body)document.body.setAttribute("data-rizora-wallpaper","soft");}else{app.removeAttribute("data-rizora-wallpaper");if(document.body)document.body.removeAttribute("data-rizora-wallpaper");}if(save!==false)try{localStorage.setItem("rizora_app_wallpaper",mode);}catch(_){}return mode;}
  function profileThemeControls(){var appContent=document.getElementById("content");applyTheme(document,theme(),false);applyWallpaper(document,wallpaper(),false);if(!appContent||currentView()!=="profile")return;var card=document.querySelector(".rz-profile-card");if(!card||document.getElementById("rzProfileThemes"))return;var box=document.createElement("div");box.id="rzProfileThemes";box.className="rz-profile-themes";box.innerHTML='<div class="rz-profile-theme-group"><div><div class="rz-kicker">APP THEME</div><span class="rz-mini">System follows your device. White keeps RIZORA light; Black uses the dark appearance.</span></div><div class="rz-profile-theme-buttons"><button type="button" data-rz-profile-theme="system" aria-pressed="false">System</button><button type="button" data-rz-profile-theme="white" aria-pressed="false">White</button><button type="button" data-rz-profile-theme="black" aria-pressed="false">Black</button></div></div><div class="rz-profile-theme-group"><div><div class="rz-kicker">WALLPAPER</div><span class="rz-mini">Keep it plain or add a subtle monochrome texture.</span></div><div class="rz-profile-wallpaper-buttons"><button type="button" data-rz-profile-wallpaper="plain" aria-pressed="false">Plain</button><button type="button" data-rz-profile-wallpaper="soft" aria-pressed="false">Soft texture</button></div></div>';card.querySelector(".rz-profile-inner")?.appendChild(box);var themeButtons=box.querySelectorAll("[data-rz-profile-theme]"),wallpaperButtons=box.querySelectorAll("[data-rz-profile-wallpaper]");function mark(buttons,attribute,value){buttons.forEach(function(button){var active=button.getAttribute(attribute)===value;button.classList.toggle("active",active);button.setAttribute("aria-pressed",active?"true":"false");});}themeButtons.forEach(function(button){button.onclick=function(){var selected=button.getAttribute("data-rz-profile-theme");applyTheme(document,selected,true);mark(themeButtons,"data-rz-profile-theme",selected);};});wallpaperButtons.forEach(function(button){button.onclick=function(){var selected=button.getAttribute("data-rz-profile-wallpaper");applyWallpaper(document,selected,true);mark(wallpaperButtons,"data-rz-profile-wallpaper",selected);};});mark(themeButtons,"data-rz-profile-theme",theme());mark(wallpaperButtons,"data-rz-profile-wallpaper",wallpaper());}
  function liveBanner(){
    if(currentView()!=="live")return;var list=document.querySelector(".rz-live-list");if(list&&!document.getElementById("rzLiveBanner")){var banner=document.createElement("div");banner.id="rzLiveBanner";banner.className="rz-live-banner";banner.innerHTML='<img src="/assets/rizora-live.png" alt="RIZORA LIVE"><div><strong>RIZORA LIVE</strong><span>Join creators in real time or start your own room.</span></div>';list.insertBefore(banner,list.firstChild);}
  }
  var lastPoll=0,lastNotificationUser="";
  function updateNotificationBadges(unread){document.querySelectorAll('[data-nav="notifications"]').forEach(function(nav){var badge=nav.querySelector(".rz-notification-count");if(!badge){badge=document.createElement("b");badge.className="rz-notification-count";nav.appendChild(badge);}badge.textContent=unread>99?"99+":String(unread);badge.hidden=!unread;});}
  async function pollNotifications(){
    var user=current();if(!user||!window.RIZORA_API_CALL){updateNotificationBadges(0);return;}var userId=String(user.id||user.username||"");if(userId!==lastNotificationUser){lastNotificationUser=userId;seenNotifications=null;lastPoll=0;}if(Date.now()-lastPoll<10000)return;lastPoll=Date.now();
    try{var data=await call("/api/v2/notifications"),items=Array.isArray(data.notifications)?data.notifications:[],unread=items.filter(function(n){return !n.read;}).length;updateNotificationBadges(unread);if(!seenNotifications){seenNotifications=new Set(items.map(function(n){return n.id;}).filter(Boolean));return;}items.slice().reverse().forEach(function(n){if(!n.id||seenNotifications.has(n.id))return;seenNotifications.add(n.id);if(window.RIZORA_POPUP)window.RIZORA_POPUP(n.title||"RIZORA notification",n.message||"You have a new update.","success");});}catch(_){}
  }
  function installImageFallbacks(){
    if(document.__rzImageFallbacksInstalled)return;
    document.__rzImageFallbacksInstalled=true;
    document.addEventListener("error",function(event){
      var image=event.target;if(!image||image.tagName!=="IMG")return;
      if(!image.matches(".rz-avatar,.rz-profile-avatar,.rz-profile-cover-image,.rz-public-profile-avatar img,.rz-public-profile-cover img,.rz-public-profile-head img"))return;
      if(image.getAttribute("data-rz-fallback")==="1"){image.style.visibility="hidden";return;}
      image.setAttribute("data-rz-fallback","1");
      var cover=image.matches(".rz-profile-cover-image,.rz-public-profile-cover img");
      image.src=cover?"/assets/rizora-creator-banner.svg":"/assets/rizora-default-avatar.svg";
    },true);
  }
  function run(){installImageFallbacks();patchOpenChat();mountMediaLab();decorateDiscover();profileThemeControls();liveBanner();pollNotifications();}
  setInterval(pollNotifications,22000);setInterval(run,1800);
  if(document.body)new MutationObserver(run).observe(document.body,{childList:true,subtree:true});
  window.RIZORA_COMMUNITY_FIXES={openPublicProfile:openPublicProfilePage,generateImage:generateImage,generateVideo:generateVideo};
  setTimeout(run,300);
})();

