"use strict";

const crypto = require("crypto");
const { validatePaystackPayment } = require("./rizora-paystack");

function premiumAmountKobo(value, fallbackKobo) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return fallbackKobo;
  const normalized = raw.replace(/^NGN/i, "").replace(/[₦,\s]/g, "");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallbackKobo;
  // Accept both Paystack kobo values (400000) and human-entered naira values (4000).
  const amount = parsed >= 100000 ? parsed : parsed * 100;
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : fallbackKobo;
}

function hashPasswordSyncEnterprise(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.pbkdf2Sync(String(password), salt, 120000, 64, "sha512");
  return salt + ":" + derived.toString("hex");
}

function ensureEnterprise(db) {
  db.rzV2 = db.rzV2 || {};
  db.rzV2.supportTickets = db.rzV2.supportTickets || [];
  db.rzV2.reports = db.rzV2.reports || [];
  db.rzV2.transactions = db.rzV2.transactions || [];
  db.rzV2.paymentEvents = db.rzV2.paymentEvents || [];
  db.rzV2.profileViews = db.rzV2.profileViews || [];
  db.rzV2.onboardingCompletions = db.rzV2.onboardingCompletions || [];
  db.rzV2.creatorPortfolio = db.rzV2.creatorPortfolio || {};
  db.rzV2.creatorPlans = db.rzV2.creatorPlans || [];
  db.rzV2.channels = db.rzV2.channels || [];
  db.rzV2.channelPosts = db.rzV2.channelPosts || [];
  db.rzV2.channelMembers = db.rzV2.channelMembers || [];
  db.rzV2.premiumSubscriptions = db.rzV2.premiumSubscriptions || [];
  db.rzV2.premiumEvents = db.rzV2.premiumEvents || [];
  db.rzV2.products = db.rzV2.products || [];
  db.rzV2.productPurchases = db.rzV2.productPurchases || [];
  db.rzV2.tips = db.rzV2.tips || [];
  db.rzV2.creatorMembershipTiers = db.rzV2.creatorMembershipTiers || [];
  db.rzV2.creatorMemberships = db.rzV2.creatorMemberships || [];
  db.rzV2.creatorMembershipEvents = db.rzV2.creatorMembershipEvents || [];
  db.rzV2.adCampaigns = db.rzV2.adCampaigns || [];
}

async function readBody(req, limit) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk.toString();
    if (raw.length > (limit || 1100000)) throw new Error("Request body too large.");
  }
  return raw ? JSON.parse(raw) : {};
}

function safeString(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max || 1200);
}

function currentUser(ctx) {
  return ctx.getCurrentUser(ctx.db, ctx.req);
}

function admin(ctx, user) {
  return !!user && typeof ctx.isSuperAdmin === "function" && ctx.isSuperAdmin(user);
}

function productOperator(ctx, user) {
  return !!user && typeof ctx.isProductOperator === "function" && ctx.isProductOperator(user);
}

function ensureProfile(db, user) {
  db.creatorProfiles = db.creatorProfiles || {};
  const p = db.creatorProfiles[user.id] || {};
  db.creatorProfiles[user.id] = p;
  return p;
}

function profilePayload(db, user) {
  const p = ensureProfile(db, user);
  const posts = (db.rzV2.posts || []).filter(x => x.userId === user.id);
  const likes = (db.rzV2.likes || []).filter(x => posts.some(pst => pst.id === x.postId)).length;
  const followers = (db.rzV2.follows || []).filter(x => x.followingId === user.id).length;
  const following = (db.rzV2.follows || []).filter(x => x.followerId === user.id).length;
  return {
    id: user.id,
    username: user.username,
    publicUsername: user.publicUsername || user.username,
    displayName: user.displayName || user.username,
    avatarUrl: p.avatarUrl || user.avatarUrl || "/rizora-cover.png",
    bio: p.bio || user.bio || "",
    category: p.category || user.category || "",
    location: p.location || user.location || "",
    links: p.links || user.links || {},
    verified: user.verified === true || user.verificationStatus === "verified",
    verifiedBadgeUrl: (user.verified === true || user.verificationStatus === "verified") ? "/assets/rizora_verified_badge.svg" : "",
    warningCount: Number(user.warningCount || 0),
    followers,
    following,
    posts: posts.length,
    likes,
    createdAt: user.createdAt || null
  };
}

function transactionForUser(db, userId, ref) {
  return (db.rzV2.transactions || []).find(t => t.userId === userId && (!ref || t.reference === ref));
}

