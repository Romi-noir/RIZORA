"use strict";
function ensureCommentControls(db){db.rzV2=db.rzV2||{};db.rzV2.commentControls=db.rzV2.commentControls||{};db.rzV2.commentLikes=Array.isArray(db.rzV2.commentLikes)?db.rzV2.commentLikes:[];}
function readBody(req){let raw="";return (async function(){for await(const chunk of req){raw+=chunk.toString();if(raw.length>500000)throw new Error("Request body too large.");}return raw?JSON.parse(raw):{};})();}
function controlsFor(db,userId){ensureCommentControls(db);if(!db.rzV2.commentControls[userId])db.rzV2.commentControls[userId]={blockedWords:[],guidelines:"",autoHideLinks:false};const c=db.rzV2.commentControls[userId];if(!Array.isArray(c.blockedWords))c.blockedWords=[];if(typeof c.guidelines!=="string")c.guidelines="";if(typeof c.autoHideLinks!=="boolean")c.autoHideLinks=false;return c;}
function normalizeWords(value,ctx){const raw=Array.isArray(value)?value:String(value||"").split(",");const seen=new Set();return raw.map(function(word){return ctx.cleanString(String(word||"").toLowerCase(),40).trim();}).filter(function(word){if(!word||seen.has(word))return false;seen.add(word);return true;}).slice(0,40);}
function containsWord(text,word){const value=String(text||"").toLowerCase(),q=String(word||"").trim().toLowerCase();if(!q)return false;if(q.indexOf(" ")>=0)return value.indexOf(q)>=0;const escaped=q.replace(/[.*+?^=!:()|[\]\\]/g,"\\$&");return new RegExp("(^|[^a-z0-9_])"+escaped+"([^a-z0-9_]|$)","i").test(value);}
function commentBlockedByControl(control,text){for(const word of control.blockedWords||[])if(containsWord(text,word))return{blocked:true,reason:"keyword_filter"};if(control.autoHideLinks&&/https?:\/\/|www\./i.test(String(text||"")))return{blocked:true,reason:"link_filter"};return{blocked:false,reason:""};}
function publicUser(db,user){if(!user)return null;const p=(db.creatorProfiles&&db.creatorProfiles[user.id])||{};return{id:user.id,username:user.username,publicUsername:user.publicUsername||user.username,displayName:user.displayName||user.username,avatarUrl:p.avatarUrl||user.avatarUrl||"/rizora-cover.png",verified:user.verified===true||user.verificationStatus==="verified",official:user.official===true};}
function commentRow(db,comment,post){const author=(db.users||[]).find(function(u){return u.id===comment.userId;}),owner=(db.users||[]).find(function(u){return u.id===post.userId;});if(!author||!owner)return null;return{id:comment.id,postId:post.id,postText:String(post.text||"").slice(0,160),postOwner:publicUser(db,owner),author:publicUser(db,author),text:comment.text||"",mediaUrl:comment.mediaUrl||"",mimeType:comment.mimeType||"",messageType:comment.messageType||"text",parentId:comment.parentId||null,hidden:comment.hidden===true,moderationReason:comment.moderationReason||"",hearted:comment.hearted===true,createdAt:comment.createdAt};}
async function handleRizoraComments(ctx){
  const db=ctx.db,req=ctx.req,res=ctx.res,user=ctx.getCurrentUser(db,req),url=new URL(req.url,"http://rizora.local"),path=url.pathname,method=String(req.method||"GET").toUpperCase();
  ensureCommentControls(db);
  db.rzV2.reports = Array.isArray(db.rzV2.reports) ? db.rzV2.reports : [];
  if (path === "/api/v2/reports" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    let payload;
    try { payload = await readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const targetType = ctx.cleanString(payload.targetType, 16).toLowerCase();
    const targetId = ctx.cleanString(payload.targetId, 100);
    const reason = ctx.cleanString(payload.reason, 40).toLowerCase();
    const details = ctx.cleanString(payload.details, 500);
    const allowedReasons = ["spam","harassment","hate","nudity","violence","misinformation","copyright","impersonation","other"];
    if (!["post","comment"].includes(targetType) || !targetId || !allowedReasons.includes(reason)) { ctx.sendError(res, 400, "Choose a valid report reason and content item."); return true; }
    let post = null, comment = null;
    if (targetType === "post") post = (db.rzV2.posts || []).find(item => item.id === targetId && item.deleted !== true) || null;
    else { comment = (db.rzV2.comments || []).find(item => item.id === targetId) || null; if (comment) post = (db.rzV2.posts || []).find(item => item.id === comment.postId && item.deleted !== true) || null; }
    if (!post || (targetType === "comment" && !comment)) { ctx.sendError(res, 404, "The content you are reporting could not be found."); return true; }
    const targetOwnerId = targetType === "post" ? post.userId : comment.userId;
    if (String(targetOwnerId) === String(user.id)) { ctx.sendError(res, 409, "You cannot report your own content."); return true; }
    const existing = db.rzV2.reports.find(item => item.reporterId === user.id && item.targetType === targetType && item.targetId === targetId && item.status === "pending");
    if (existing) { ctx.sendJSON(res, 200, {success:true,duplicate:true,reportId:existing.id,status:existing.status}); return true; }
    const report = {id:ctx.uid("report_"),reporterId:user.id,targetType,targetId,postId:post.id,targetOwnerId,reason,details,status:"pending",createdAt:new Date().toISOString()};
    db.rzV2.reports.push(report); ctx.saveDB(db);
    if (typeof ctx.audit === "function") ctx.audit(db, "content_report_submitted", user, {reportId:report.id,targetType,targetId,reason});
    ctx.sendJSON(res, 201, {success:true,reportId:report.id,status:report.status}); return true;
  }
  if (path === "/api/v2/reports/moderation" && method === "GET") {
    const canModerate = user && (user.role === "admin" || user.role === "super_admin" || (typeof ctx.isSuperAdmin === "function" && ctx.isSuperAdmin(user)));
    if (!canModerate) { ctx.sendError(res, 403, "Moderator access required."); return true; }
    const status = ctx.cleanString(url.searchParams.get("status") || "pending", 16).toLowerCase();
    const reports = db.rzV2.reports.filter(item => status === "all" || item.status === status).slice().sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0,200).map(item => {
      const targetPost = (db.rzV2.posts || []).find(post => post.id === item.postId) || null;
      const targetComment = item.targetType === "comment" ? (db.rzV2.comments || []).find(comment => comment.id === item.targetId) || null : null;
      const reporter = (db.users || []).find(row => row.id === item.reporterId) || null;
      return Object.assign({}, item, {reporter:reporter?{id:reporter.id,username:reporter.username,displayName:reporter.displayName||reporter.username}:null,targetPreview:String(targetComment&&targetComment.text||targetPost&&targetPost.text||"").slice(0,240)});
    });
    ctx.sendJSON(res, 200, {success:true,reports}); return true;
  }
  const reportReview = path.match(/^\/api\/v2\/reports\/([^/]+)\/review$/);
  if (reportReview && method === "POST") {
    const canModerate = user && (user.role === "admin" || user.role === "super_admin" || (typeof ctx.isSuperAdmin === "function" && ctx.isSuperAdmin(user)));
    if (!canModerate) { ctx.sendError(res, 403, "Moderator access required."); return true; }
    let payload; try { payload = await readBody(req); } catch (error) { ctx.sendError(res, 400, error.message); return true; }
    const report = db.rzV2.reports.find(item => item.id === decodeURIComponent(reportReview[1]));
    if (!report) { ctx.sendError(res, 404, "Report not found."); return true; }
    const status = ctx.cleanString(payload.status, 16).toLowerCase();
    if (!["resolved","dismissed"].includes(status)) { ctx.sendError(res, 400, "Choose resolved or dismissed."); return true; }
    report.status = status; report.reviewedAt = new Date().toISOString(); report.reviewedBy = user.id; report.reviewNotes = ctx.cleanString(payload.notes, 500);
    ctx.saveDB(db); if (typeof ctx.audit === "function") ctx.audit(db, "content_report_reviewed", user, {reportId:report.id,status});
    ctx.sendJSON(res, 200, {success:true,report}); return true;
  }
  const postCommentAction=path.match(/^\/api\/v2\/posts\/([^/]+)\/comments\/([^/]+)\/action$/);
  if(postCommentAction&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    let body;try{body=await readBody(req);}catch(e){ctx.sendError(res,400,e.message);return true;}
    const postId=decodeURIComponent(postCommentAction[1]),commentId=decodeURIComponent(postCommentAction[2]);
    const post=(db.rzV2.posts||[]).find(function(row){return row.id===postId&&!row.deleted;});
    const comment=(db.rzV2.comments||[]).find(function(row){return row.id===commentId&&row.postId===postId;});
    if(!post||!comment){ctx.sendError(res,404,"Comment not found.");return true;}
    const action=ctx.cleanString(body.action,20).toLowerCase();
    if(action==="like"){
      const existing=db.rzV2.commentLikes.find(function(row){return row.userId===user.id&&row.commentId===comment.id;});
      if(existing)db.rzV2.commentLikes=db.rzV2.commentLikes.filter(function(row){return row!==existing;});
      else{
        db.rzV2.commentLikes.push({id:ctx.uid("comment_like_"),userId:user.id,commentId:comment.id,postId:post.id,createdAt:new Date().toISOString()});
        if(comment.userId!==user.id){const actor=String(user.publicUsername||user.username||"creator");const target=(db.users||[]).find(function(row){return row.id===comment.userId;});if(target){db.notifications=db.notifications||[];db.notifications.push({id:ctx.uid("n_"),userId:target.id,title:"Your comment was liked",message:"@"+actor+" liked your comment.",type:"comment_like",read:false,createdAt:new Date().toISOString()});}}
      }
      ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,liked:!existing,likes:db.rzV2.commentLikes.filter(function(row){return row.commentId===comment.id;}).length});return true;
    }
    if(action==="pin"||action==="unpin"){
      if(post.userId!==user.id){ctx.sendError(res,403,"Only the post owner can pin a comment.");return true;}
      if(comment.parentId){ctx.sendError(res,400,"Only a top-level comment can be pinned.");return true;}
      post.pinnedCommentId=action==="pin"?comment.id:"";
      ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,pinned:action==="pin"});return true;
    }
    if(action==="delete"){
      if(comment.userId!==user.id&&post.userId!==user.id){ctx.sendError(res,403,"You can only delete your own comment.");return true;}
      const removed=new Set([comment.id]);let changed=true;
      while(changed){changed=false;(db.rzV2.comments||[]).forEach(function(row){if(row.parentId&&removed.has(row.parentId)&&!removed.has(row.id)){removed.add(row.id);changed=true;}});}
      db.rzV2.comments=(db.rzV2.comments||[]).filter(function(row){return !removed.has(row.id);});
      db.rzV2.commentLikes=db.rzV2.commentLikes.filter(function(row){return !removed.has(row.commentId);});
      if(removed.has(post.pinnedCommentId))post.pinnedCommentId="";
      ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,deleted:removed.size});return true;
    }
    ctx.sendError(res,400,"Unsupported comment action.");return true;
  }
  if(path==="/api/v2/comment-controls"&&method==="GET"){if(!user){ctx.sendError(res,401,"Authentication required.");return true;}ctx.sendJSON(res,200,{success:true,controls:controlsFor(db,user.id)});return true;}
  if(path==="/api/v2/comment-controls"&&method==="PATCH"){if(!user){ctx.sendError(res,401,"Authentication required.");return true;}let body;try{body=await readBody(req);}catch(e){ctx.sendError(res,400,e.message);return true;}const current=controlsFor(db,user.id);if(body.blockedWords!==undefined)current.blockedWords=normalizeWords(body.blockedWords,ctx);if(body.guidelines!==undefined)current.guidelines=ctx.cleanString(body.guidelines,600);if(body.autoHideLinks!==undefined)current.autoHideLinks=Boolean(body.autoHideLinks);current.updatedAt=new Date().toISOString();ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,controls:current});return true;}
  if(path==="/api/v2/comment-moderation"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}const q=ctx.cleanString(url.searchParams.get("q")||"",120).toLowerCase(),status=ctx.cleanString(url.searchParams.get("status")||"all",20).toLowerCase();
    const ownPosts=new Set((db.rzV2.posts||[]).filter(function(p){return p.userId===user.id;}).map(function(p){return p.id;}));
    let comments=(db.rzV2.comments||[]).filter(function(c){return ownPosts.has(c.postId);});
    if(status==="hidden")comments=comments.filter(function(c){return c.hidden===true;});
    if(status==="visible")comments=comments.filter(function(c){return c.hidden!==true;});
    if(status==="hearted")comments=comments.filter(function(c){return c.hearted===true;});
    if(q)comments=comments.filter(function(c){const author=(db.users||[]).find(function(u){return u.id===c.userId;});return String(c.text||"").toLowerCase().includes(q)||String(author&&(author.username||author.displayName)||"").toLowerCase().includes(q);});
    comments=comments.slice().sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt);}).slice(0,200);
    const rows=comments.map(function(c){const post=(db.rzV2.posts||[]).find(function(p){return p.id===c.postId;});return post?commentRow(db,c,post):null;}).filter(Boolean);
    ctx.sendJSON(res,200,{success:true,comments:rows});return true;
  }
  const actionMatch=path.match(/^\/api\/v2\/comment-moderation\/([^/]+)$/);
  if(actionMatch&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}let body;try{body=await readBody(req);}catch(e){ctx.sendError(res,400,e.message);return true;}
    const comment=(db.rzV2.comments||[]).find(function(c){return c.id===actionMatch[1];});if(!comment){ctx.sendError(res,404,"Comment not found.");return true;}
    const post=(db.rzV2.posts||[]).find(function(p){return p.id===comment.postId;});if(!post||post.userId!==user.id){ctx.sendError(res,403,"Only the post owner can moderate this comment.");return true;}
    const action=ctx.cleanString(body.action,20).toLowerCase();
    if(action==="hide"){comment.hidden=true;comment.moderationReason="creator_review";}
    else if(action==="unhide"||action==="approve"){comment.hidden=false;comment.moderationReason="";}
    else if(action==="heart"){comment.hearted=!Boolean(comment.hearted);}
    else if(action==="delete"){
      const removed=new Set([comment.id]);let changed=true;while(changed){changed=false;(db.rzV2.comments||[]).forEach(function(row){if(row.parentId&&removed.has(row.parentId)&&!removed.has(row.id)){removed.add(row.id);changed=true;}});}
      db.rzV2.comments=(db.rzV2.comments||[]).filter(function(row){return !removed.has(row.id);});ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,deleted:removed.size});return true;
    }else{ctx.sendError(res,400,"Unsupported moderation action.");return true;}
    comment.moderatedAt=new Date().toISOString();comment.moderatedBy=user.id;ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,comment:commentRow(db,comment,post)});return true;
  }
  return false;
}
module.exports={handleRizoraComments,ensureCommentControls,controlsFor,commentBlockedByControl};

