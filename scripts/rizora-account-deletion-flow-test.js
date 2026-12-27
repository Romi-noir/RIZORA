"use strict";
const assert=require("node:assert/strict");
const {handleRizoraAccountDeletion}=require("../rizora-account-deletion");
const user={id:"user_email",username:"emailuser",email:"user@example.com",status:"active"};
const db={users:[user],sessions:[],notifications:[],rzV2:{media:[],posts:[],comments:[],reports:[]}};
let emailText="",status=0,response,saves=0;
let req={method:"POST",url:"/api/account-deletion/request",socket:{remoteAddress:"127.0.0.1"},headers:{}};
const res={setHeader(){}};
const ctx={req,res,db,getCurrentUser:()=>null,sendJSON(_r,s,d){status=s;response=d;},sendError(_r,s,m){status=s;response={error:m};},readBody:async()=>({username:"emailuser",email:"user@example.com"}),saveDB(){saves++;},sendRizoraEmail:async o=>{emailText=o.text;return {sent:true};},deleteCloudinaryObject:async()=>{},deletePrivateObject:async()=>{},deleteSupabaseUserById:async()=>{},clearSessionCookie(){},clearCSRFCookie(){},flushDBPersistence:async()=>{}};
(async()=>{
 assert.equal(await handleRizoraAccountDeletion(ctx),true);assert.equal(status,200);const requestId=response.requestId;assert.ok(requestId);
 const code=(emailText.match(/code is (\d{6})/)||[])[1];assert.ok(code);
 req={...req,url:"/api/account-deletion/confirm"};ctx.req=req;ctx.readBody=async()=>({requestId,code});
 assert.equal(await handleRizoraAccountDeletion(ctx),true);assert.equal(status,200);assert.equal(response.deleted,true);assert.equal(db.users.length,0);assert.ok(saves>=2);
 console.log("RIZORA account deletion email verification flow: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
