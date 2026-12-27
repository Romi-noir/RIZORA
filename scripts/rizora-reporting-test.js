"use strict";
const assert=require("node:assert/strict");
const {handleRizoraModern}=require("../rizora-v2-modern");
let seq=0;
const reporter={id:"u_reporter",username:"reporter",status:"active"};
const author={id:"u_author",username:"author",status:"active"};
const moderator={id:"u_mod",username:"moderator",role:"admin",restrictedAdmin:true,status:"active"};
const db={users:[reporter,author,moderator],notifications:[],rzV2:{posts:[{id:"post_1",userId:author.id,text:"unsafe"}],comments:[{id:"comment_1",postId:"post_1",userId:author.id,text:"unsafe comment"}],messages:[],conversations:[],reports:[],blocks:[],mutes:[],preferences:{}}};
function setup(user,method,url,payload){
 let status=0,response;
 const req={url,method,headers:{},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(payload||{}));}};
 const ctx={db,req,res:{},getCurrentUser:()=>user,isProductOperator:u=>!!u&&["admin","super_admin"].includes(u.role),isSuperAdmin:u=>!!u&&u.role==="super_admin",sendError(_res,code,message){status=code;response={error:message};},sendJSON(_res,code,data){status=code;response=data;},saveDB(){},uid(prefix){seq++;return prefix+seq;},cleanString(value,max){return String(value==null?"":value).trim().slice(0,max);},audit(){}};
 return {run:()=>handleRizoraModern(ctx),get status(){return status;},get response(){return response;}};
}
async function call(user,method,url,payload){const action=setup(user,method,url,payload);assert.equal(await action.run(),true);return {status:action.status,body:action.response};}
(async()=>{
 let r=await call(null,"POST","/api/v2/reports",{targetType:"post",targetId:"post_1",reason:"spam_or_scam"});assert.equal(r.status,401);
 r=await call(reporter,"POST","/api/v2/reports",{targetType:"post",targetId:"post_1",reason:"spam_or_scam",details:"Please review"});assert.equal(r.status,201);assert.equal(db.rzV2.reports.length,1);
 r=await call(reporter,"POST","/api/v2/reports",{targetType:"post",targetId:"post_1",reason:"spam_or_scam"});assert.equal(r.status,409);
 r=await call(moderator,"GET","/api/v2/admin/reports");assert.equal(r.status,200);assert.equal(r.body.reports.length,1);
 r=await call(reporter,"GET","/api/v2/admin/reports");assert.equal(r.status,403);
 r=await call(moderator,"PATCH","/api/v2/admin/reports/report_1",{decision:"remove_content"});assert.equal(r.status,200);assert.equal(db.rzV2.posts[0].removed,true);
 r=await call(reporter,"POST","/api/v2/reports",{targetType:"user",targetId:"author",reason:"impersonation"});assert.equal(r.status,201);
 r=await call(moderator,"PATCH","/api/v2/admin/reports/report_2",{decision:"warn_user"});assert.equal(r.status,200);assert.equal(author.warningCount,1);
 r=await call(reporter,"POST","/api/v2/reports",{targetType:"ai_output",targetId:"noir-test-1",reason:"hate_or_abuse",content:"An offensive AI response",details:"Please review this generated response."});assert.equal(r.status,201);
 r=await call(moderator,"GET","/api/v2/admin/reports");assert.equal(r.status,200);const aiReport=r.body.reports.find(x=>x.targetType==="ai_output");assert.ok(aiReport);assert.equal(aiReport.targetSummary,"An offensive AI response");
 r=await call(moderator,"PATCH","/api/v2/admin/reports/"+aiReport.id,{decision:"escalate_ai"});assert.equal(r.status,200);assert.equal(r.body.report.status,"actioned");assert.equal(db.rzV2.reports.find(x=>x.id===aiReport.id).status,"actioned");
 console.log("RIZORA reporting and moderation API: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
