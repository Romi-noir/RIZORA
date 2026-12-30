const RIZORA_CACHE="rizora-v2-shell-v131-device-picker-chat-repairs";
self.addEventListener("install",function(e){self.skipWaiting();e.waitUntil(caches.open(RIZORA_CACHE).then(function(c){return c.addAll(["/","/index.html","/work-with-rizora.html","/terms","/terms.html","/privacy","/privacy.html","/delete-account","/delete-account.html","/copyright","/copyright.html","/info","/info.html","/romi-noir","/romi-noir.html","/rizora-mark.webp","/rizora-mark.webp?v=20261223-rizora-mark-v4","/rizora-icon-32.png","/rizora-icon-128.png","/assets/rizora-default-avatar.svg","/assets/rizora-r-emblem.svg","/assets/rizora-play-logo.jpg","/assets/logo-neon.png","/assets/rizora-wallpaper-grain.svg","/rizora-v2-monochrome.css","/rizora-theme.css","/rizora-theme.css?v=20261229-social-stories-trial-topics-v1","/rizora-v2-creator-experience.css?v=20261228-create-messages-studio","/rizora-theme.js?v=20261228-system-theme-v2","/rizora-info-refresh.css?v=20261228-info-refresh","/rizora-v2-player-responsive.css","/rizora-loader.css","/rizora-ui-reactants.css","/rizora-loader.js","/assets/rizora-landing-splash.webp","/rizora-landing-splash.css","/rizora-landing-splash.js","/rizora-chatroom.css","/rizora-chatroom.js","/rizora-snap-notifications.css","/rizora-snap-notifications.js","/rizora-snap-notifications.js?v=20261228-official-mark","/rizora-brand-system.css","/rizora-presentation-stability.css","/rizora-v2-landing-mobile.css","/rizora-focus-logo.js","/favour-studio","/favour-studio.html","/favour-studio.css","/favour-studio.css?v=20261223-your-studio-experience-v2","/favour-studio.js","/favour-studio.js?v=20261223-your-studio-system-theme","/favour-studio.webmanifest","/rizora-community-hq-ui.js","/rizora-community-hq.css","/assets/rizora_verified_early.svg","/assets/rizora_verified_premium.svg","/assets/rizora_verified_premium_plus.svg","/assets/rizora_verified_badge.svg","/assets/rizora_verified_mark.svg","/assets/rizora-default-avatar.svg","/assets/rizora-creator-banner.svg","/assets/rizora-studio-banner.svg","/manifest.json","/manifest.json?v=20261223-rizora-manifest-v4","/rizora-v2.css","/rizora-v2-enterprise.css","/rizora-v2-suite.css","/rizora-v2.js?v=20261229-social-stories-trial-topics-v1","/rizora-owner-command-center.js","/rizora-owner-command-center.js?v=20261223-superadmin-only-v1","/rizora-owner-command-center.css","/rizora-theme.js","/rizora-v2-tagging.js","/rizora-v2-enterprise-ui.js","/rizora-v2-suite.js","/rizora-v2-next.css","/rizora-v2-next.js","/rizora-v2-growth.css","/rizora-v2-growth-ui.js","/rizora-v2-growth-ui.js?v=20261225-weekly-momentum-v1","/rizora-v2-growth-roadmap.js?v=20261225-all-growth-phases-v1","/rizora-v2-modern.css","/rizora-v2-modern-ui.js?v=20261228-graphite-violet-settings","/rizora-v2-upgrades.css","/rizora-v2-upgrades-ui.js","/rizora-v2-global.css","/rizora-v2-global-ui.js","/rizora-v2-creator-os.css","/rizora-v2-media.css","/rizora-v2-media.css?v=20261229-device-picker-v2","/rizora-v2-media.js","/rizora-v2-media.js?v=20261229-device-picker-v2","/rizora-v2-voice.js","/rizora-v2-series.css","/rizora-v2-series-ui.js","/rizora-v2-events.css","/rizora-v2-events-ui.js","/rizora-v2-business.css","/rizora-v2-business-ui.js","/rizora-v2-ads-ui.js","/rizora-v2-comments.css","/rizora-v2-comments-ui.js","/rizora-v2-labs.css","/rizora-v2-labs-ui.js","/rizora-v2-hub.js","/rizora-v2-music-ui.js","/rizora-v2-music-ui.js?v=20261223-audio-readiness-v2","/rizora-v2-live-client.js","/rizora-v2-live-client.js?v=20261223-livekit-fallback-v1","/rizora-v2-chat-ui.js?v=20261229-chat-attachments-v2","/rizora-v2-chat-ui.css?v=20261230-conversation-layout-v1","/rizora-v2-live-media.css","/rizora-v2-live-media.css?v=20261230-live-builder-polish-v1","/rizora-v2-downloads.js","/rizora-v2-downloads.css","/rizora-v2-experience.css","/rizora-v2-community-fixes.css","/rizora-v2-community-fixes.css?v=20261230-visual-lab-responsive-v1","/rizora-v2-community-fixes.js","/rizora-v2-community-fixes.js?v=20261230-audio-reactive-visualizer-v1","/rizora-v2-player.js?v=20261223-creator-workspace-live-ai","/rizora-v2-product-refresh.css","/rizora-v2-layout-repair.css","/rizora-v2-layout-repair.css?v=20261223-studio-scroll-host-v1","/rizora-v2-layout-repair.css?v=20261224-studio-scroll-owner-v1","/rizora-v2-studio-page.js?v=20261223-studio-feature-scroll-v1","/rizora-v2-studio-page.js?v=20261224-studio-scroll-owner-v1","/rizora-v2-studio.css","/rizora-v2-studio-page.css","/rizora-v2-studio-tools.css","/rizora-v2-studio-daw.css","/rizora-v2-studio-daw.css?v=20261223-theme-aware-production-v4","/rizora-v2-studio-page.js","/rizora-v2-studio-tools.js","/rizora-v2-studio-tools.js?v=20261228-studio-observer-v2","/rizora-v2-studio-daw.js","/rizora-v2-studio-daw.js?v=20261223-project-import-word-wrap-v2","/rizora-links.js?v=20261229-unified-links-v1","/rizora-audio-studio.js?v=20261229-creator-tools-v1","/rizora-audio-studio.css?v=20261229-creator-tools-v1","/rizora-studio-scroll-fix.css?v=20261229-scroll-owner-v2"]);}));});
self.addEventListener("activate",function(e){e.waitUntil(Promise.all([caches.keys().then(function(keys){return Promise.all(keys.filter(function(k){return k!==RIZORA_CACHE;}).map(function(k){return caches.delete(k);}));}),caches.open(RIZORA_CACHE).then(function(cache){return cache.delete("/rizora-v2-live.js");})]));self.clients.claim();});
self.addEventListener("notificationclick",function(event){
  event.notification.close();
  var raw=event.notification.data&&event.notification.data.url||"/?open=messages";
  var target;
  try{target=new URL(raw,self.location.origin);if(target.origin!==self.location.origin)target=new URL("/?open=messages",self.location.origin);}
  catch(_){target=new URL("/?open=messages",self.location.origin);}
  event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(function(windows){
    for(var i=0;i<windows.length;i++){
      var client=windows[i];
      if(client.url&&new URL(client.url).origin===self.location.origin){
        return client.navigate(target.href).then(function(){return client.focus();});
      }
    }
    return self.clients.openWindow(target.href);
  }));
});
const RIZORA_AUDIO_CACHE="rizora-offline-audio-v1";
function rizoraAudioCacheKey(url){return new Request(url.origin+url.pathname);}
async function rizoraCachedAudioResponse(request,url){
  const cache=await caches.open(RIZORA_AUDIO_CACHE),cached=await cache.match(rizoraAudioCacheKey(url));
  if(!cached)return fetch(request);
  const range=request.headers.get("Range");
  if(!range)return cached;
  const blob=await cached.blob(),match=range.match(/^bytes=(\d*)-(\d*)$/i);
  if(!match)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+blob.size}});
  let start=match[1]?Number(match[1]):Math.max(0,blob.size-Number(match[2]||0));
  let end=match[2]&&match[1]?Math.min(Number(match[2]),blob.size-1):blob.size-1;
  if(start<0||start>=blob.size||end<start)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+blob.size}});
  const body=blob.slice(start,end+1),headers=new Headers(cached.headers);
  headers.set("Accept-Ranges","bytes");headers.set("Content-Range","bytes "+start+"-"+end+"/"+blob.size);headers.set("Content-Length",String(body.size));
  return new Response(body,{status:206,statusText:"Partial Content",headers:headers});
}
self.addEventListener("message",function(event){
  const data=event.data||{},port=event.ports&&event.ports[0];
  if(data.type!=="RIZORA_CACHE_AUDIO"||!port)return;
  event.waitUntil((async function(){
    try{
      const url=new URL(String(data.url||""),self.location.origin);
      if(url.origin!==self.location.origin||!/^\/api\/audio\/tracks\/[0-9a-f-]{36}\/stream$/i.test(url.pathname))throw new Error("This audio address is not valid for offline storage.");
      const response=await fetch(new Request(url.href,{method:"GET",credentials:"include",cache:"no-store"}));
      if(!response.ok)throw new Error(response.status===401?"Sign in again before saving this audio.":"The audio file could not be downloaded.");
      const blob=await response.blob();
      if(!blob.size||blob.size>80*1024*1024)throw new Error("Offline audio must be smaller than 80 MB.");
      if(!/^audio\//i.test(blob.type||response.headers.get("Content-Type")||""))throw new Error("The server did not return a playable audio file.");
      const headers=new Headers();headers.set("Content-Type",blob.type||response.headers.get("Content-Type")||"audio/mpeg");headers.set("Content-Length",String(blob.size));headers.set("Accept-Ranges","bytes");
      const cache=await caches.open(RIZORA_AUDIO_CACHE);await cache.put(rizoraAudioCacheKey(url),new Response(blob,{status:200,headers:headers}));
      port.postMessage({ok:true,size:blob.size});
    }catch(error){port.postMessage({ok:false,error:error&&error.message||"The audio file could not be saved offline."});}
  })());
});
self.addEventListener("fetch",function(e){
  if(e.request.method!=="GET")return;
  var u=new URL(e.request.url);
  if(u.origin!==self.location.origin)return;
  if(/^\/api\/audio\/tracks\/[0-9a-f-]{36}\/stream$/i.test(u.pathname)){e.respondWith(rizoraCachedAudioResponse(e.request,u));return;}
  if(u.pathname.indexOf("/api/")===0)return;
  e.respondWith(fetch(e.request).then(function(r){if(r.ok){var c=r.clone();caches.open(RIZORA_CACHE).then(function(cache){cache.put(e.request,c);});}return r;}).catch(function(){return caches.match(e.request,{ignoreSearch:true});}));
});
