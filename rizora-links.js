(function(root){
  "use strict";
  var ORIGIN="https://rizora.com.ng";
  var routes=Object.freeze({
    home:"/",login:"/login",signup:"/signup",register:"/signup",auth:"/login",account:"/?open=profile",
    messages:"/?open=messages",calls:"/?open=messages",live:"/?open=live",profile:"/?open=profile",settings:"/?open=profile",
    upgrade:"/premium",studio:"/studio",audio:"/studio/audio",noir:"/?open=ai",
    privacy:"/privacy",terms:"/terms",support:"/info#contact",help:"/info",
    share:"/share",fallback:"/"
  });
  var aiHosts=["openai.com","chatgpt.com","chat.openai.com","platform.openai.com","api.openai.com","anthropic.com","claude.ai","gemini.google.com","ai.google.dev","aistudio.google.com","openrouter.ai"];
  function isAiHost(host){
    host=String(host||"").toLowerCase().replace(/^www\./,"");
    return aiHosts.some(function(domain){return host===domain||host.endsWith("."+domain);});
  }
  function href(key,params){
    var url=new URL(routes[key]||routes.fallback,ORIGIN);
    if(params&&typeof params==="object")Object.keys(params).forEach(function(name){if(params[name]!=null)url.searchParams.set(name,String(params[name]));});
    return url.href;
  }
  function sanitizeUrl(value){
    try{
      var url=new URL(String(value||""),ORIGIN);
      if(url.protocol!=="http:"&&url.protocol!=="https:")return href("noir");
      if(isAiHost(url.hostname))return href("noir");
      return url.href;
    }catch(_){return href("noir");}
  }
  function sanitizeText(value){
    return String(value==null?"":value).replace(/https?:\/\/[^\s<>"'\u0060]+/gi,function(raw){
      var trailing="",match=raw.match(/[),.!?:;]+$/);
      if(match){trailing=match[0];raw=raw.slice(0,-trailing.length);}
      return sanitizeUrl(raw)+trailing;
    });
  }
  root.RizoraLinks=Object.freeze({origin:ORIGIN,routes:routes,href:href,url:sanitizeUrl,sanitizeUrl:sanitizeUrl,sanitizeText:sanitizeText});
})(window);
