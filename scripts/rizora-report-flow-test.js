"use strict";
const assert=require("node:assert/strict");
const {handleRizoraComments}=require("../rizora-v2-comments");
function fixture(){
  return {
    users:[
      {id:"reporter",username:"reporter",displayName:"Reporter",status:"active"},
      {id:"creator",username:"creator",displayName:"Creator",status:"active"},
      {id:"admin",username:"admin",displayName:"Admin",role:"admin",status:"active"}
    ],
    rzV2:{
      posts:[{id:"post-1",userId:"creator",text:"A public post",visibility:"public",deleted:false}],
      comments:[{id:"comment-1",postId:"post-1",userId:"creator",text:"A comment",createdAt:"2026-12-09T12:00:00.000Z"}],
      reports:[]
    },
    notifications:[]
  };
}
async function invoke(db,userId,method,url,payload){
  let response=null,saves=0,audits=0;
  const req={method,url,headers:{},async *[Symbol.asyncIterator](){if(payload!==undefined)yield Buffer.from(JSON.stringify(payload));}};
  const handled=await handleRizoraComments({
    req,res:{},db,
    getCurrentUser(){return db.users.find(user=>user.id===userId)||null;},
    cleanString(value,max){return String(value||"").trim().slice(0,max);},
    uid(prefix){return prefix+"test-"+(db.rzV2.reports.length+1);},
    saveDB(){saves++;},audit(){audits++;},isSuperAdmin(user){return user&&user.role==="super_admin";},
    sendJSON(_res,status,data){response={status,data};},
    sendError(_res,status,error){response={status,error};}
  });
  assert.equal(handled,true,"report API route must be handled");
  assert.ok(response,"report API route must send a response");
  return Object.assign({},response,{saves,audits});
}
async function main(){
  const db=fixture();
  const post=await invoke(db,"reporter","POST","/api/v2/reports",{targetType:"post",targetId:"post-1",reason:"spam",details:"Repeated deceptive links"});
  assert.equal(post.status,201);
  assert.equal(db.rzV2.reports.length,1);
  assert.equal(db.rzV2.reports[0].status,"pending");
  assert.equal(post.saves,1);
  assert.equal(post.audits,1);
  const duplicate=await invoke(db,"reporter","POST","/api/v2/reports",{targetType:"post",targetId:"post-1",reason:"spam"});
  assert.equal(duplicate.status,200);
  assert.equal(duplicate.data.duplicate,true);
  assert.equal(db.rzV2.reports.length,1);
  const comment=await invoke(db,"reporter","POST","/api/v2/reports",{targetType:"comment",targetId:"comment-1",reason:"harassment"});
  assert.equal(comment.status,201);
  const invalid=await invoke(db,"reporter","POST","/api/v2/reports",{targetType:"post",targetId:"post-1",reason:"unknown"});
  assert.equal(invalid.status,400);
  const selfReport=await invoke(db,"creator","POST","/api/v2/reports",{targetType:"post",targetId:"post-1",reason:"other"});
  assert.equal(selfReport.status,409);
  const anonymous=await invoke(db,"missing","POST","/api/v2/reports",{targetType:"post",targetId:"post-1",reason:"spam"});
  assert.equal(anonymous.status,401);
  const forbidden=await invoke(db,"reporter","GET","/api/v2/reports/moderation");
  assert.equal(forbidden.status,403);
  const queue=await invoke(db,"admin","GET","/api/v2/reports/moderation");
  assert.equal(queue.status,200);
  assert.equal(queue.data.reports.length,2);
  const review=await invoke(db,"admin","POST","/api/v2/reports/"+db.rzV2.reports[0].id+"/review",{status:"resolved",notes:"Reviewed"});
  assert.equal(review.status,200);
  assert.equal(db.rzV2.reports[0].status,"resolved");
  console.log("RIZORA content reporting tests: PASS");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