function safeProductAsset(value) {
  const asset = String(value == null ? "" : value).trim();
  if (!asset) return "";
  if (/^https:\/\//i.test(asset) || /^http:\/\//i.test(asset)) return asset.slice(0, 1000);
  if (/^\/api\/v2\/media\/[A-Za-z0-9_.\-/%]+$/i.test(asset)) return asset.slice(0, 1000);
  return "";
}

function productView(db, product, user) {
  const own = !!user && product.creatorId === user.id;
  const purchased = !!user && (db.rzV2.productPurchases || []).some(function(p) {
    return p.productId === product.id && p.buyerId === user.id && p.status === "success";
  });
  return {
    id: product.id,
    creatorId: product.creatorId,
    title: product.title,
    description: product.description,
    priceNaira: Number(product.priceNaira || 0),
    currency: product.currency || "NGN",
    status: product.status || "active",
    createdAt: product.createdAt || null,
    owns: own,
    purchased: purchased,
    assetAvailable: own || purchased,
    assetUrl: own || purchased ? safeProductAsset(product.assetUrl) : ""
  };
}

function paystackConfigured() {
  return !!String(process.env.PAYSTACK_SECRET_KEY || "").trim();
}

function premiumSubscriptionIsEntitled(subscription) {
  if(!subscription)return false;
  const status=String(subscription.status||"").toLowerCase();
  if(status==="active")return true;
  if(status==="non-renewing"){const expiry=Date.parse(subscription.nextPaymentDate||subscription.expiresAt||"");return !Number.isFinite(expiry)||expiry>Date.now();}
  if(status==="attention"){const paid=Boolean(subscription.lastSuccessfulPaymentAt),failedAt=Date.parse(subscription.attentionAt||subscription.updatedAt||"");return paid&&Number.isFinite(failedAt)&&Date.now()-failedAt<=3*24*60*60*1000;}
  return false;
}
function latestPremiumSubscription(db,userId,predicate){
  const rows=(db&&db.rzV2&&Array.isArray(db.rzV2.premiumSubscriptions)?db.rzV2.premiumSubscriptions:[]).map(function(subscription,index){return {subscription,index};}).filter(function(row){return !userId||row.subscription.userId===userId;}).sort(function(a,b){const at=Date.parse(a.subscription.createdAt||"")||0,bt=Date.parse(b.subscription.createdAt||"")||0;return bt-at||b.index-a.index;});
  for(const row of rows){if(!predicate||predicate(row.subscription))return row.subscription;}return null;
}


async function paystackRequest(path, options) {
  const secret = String(process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!secret) throw new Error("Paystack is not configured on the server.");
  const response = await fetch("https://api.paystack.co" + path, Object.assign({
    headers: {
      "Authorization": "Bearer " + secret,
      "Content-Type": "application/json"
    }
  }, options || {}));
  const body = await response.text();
  let data = {};
  try { data = body ? JSON.parse(body) : {}; } catch (_) { data = { message: body }; }
  return { response, data };
}

function addAudit(ctx, user, action, details) {
  try {
    if (typeof ctx.audit === "function") ctx.audit(ctx.db, action, user, details);
  } catch (_) {}
}

async function handleRizoraEnterprise(ctx) {
  const db = ctx.db;
  const req = ctx.req;
  const res = ctx.res;
  const method = String(req.method || "GET").toUpperCase();
  const path = new URL(req.url, "http://rizora.local").pathname;
  const user = currentUser(ctx);

  ensureEnterprise(db);


  // ---------- post-signup onboarding ----------
  if (path === "/api/v2/onboarding" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const targets = ["rizora", "romi.noir"];
    const tasks = targets.map(function(username) {
      const target = (db.users || []).find(function(u) {
        return String(u.username || "").toLowerCase() === username ||
          String(u.publicUsername || "").toLowerCase() === username;
      });
      if (!target) return null;
      const following = (db.rzV2.follows || []).some(function(f) {
        return f.followerId === user.id && f.followingId === target.id;
      });
      const completed = db.rzV2.onboardingCompletions.some(function(x) {
        return x.userId === user.id && x.targetUserId === target.id;
      }) || following;
      return {
        id: "follow_" + username.replace(/[^a-z0-9]+/g, "_"),
        type: "follow_creator",
        username: target.publicUsername || target.username,
        title: "Follow @" + (target.publicUsername || target.username) + " on RIZORA",
        description: "Follow the verified " + (target.official ? "official " : "") + (target.displayName || target.username) + " account.",
        targetUserId: target.id,
        points: 100,
        completed: completed
      };
    }).filter(Boolean).filter(function(t) { return t.targetUserId !== user.id; });
    ctx.sendJSON(res, 200, { success:true, tasks });
    return true;
  }

  if (path === "/api/v2/onboarding/follow" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b = await readBody(req, 100000);
    const targetUsername = safeString(b.username, 80).replace(/^@/, "").toLowerCase();
    if (!["rizora", "romi.noir"].includes(targetUsername)) {
      ctx.sendError(res, 400, "Invalid onboarding account.");
      return true;
    }
    const target = (db.users || []).find(function(u) {
      return String(u.username || "").toLowerCase() === targetUsername ||
        String(u.publicUsername || "").toLowerCase() === targetUsername;
    });
    if (!target) { ctx.sendError(res, 404, "Verified account not found."); return true; }
    if (target.id === user.id) { ctx.sendError(res, 400, "You cannot follow yourself."); return true; }

    db.rzV2.follows = db.rzV2.follows || [];
    let relation = db.rzV2.follows.find(function(f) {
      return f.followerId === user.id && f.followingId === target.id;
    });
    if (!relation) {
      relation = {
        id: ctx.uid("follow_"),
        followerId: user.id,
        followingId: target.id,
        createdAt: new Date().toISOString()
      };
      db.rzV2.follows.push(relation);
      notifyPlatform(db, target.id, "New follower", "@" + user.username + " followed you.");
    }

    let completion = db.rzV2.onboardingCompletions.find(function(x) {
      return x.userId === user.id && x.targetUserId === target.id;
    });
    let awarded = 0;
    if (!completion) {
      completion = {
        id: ctx.uid("onboarding_"),
        userId: user.id,
        targetUserId: target.id,
        reward: 100,
        completedAt: new Date().toISOString()
      };
      db.rzV2.onboardingCompletions.push(completion);
      user.points = Number(user.points || 0) + 100;
      awarded = 100;
      if (typeof ctx.audit === "function") {
        try { ctx.audit(db, user, "onboarding_follow_completed", { targetUserId: target.id, reward: awarded }); } catch (_) {}
      }
    }

    ctx.saveDB(db);
    ctx.sendJSON(res, 200, {
      success:true,
      following:true,
      awarded,
      points:Number(user.points || 0),
      username:target.publicUsername || target.username
    });
    return true;
  }


  // ---------- premium creator planning + portfolio ----------
  if (path === "/api/v2/portfolio" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    ctx.sendJSON(res, 200, { success:true, portfolio: db.rzV2.creatorPortfolio[user.id] || {
      headline:"", bio:"", category:"", skills:[], links:[]
    }});
    return true;
  }
  if (path === "/api/v2/portfolio" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b = await readBody(req, 200000);
    const p = db.rzV2.creatorPortfolio[user.id] || {};
    p.headline = safeString(b.headline, 160);
    p.bio = safeString(b.bio, 800);
    p.category = safeString(b.category, 100);
    p.skills = Array.isArray(b.skills) ? b.skills.slice(0, 20).map(x => safeString(x, 50)) : [];
    p.links = Array.isArray(b.links) ? b.links.slice(0, 10).map(x => safeString(x, 500)) : [];
    p.updatedAt = new Date().toISOString();
    db.rzV2.creatorPortfolio[user.id] = p;
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, { success:true, portfolio:p });
    return true;
  }
  if (path === "/api/v2/plans" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    ctx.sendJSON(res, 200, { success:true, plans: db.rzV2.creatorPlans.filter(x => x.userId === user.id).slice().reverse().slice(0, 100) });
    return true;
  }
  if (path === "/api/v2/plans" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b = await readBody(req, 200000);
    const plan = {
      id: ctx.uid("plan_"),
      userId:user.id,
      title:safeString(b.title,160),
      platform:safeString(b.platform || "general",40),
      scheduledFor:safeString(b.scheduledFor,80),
      status:"planned",
      notes:safeString(b.notes,1500),
      createdAt:new Date().toISOString()
    };
    if(!plan.title){ctx.sendError(res,400,"Plan title is required.");return true;}
    db.rzV2.creatorPlans.push(plan);
    ctx.saveDB(db);
    ctx.sendJSON(res,201,{success:true,plan});
    return true;
  }
  const planMatch = path.match(/^\/api\/v2\/plans\/([^/]+)\/cancel$/);
  if (planMatch && method === "POST") {
    if (!user) { ctx.sendError(res,401,"Authentication required."); return true; }
    const plan=db.rzV2.creatorPlans.find(x=>x.id===planMatch[1]&&x.userId===user.id);
    if(!plan){ctx.sendError(res,404,"Plan not found.");return true;}
    plan.status="cancelled"; plan.updatedAt=new Date().toISOString(); ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,plan}); return true;
  }


  // ---------- creator channels / broadcast spaces ----------
  if (path === "/api/v2/channels" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const channels = db.rzV2.channels.slice().sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,100).map(function(ch){
      const owner=(db.users||[]).find(u=>u.id===ch.ownerId);
      const memberCount=db.rzV2.channelMembers.filter(x=>x.channelId===ch.id).length;
      const joined=db.rzV2.channelMembers.some(x=>x.channelId===ch.id&&x.userId===user.id);
      return Object.assign({},ch,{owner:owner?{username:owner.publicUsername||owner.username,displayName:owner.displayName,verified:!!owner.verified}:null,memberCount,joined});
    });
    ctx.sendJSON(res,200,{success:true,channels}); return true;
  }
  if (path === "/api/v2/channels" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b=await readBody(req,200000);
    const name=safeString(b.name,100), description=safeString(b.description,500);
    if(!name){ctx.sendError(res,400,"Channel name is required.");return true;}
    const channel={id:ctx.uid("channel_"),ownerId:user.id,name,description,visibility:["public","followers"].includes(b.visibility)?b.visibility:"public",createdAt:new Date().toISOString()};
    db.rzV2.channels.push(channel);
    db.rzV2.channelMembers.push({id:ctx.uid("cm_"),channelId:channel.id,userId:user.id,role:"owner",createdAt:new Date().toISOString()});
    ctx.saveDB(db); ctx.sendJSON(res,201,{success:true,channel}); return true;
  }
  const channelMatch=path.match(/^\/api\/v2\/channels\/([^/]+)$/);
  if(channelMatch&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const ch=db.rzV2.channels.find(x=>x.id===channelMatch[1]); if(!ch){ctx.sendError(res,404,"Channel not found.");return true;}
    const member=db.rzV2.channelMembers.some(x=>x.channelId===ch.id&&x.userId===user.id);
    if(ch.visibility==="followers"){
      const owner=(db.users||[]).find(u=>u.id===ch.ownerId);
      const following=owner&&(db.rzV2.follows||[]).some(x=>x.followerId===user.id&&x.followingId===owner.id);
      if(!following&&!member&&owner?.id!==user.id){ctx.sendError(res,403,"Follow this creator to join the channel.");return true;}
    }
    const posts=db.rzV2.channelPosts.filter(x=>x.channelId===ch.id).slice().reverse().slice(0,100);
    ctx.sendJSON(res,200,{success:true,channel:ch,member,posts}); return true;
  }
  if(channelMatch&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const ch=db.rzV2.channels.find(x=>x.id===channelMatch[1]); if(!ch){ctx.sendError(res,404,"Channel not found.");return true;}
    const b=await readBody(req,100000); const text=safeString(b.text,3000);
    if(!text){ctx.sendError(res,400,"Message is required.");return true;}
    const member=db.rzV2.channelMembers.some(x=>x.channelId===ch.id&&x.userId===user.id);
    if(!member){ctx.sendError(res,403,"Join the channel first.");return true;}
    const post={id:ctx.uid("chpost_"),channelId:ch.id,userId:user.id,text,createdAt:new Date().toISOString()};
    db.rzV2.channelPosts.push(post); if(db.rzV2.channelPosts.length>10000)db.rzV2.channelPosts=db.rzV2.channelPosts.slice(-10000);
    ctx.saveDB(db); ctx.sendJSON(res,201,{success:true,post}); return true;
  }
  const channelJoin=path.match(/^\/api\/v2\/channels\/([^/]+)\/join$/);
  if(channelJoin&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const ch=db.rzV2.channels.find(x=>x.id===channelJoin[1]);if(!ch){ctx.sendError(res,404,"Channel not found.");return true;}
    const exists=db.rzV2.channelMembers.find(x=>x.channelId===ch.id&&x.userId===user.id);
    if(exists){db.rzV2.channelMembers.splice(db.rzV2.channelMembers.indexOf(exists),1);ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,joined:false});return true;}
    db.rzV2.channelMembers.push({id:ctx.uid("cm_"),channelId:ch.id,userId:user.id,role:"member",createdAt:new Date().toISOString()});
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,joined:true});return true;
  }

  // ---------- premium entitlement + subscription foundation ----------
  if(path==="/api/v2/premium/status"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const active=latestPremiumSubscription(db,user.id,premiumSubscriptionIsEntitled),pending=active?null:latestPremiumSubscription(db,user.id,function(x){return String(x.status||"").toLowerCase()==="pending";});
    const premiumCode=String(process.env.PAYSTACK_PREMIUM_PLAN_CODE||"").trim(),plusCode=String(process.env.PAYSTACK_PREMIUM_PLUS_PLAN_CODE||"").trim();
    const configured=!!(premiumCode||plusCode),priceNaira=(env,fallback)=>premiumAmountKobo(env,fallback*100)/100;
    const isPremium=!!active,currentPlan=isPremium?(active.plan||"premium"):"free";
    const plans={premium:{name:"Premium",priceNaira:priceNaira(process.env.RIZORA_PREMIUM_INITIAL_AMOUNT,4000),configured:!!premiumCode},premium_plus:{name:"Premium+",priceNaira:priceNaira(process.env.RIZORA_PREMIUM_PLUS_INITIAL_AMOUNT,14000),configured:!!plusCode}};
    ctx.sendJSON(res,200,{success:true,plan:currentPlan,active:isPremium,configured,provider:"paystack",status:active?active.status:pending?"pending":"free",reference:active?active.reference:pending?pending.reference:null,nextPaymentDate:active?active.nextPaymentDate||null:null,canCancel:!!(active&&active.subscriptionCode&&active.emailToken&&["active","attention"].includes(active.status)),plans,features:{advancedAI:isPremium,advancedAnalytics:isPremium,creatorPortfolio:true,experiments:true,contentPlanning:true,broadcastChannels:true,digitalProducts:true,creatorPayouts:false,premiumPlus:currentPlan==="premium_plus"},premiumOnly:["advancedAI","advancedAnalytics"]});return true;
  }
  const premiumVerifyMatch=path.match(/^\/api\/v2\/premium\/verify\/([^/]+)$/);
  if(premiumVerifyMatch&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    if(!paystackConfigured()){ctx.sendError(res,503,"Paystack is not configured on the RIZORA server yet.");return true;}
    const reference=decodeURIComponent(premiumVerifyMatch[1]);
    const sub=db.rzV2.premiumSubscriptions.find(function(x){return x.reference===reference&&x.userId===user.id;});
    if(!sub){ctx.sendError(res,404,"Premium payment reference not found.");return true;}
    const ps=await paystackRequest("/transaction/verify/"+encodeURIComponent(reference),{method:"GET"});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to verify Premium payment.");return true;}
    const data=ps.data.data||{};
    if(String(data.status||"").toLowerCase()==="success"){
      const md=parseMetadata(data.metadata),owner=String(md.userId||md.buyerId||md.memberId||"").trim(),plan=String(md.plan||"").trim();
      if(!validatePaystackPayment(data,sub)||owner!==String(user.id)||plan!==String(sub.plan||"")){ctx.sendError(res,409,"Verified payment details do not match this Premium order.");return true;}
    }
    const paymentStatus=String(data.status||"").toLowerCase(),paid=paymentStatus==="success";
    if(paid){sub.status="active";sub.lastSuccessfulPaymentAt=new Date().toISOString();}
    else if(paymentStatus==="failed"){sub.status=(sub.lastSuccessfulPaymentAt||sub.subscriptionCode)?"attention":"failed";sub.attentionAt=new Date().toISOString();}
    else{sub.status="pending";}
    sub.subscriptionCode=sub.subscriptionCode||data.subscription_code||"";
    sub.emailToken=sub.emailToken||data.email_token||"";
    sub.nextPaymentDate=sub.next_payment_date||data.next_payment_date||null;
    sub.paystackPlanCode=sub.paystackPlanCode||((data.plan&&data.plan.plan_code)||"");
    sub.paystackCustomerCode=sub.paystackCustomerCode||((data.customer&&data.customer.customer_code)||"");
    sub.verifiedAt=new Date().toISOString();sub.updatedAt=new Date().toISOString();
    db.rzV2.premiumEvents.push({event:"transaction.verify",reference:sub.reference,status:sub.status,userId:user.id,createdAt:new Date().toISOString()});
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,active:paid,status:sub.status,reference,subscriptionCode:sub.subscriptionCode||null});return true;
  }

  if(path==="/api/v2/premium/subscribe"&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    if(!paystackConfigured()){ctx.sendError(res,503,"Paystack is not configured on the RIZORA server yet.");return true;}
    let b={};try{b=await readBody(req,50000);}catch(e){ctx.sendError(res,400,e.message);return true;}
    const requestedPlan=String(b.plan||"premium").trim().toLowerCase()==="premium_plus"?"premium_plus":"premium";
    const active=latestPremiumSubscription(db,user.id,premiumSubscriptionIsEntitled);
    if(active){ctx.sendError(res,409,active.plan===requestedPlan?"This Premium tier is already active.":"Your current Premium subscription is still active. Disable renewal and wait for the paid period to end before switching tiers.");return true;}
    const pending=latestPremiumSubscription(db,user.id,function(x){return String(x.status||"").toLowerCase()==="pending";});
    if(pending){const age=Date.now()-(Date.parse(pending.createdAt||"")||0);if(age<30*60*1000){ctx.sendError(res,409,"A Premium checkout is already pending. Complete the payment or return here after Paystack redirects you.");return true;}pending.status="expired";pending.updatedAt=new Date().toISOString();ctx.saveDB(db);}
    const planCode=String((requestedPlan==="premium_plus"?process.env.PAYSTACK_PREMIUM_PLUS_PLAN_CODE:process.env.PAYSTACK_PREMIUM_PLAN_CODE)||"").trim();
    const defaultAmountKobo=requestedPlan==="premium_plus"?1400000:400000;
    const amountEnv=requestedPlan==="premium_plus"?process.env.RIZORA_PREMIUM_PLUS_INITIAL_AMOUNT:process.env.RIZORA_PREMIUM_INITIAL_AMOUNT;
    const amountKobo=premiumAmountKobo(amountEnv,defaultAmountKobo);
    const amountNaira=amountKobo/100;
    if(!planCode){ctx.sendError(res,503,requestedPlan==="premium_plus"?"RIZORA Premium+ billing is not configured yet.":"RIZORA Premium billing is not configured yet.");return true;}
    if(!Number.isFinite(amountKobo)||amountKobo<=0){ctx.sendError(res,503,"Premium pricing is not configured correctly.");return true;}
    const email=safeString(user.email,180); if(!email||!email.includes("@")){ctx.sendError(res,400,"A valid account email is required.");return true;}
    const ref="RZP-"+requestedPlan.toUpperCase()+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);
    const payload={email,amount:String(Math.round(amountKobo)),currency:String(process.env.RIZORA_CURRENCY||"NGN"),reference:ref,plan:planCode,metadata:{userId:user.id,username:user.username,plan:requestedPlan},callback_url:String(process.env.RIZORA_PAYMENT_CALLBACK||"https://rizora.com.ng/")};
    const ps=await paystackRequest("/transaction/initialize",{method:"POST",body:JSON.stringify(payload)});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to initialize Premium payment.");return true;}
    const sub={id:"prem_"+Date.now().toString(36),userId:user.id,plan:requestedPlan,planCode,provider:"paystack",reference:ps.data.data.reference,status:"pending",amountNaira,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    db.rzV2.premiumSubscriptions.push(sub);db.rzV2.premiumEvents.push({event:"subscription.initialize",reference:sub.reference,userId:user.id,plan:requestedPlan,createdAt:new Date().toISOString()});ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,authorizationUrl:ps.data.data.authorization_url,reference:sub.reference,plan:requestedPlan,amountNaira});return true;
  }

  const premiumCancelPath="/api/v2/premium/cancel";
  if(path===premiumCancelPath&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    if(!paystackConfigured()){ctx.sendError(res,503,"Paystack is not configured on the RIZORA server yet.");return true;}
    const sub=latestPremiumSubscription(db,user.id,premiumSubscriptionIsEntitled);
    if(!sub){ctx.sendError(res,404,"No active Premium subscription was found.");return true;}
    if(sub.status==="non-renewing"){ctx.sendJSON(res,200,{success:true,status:sub.status});return true;}
    if(!sub.subscriptionCode||!sub.emailToken){
      ctx.sendError(res,409,"Premium is active, but the recurring subscription credentials have not reached RIZORA yet. Try again after the payment webhook is received.");
      return true;
    }
    const ps=await paystackRequest("/subscription/disable",{method:"POST",body:JSON.stringify({code:sub.subscriptionCode,token:sub.emailToken})});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to cancel Premium.");return true;}
    sub.status="non-renewing";sub.updatedAt=new Date().toISOString();sub.cancelledAt=new Date().toISOString();
    db.rzV2.premiumEvents.push({event:"subscription.cancel",reference:sub.reference,userId:user.id,createdAt:new Date().toISOString()});
    db.notifications=db.notifications||[];
    db.notifications.push({id:ctx.uid("notif_"),userId:user.id,title:"Premium cancellation scheduled",message:"Your RIZORA Premium subscription will not renew.",type:"billing",read:false,createdAt:new Date().toISOString()});
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,status:sub.status,reference:sub.reference});return true;
  }

  // ---------- digital products / creator commerce ----------
  if(path==="/api/v2/products"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const products=db.rzV2.products.filter(x=>x.status!=="archived").slice().reverse().slice(0,100);
    ctx.sendJSON(res,200,{success:true,products:products.map(function(product){return productView(db,product,user);})});return true;
  }
  const productViewMatch=path.match(/^\/api\/v2\/products\/([^/]+)$/);
  if(productViewMatch&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const product=db.rzV2.products.find(function(x){return x.id===productViewMatch[1]&&x.status!=="archived";});
    if(!product){ctx.sendError(res,404,"Product not found.");return true;}
    ctx.sendJSON(res,200,{success:true,product:productView(db,product,user)});return true;
  }
  if(path==="/api/v2/products"&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const b=await readBody(req,200000),title=safeString(b.title,160),description=safeString(b.description,1000),price=Number(b.priceNaira);
    if(!title||!Number.isFinite(price)||price<=0){ctx.sendError(res,400,"Product title and valid price are required.");return true;}
    const rawAsset=safeProductAsset(b.assetUrl);
    if(b.assetUrl&&!rawAsset){ctx.sendError(res,400,"Product delivery URL must be HTTPS or a RIZORA media URL.");return true;}
    const product={id:ctx.uid("product_"),creatorId:user.id,title,description,priceNaira:price,currency:"NGN",assetUrl:rawAsset,status:"active",createdAt:new Date().toISOString()};
    db.rzV2.products.push(product);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,product:productView(db,product,user)});return true;
  }
  const buyMatch=path.match(/^\/api\/v2\/products\/([^/]+)\/buy$/);
  if(path==="/api/v2/products/purchases"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const mine=db.rzV2.productPurchases.filter(x=>x.buyerId===user.id).slice().reverse().slice(0,100).map(function(p){
      const product=db.rzV2.products.find(x=>x.id===p.productId);
      return Object.assign({},p,{product:product?{id:product.id,title:product.title,description:product.description,assetUrl:product.assetUrl}:null});
    });
    ctx.sendJSON(res,200,{success:true,purchases:mine});return true;
  }

  if(buyMatch&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    const product=db.rzV2.products.find(x=>x.id===buyMatch[1]&&x.status==="active");if(!product){ctx.sendError(res,404,"Product not found.");return true;}
    if(product.creatorId===user.id){ctx.sendError(res,400,"You cannot purchase your own product.");return true;}
    if(!paystackConfigured()){ctx.sendError(res,503,"Payments are not configured yet.");return true;}
    const ref="RZX-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);
    const payload={email:safeString(user.email,180),amount:String(Math.round(Number(product.priceNaira)*100)),currency:"NGN",reference:ref,metadata:JSON.stringify({type:"digital_product",productId:product.id,buyerId:user.id,creatorId:product.creatorId}),callback_url:String(process.env.RIZORA_PAYMENT_CALLBACK||"https://rizora.com.ng/")};
    const ps=await paystackRequest("/transaction/initialize",{method:"POST",body:JSON.stringify(payload)});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to initialize product payment.");return true;}
    db.rzV2.productPurchases.push({id:ctx.uid("purchase_"),productId:product.id,buyerId:user.id,creatorId:product.creatorId,reference:ps.data.data.reference,status:"pending",amountNaira:product.priceNaira,createdAt:new Date().toISOString()});
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,authorizationUrl:ps.data.data.authorization_url,reference:ps.data.data.reference});return true;
  }

  // ---------- creator memberships / recurring fan support ----------
  if (path === "/api/v2/memberships/tiers" && method === "GET") {
    const creatorKey = String(new URL(req.url, "http://rizora.local").searchParams.get("creator") || "").trim().toLowerCase();
    const owner = creatorKey
      ? (db.users || []).find(u => String(u.id || "").toLowerCase() === creatorKey || String(u.username || "").toLowerCase() === creatorKey || String(u.publicUsername || "").toLowerCase() === creatorKey)
      : user;
    if (!owner) { ctx.sendError(res, 404, "Creator not found."); return true; }
    const tiers = db.rzV2.creatorMembershipTiers.filter(t => t.creatorId === owner.id && t.status === "active").map(function(t) {
      const members = db.rzV2.creatorMemberships.filter(m => m.tierId === t.id && m.status === "active").length;
      const joined = !!user && db.rzV2.creatorMemberships.some(m => m.tierId === t.id && m.memberId === user.id && ["active","attention","non-renewing"].includes(m.status));
      return Object.assign({}, t, {memberCount:members, joined:joined});
    });
    ctx.sendJSON(res, 200, {success:true, creator:{id:owner.id,username:owner.publicUsername||owner.username,displayName:owner.displayName,verified:!!owner.verified}, tiers});
    return true;
  }

  if (path === "/api/v2/memberships/tiers" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (!paystackConfigured()) { ctx.sendError(res, 503, "Paystack is not configured on the RIZORA server yet."); return true; }
    const b = await readBody(req, 120000);
    const name = safeString(b.name, 100);
    const description = safeString(b.description, 600);
    const priceNaira = Number(b.priceNaira);
    const perks = Array.isArray(b.perks) ? b.perks.slice(0, 12).map(x => safeString(x, 100)).filter(Boolean) : [];
    if (!name || !Number.isFinite(priceNaira) || priceNaira < 100 || priceNaira > 1000000) {
      ctx.sendError(res, 400, "Enter a tier name and a monthly price between NGN100 and NGN1,000,000.");
      return true;
    }
    const currency = String(process.env.RIZORA_CURRENCY || "NGN").toUpperCase();
    const planPayload = {
      name: "RIZORA â€” " + String(user.displayName || user.username || "Creator") + " â€” " + name,
      description: description || ("Monthly membership for @" + String(user.publicUsername || user.username)),
      amount: Math.round(priceNaira * 100),
      interval: "monthly",
      currency,
      send_invoices: true,
      send_sms: false
    };
    const planResponse = await paystackRequest("/plan", {method:"POST", body:JSON.stringify(planPayload)});
    if (!planResponse.response.ok || !planResponse.data.status) {
      ctx.sendError(res, 502, planResponse.data.message || "Unable to create the recurring membership plan.");
      return true;
    }
    const tier = {
      id:ctx.uid("mtier_"),
      creatorId:user.id,
      name,
      description,
      priceNaira,
      currency,
      interval:"monthly",
      perks,
      paystackPlanCode:planResponse.data.data.plan_code || "",
      status:"active",
      createdAt:new Date().toISOString(),
      updatedAt:new Date().toISOString()
    };
    db.rzV2.creatorMembershipTiers.push(tier);
    db.rzV2.creatorMembershipEvents.push({id:ctx.uid("mevent_"),event:"tier.created",tierId:tier.id,creatorId:user.id,createdAt:new Date().toISOString()});
    ctx.saveDB(db);
    addAudit(ctx,user,"creator_membership_tier_created",{tierId:tier.id,priceNaira:priceNaira});
    ctx.sendJSON(res,201,{success:true,tier});
    return true;
  }

  const tierJoin = path.match(/^\/api\/v2\/memberships\/tiers\/([^/]+)\/join$/);
  if (tierJoin && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (!paystackConfigured()) { ctx.sendError(res, 503, "Paystack is not configured on the RIZORA server yet."); return true; }
    const tier = db.rzV2.creatorMembershipTiers.find(t => t.id === tierJoin[1] && t.status === "active");
    if (!tier) { ctx.sendError(res, 404, "Membership tier not found."); return true; }
    if (tier.creatorId === user.id) { ctx.sendError(res, 400, "You cannot subscribe to your own membership tier."); return true; }
    const creator = (db.users || []).find(u => u.id === tier.creatorId);
    if (!creator) { ctx.sendError(res, 404, "Creator not found."); return true; }
    const email = safeString(user.email,180);
    if (!email || !email.includes("@")) { ctx.sendError(res, 400, "A valid account email is required for membership."); return true; }
    const existing = db.rzV2.creatorMemberships.find(m => m.tierId === tier.id && m.memberId === user.id && ["pending","active","attention","non-renewing"].includes(m.status));
    if (existing) { ctx.sendError(res, 409, "You already have a membership on this tier."); return true; }
    if (!tier.paystackPlanCode) { ctx.sendError(res, 503, "This membership tier is not ready for billing yet."); return true; }

    const reference = ("RZM-" + Date.now() + "-" + Math.random().toString(36).slice(2,8)).replace(/[^A-Za-z0-9\-.=]/g,"");
    const payload = {
      email,
      amount:String(Math.round(Number(tier.priceNaira) * 100)),
      currency:tier.currency || String(process.env.RIZORA_CURRENCY || "NGN"),
      reference,
      plan:tier.paystackPlanCode,
      metadata:JSON.stringify({type:"creator_membership",tierId:tier.id,creatorId:tier.creatorId,memberId:user.id}),
      callback_url:String(process.env.RIZORA_PAYMENT_CALLBACK || "https://rizora.com.ng/")
    };
    const ps=await paystackRequest("/transaction/initialize",{method:"POST",body:JSON.stringify(payload)});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to initialize membership payment.");return true;}
    const membership={
      id:ctx.uid("cmembership_"),
      tierId:tier.id,
      creatorId:tier.creatorId,
      memberId:user.id,
      memberEmail:email,
      reference:ps.data.data.reference || reference,
      status:"pending",
      priceNaira:tier.priceNaira,
      currency:tier.currency,
      interval:"monthly",
      authorizationUrl:ps.data.data.authorization_url || "",
      createdAt:new Date().toISOString(),
      updatedAt:new Date().toISOString()
    };
    db.rzV2.creatorMemberships.push(membership);
    db.rzV2.creatorMembershipEvents.push({id:ctx.uid("mevent_"),event:"membership.initialize",membershipId:membership.id,tierId:tier.id,reference:membership.reference,createdAt:new Date().toISOString()});
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,authorizationUrl:membership.authorizationUrl,reference:membership.reference,membershipId:membership.id,creator:{username:creator.publicUsername||creator.username,displayName:creator.displayName}});
    return true;
  }

  if (path === "/api/v2/memberships/me" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const joined=db.rzV2.creatorMemberships.filter(m=>m.memberId===user.id).slice().reverse().slice(0,100).map(function(m){
      const t=db.rzV2.creatorMembershipTiers.find(x=>x.id===m.tierId);
      const creator=(db.users||[]).find(u=>u.id===m.creatorId);
      return Object.assign({},m,{tier:t?{id:t.id,name:t.name,description:t.description,priceNaira:t.priceNaira,perks:t.perks}:null,creator:creator?{username:creator.publicUsername||creator.username,displayName:creator.displayName,avatarUrl:creator.avatarUrl||""}:null});
    });
    const owned=db.rzV2.creatorMembershipTiers.filter(t=>t.creatorId===user.id).slice().reverse().slice(0,50).map(function(t){
      return Object.assign({},t,{memberCount:db.rzV2.creatorMemberships.filter(m=>m.tierId===t.id&&["active","attention","non-renewing"].includes(m.status)).length});
    });
    ctx.sendJSON(res,200,{success:true,joined,owned});
    return true;
  }

  const membershipCancel=path.match(/^\/api\/v2\/memberships\/([^/]+)\/cancel$/);
  if(membershipCancel&&method==="POST"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    if(!paystackConfigured()){ctx.sendError(res,503,"Paystack is not configured on the RIZORA server yet.");return true;}
    const membership=db.rzV2.creatorMemberships.find(m=>m.id===membershipCancel[1]&&m.memberId===user.id);
    if(!membership){ctx.sendError(res,404,"Membership not found.");return true;}
    if(!membership.subscriptionCode||!membership.emailToken){ctx.sendError(res,409,"The subscription is not active enough to cancel yet.");return true;}
    const ps=await paystackRequest("/subscription/disable",{method:"POST",body:JSON.stringify({code:membership.subscriptionCode,token:membership.emailToken})});
    if(!ps.response.ok||!ps.data.status){ctx.sendError(res,502,ps.data.message||"Unable to cancel the membership.");return true;}
    membership.status="non-renewing";membership.updatedAt=new Date().toISOString();
    db.rzV2.creatorMembershipEvents.push({id:ctx.uid("mevent_"),event:"membership.cancel",membershipId:membership.id,createdAt:new Date().toISOString()});
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,status:membership.status});
    return true;
  }

  // ---------- creator profile ----------
  const profileMatch = path.match(/^\/api\/v2\/profiles\/([^/]+)$/);
  if (profileMatch && method === "GET") {
    const key = decodeURIComponent(profileMatch[1]).toLowerCase();
    const target = (db.users || []).find(u =>
      u.id === profileMatch[1] ||
      String(u.username || "").toLowerCase() === key ||
      String(u.publicUsername || "").toLowerCase() === key
    );
    if (!target) { ctx.sendError(res, 404, "Creator not found."); return true; }
    const profile = profilePayload(db, target);
    if (user && user.id !== target.id) {
      db.rzV2.profileViews.push({
        id: "pview_" + Date.now().toString(36),
        viewerId: user.id,
        profileUserId: target.id,
        createdAt: new Date().toISOString()
      });
      if (db.rzV2.profileViews.length > 50000) db.rzV2.profileViews = db.rzV2.profileViews.slice(-50000);
      ctx.saveDB(db);
    }
    const posts = (db.rzV2.posts || [])
      .filter(p => p.userId === target.id)
      .sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 24);
    ctx.sendJSON(res, 200, { success:true, profile, posts });
    return true;
  }

  // ---------- support ----------
  if (path === "/api/v2/support/tickets" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const tickets = db.rzV2.supportTickets.filter(t => t.userId === user.id).slice().reverse().slice(0, 50);
    ctx.sendJSON(res, 200, { success:true, tickets });
    return true;
  }

  if (path === "/api/v2/support/tickets" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b = await readBody(req, 300000);
    const subject = safeString(b.subject, 120);
    const message = safeString(b.message, 3000);
    const category = safeString(b.category || "general", 40);
    if (!subject || !message) { ctx.sendError(res, 400, "Subject and message are required."); return true; }
    const ticket = {
      id: "ticket_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      userId: user.id,
      username: user.username,
      subject,
      message,
      category,
      status: "open",
      replies: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.rzV2.supportTickets.push(ticket);
    ctx.saveDB(db);
    addAudit(ctx, user, "support_ticket_created", { ticketId: ticket.id, category });
    ctx.sendJSON(res, 201, { success:true, ticket });
    return true;
  }

  const ticketMatch = path.match(/^\/api\/v2\/support\/tickets\/([^/]+)$/);
  if (ticketMatch && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const ticket = db.rzV2.supportTickets.find(t => t.id === ticketMatch[1]);
    if (!ticket) { ctx.sendError(res, 404, "Ticket not found."); return true; }
    if (ticket.userId !== user.id && !productOperator(ctx, user)) { ctx.sendError(res, 403, "Access denied."); return true; }
    ctx.sendJSON(res, 200, { success:true, ticket });
    return true;
  }

  if (ticketMatch && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const ticket = db.rzV2.supportTickets.find(t => t.id === ticketMatch[1]);
    if (!ticket) { ctx.sendError(res, 404, "Ticket not found."); return true; }
    if (ticket.userId !== user.id && !admin(ctx, user)) { ctx.sendError(res, 403, "Access denied."); return true; }
    const b = await readBody(req, 300000);
    const message = safeString(b.message, 3000);
    if (!message) { ctx.sendError(res, 400, "Reply message is required."); return true; }
    ticket.replies.push({
      id: "reply_" + Date.now().toString(36),
      userId: user.id,
      fromAdmin: productOperator(ctx, user),
      message,
      createdAt: new Date().toISOString()
    });
    ticket.status = productOperator(ctx, user) ? "in_progress" : "open";
    ticket.updatedAt = new Date().toISOString();
    ctx.saveDB(db);
    addAudit(ctx, user, "support_ticket_reply", { ticketId: ticket.id, admin: productOperator(ctx, user) });
    ctx.sendJSON(res, 201, { success:true, ticket });
    return true;
  }

  // ---------- reports / moderation ----------
  if (path === "/api/v2/reports" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const b = await readBody(req, 300000);
    const targetType = safeString(b.targetType, 30);
    const targetId = safeString(b.targetId, 160);
    const reason = safeString(b.reason, 80);
    const details = safeString(b.details, 1500);
    if (!targetType || !targetId || !reason) { ctx.sendError(res, 400, "Target, reason and details are required."); return true; }
    const duplicate = db.rzV2.reports.find(r => r.reporterId === user.id && r.targetType === targetType && r.targetId === targetId && r.status === "open");
    if (duplicate) { ctx.sendError(res, 409, "You already reported this."); return true; }
    const report = {
      id: "report_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      reporterId: user.id,
      targetType,
      targetId,
      reason,
      details,
      status: "open",
      action: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.rzV2.reports.push(report);
    ctx.saveDB(db);
    addAudit(ctx, user, "content_report_created", { reportId: report.id, targetType, targetId });
    ctx.sendJSON(res, 201, { success:true, report });
    return true;
  }


  if (path === "/api/v2/admin/users/password" && method === "POST") {
    if (!admin(ctx, user)) { ctx.sendError(res, 403, "Super Admin access required."); return true; }
    const b = await readBody(req, 100000);
    const username = safeString(b.username, 80).replace(/^@/, "").toLowerCase();
    const target = (db.users || []).find(function(u) {
      return String(u.username || "").toLowerCase() === username ||
        String(u.publicUsername || "").toLowerCase() === username;
    });
    if (!target) { ctx.sendError(res, 404, "User not found."); return true; }
    const password = String(b.password || "");
    if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      ctx.sendError(res, 400, "Password must be at least 8 characters and include uppercase, lowercase and a number.");
      return true;
    }
    target.passwordHash = hashPasswordSyncEnterprise(password);
    target.passwordSetupRequired = false;
    target.passwordChangedAt = new Date().toISOString();
    db.sessions = (db.sessions || []).filter(function(session) { return session.userId !== target.id; });
    ctx.saveDB(db);
    addAudit(ctx, user, "admin_password_reset", { targetUserId: target.id, targetUsername: target.username });
    ctx.sendJSON(res, 200, { success:true, username:target.username, sessionsRevoked:true });
    return true;
  }

  if (path === "/api/v2/admin/official/rizora/password" && method === "POST") {
    if (!admin(ctx, user)) { ctx.sendError(res, 403, "Super Admin access required."); return true; }
    const target = (db.users || []).find(function(u) {
      return String(u.username || "").toLowerCase() === "rizora";
    });
    if (!target) { ctx.sendError(res, 404, "The RIZORA official account has not been provisioned."); return true; }
    const b = await readBody(req, 100000);
    const password = String(b.password || "");
    if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      ctx.sendError(res, 400, "Password must be at least 8 characters and include uppercase, lowercase and a number.");
      return true;
    }
    target.passwordHash = hashPasswordSyncEnterprise(password);
    target.passwordSetupRequired = false;
    target.status = "active";
    target.verified = true;
    target.verificationStatus = "verified";
    target.verificationType = "official_platform";
    target.official = true;
    target.accountType = "platform";
    target.role = "official_platform";
    target.updatedAt = new Date().toISOString();
    ctx.saveDB(db);
    addAudit(ctx, user, "official_platform_password_set", { targetUserId: target.id });
    ctx.sendJSON(res, 200, { success:true, username:"rizora" });
    return true;
  }

  if (path === "/api/v2/admin/overview" && method === "GET") {
    if (!productOperator(ctx, user)) { ctx.sendError(res, 403, "Product operations access required."); return true; }
    const users = db.users || [];
    const tickets = db.rzV2.supportTickets;
    const reports = db.rzV2.reports;
    const tx = db.rzV2.transactions;
    ctx.sendJSON(res, 200, {
      success:true,
      stats: {
        totalUsers: users.length,
        activeUsers: users.filter(u => u.status === "active").length,
        suspendedUsers: users.filter(u => u.status === "suspended").length,
        verifiedUsers: users.filter(u => u.verified === true || u.verificationStatus === "verified").length,
        totalPosts: (db.rzV2.posts || []).length,
        totalCommunities: (db.rzV2.communities || []).length,
        totalStories: (db.rzV2.stories || []).length,
        totalMessages: (db.rzV2.messages || []).length,
        openReports: reports.filter(r => r.status === "open").length,
        openTickets: tickets.filter(t => t.status !== "resolved").length,
        successfulPayments: tx.filter(t => t.status === "success").length,
        pendingPayments: tx.filter(t => ["initialized","pending"].includes(t.status)).length,
        totalPoints: users.reduce((n,u) => n + Number(u.points || 0), 0),
        totalReferrals: Array.isArray(db.referrals) ? db.referrals.length : 0,
        referralPoints: Array.isArray(db.referrals) ? db.referrals.reduce((n,r) => n + Number(r.reward || r.points || 0), 0) : 0,
        totalAudits: Array.isArray(db.auditLogs) ? db.auditLogs.length : 0
      },
      latestReports: reports.slice().reverse().slice(0, 20),
      latestTickets: tickets.slice().reverse().slice(0, 20),
      latestTransactions: ctx.isSuperAdmin(user) ? tx.slice().reverse().slice(0, 20) : []
    });
    return true;
  }

  if (path === "/api/v2/admin/support" && method === "GET") {
    if (!productOperator(ctx, user)) { ctx.sendError(res, 403, "Product operations access required."); return true; }
    ctx.sendJSON(res, 200, { success:true, tickets: db.rzV2.supportTickets.slice().reverse().slice(0, 100) });
    return true;
  }

  if (path === "/api/v2/admin/reports" && method === "GET") {
    if (!productOperator(ctx, user)) { ctx.sendError(res, 403, "Product operations access required."); return true; }
    ctx.sendJSON(res, 200, { success:true, reports: db.rzV2.reports.slice().reverse().slice(0, 100) });
    return true;
  }

  const adminTicketMatch = path.match(/^\/api\/v2\/admin\/support\/([^/]+)$/);
  if (adminTicketMatch && method === "POST") {
    if (!productOperator(ctx, user)) { ctx.sendError(res, 403, "Product operations access required."); return true; }
    const ticket = db.rzV2.supportTickets.find(t => t.id === adminTicketMatch[1]);
    if (!ticket) { ctx.sendError(res, 404, "Ticket not found."); return true; }
    const b = await readBody(req, 300000);
    if (b.status && ["open","in_progress","resolved"].includes(String(b.status))) ticket.status = String(b.status);
    if (b.message) ticket.replies.push({ id:"reply_"+Date.now().toString(36), userId:user.id, fromAdmin:true, message:safeString(b.message,3000), createdAt:new Date().toISOString() });
    ticket.updatedAt = new Date().toISOString();
    db.notifications = db.notifications || [];
    db.notifications.push({ id:"notif_"+Date.now().toString(36), userId:ticket.userId, title:"Support update", message:"Your RIZORA support ticket has been updated.", type:"support", read:false, createdAt:new Date().toISOString() });
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, { success:true, ticket });
    return true;
  }

  const adminReportMatch = path.match(/^\/api\/v2\/admin\/reports\/([^/]+)$/);
  if (adminReportMatch && method === "POST") {
    if (!productOperator(ctx, user)) { ctx.sendError(res, 403, "Product operations access required."); return true; }
    const report = db.rzV2.reports.find(r => r.id === adminReportMatch[1]);
    if (!report) { ctx.sendError(res, 404, "Report not found."); return true; }
    const b = await readBody(req, 300000);
    const action = safeString(b.action, 40);
    const valid = ["dismiss","remove_post","warn_user","suspend_user"];
    if (!valid.includes(action)) { ctx.sendError(res, 400, "Invalid moderation action."); return true; }

    if (action === "remove_post" && report.targetType === "post") {
      const post = (db.rzV2.posts || []).find(p => p.id === report.targetId);
      if (post) {
        const author = (db.users || []).find(u => u.id === post.userId);
        if (!ctx.isSuperAdmin(user) && author && (author.id===user.id || author.role!=="user" || ctx.isSuperAdmin(author))) {
          ctx.sendError(res,403,"This protected administrator's content cannot be moderated by this product-operator account.");return true;
        }
        post.removed = true; post.removedAt = new Date().toISOString(); post.removedBy = user.id;
      }
    }
    if ((action === "warn_user" || action === "suspend_user") && report.targetType === "user") {
      const target = (db.users || []).find(u => u.id === report.targetId);
      if (target) {
        if (!ctx.isSuperAdmin(user) && (target.id===user.id || target.role!=="user" || ctx.isSuperAdmin(target))) {
          ctx.sendError(res,403,"This protected account cannot be moderated by this product-operator account.");return true;
        }
        target.warningCount = Number(target.warningCount || 0) + 1;
        target.moderationUpdatedAt = new Date().toISOString();
        if (action === "suspend_user" || target.warningCount >= 3) target.status = "suspended";
      }
    }
    report.status = action === "dismiss" ? "dismissed" : "actioned";
    report.action = action;
    report.updatedAt = new Date().toISOString();
    db.notifications = db.notifications || [];
    if (report.reporterId) db.notifications.push({ id:"notif_"+Date.now().toString(36), userId:report.reporterId, title:"Report reviewed", message:"Your report has been reviewed by RIZORA moderation.", type:"moderation", read:false, createdAt:new Date().toISOString() });
    ctx.saveDB(db);
    addAudit(ctx, user, "moderation_action", { reportId: report.id, action });
    ctx.sendJSON(res, 200, { success:true, report });
    return true;
  }

  // ---------- payment status ----------
  if (path === "/api/v2/payments/status" && method === "GET") {
    ctx.sendJSON(res, 200, { success:true, configured:paystackConfigured(), provider:"paystack", currency:String(process.env.RIZORA_CURRENCY || "NGN"), mode:String(process.env.PAYSTACK_MODE || "test") });
    return true;
  }

  if (path === "/api/v2/payments/transactions" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    const mine = db.rzV2.transactions.filter(t => t.userId === user.id).slice().reverse().slice(0, 100).map(t => Object.assign({}, t, {metadata:undefined}));
    ctx.sendJSON(res, 200, { success:true, transactions:mine });
    return true;
  }

  if (path === "/api/v2/payments/initialize" && method === "POST") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (!paystackConfigured()) { ctx.sendError(res, 503, "Paystack is not configured on the RIZORA server yet."); return true; }
    const b = await readBody(req, 100000);
    const amountNaira = Number(b.amountNaira);
    if (!Number.isFinite(amountNaira) || amountNaira <= 0 || amountNaira > 10000000) { ctx.sendError(res, 400, "Enter a valid amount."); return true; }
    const amountKobo = String(Math.round(amountNaira * 100));
    const reference = ("RZ-" + Date.now() + "-" + Math.random().toString(36).slice(2,8)).replace(/[^A-Za-z0-9\-.=]/g, "");
    const email = safeString(b.email || user.email, 180);
    if (!email || !email.includes("@")) { ctx.sendError(res, 400, "A valid email is required for payment."); return true; }
    const metadata = {
      userId:user.id,
      purpose:safeString(b.purpose || "rizora_creator",80),
      campaignId:safeString(b.campaignId || "",120)
    };
    const payload = { email, amount:amountKobo, currency:String(process.env.RIZORA_CURRENCY || "NGN"), reference, metadata:JSON.stringify(metadata) };
    const callback = String(process.env.RIZORA_PAYMENT_CALLBACK || "https://rizora.com.ng/").trim();
    if (callback) payload.callback_url = callback;
    const ps = await paystackRequest("/transaction/initialize", { method:"POST", body:JSON.stringify(payload) });
    if (!ps.response.ok || !ps.data.status) { ctx.sendError(res, 502, ps.data.message || "Unable to initialize Paystack payment."); return true; }
    const record = {
      id:"tx_"+Date.now().toString(36),
      userId:user.id,
      provider:"paystack",
      reference:ps.data.data.reference || reference,
      amountNaira,
      amountSubunit:Number(amountKobo),
      currency:payload.currency,
      purpose:metadata.purpose,
      campaignId:metadata.campaignId || null,
      status:"initialized",
      authorizationUrl:ps.data.data.authorization_url || "",
      createdAt:new Date().toISOString(),
      updatedAt:new Date().toISOString()
    };
    db.rzV2.transactions.push(record);
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, { success:true, authorizationUrl:record.authorizationUrl, accessCode:ps.data.data.access_code || null, reference:record.reference });
    return true;
  }

  const verifyMatch = path.match(/^\/api\/v2\/payments\/verify\/([^/]+)$/);
  if (verifyMatch && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    if (!paystackConfigured()) { ctx.sendError(res, 503, "Paystack is not configured on the RIZORA server yet."); return true; }
    const reference = decodeURIComponent(verifyMatch[1]);
    const record = transactionForUser(db, user.id, reference);
    if (!record) { ctx.sendError(res, 404, "Payment reference not found."); return true; }
    const ps = await paystackRequest("/transaction/verify/" + encodeURIComponent(reference), { method:"GET" });
    if (!ps.response.ok || !ps.data.status) { ctx.sendError(res, 502, ps.data.message || "Unable to verify payment."); return true; }
    const data = ps.data.data || {};
    const successful = String(data.status || "").toLowerCase() === "success";
    if (successful && !validatePaystackPayment(data, record)) {
      ctx.sendError(res, 409, "Verified payment details do not match this RIZORA transaction.");
      return true;
    }
    record.status = successful ? "success" : String(data.status || "pending");
    record.paystackId = data.id || null;
    record.verifiedAt = new Date().toISOString();
    record.updatedAt = new Date().toISOString();
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, { success:true, status:record.status, transaction:record });
    return true;
  }

  // Paystack webhook: no user session is required.
  if (path === "/api/paystack/webhook" && method === "POST") {
    if (!paystackConfigured()) { ctx.sendError(res, 503, "Paystack webhook is not configured."); return true; }
    let rawText = "";
    for await (const chunk of req) {
      rawText += chunk.toString();
      if (rawText.length > 500000) { ctx.sendError(res, 413, "Webhook body too large."); return true; }
    }
    let raw;
    try { raw = rawText ? JSON.parse(rawText) : {}; } catch (_) { ctx.sendError(res, 400, "Invalid webhook JSON."); return true; }
    const signature = String(req.headers["x-paystack-signature"] || "");
    const expected = crypto.createHmac("sha512", String(process.env.PAYSTACK_SECRET_KEY)).update(rawText, "utf8").digest("hex");
    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (!signature || sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      ctx.sendError(res, 401, "Invalid webhook signature."); return true;
    }
    const event = raw && raw.event ? raw.event : "";
    const data = raw && raw.data ? raw.data : {};
    const reference = data.reference || "";
    if (event === "charge.success" && reference) {
      const chargeOrder =
        db.rzV2.transactions.find(t => t.reference === reference) ||
        db.rzV2.premiumSubscriptions.find(t => t.reference === reference) ||
        db.rzV2.productPurchases.find(t => t.reference === reference) ||
        db.rzV2.tips.find(t => t.reference === reference) ||
        db.rzV2.creatorMemberships.find(t => t.reference === reference) ||
        db.rzV2.adCampaigns.find(t => t.reference === reference);
      if (chargeOrder && !validatePaystackPayment(data, chargeOrder)) {
        ctx.sendError(res, 400, "Paystack transaction does not match the RIZORA order.");
        return true;
      }
    }
    db.rzV2.paymentEvents.push({ id:"pe_"+Date.now().toString(36), event, reference, receivedAt:new Date().toISOString() });
    const tx = db.rzV2.transactions.find(t => t.reference === reference);
    if (tx) {
      if (event === "charge.success") tx.status = "success";
      else if (["charge.failed","transaction.failed"].includes(event)) tx.status = "failed";
      tx.paystackId = data.id || tx.paystackId || null;
      tx.updatedAt = new Date().toISOString();
    }

    // Creator membership webhooks: activate after the paid charge and attach
    // Paystack's recurring subscription credentials when available.
    let membership = reference ? db.rzV2.creatorMemberships.find(m => m.reference === reference) : null;
    if (!membership && (event === "subscription.create" || event === "invoice.create" || event === "invoice.payment_failed" || event === "subscription.not_renew")) {
      const planCode = String((data.plan && (data.plan.plan_code || data.plan.code)) || data.plan_code || "");
      membership = db.rzV2.creatorMemberships.slice().reverse().find(m =>
        m.status === "pending" &&
        (!planCode || (db.rzV2.creatorMembershipTiers.find(t => t.id === m.tierId) || {}).paystackPlanCode === planCode) &&
        String(m.memberEmail || "").toLowerCase() === String((data.customer && data.customer.email) || "").toLowerCase()
      );
    }
    // Premium subscription lifecycle.
    let premiumSub = reference ? db.rzV2.premiumSubscriptions.find(x => x.reference === reference) : null;
    if (!premiumSub && ["subscription.create","invoice.create","invoice.update","invoice.payment_failed","subscription.not_renew","subscription.disable"].includes(event)) {
      const planCode=String((data.plan&&(data.plan.plan_code||data.plan.code))||data.plan_code||""),email=String((data.customer&&data.customer.email)||data.customer_email||"").toLowerCase();
      if(planCode&&email){premiumSub=db.rzV2.premiumSubscriptions.slice().reverse().find(x=>["pending","active","attention","non-renewing"].includes(x.status)&&(x.planCode===planCode||x.paystackPlanCode===planCode)&&String((db.users||[]).find(u=>u.id===x.userId)?.email||"").toLowerCase()===email)||null;}
    }
    if (premiumSub) {
      if(event==="charge.success"){
        const md=parseMetadata(data.metadata),owner=String(md.userId||md.buyerId||md.memberId||"").trim(),plan=String(md.plan||"").trim();
        if(owner!==String(premiumSub.userId)||plan!==String(premiumSub.plan||"")){ctx.sendError(res,400,"Paystack Premium webhook does not match its RIZORA order.");return true;}
        premiumSub.status="active";premiumSub.lastSuccessfulPaymentAt=new Date().toISOString();
      }else if(event==="invoice.update"){
        if(data.paid===true||String(data.status||"").toLowerCase()==="success"){premiumSub.status="active";premiumSub.lastSuccessfulPaymentAt=new Date().toISOString();}
      }else if(event==="invoice.payment_failed"){
        premiumSub.status=premiumSub.lastSuccessfulPaymentAt?"attention":"failed";premiumSub.attentionAt=new Date().toISOString();
      }else if (event === "subscription.not_renew") {
        premiumSub.status = "non-renewing";
      } else if (event === "subscription.disable") {
        premiumSub.status = String(data.status||"").toLowerCase()==="complete" ? "completed" : "cancelled";
      }
      if (data.subscription_code) premiumSub.subscriptionCode = data.subscription_code;
      if (data.email_token) premiumSub.emailToken = data.email_token;
      if (data.next_payment_date) premiumSub.nextPaymentDate = data.next_payment_date;
      if (data.subscription) {
        premiumSub.subscriptionCode = premiumSub.subscriptionCode || data.subscription.subscription_code || "";
        premiumSub.emailToken = premiumSub.emailToken || data.subscription.email_token || "";
        premiumSub.nextPaymentDate = premiumSub.nextPaymentDate || data.subscription.next_payment_date || null;
      }
      if (data.plan && data.plan.plan_code) premiumSub.paystackPlanCode = premiumSub.paystackPlanCode || data.plan.plan_code;
      premiumSub.lastEvent=event;
      premiumSub.updatedAt=new Date().toISOString();
      db.rzV2.premiumEvents.push({event,reference:premiumSub.reference,userId:premiumSub.userId,status:premiumSub.status,createdAt:new Date().toISOString()});
      db.notifications=db.notifications||[];
      if(["active","attention","non-renewing","cancelled","failed"].includes(premiumSub.status)){
        db.notifications.push({id:ctx.uid("notif_"),userId:premiumSub.userId,title:"Premium billing update",message:"Your RIZORA Premium subscription is now "+premiumSub.status+".",type:"billing",read:false,createdAt:new Date().toISOString()});
      }
    }

    // External RIZORA Ads payments.
    const adPayment = reference
      ? db.rzV2.adCampaigns.find(function (ad) { return ad.reference === reference; })
      : null;
    if (adPayment) {
      if (event === "charge.success") {
        adPayment.status = "active";
        adPayment.paidAt = new Date().toISOString();
        adPayment.expiresAt = new Date(Date.now() + Number(adPayment.durationDays || 7) * 86400000).toISOString();
        adPayment.updatedAt = new Date().toISOString();
        const adTx = db.rzV2.transactions.find(function (t) { return t.reference === reference; });
        if (adTx) {
          adTx.status = "success";
          adTx.paystackId = data.id || adTx.paystackId || null;
          adTx.updatedAt = adPayment.updatedAt;
        }
      } else if (["charge.failed","transaction.failed"].includes(event)) {
        adPayment.status = "payment_failed";
        adPayment.updatedAt = new Date().toISOString();
        const adTx = db.rzV2.transactions.find(function (t) { return t.reference === reference; });
        if (adTx) {
          adTx.status = "failed";
          adTx.paystackId = data.id || adTx.paystackId || null;
          adTx.updatedAt = adPayment.updatedAt;
        }
      }
    }

    // Digital product purchases.
    const purchase = reference ? db.rzV2.productPurchases.find(x => x.reference === reference) : null;
        // Creator Support tips: confirm the one-time payment and notify both sides.
    const tip = reference ? db.rzV2.tips.find(x => x.reference === reference) : null;
    if (tip) {
      if (event === "charge.success") tip.status = "success";
      else if (["charge.failed","transaction.failed"].includes(event)) tip.status = "failed";
      tip.paystackId = data.id || tip.paystackId || null;
      tip.updatedAt = new Date().toISOString();
      const tipTx = db.rzV2.transactions.find(t => t.reference === reference);
      if (tipTx) {
        tipTx.status = tip.status;
        tipTx.paystackId = tip.paystackId;
        tipTx.updatedAt = tip.updatedAt;
      }
      if (tip.status === "success" && !tip.notified) {
        db.notifications=db.notifications||[];
        db.notifications.push({id:ctx.uid("notif_"),userId:tip.senderId,title:"Creator Support sent",message:"Your NGN"+Number(tip.amountNaira||0).toLocaleString()+" support payment was confirmed.",type:"support",read:false,createdAt:new Date().toISOString()});
        db.notifications.push({id:ctx.uid("notif_"),userId:tip.creatorId,title:"You received Creator Support",message:"A supporter sent NGN"+Number(tip.amountNaira||0).toLocaleString()+" to your RIZORA creator account.",type:"support",read:false,createdAt:new Date().toISOString()});
        tip.notified = true;
      }
    }

    if (purchase) {
      if (event === "charge.success") purchase.status = "success";
      else if (["charge.failed","transaction.failed"].includes(event)) purchase.status = "failed";
      purchase.paystackId = data.id || purchase.paystackId || null;
      purchase.updatedAt = new Date().toISOString();
      if (purchase.status === "success") {
        db.notifications=db.notifications||[];
        db.notifications.push({id:ctx.uid("notif_"),userId:purchase.buyerId,title:"Purchase confirmed",message:"Your RIZORA digital product purchase is confirmed.",type:"billing",read:false,createdAt:new Date().toISOString()});
      }
    }

    if (membership) {
      if (event === "charge.success" || event === "subscription.create" || event === "invoice.create" || event === "invoice.update") {
        membership.status = "active";
        membership.updatedAt = new Date().toISOString();
      } else if (["invoice.payment_failed","subscription.disable","subscription.not_renew"].includes(event)) {
        membership.status = event === "subscription.disable" ? "cancelled" : event === "subscription.not_renew" ? "non-renewing" : "attention";
        membership.updatedAt = new Date().toISOString();
      }
      if (data.subscription_code) membership.subscriptionCode = data.subscription_code;
      if (data.email_token) membership.emailToken = data.email_token;
      if (data.subscription) {
        membership.subscriptionCode = membership.subscriptionCode || data.subscription.subscription_code || "";
        membership.emailToken = membership.emailToken || data.subscription.email_token || "";
        membership.nextPaymentDate = membership.nextPaymentDate || data.subscription.next_payment_date || null;
      }
      if (data.next_payment_date) membership.nextPaymentDate = data.next_payment_date;
      membership.lastEvent=event;
      db.rzV2.creatorMembershipEvents.push({id:ctx.uid("mevent_"),event,membershipId:membership.id,reference:reference||null,createdAt:new Date().toISOString()});
    }

    if (db.rzV2.paymentEvents.length > 5000) db.rzV2.paymentEvents = db.rzV2.paymentEvents.slice(-5000);
    if (db.rzV2.creatorMembershipEvents.length > 5000) db.rzV2.creatorMembershipEvents = db.rzV2.creatorMembershipEvents.slice(-5000);
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, { received:true });
    return true;
  }

  return false;
}

module.exports = { handleRizoraEnterprise, premiumSubscriptionIsEntitled, latestPremiumSubscription };

