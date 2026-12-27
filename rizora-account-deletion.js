"use strict";
const crypto=require("crypto");
const fs=require("fs");
const path=require("path");
const {authContactForUser}=require("./rizora-auth-identity");

const requestRate=new Map();
const RELATION_KEYS=new Set(["userId","ownerId","owner","creatorId","authorId","senderId","recipientId","fromUserId","toUserId","from","to","followerId","followingId","targetUserId","actorId","memberId","requestedBy","createdBy","reviewerId","viewerId","recipientUserId"]);
const FINANCIAL=new Set(["payments","subscriptions","paymentEvents","walletTransactions","creatorCoins","pointsLedger"]);
function uid(){return "del_"+crypto.randomBytes(18).toString("hex");}
function codeHash(salt,code){return crypto.createHash("sha256").update(salt+":"+code).digest("hex");}
function equalHash(a,b){if(!/^[a-f0-9]{64}$/i.test(String(a||""))||!/^[a-f0-9]{64}$/i.test(String(b||"")))return false;return crypto.timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));}
function rateLimited(ip){
 const now=Date.now(),key=String(ip||"unknown");
 if(requestRate.size>10000)for(const [k,v] of requestRate)if(v.until<now)requestRate.delete(k);
 const item=requestRate.get(key)||{count:0,until:now+3600000};if(item.until<now){item.count=0;item.until=now+3600000;}item.count++;requestRate.set(key,item);return item.count>8;
}
function scrubFinancial(record,id){
 for(const key of RELATION_KEYS)if(record[key]===id)record[key]=null;
 for(const key of ["email","emailAddress","customerEmail","billingEmail","payerEmail","phone","phoneNumber","username","displayName","customerName"])delete record[key];
 record.accountDeleted=true;
}
function purgeReferences(value,id,collection,seen){
 if(!value||typeof value!=="object"||seen.has(value))return;seen.add(value);
 if(Array.isArray(value)){
  for(let i=value.length-1;i>=0;i--){
   const item=value[i];if(!item||typeof item!=="object")continue;
   if(collection==="reports"){if(item.reporterId===id){item.reporterId=null;item.reporterDeleted=true;}if(item.targetUserId===id){item.targetUserId=null;item.targetDeleted=true;}purgeReferences(item,id,"reports",seen);continue;}
   if(FINANCIAL.has(collection)){scrubFinancial(item,id);continue;}
   if(Array.isArray(item.members)&&item.members.includes(id)){item.members=item.members.filter(x=>x!==id);if(item.owner===id)item.owner=item.members[0]||null;if(!item.members.length||(collection==="conversations"&&item.members.length<2&&!item.groupId)){value.splice(i,1);continue;}}
   if(Array.isArray(item.participants)&&item.participants.includes(id))item.participants=item.participants.filter(x=>x!==id);
   if([...RELATION_KEYS].some(k=>item[k]===id)){value.splice(i,1);continue;}
   purgeReferences(item,id,"",seen);
  }
  return;
 }
 if(Object.prototype.hasOwnProperty.call(value,id))delete value[id];
 for(const [key,child] of Object.entries(value)){if(child===id&&RELATION_KEYS.has(key)){value[key]=null;continue;}if(child&&typeof child==="object")purgeReferences(child,id,key,seen);}
}
function purgeAccountData(db,id){
 const user=(db.users||[]).find(x=>x.id===id);if(!user)throw Object.assign(new Error("The account could not be found."),{status:404});
 const postIds=new Set((db.rzV2&&db.rzV2.posts||[]).filter(x=>x.userId===id).map(x=>x.id));
 const media=(db.rzV2&&db.rzV2.media||[]).filter(x=>x.ownerId===id);
 const pendingUploads=(db.rzV2&&db.rzV2.mediaUploads||[]).filter(x=>x.userId===id||x.ownerId===id);
 const reports=db.rzV2&&Array.isArray(db.rzV2.reports)?db.rzV2.reports:[];
 purgeReferences(db,id,"",new WeakSet());
 db.users=(db.users||[]).filter(x=>x.id!==id);db.sessions=(db.sessions||[]).filter(x=>x.userId!==id);db.notifications=(db.notifications||[]).filter(x=>x.userId!==id);
 for(const key of ["creatorProfiles","userSettings","analytics"]){if(db[key])delete db[key][id];}
 if(db.rzV2){
  for(const key of Object.keys(db.rzV2)){
   if(!Array.isArray(db.rzV2[key]))continue;
   db.rzV2[key]=db.rzV2[key].filter(item=>{
    if(!item||typeof item!=="object")return true;
    if(key==="reports")return true;
    if(key==="posts")return item.userId!==id&&!postIds.has(item.id);
    if(key==="comments")return item.userId!==id&&!postIds.has(item.postId);
    return ![...RELATION_KEYS].some(k=>item[k]===id);
   });
  }
  for(const key of ["preferences","chatTyping","chatStreaks"])if(db.rzV2[key])delete db.rzV2[key][id];
  db.rzV2.reports=reports.map(r=>{const copy=Object.assign({},r);if(copy.reporterId===id){copy.reporterId=null;copy.reporterDeleted=true;}if(copy.targetUserId===id){copy.targetUserId=null;copy.targetDeleted=true;}return copy;});
 }
 return {media,pendingUploads};
}
async function cleanupMedia(records,ctx){
 const root=path.resolve(process.env.RIZORA_MEDIA_ROOT||path.join(__dirname,"uploads","rizora"));
 for(const record of records){
  if(record.provider==="cloudinary"){
    if(!record.publicId)throw Object.assign(new Error("An account-owned cloud media record is missing its provider file ID."),{status:503});
    await ctx.deleteCloudinaryObject({publicId:record.publicId,resourceType:record.resourceType||"image"});
  }else if(record.provider==="supabase"){
    if(!record.objectPath)throw Object.assign(new Error("An account-owned private media record is missing its storage path."),{status:503});
    await ctx.deletePrivateObject(record.objectPath,record.bucket);
  }else if(record.path){
    const p=path.resolve(record.path);
    if(p!==root&&!p.startsWith(root+path.sep))throw Object.assign(new Error("Stored media path could not be safely verified."),{status:503});
    try{await fs.promises.unlink(p);}catch(e){if(e.code!=="ENOENT")throw Object.assign(new Error("Some account media could not be removed. Retry the deletion request."),{status:503});}
  }else{
    throw Object.assign(new Error("An account-owned media record has no verifiable storage location."),{status:503});
  }
 }
}
async function cleanupPendingUploads(records,ctx){
 const root=path.resolve(process.env.RIZORA_MEDIA_ROOT||path.join(__dirname,"uploads","rizora"));
 const tempRoot=path.resolve(root,"_tmp");
 for(const record of records){
  const providerData=record.providerData||{};
  if(record.provider==="cloudinary"){
    if(!providerData.publicId)throw Object.assign(new Error("A pending cloud upload is missing its provider file ID."),{status:503});
    await ctx.deleteCloudinaryObject({publicId:providerData.publicId,resourceType:providerData.resourceType||"image"});
  }else if(record.provider==="supabase"){
    if(!providerData.objectPath)throw Object.assign(new Error("A pending private upload is missing its storage path."),{status:503});
    await ctx.deletePrivateObject(providerData.objectPath,providerData.bucket);
  }else if(record.provider){
    throw Object.assign(new Error("A pending upload uses an unsupported storage provider."),{status:503});
  }
  if(record.tempDir){
    const tempDir=path.resolve(record.tempDir);
    if(tempDir!==tempRoot&&!tempDir.startsWith(tempRoot+path.sep))throw Object.assign(new Error("A pending upload directory could not be safely verified."),{status:503});
    try{await fs.promises.rm(tempDir,{recursive:true,force:true});}catch(e){throw Object.assign(new Error("Temporary account upload files could not be removed. Retry deletion."),{status:503});}
  }
 }
}
async function handleRizoraAccountDeletion(ctx){
 const {req,res,db,getCurrentUser,sendJSON,sendError,saveDB}=ctx;
 const pathName=new URL(req.url,"https://rizora.com.ng").pathname,method=String(req.method||"GET").toUpperCase();
 if(!["/api/account-deletion/request","/api/account-deletion/confirm"].includes(pathName))return false;
 if(method!=="POST"){sendError(res,405,"This account deletion method is not supported.");return true;}
 if(rateLimited(req.socket&&req.socket.remoteAddress)){sendError(res,429,"Too many account deletion attempts. Please try again later.");return true;}
 let body={};try{body=await ctx.readBody(req);}catch(e){sendError(res,400,e.message);return true;}
 const current=getCurrentUser(db,req);
 if(pathName.endsWith("/request")){
  const username=String(body.username||"").trim().replace(/^@/,"").toLowerCase(),email=String(body.email||"").trim().toLowerCase();
  const target=current||(db.users||[]).find(u=>String(u.username||"").toLowerCase()===username||String(u.publicUsername||"").toLowerCase()===username);
  const match=!!target&&(current?(!username||username===String(target.username||"").toLowerCase()||username===String(target.publicUsername||"").toLowerCase()):Boolean(username&&email&&email===String(target.email||"").trim().toLowerCase()));
  const id=uid(),salt=crypto.randomBytes(16).toString("hex"),code=String(crypto.randomInt(100000,1000000));
  const challenge={id,userId:match?target.id:null,salt,hash:codeHash(salt,code),attempts:0,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+900000).toISOString(),delivered:false};
  db.accountDeletionRequests=Array.isArray(db.accountDeletionRequests)?db.accountDeletionRequests.filter(x=>Date.parse(x.createdAt||"")>Date.now()-86400000):[];
  db.accountDeletionRequests.push(challenge);if(db.accountDeletionRequests.length>1000)db.accountDeletionRequests=db.accountDeletionRequests.slice(-1000);
  if(match){
   if(!target.email){db.accountDeletionRequests=db.accountDeletionRequests.filter(x=>x.id!==id);sendError(res,422,"Add an email address to your account before requesting deletion.");return true;}
   try{const sent=await ctx.sendRizoraEmail({to:target.email,subject:"Confirm your RIZORA account deletion",text:"Your RIZORA account deletion code is "+code+". It expires in 15 minutes. Do not share it. Ignore this email if you did not request deletion.",html:'<div style="font-family:Arial,sans-serif;background:#100b1d;color:#fff;padding:28px;border-radius:16px"><b>RIZORA</b><h2>Confirm account deletion</h2><p>Enter this code on the account deletion page. It expires in 15 minutes.</p><p style="font-size:30px;letter-spacing:8px;font-weight:800">'+code+'</p><p>Ignore this message if you did not request deletion.</p></div>'});if(!sent||sent.sent!==true)throw new Error("Email not sent.");challenge.delivered=true;}
   catch(_){db.accountDeletionRequests=db.accountDeletionRequests.filter(x=>x.id!==id);sendError(res,503,"We could not send the verification email. Please try again later.");return true;}
  }
  saveDB(db);res.setHeader("Cache-Control","no-store");sendJSON(res,200,{success:true,requestId:id,message:"When the account details match, a confirmation code will be sent to the account email address. Check your inbox and spam folder."});return true;
 }
 const id=String(body.requestId||"").trim(),code=String(body.code||"").trim(),challenge=(db.accountDeletionRequests||[]).find(x=>x.id===id);
 if(!challenge||!challenge.delivered||!challenge.userId||Date.parse(challenge.expiresAt||"")<=Date.now()||challenge.attempts>=5){sendError(res,400,"That confirmation code is invalid or expired. Request a new code.");return true;}
 if(!equalHash(codeHash(challenge.salt,code),challenge.hash)){challenge.attempts++;saveDB(db);sendError(res,401,"That confirmation code is incorrect.");return true;}
 const target=(db.users||[]).find(x=>x.id===challenge.userId);if(!target){sendError(res,404,"The account could not be found.");return true;}
 if(current&&current.id!==target.id){sendError(res,403,"Sign in to the account that requested deletion, or use the verified email request.");return true;}
 try{
  const owned=(db.rzV2&&db.rzV2.media||[]).filter(x=>x.ownerId===target.id);
  const pending=(db.rzV2&&db.rzV2.mediaUploads||[]).filter(x=>x.userId===target.id||x.ownerId===target.id);
  await cleanupMedia(owned,ctx);
  await cleanupPendingUploads(pending,ctx);
  if(target.supabaseId){const identity=authContactForUser(target);if(!identity)throw Object.assign(new Error("A verified contact is required to delete the linked sign-in account."),{status:503});await ctx.deleteSupabaseUserById(target.supabaseId,identity);}
  const summary=purgeAccountData(db,target.id);db.accountDeletionRequests=(db.accountDeletionRequests||[]).filter(x=>x.userId!==target.id&&x.id!==id);
  db.accountDeletionAudit=Array.isArray(db.accountDeletionAudit)?db.accountDeletionAudit:[];db.accountDeletionAudit.unshift({id:uid(),deletedAt:new Date().toISOString(),mediaCount:summary.media.length,pendingUploadCount:summary.pendingUploads.length});if(db.accountDeletionAudit.length>500)db.accountDeletionAudit.length=500;
  saveDB(db);if(ctx.flushDBPersistence)await ctx.flushDBPersistence();if(ctx.clearSessionCookie)ctx.clearSessionCookie(res);if(ctx.clearCSRFCookie)ctx.clearCSRFCookie(res);
  res.setHeader("Cache-Control","no-store");sendJSON(res,200,{success:true,deleted:true,message:"Your RIZORA account and associated profile data have been deleted."});return true;
 }catch(e){const status=Number(e&&e.status);sendError(res,status>=400&&status<600?status:503,"We could not complete account deletion. Your account is still active. Please retry or contact RIZORA support.");return true;}
}
module.exports={handleRizoraAccountDeletion,purgeAccountData,cleanupMedia,cleanupPendingUploads};
