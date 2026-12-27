"use strict";
const assert=require("node:assert/strict");
const {purgeAccountData,cleanupPendingUploads}=require("../rizora-account-deletion");
const fs=require("fs");
const path=require("path");
const os=require("os");
const id="user_delete";
const db={users:[{id,username:"deleteme"},{id:"user_keep",username:"keep"}],sessions:[{userId:id,token:"a"},{userId:"user_keep",token:"b"}],notifications:[{userId:id},{userId:"user_keep"}],payments:[{userId:id,email:"private@example.com",amount:1000}],subscriptions:[{userId:id,email:"private@example.com",status:"active",autoRenew:false,reference:"paystack_ref_1",plan:"premium"}],creatorProfiles:{[id]:{bio:"private"}},userSettings:{[id]:{}},analytics:{[id]:{}},rzV2:{mediaUploads:[{id:"up_a",userId:id,provider:"cloudinary",providerData:{publicId:"rizora/user_delete/pending",resourceType:"image"}},{id:"up_b",userId:id,tempDir:path.join(process.env.RIZORA_MEDIA_ROOT||path.join(__dirname,"..","uploads","rizora"),"_tmp","upload_pending")}],posts:[{id:"post_a",userId:id,text:"private post"},{id:"post_b",userId:"user_keep"}],comments:[{id:"comment_a",postId:"post_a",userId:"user_keep"},{id:"comment_b",postId:"post_b",userId:"user_keep"}],media:[{id:"media_a",ownerId:id}],reports:[{id:"report_a",reporterId:id,targetUserId:"user_keep"},{id:"report_b",reporterId:"user_keep",targetUserId:id}],preferences:{[id]:{}},messages:[{id:"msg_a",from:id,to:"user_keep"},{id:"msg_b",from:"user_keep",to:"user_keep"}],conversations:[{id:"conv_a",members:[id,"user_keep"]}]}};
const result=purgeAccountData(db,id);
assert.equal(result.media.length,1);assert.equal(result.pendingUploads.length,2);assert.deepEqual(db.users.map(x=>x.id),["user_keep"]);assert.equal(db.sessions.length,1);assert.equal(db.notifications.length,1);
assert.deepEqual(db.rzV2.posts.map(x=>x.id),["post_b"]);assert.deepEqual(db.rzV2.comments.map(x=>x.id),["comment_b"]);assert.equal(db.rzV2.media.length,0);assert.equal(db.rzV2.mediaUploads.length,0);
assert.equal(db.rzV2.reports[0].reporterId,null);assert.equal(db.rzV2.reports[1].targetUserId,null);assert.equal(db.payments[0].userId,null);assert.equal(db.payments[0].email,undefined);assert.equal(db.subscriptions[0].userId,null);assert.equal(db.subscriptions[0].email,undefined);assert.equal(db.subscriptions[0].accountDeleted,true);
assert.equal(db.creatorProfiles[id],undefined);assert.equal(db.userSettings[id],undefined);assert.equal(db.analytics[id],undefined);assert.equal(db.rzV2.preferences[id],undefined);
assert.equal(db.rzV2.messages.length,1);assert.equal(db.rzV2.conversations.length,0,"a direct conversation must be removed when its other participant deletes their account");
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"rizora-delete-pending-"));
 const prior=process.env.RIZORA_MEDIA_ROOT;process.env.RIZORA_MEDIA_ROOT=root;
 const tempDir=path.join(root,"_tmp","upload_pending");fs.mkdirSync(tempDir,{recursive:true});fs.writeFileSync(path.join(tempDir,"000000.part"),"pending");
 const calls=[];
 await cleanupPendingUploads([
  {id:"cloud",provider:"cloudinary",providerData:{publicId:"rizora/user/pending",resourceType:"image"}},
  {id:"private",provider:"supabase",providerData:{bucket:"rizora-private-media",objectPath:"user/pending.wav"}},
  {id:"chunk",tempDir}
 ],{
  deleteCloudinaryObject:async args=>{calls.push({provider:"cloudinary",...args});},
  deletePrivateObject:async (objectPath,bucket)=>{calls.push({provider:"supabase",objectPath,bucket});}
 });
 assert.equal(calls.length,2);assert.equal(calls[0].publicId,"rizora/user/pending");assert.equal(calls[1].bucket,"rizora-private-media");assert.equal(fs.existsSync(tempDir),false);
 let unsafe=false;try{await cleanupPendingUploads([{id:"unsafe",tempDir:path.join(os.tmpdir(),"outside-upload")}],{deleteCloudinaryObject:async()=>{},deletePrivateObject:async()=>{}});}catch(error){unsafe=error.status===503;}
 assert.equal(unsafe,true,"pending temp directories outside the media root must be rejected");
 if(prior===undefined)delete process.env.RIZORA_MEDIA_ROOT;else process.env.RIZORA_MEDIA_ROOT=prior;
 fs.rmSync(root,{recursive:true,force:true});
 console.log("RIZORA pending media deletion and path-safety checks: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
console.log("RIZORA account deletion data purge: PASS");
