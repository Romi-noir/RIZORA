const RIZORA_CACHE="rizora-v2-shell-v93-acestep-audius-trending";
self.addEventListener("install",function(e){self.skipWaiting();e.waitUntil(caches.open(RIZORA_CACHE).then(function(c){return c.addAll(["/","/index.html","/terms","/terms.html","/privacy","/privacy.html","/copyright","/copyright.html","/info","/info.html","/romi-noir","/romi-noir.html","/rizora-mark.webp","/assets/rizora-play-logo.jpg","/assets/logo-neon.png","/assets/rizora-wallpaper-grain.svg","/rizora-v2-monochrome.css","/rizora-theme.css","/rizora-v2-player-responsive.css","/rizora-v2-landing-mobile.css","/rizora-loader.css","/rizora-ui-reactants.css","/rizora-loader.js","/assets/rizora-r-emblem.svg","/assets/rizora-landing-splash.webp","/rizora-landing-splash.css","/rizora-landing-splash.js","/rizora-chatroom.css","/rizora-chatroom.js","/rizora-snap-notifications.css","/rizora-snap-notifications.js","/rizora-brand-system.css","/assets/rizora_verified_early.svg","/assets/rizora_verified_premium.svg","/assets/rizora_verified_premium_plus.svg","/assets/rizora_verified_badge.svg","/assets/rizora_verified_mark.svg","/assets/rizora-default-avatar.jpg","/assets/rizora-creator-banner.svg","/assets/rizora-studio-banner.svg","/manifest.json","/rizora-v2.css","/rizora-v2-enterprise.css","/rizora-v2-suite.css","/rizora-v2.js","/rizora-theme.js","/rizora-v2-tagging.js","/rizora-v2-enterprise-ui.js","/rizora-v2-suite.js","/rizora-v2-next.css","/rizora-v2-next.js","/rizora-v2-growth.css","/rizora-v2-growth-ui.js","/rizora-v2-modern.css","/rizora-v2-modern-ui.js","/rizora-v2-upgrades.css","/rizora-v2-upgrades-ui.js","/rizora-v2-global.css","/rizora-v2-global-ui.js","/rizora-v2-creator-os.css","/rizora-v2-media.css","/rizora-v2-media.js","/rizora-v2-voice.js","/rizora-v2-series.css","/rizora-v2-series-ui.js","/rizora-v2-events.css","/rizora-v2-events-ui.js","/rizora-v2-business.css","/rizora-v2-business-ui.js","/rizora-v2-ads-ui.js","/rizora-v2-comments.css","/rizora-v2-comments-ui.js","/rizora-v2-labs.css","/rizora-v2-labs-ui.js","/rizora-v2-hub.js","/rizora-v2-music-ui.js","/rizora-v2-live.js","/rizora-v2-downloads.js","/rizora-v2-downloads.css","/rizora-v2-experience.css","/rizora-v2-community-fixes.css","/rizora-v2-community-fixes.js","/rizora-v2-player.js","/rizora-v2-product-refresh.css","/rizora-v2-layout-repair.css","/rizora-v2-studio.css","/rizora-v2-studio-page.css","/rizora-v2-studio-tools.css","/rizora-v2-studio-daw.css","/rizora-v2-studio-page.js","/rizora-v2-studio-tools.js","/rizora-v2-studio-daw.js"]);}));});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(keys){return Promise.all(keys.filter(function(k){return k!==RIZORA_CACHE;}).map(function(k){return caches.delete(k);}));}));self.clients.claim();});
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
self.addEventListener("fetch",function(e){if(e.request.method!=="GET")return;var u=new URL(e.request.url);if(u.origin!==self.location.origin||u.pathname.indexOf("/api/")===0)return;e.respondWith(fetch(e.request).then(function(r){if(r.ok){var c=r.clone();caches.open(RIZORA_CACHE).then(function(cache){cache.put(e.request,c);});}return r;}).catch(function(){return caches.match(e.request,{ignoreSearch:true});}));});
