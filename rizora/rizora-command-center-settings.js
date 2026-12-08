/* Server-saved Command Center layout. Supports drag on laptops and move controls on phones. */
(function(){
  "use strict";
  var defaultOrder=["growth","community","start","owner","weekly-plan"];
  var preferences={order:defaultOrder.slice(),hidden:[]},loadedUser="",wiredGrid=null,editing=false;
  function api(){return window.RIZORA_API_CALL;}
  function userId(){var u=window.RIZORA_CURRENT_USER||(window.state&&window.state.user);return u&&u.id?String(u.id):"";}
  function grid(){return document.querySelector(".rz-command-grid");}
  function cardLabel(id){return ({growth:"Growth",community:"Community",start:"Start here",owner:"Owner workspace","weekly-plan":"Weekly content plan"})[id]||id;}
  function orderedCards(node){
    return Array.prototype.slice.call(node.querySelectorAll("[data-command-card]")).sort(function(a,b){
      return preferences.order.indexOf(a.getAttribute("data-command-card"))-preferences.order.indexOf(b.getAttribute("data-command-card"));
    });
  }
  function apply(){
    var node=grid();if(!node)return;
    orderedCards(node).forEach(function(card){node.appendChild(card);var id=card.getAttribute("data-command-card");card.hidden=preferences.hidden.indexOf(id)>-1;});
  }
  async function persist(){
    if(!api())return;
    var status=document.querySelector(".rzc-panel-status");
    if(status)status.textContent="Saving your layout…";
    try{
      var result=await api()("/api/creator/command-center",{method:"PUT",body:JSON.stringify({preferences:preferences})});
      preferences=result.preferences||preferences;apply();if(status)status.textContent="Saved to your account.";
    }catch(error){if(status)status.textContent=error.message||"Your layout could not be saved. Try again.";}
  }
  function move(id,direction){
    var position=preferences.order.indexOf(id),next=position+direction;
    if(position<0||next<0||next>=preferences.order.length)return;
    var value=preferences.order.splice(position,1)[0];preferences.order.splice(next,0,value);apply();renderPanel();persist();
  }
  function renderPanel(host){
    var existing=host.querySelector(".rzc-panel");if(existing)existing.remove();
    if(!editing)return;
    var panel=document.createElement("section");panel.className="rzc-panel";panel.innerHTML='<h3>Customize your Command Center</h3><p>Choose which cards appear and arrange their order. Changes follow your account across devices.</p>';
    preferences.order.forEach(function(id,index){
      var exists=host.querySelector('[data-command-card="'+id+'"]');if(!exists)return;
      var row=document.createElement("div");row.className="rzc-row";
      row.innerHTML='<label><input type="checkbox" data-rzc-visible="'+id+'" '+(preferences.hidden.indexOf(id)<0?"checked":"")+'> <span>'+cardLabel(id)+'</span></label><div class="rzc-order"><button type="button" data-rzc-move="'+id+'" data-direction="-1" aria-label="Move '+cardLabel(id)+' up" '+(index===0?"disabled":"")+'>↑</button><button type="button" data-rzc-move="'+id+'" data-direction="1" aria-label="Move '+cardLabel(id)+' down" '+(index===preferences.order.length-1?"disabled":"")+'>↓</button></div>';
      panel.appendChild(row);
    });
    var status=document.createElement("div");status.className="rzc-panel-status";status.textContent="Saved preferences are shared across your signed-in devices.";panel.appendChild(status);
    host.appendChild(panel);
    panel.addEventListener("change",function(event){
      var input=event.target.closest("[data-rzc-visible]");if(!input)return;
      var id=input.getAttribute("data-rzc-visible"),at=preferences.hidden.indexOf(id);
      if(input.checked&&at>-1)preferences.hidden.splice(at,1);
      else if(!input.checked&&at<0)preferences.hidden.push(id);
      apply();persist();
    });
    panel.addEventListener("click",function(event){
      var button=event.target.closest("[data-rzc-move]");if(!button)return;
      move(button.getAttribute("data-rzc-move"),Number(button.getAttribute("data-direction")));
    });
  }
  function wire(){
    var node=grid(),uid=userId();if(!node||!uid||!api())return;
    var host=node.parentElement;if(!host)return;
    var toolbar=host.querySelector(".rzc-settings");
    if(!toolbar){toolbar=document.createElement("div");toolbar.className="rzc-settings";toolbar.innerHTML='<button type="button" id="rzcCustomize">Customize Command Center</button>';host.insertBefore(toolbar,node);}
    var button=toolbar.querySelector("#rzcCustomize");
    if(button&&!button.dataset.wired){button.dataset.wired="1";button.addEventListener("click",function(){editing=!editing;button.textContent=editing?"Done customizing":"Customize Command Center";renderPanel(host);if(editing)enableDrag(node);else disableDrag(node);});}
    if(wiredGrid!==node||loadedUser!==uid){
      wiredGrid=node;loadedUser=uid;editing=false;
      api()("/api/creator/command-center").then(function(data){preferences=data.preferences||{order:defaultOrder.slice(),hidden:[]};apply();renderPanel(host);}).catch(function(){preferences={order:defaultOrder.slice(),hidden:[]};apply();});
    }else apply();
  }
  function enableDrag(node){
    node.querySelectorAll("[data-command-card]").forEach(function(card){card.draggable=true;card.addEventListener("dragstart",dragStart);card.addEventListener("dragover",dragOver);card.addEventListener("dragleave",dragLeave);card.addEventListener("drop",drop);});
  }
  function disableDrag(node){node.querySelectorAll("[data-command-card]").forEach(function(card){card.draggable=false;card.classList.remove("rzc-dragging","rzc-drop-target");});}
  var dragging="";
  function dragStart(event){dragging=this.getAttribute("data-command-card");this.classList.add("rzc-dragging");try{event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",dragging);}catch(_){}}
  function dragOver(event){if(!dragging)return;event.preventDefault();this.classList.add("rzc-drop-target");}
  function dragLeave(){this.classList.remove("rzc-drop-target");}
  function drop(event){
    event.preventDefault();this.classList.remove("rzc-drop-target");
    var target=this.getAttribute("data-command-card"),source=dragging||event.dataTransfer.getData("text/plain");dragging="";
    document.querySelectorAll(".rzc-dragging").forEach(function(node){node.classList.remove("rzc-dragging");});
    if(!source||!target||source===target)return;
    var a=preferences.order.indexOf(source),b=preferences.order.indexOf(target);if(a<0||b<0)return;
    preferences.order.splice(a,1);preferences.order.splice(b,0,source);apply();
    var host=grid().parentElement;renderPanel(host);persist();
  }
  var observer=new MutationObserver(wire);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){observer.observe(document.body,{childList:true,subtree:true});wire();},{once:true});
  else{observer.observe(document.body,{childList:true,subtree:true});wire();}
  window.addEventListener("rizora:auth-ready",wire);
})();