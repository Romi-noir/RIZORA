/* Account-aware first-sign-in spotlight. Runs after creator setup and is completed server-side. */
(function(){
  "use strict";
  var PREFIX="rizora_first_run_walkthrough_v1:",active=false,root=null,steps=[
    {title:"Your Dashboard",copy:"This is your RIZORA Command Center. See your creator activity, next actions and important updates here.",selectors:['[data-nav="home"]','#brand','.rz-top-brand']},
    {title:"Meet NOIR",copy:"Open NOIR for creative ideas, content direction and AI tools as you build your creator presence.",selectors:['[data-nav="ai"]','#rzTopAi','.rz-top-ai']},
    {title:"Growth Missions",copy:"Find creator missions, complete verified actions and build momentum with your community.",selectors:['[data-nav="grow"]','[data-go="grow"]','.rz-xnav-item[data-nav="grow"]']}
  ],index=0,userId="";
  function api(){return window.RIZORA_API_CALL;}
  function localKey(){return PREFIX+userId;}
  function saveLocal(){try{localStorage.setItem(localKey(),JSON.stringify({done:true,at:Date.now()}));}catch(_){}}
  function targetFor(step){
    for(var i=0;i<step.selectors.length;i++){var node=document.querySelector(step.selectors[i]);if(node&&node.getClientRects().length)return node;}
    return null;
  }
  function position(){
    if(!root)return;
    var spot=root.querySelector(".rzw-spotlight"),card=root.querySelector(".rzw-card"),target=targetFor(steps[index]);
    if(!target){spot.hidden=true;card.style.top="50%";card.style.bottom="auto";return;}
    var rect=target.getBoundingClientRect(),pad=8;
    spot.hidden=false;
    spot.style.left=Math.max(4,rect.left-pad)+"px";
    spot.style.top=Math.max(4,rect.top-pad)+"px";
    spot.style.width=Math.max(8,rect.width+pad*2)+"px";
    spot.style.height=Math.max(8,rect.height+pad*2)+"px";
    if(window.innerWidth>=700){
      var below=rect.bottom+card.offsetHeight+30<window.innerHeight;
      card.style.top=below?(rect.bottom+18)+"px":Math.max(12,rect.top-card.offsetHeight-18)+"px";
      card.style.bottom="auto";card.style.left=Math.max(14,Math.min(window.innerWidth-card.offsetWidth-14,rect.left))+"px";
      card.style.transform="none";
    }else{
      card.style.left="50%";card.style.bottom="max(22px,env(safe-area-inset-bottom))";card.style.top="auto";card.style.transform="translateX(-50%)";
    }
  }
  function render(){
    if(!root)return;
    var step=steps[index];
    root.querySelector(".rzw-progress").innerHTML=steps.map(function(_,i){return '<i class="'+(i===index?"is-active":"")+'"></i>';}).join("");
    root.querySelector(".rzw-kicker").textContent="RIZORA · "+(index+1)+" OF "+steps.length;
    root.querySelector("h2").textContent=step.title;
    root.querySelector("p").textContent=step.copy;
    root.querySelector(".rzw-back").disabled=index===0;
    root.querySelector(".rzw-next").textContent=index===steps.length-1?"Finish":"Next";
    root.querySelector(".rzw-error").textContent="";
    requestAnimationFrame(position);
  }
  async function finish(action){
    var next=root&&root.querySelector(".rzw-next");if(next)next.disabled=true;
    try{
      if(api())await api()("/api/creator/walkthrough",{method:"POST",body:JSON.stringify({action:action})});
      else throw new Error("The secure setup service is not available.");
      saveLocal();close();
    }catch(error){
      if(next)next.disabled=false;
      root.querySelector(".rzw-error").textContent="Could not sync your walkthrough completion. Try again when you're online.";
      /* Keep a local guard so a transient connection failure does not trap the creator. */
      saveLocal();
    }
  }
  function close(){if(!root)return;var old=root;root=null;active=false;window.removeEventListener("resize",position);old.remove();}
  function show(){
    if(active||!userId)return;
    active=true;root=document.createElement("div");root.className="rzw";
    root.innerHTML='<div class="rzw-backdrop"></div><div class="rzw-spotlight"></div><section class="rzw-card" role="dialog" aria-modal="true" aria-label="RIZORA first-sign-in walkthrough"><div class="rzw-progress"></div><div class="rzw-kicker"></div><h2></h2><p></p><div class="rzw-controls"><button type="button" class="rzw-skip">Skip</button><button type="button" class="rzw-back">Back</button><button type="button" class="rzw-next">Next</button></div><div class="rzw-error" role="status" aria-live="polite"></div></section>';
    document.body.appendChild(root);
    root.addEventListener("click",function(event){
      var button=event.target.closest("button");if(!button)return;
      if(button.classList.contains("rzw-skip"))return finish("skip");
      if(button.classList.contains("rzw-back")){if(index>0){index--;render();}return;}
      if(button.classList.contains("rzw-next")){if(index===steps.length-1)return finish("complete");index++;render();}
    });
    root.addEventListener("keydown",function(event){if(event.key==="Escape"){event.preventDefault();finish("skip");}});
    window.addEventListener("resize",position);render();
  }
  async function start(event){
    if(active)return;
    var detail=event&&event.detail||{},id=String(detail.userId||((window.RIZORA_CURRENT_USER||{}).id)||"");
    if(!id)return;
    userId=id;
    try{if(localStorage.getItem(localKey()))return;}catch(_){}
    if(!api())return;
    try{
      var status=await api()("/api/creator/walkthrough");
      if(status.completed){saveLocal();return;}
    }catch(_){/* First sign-in should still be guided when the network is temporarily unavailable. */}
    show();
  }
  window.addEventListener("rizora:setup-complete",start);
  window.addEventListener("rizora:auth-ready",function(){if(window.RIZORA_CURRENT_USER)start({detail:{userId:window.RIZORA_CURRENT_USER.id}});});
})();