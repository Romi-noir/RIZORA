"use strict";

const { mediaTypeFromUrl, normalizePeopleTags, decoratePeopleTags, notifyNewPeopleTags } = require("./rizora-v2-tagging");

function ensureGrowth(db) {
  db.rzV2 = db.rzV2 || {};
  db.rzV2.drafts = db.rzV2.drafts || [];
  db.rzV2.schedules = db.rzV2.schedules || [];
  db.rzV2.collaborationInvites = db.rzV2.collaborationInvites || [];
  db.rzV2.collaborations = db.rzV2.collaborations || [];
  db.rzV2.pollVotes = db.rzV2.pollVotes || [];
  db.rzV2.creatorActivation = db.rzV2.creatorActivation && typeof db.rzV2.creatorActivation === "object" ? db.rzV2.creatorActivation : {};
  db.rzV2.activationEvents = Array.isArray(db.rzV2.activationEvents) ? db.rzV2.activationEvents : [];
  db.rzV2.creatorMomentum = db.rzV2.creatorMomentum && typeof db.rzV2.creatorMomentum === "object" ? db.rzV2.creatorMomentum : {};
}

async function readBody(req) {
  var raw = "";
  for await (var chunk of req) {
    raw += chunk.toString();
    if (raw.length > 1100000) {
      throw new Error("Request body too large.");
    }
  }
  return raw ? JSON.parse(raw) : {};
}

function clean(ctx, value, max) {
  return ctx.cleanString(value, max);
}

function activeUser(user) {
  return !!user && user.status === "active" && user.postingRestricted !== true;
}

function publicUser(db, user) {
  if (!user) return null;
  var profile = (db.creatorProfiles && db.creatorProfiles[user.id]) || {};
  return {
    id: user.id,
    username: user.username,
    publicUsername: user.publicUsername || user.username,
    displayName: user.displayName || user.username,
    avatarUrl: profile.avatarUrl || user.avatarUrl || "/rizora-cover.png",
    bio: profile.bio || user.bio || "",
    category: profile.category || user.category || "",
    verified: user.verified === true || user.verificationStatus === "verified",
    official: user.official === true
  };
}

function findUser(db, key) {
  var raw = String(key || "").trim().replace(/^@/, "").toLowerCase();
  if (!raw) return null;
  return (db.users || []).find(function(user) {
    return String(user.id || "").toLowerCase() === raw ||
      String(user.username || "").toLowerCase() === raw ||
      String(user.publicUsername || "").toLowerCase() === raw;
  }) || null;
}

var EXPLICIT = [
  /\bporn(?:ography)?\b/i,/\bxxx\b/i,/\bnudes?\b/i,/\bsex\s*tape\b/i,
  /\bsex(?:ual)?\s*(?:work|service|services)\b/i,/\berotic\b/i,/\bnsfw\b/i,
  /\bonlyfans\b/i,/\bpornhub\b/i,/\bxvideos?\b/i,/\bxnxx\b/i,
  /\bblowjob\b/i,/\bescort\b/i
];

function blocked(values) {
  var list = Array.isArray(values) ? values : [values];
  return list.some(function(value) {
    var text = String(value || "").normalize("NFKC").toLowerCase();
    return EXPLICIT.some(function(pattern) { return pattern.test(text); });
  });
}

function tags(text) {
  var found = {};
  String(text || "").split(/\s+/).forEach(function(part) {
    if (/^#[a-zA-Z0-9_]{1,50}$/.test(part)) found[part.slice(1).toLowerCase()] = true;
  });
  return Object.keys(found).slice(0, 20);
}

function mediaRecordForUrl(db,value,ownerId){
  var raw=String(value||""),id="";
  try{var parsed=new URL(raw,"https://rizora.local"),match=parsed.pathname.match(/^\/api\/v2\/media\/([^/.]+)(?:\.[a-z0-9]+)?$/i);if(match)id=decodeURIComponent(match[1]);}catch(_){}
  return ((db.rzV2&&db.rzV2.media)||[]).find(function(item){return (id?item.id===id:item.url===raw)&&(!ownerId||item.ownerId===ownerId);})||null;
}
function mediaMessageType(media){var mime=String(media&&media.mimeType||"").toLowerCase();return mime.indexOf("image/")===0?"image":mime.indexOf("video/")===0?"video":mime.indexOf("audio/")===0?"audio":media?"file":"text";}
function normalizePostMediaStyle(value){var style=value&&typeof value==="object"?value:{},filters=["original","noir","lagos","vintage","warm","cool","bw","cinematic","soft","golden-hour","vivid"],effects=["none","blur","glow","vhs","grain","slow-zoom","shake","mirror","fisheye","sparkle"],crops=["original","square","portrait","story","landscape"],animations=["none","fade","pop","typewriter"],filter=String(style.filter||"original"),effect=String(style.effect||"none"),crop=String(style.crop||"original"),overlayColor=String(style.overlayColor||"white"),overlayAnimation=String(style.overlayAnimation||"none"),strength=Number(style.strength),rotation=Number(style.rotation),speed=Number(style.speed),trimStart=Number(style.trimStart),trimEnd=Number(style.trimEnd),overlayX=Number(style.overlayX),overlayY=Number(style.overlayY),range=function(key,min,max,fallback){var n=Number(style[key]);return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;};if(filters.indexOf(filter)<0)filter="original";if(effects.indexOf(effect)<0)effect="none";if(crops.indexOf(crop)<0)crop="original";if(["white","black"].indexOf(overlayColor)<0)overlayColor="white";if(animations.indexOf(overlayAnimation)<0)overlayAnimation="none";if(!Number.isFinite(strength))strength=100;if([0,90,180,270].indexOf(rotation)<0)rotation=0;if([.5,1,1.5,2].indexOf(speed)<0)speed=1;if(!Number.isFinite(trimStart))trimStart=0;if(!Number.isFinite(trimEnd))trimEnd=0;if(!Number.isFinite(overlayX))overlayX=50;if(!Number.isFinite(overlayY))overlayY=82;return {filter:filter,effect:effect,strength:Math.max(0,Math.min(100,Math.round(strength))),crop:crop,rotation:rotation,flipX:style.flipX===true,speed:speed,brightness:range("brightness",50,150,100),contrast:range("contrast",50,150,100),saturation:range("saturation",0,200,100),warmth:range("warmth",-100,100,0),sharpness:range("sharpness",0,100,0),highlights:range("highlights",-100,100,0),shadows:range("shadows",-100,100,0),overlayText:String(style.overlayText||"").slice(0,160),overlayColor:overlayColor,overlayAnimation:overlayAnimation,overlayX:Math.max(0,Math.min(100,overlayX)),overlayY:Math.max(0,Math.min(100,overlayY)),trimStart:Math.round(Math.max(0,Math.min(3600,trimStart))*10)/10,trimEnd:Math.round(Math.max(0,Math.min(3600,trimEnd))*10)/10};}


var CREATOR_LANES = ["musician","video_creator","designer","writer_educator","brand_business","other"];
var activationEventThrottle = new Map();
function pushActivationEvent(db, ctx, entry) {
  db.rzV2.activationEvents = Array.isArray(db.rzV2.activationEvents) ? db.rzV2.activationEvents : [];
  db.rzV2.activationEvents.push({
    id: ctx.uid("act_"),
    type: entry.type,
    userId: entry.userId || "",
    anonymousId: entry.anonymousId || "",
    postId: entry.postId || "",
    deviceClass: entry.deviceClass || "unknown",
    surface: entry.surface || "unknown",
    createdAt: entry.createdAt || new Date().toISOString()
  });
  if (db.rzV2.activationEvents.length > 10000) {
    db.rzV2.activationEvents.splice(0, db.rzV2.activationEvents.length - 10000);
  }
}
function activationFor(db, user) {
  db.rzV2.creatorActivation = db.rzV2.creatorActivation || {};
  var record = db.rzV2.creatorActivation[user.id] || (db.rzV2.creatorActivation[user.id] = {});
  var posts = (db.rzV2.posts || []).filter(function(post) {
    return post && post.userId === user.id && post.deleted !== true;
  });
  posts.sort(function(a,b) {
    return (Date.parse(a.createdAt || "") || 0) - (Date.parse(b.createdAt || "") || 0);
  });
  if (!record.firstPostAt && posts.length) {
    record.firstPostId = posts[0].id || "";
    record.firstPostAt = posts[0].createdAt || new Date().toISOString();
    record.activatedAt = record.firstPostAt;
  }
  record.publishCount = posts.length;
  record.signupCompletedAt = record.signupCompletedAt || user.createdAt || "";
  return {
    creatorLane: CREATOR_LANES.indexOf(record.creatorLane) >= 0 ? record.creatorLane : "",
    activated: !!record.firstPostAt,
    signupAt: record.signupCompletedAt || "",
    firstPostAt: record.firstPostAt || "",
    firstPostId: record.firstPostId || "",
    publishCount: Number(record.publishCount || 0)
  };
}
function recordSuccessfulPublish(db, user, post, ctx) {
  if (!db || !user || !user.id || !post || !post.id || !ctx) return { isFirst: false, activated: false };
  ensureGrowth(db);
  var record = db.rzV2.creatorActivation[user.id] || (db.rzV2.creatorActivation[user.id] = {});
  var creatorPosts = (db.rzV2.posts || []).filter(function(item) {
    return item && item.userId === user.id && item.deleted !== true;
  }).slice().sort(function(a,b) {
    return (Date.parse(a.createdAt || "") || 0) - (Date.parse(b.createdAt || "") || 0);
  });
  var earliestPost = creatorPosts[0] || post;
  var isFirst = !record.firstPostAt && String(earliestPost.id) === String(post.id);
  // Backfill older creators from their actual earliest published post. A
  // historical account must not be counted as newly activated just because
  // it reaches this endpoint before its first activation read has completed.
  if (!record.firstPostAt) {
    record.firstPostId = earliestPost.id;
    record.firstPostAt = earliestPost.createdAt || post.createdAt || new Date().toISOString();
    record.activatedAt = record.firstPostAt;
  }
  record.publishCount = creatorPosts.length;
  var alreadyRecorded = db.rzV2.activationEvents.some(function(event) {
    return event && event.type === "post_publish_succeeded" && event.postId === post.id;
  });
  if (!alreadyRecorded) {
    pushActivationEvent(db, ctx, {
      type: "post_publish_succeeded",
      userId: user.id,
      postId: post.id,
      createdAt: post.createdAt || new Date().toISOString(),
      surface: "create"
    });
  }
  return { isFirst: isFirst, activated: true, firstPostAt: record.firstPostAt, firstPostId: record.firstPostId };
}
function activationEventAllowed(db, ctx, user, anonymousId, eventType, deviceClass, surface) {
  var now = Date.now(), identity = user ? "u:" + user.id : "a:" + anonymousId;
  var key = identity + ":" + eventType, prior = activationEventThrottle.get(key) || 0;
  if (now - prior < 5000) return false;
  activationEventThrottle.set(key, now);
  if (activationEventThrottle.size > 20000) activationEventThrottle.clear();
  var recent = db.rzV2.activationEvents.filter(function(event) {
    return event && (user ? event.userId === user.id : event.anonymousId === anonymousId) &&
      new Date(event.createdAt || 0).getTime() > now - 60 * 60 * 1000;
  }).length;
  if (recent >= 60) return false;
  if (eventType === "signup_started" && db.rzV2.activationEvents.some(function(event) {
    return event && event.type === eventType && event.anonymousId === anonymousId &&
      new Date(event.createdAt || 0).getTime() > now - 30 * 24 * 60 * 60 * 1000;
  })) return false;
  pushActivationEvent(db, ctx, {
    type: eventType,
    userId: user && user.id || "",
    anonymousId: anonymousId,
    deviceClass: deviceClass,
    surface: surface
  });
  return true;
}

function makePost(db, ctx, user, data) {
  var text = clean(ctx, data.text || data.caption, 4000);
  var mediaUrl = clean(ctx, data.mediaUrl, 1200);
  var attachedMedia=mediaRecordForUrl(db,mediaUrl,user.id);
  if (!text && !mediaUrl && !data.poll) throw new Error("Add text or media before publishing.");
  if (/\/api\/v2\/media\//i.test(mediaUrl) && !attachedMedia) throw new Error("This uploaded media does not belong to your account. Upload it again before publishing.");
  if (blocked([text, mediaUrl])) throw new Error("Adult or sexually explicit content is not allowed on RIZORA.");
  var hashtags = tags(text);
  var post = {
    id: ctx.uid("post_"),
    userId: user.id,
    text: text,
    mediaUrl: mediaUrl,
    mediaId: attachedMedia && attachedMedia.id || "",
    mimeType: attachedMedia && attachedMedia.mimeType || "",
    messageType: mediaTypeFromUrl(mediaUrl,mediaMessageType(attachedMedia)),
    mediaStyle:normalizePostMediaStyle(data.mediaStyle),
    peopleTags:(mediaTypeFromUrl(mediaUrl,mediaMessageType(attachedMedia))==="image"||mediaTypeFromUrl(mediaUrl,mediaMessageType(attachedMedia))==="video")?normalizePeopleTags(db,user.id,data.peopleTags):[],
    aiAssisted: data.aiAssisted === true,
    hashtags: hashtags,
    mentions: [],
    collaboratorIds: Array.isArray(data.collaboratorIds) ? data.collaboratorIds.slice(0, 5) : [],
    poll: data.poll || null,
    createdAt: new Date().toISOString()
  };
  db.rzV2.posts.push(post);
  recordSuccessfulPublish(db,user,post,ctx);
  notifyNewPeopleTags(db,user,post,[]);
  db.rzV2.hashtags = db.rzV2.hashtags || {};
  hashtags.forEach(function(tag) { db.rzV2.hashtags[tag] = Number(db.rzV2.hashtags[tag] || 0) + 1; });
  return post;
}

function postMetrics(db, post) {
  var likes = (db.rzV2.likes || []).filter(function(x) { return x.postId === post.id; }).length;
  var comments = (db.rzV2.comments || []).filter(function(x) { return x.postId === post.id; }).length;
  var saves = (db.rzV2.saves || []).filter(function(x) { return x.postId === post.id; }).length;
  var reposts = (db.rzV2.reposts || []).filter(function(x) { return x.postId === post.id; }).length;
  var pollVotes = (db.rzV2.pollVotes || []).filter(function(x) { return x.postId === post.id; }).length;
  return {likes:likes,comments:comments,saves:saves,reposts:reposts,pollVotes:pollVotes};
}

function decoratePost(db, post) {
  var author = (db.users || []).find(function(x) { return x.id === post.userId; });
  if (!author) return null;
  var attached=mediaRecordForUrl(db,post.mediaUrl,post.userId);
  var collaborators = (post.collaboratorIds || []).map(function(id) {
    return (db.users || []).find(function(x) { return x.id === id; });
  }).filter(Boolean).map(function(user) { return publicUser(db, user); });
  var poll = post.poll ? {
    question: post.poll.question,
    expiresAt: post.poll.expiresAt || null,
    options: (post.poll.options || []).map(function(option) {
      var count = (db.rzV2.pollVotes || []).filter(function(v) { return v.postId === post.id && v.optionId === option.id; }).length;
      return {id:option.id,label:option.label,votes:count};
    })
  } : null;
  return {
    id:post.id,userId:post.userId,text:post.text,mediaUrl:post.mediaUrl,mediaId:post.mediaId||attached&&attached.id||"",mimeType:post.mimeType||attached&&attached.mimeType||"",messageType:post.messageType||mediaMessageType(attached),mediaStyle:normalizePostMediaStyle(post.mediaStyle),aiAssisted:post.aiAssisted===true,
    hashtags:post.hashtags||[],mentions:post.mentions||[],createdAt:post.createdAt,
    author:publicUser(db,author),collaborators:collaborators,poll:poll,peopleTags:decoratePeopleTags(db,post.userId,post.peopleTags),metrics:postMetrics(db,post)
  };
}

function publishDueSchedules(db, ctx) {
  db = db || {};
  db.rzV2 = db.rzV2 || {};
  db.rzV2.schedules = Array.isArray(db.rzV2.schedules)
    ? db.rzV2.schedules
    : [];
  var changed = false, current = Date.now();
  db.rzV2.schedules.forEach(function(schedule) {
    if (schedule.status !== "scheduled") return;
    var due = new Date(schedule.scheduledFor).getTime();
    if (!Number.isFinite(due) || due > current) return;
    var owner = (db.users || []).find(function(u) { return u.id === schedule.userId; });
    if (!owner || !activeUser(owner)) {
      schedule.status="cancelled";schedule.updatedAt=new Date().toISOString();changed=true;return;
    }
    try {
      var post=makePost(db,ctx,owner,schedule.content||{});
      schedule.status="published";schedule.publishedPostId=post.id;schedule.publishedAt=new Date().toISOString();schedule.updatedAt=new Date().toISOString();changed=true;
    } catch(error) {
      schedule.status="failed";schedule.error=error.message;schedule.updatedAt=new Date().toISOString();changed=true;
    }
  });
  if (changed) ctx.saveDB(db);
}

function csvCell(value) {
  return '"' + String(value == null ? "" : value).replace(/"/g,'""') + '"';
}


function momentumTimeZone(value) {
  var zone = String(value || "UTC").trim().slice(0, 80) || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date());
    return zone;
  } catch (_) {
    return "UTC";
  }
}
function momentumLocalDateKey(value, formatter) {
  var date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  var fields = {};
  formatter.formatToParts(date).forEach(function(part) { fields[part.type] = part.value; });
  if (!fields.year || !fields.month || !fields.day) return "";
  return fields.year + "-" + fields.month + "-" + fields.day;
}
function momentumWeekKeyFromDateKey(dateKey) {
  var date = new Date(String(dateKey || "") + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
function shiftMomentumDateKey(dateKey, days) {
  var date = new Date(String(dateKey || "") + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + Number(days || 0));
  return date.toISOString().slice(0, 10);
}
function normalizeWeeklyPostTarget(value) {
  var target = Number(value);
  return Number.isInteger(target) && target >= 1 && target <= 7 ? target : 3;
}
function buildCreatorMomentum(db, user, nowValue, timeZoneValue) {
  db = db || {};
  db.rzV2 = db.rzV2 || {};
  db.rzV2.creatorMomentum = db.rzV2.creatorMomentum && typeof db.rzV2.creatorMomentum === "object"
    ? db.rzV2.creatorMomentum
    : {};
  var now = nowValue == null ? new Date() : new Date(nowValue);
  if (!Number.isFinite(now.getTime())) now = new Date();
  var timeZone = momentumTimeZone(timeZoneValue);
  var formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone, year: "numeric", month: "2-digit", day: "2-digit"
  });
  var currentDateKey = momentumLocalDateKey(now, formatter);
  var currentWeekKey = momentumWeekKeyFromDateKey(currentDateKey);
  var previousWeekKey = shiftMomentumDateKey(currentWeekKey, -7);
  var weeklyPosts = Object.create(null);
  var ownPosts = (db.rzV2.posts || []).filter(function(post) {
    if (!post || post.userId !== user.id || post.deleted === true) return false;
    var created = new Date(post.createdAt || "").getTime();
    return Number.isFinite(created) && created <= now.getTime();
  });
  ownPosts.forEach(function(post) {
    var dayKey = momentumLocalDateKey(post.createdAt, formatter);
    var weekKey = momentumWeekKeyFromDateKey(dayKey);
    if (!weekKey) return;
    if (!weeklyPosts[weekKey]) weeklyPosts[weekKey] = [];
    weeklyPosts[weekKey].push(post);
  });
  function aggregate(posts) {
    var interactions = 0, activeDays = Object.create(null), top = null;
    (posts || []).forEach(function(post) {
      var metrics = postMetrics(db, post);
      var score = metrics.likes + metrics.comments * 2 + metrics.saves * 2 +
        metrics.reposts * 3 + metrics.pollVotes;
      interactions += metrics.likes + metrics.comments + metrics.saves +
        metrics.reposts + metrics.pollVotes;
      var dayKey = momentumLocalDateKey(post.createdAt, formatter);
      if (dayKey) activeDays[dayKey] = true;
      if (!top || score > top.engagementScore) {
        top = {
          id: post.id,
          text: String(post.text || "").slice(0, 180),
          engagementScore: score,
          metrics: metrics
        };
      }
    });
    return {
      posts: (posts || []).length,
      interactions: interactions,
      activeDays: Object.keys(activeDays).length,
      topPost: top
    };
  }
  var current = aggregate(weeklyPosts[currentWeekKey] || []);
  var previous = aggregate(weeklyPosts[previousWeekKey] || []);
  var record = db.rzV2.creatorMomentum[user.id] || {};
  var target = normalizeWeeklyPostTarget(record.weeklyPostTarget);
  var streakCursor = current.posts > 0 ? currentWeekKey : previousWeekKey;
  var streakWeeks = 0;
  for (var i = 0; i < 104; i += 1) {
    if (!weeklyPosts[streakCursor] || !weeklyPosts[streakCursor].length) break;
    streakWeeks += 1;
    streakCursor = shiftMomentumDateKey(streakCursor, -7);
  }
  return {
    timeZone: timeZone,
    week: {
      key: currentWeekKey,
      start: currentWeekKey,
      end: shiftMomentumDateKey(currentWeekKey, 6)
    },
    goal: { weeklyPosts: target },
    progress: {
      posts: current.posts,
      interactions: current.interactions,
      activeDays: current.activeDays,
      remaining: Math.max(0, target - current.posts),
      percent: Math.min(100, Math.round(current.posts * 100 / target))
    },
    streak: {
      weeks: streakWeeks,
      currentWeekActive: current.posts > 0,
      atRisk: current.posts === 0 && streakWeeks > 0
    },
    lastWeek: {
      start: previousWeekKey,
      posts: previous.posts,
      interactions: previous.interactions
    },
    topPost: current.topPost
  };
}


function ensureMessageCollections(db) {
  db.rzV2 = db.rzV2 || {};
  db.rzV2.messages = Array.isArray(db.rzV2.messages) ? db.rzV2.messages : [];
  db.rzV2.conversations = Array.isArray(db.rzV2.conversations) ? db.rzV2.conversations : [];
  db.rzV2.groups = Array.isArray(db.rzV2.groups) ? db.rzV2.groups : [];
  db.rzV2.blocks = Array.isArray(db.rzV2.blocks) ? db.rzV2.blocks : [];
  db.rzV2.chatStreaks = db.rzV2.chatStreaks && typeof db.rzV2.chatStreaks === "object" ? db.rzV2.chatStreaks : {};
}

function updateInboxStreak(db, a, b) {
  db.rzV2.chatStreaks = db.rzV2.chatStreaks || {};
  var key = [a, b].sort().join(":");
  var today = new Date().toISOString().slice(0, 10);
  var state = db.rzV2.chatStreaks[key] || {count:0};
  if (state.activeDate !== today) { state.activeDate = today; state.activeSenders = []; }
  state.activeSenders = Array.isArray(state.activeSenders) ? state.activeSenders : [];
  if (state.activeSenders.indexOf(a) < 0) state.activeSenders.push(a);
  if (state.activeSenders.indexOf(a) >= 0 && state.activeSenders.indexOf(b) >= 0 && state.lastCompletedDate !== today) {
    var yesterday = new Date(Date.parse(today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
    state.count = state.lastCompletedDate === yesterday ? Number(state.count || 0) + 1 : 1;
    state.lastCompletedDate = today;
  }
  state.last = Date.now();
  db.rzV2.chatStreaks[key] = state;
  return state;
}

function inboxMessageFrom(message) {
  return String(message && (message.fromUserId || message.from) || "");
}
function inboxMessageTo(message) {
  return String(message && (message.toUserId || message.to) || "");
}
function inboxMessageType(message) {
  var type = String(message && (message.messageType || message.type) || "").toLowerCase();
  if (type) return type;
  var mime = String(message && message.mimeType || "").toLowerCase();
  if (mime.indexOf("image/") === 0) return "image";
  if (mime.indexOf("video/") === 0) return "video";
  if (mime.indexOf("audio/") === 0) return "voice";
  return message && message.mediaUrl ? "file" : "text";
}
function inboxBlocked(db, a, b) {
  return (db.rzV2.blocks || []).some(function(row) {
    return (row.userId === a && row.targetUserId === b) ||
      (row.userId === b && row.targetUserId === a);
  });
}
function inboxMemberProfiles(db, ids) {
  return ids.map(function(id) {
    return publicUser(db, (db.users || []).find(function(candidate) { return candidate.id === id; }));
  }).filter(Boolean);
}
function inboxMessageView(db, message, viewerId, counterpartId, isGroup) {
  var fromId = inboxMessageFrom(message);
  var toId = inboxMessageTo(message);
  var readBy = Array.isArray(message.readBy) ? message.readBy.slice() : [];
  var sender = (db.users || []).find(function(candidate) { return candidate.id === fromId; });
  var read = message.read === true || (counterpartId && fromId === viewerId && readBy.indexOf(counterpartId) >= 0);
  return {
    id: String(message.id || ""),
    fromUserId: fromId,
    toUserId: toId,
    sender: isGroup ? publicUser(db, sender) : undefined,
    text: String(message.text || ""),
    mediaUrl: String(message.mediaUrl || ""),
    mimeType: String(message.mimeType || ""),
    messageType: inboxMessageType(message),
    replyTo: message.replyTo || null,
    createdAt: message.createdAt || new Date(0).toISOString(),
    read: read,
    deliveredAt: message.deliveredAt || null,
    readBy: readBy,
    sharedPostId: message.sharedPostId || null
  };
}

async function handleInboxMessageRoutes(ctx, user, path, method) {
  var db = ctx.db, res = ctx.res;
  if (!path.startsWith("/api/v2/messages")) return false;
  ensureMessageCollections(db);
  if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
  if (!activeUser(user)) { ctx.sendError(res, 403, "Your account cannot use messages right now."); return true; }

  if (path === "/api/v2/messages" && method === "GET") {
    var conversations = [];
    var directIds = new Set();
    (db.rzV2.conversations || []).forEach(function(conversation) {
      var members = Array.isArray(conversation.members) ? conversation.members : [];
      if (conversation.groupId || (db.rzV2.groups || []).some(function(group) { return group.id === conversation.id; })) return;
      if (members.length === 2 && members.indexOf(user.id) >= 0) {
        var otherId = members.find(function(id) { return id !== user.id; });
        if (otherId && !inboxBlocked(db, user.id, otherId)) directIds.add(otherId);
      }
    });
    db.rzV2.messages.forEach(function(message) {
      if (message.groupId) return;
      var fromId = inboxMessageFrom(message), toId = inboxMessageTo(message);
      if (fromId === user.id && toId) directIds.add(toId);
      if (toId === user.id && fromId) directIds.add(fromId);
    });
    directIds.forEach(function(otherId) {
      var other = (db.users || []).find(function(candidate) {
        return candidate.id === otherId && candidate.status === "active";
      });
      if (!other || inboxBlocked(db, user.id, otherId)) return;
      var pairMessages = db.rzV2.messages.filter(function(message) {
        if (message.groupId) return false;
        var fromId = inboxMessageFrom(message), toId = inboxMessageTo(message);
        return (fromId === user.id && toId === otherId) || (fromId === otherId && toId === user.id);
      }).sort(function(a, b) { return Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0); });
      var latest = pairMessages[pairMessages.length - 1] || null;
      var unread = pairMessages.filter(function(message) {
        return inboxMessageTo(message) === user.id &&
          message.read !== true &&
          (!Array.isArray(message.readBy) || message.readBy.indexOf(user.id) < 0);
      }).length;
      var profile = publicUser(db, other);
      conversations.push({
        id: "direct:" + otherId, otherUserId: otherId, type: "direct", isGroup: false,
        user: profile, lastText: latest ? (String(latest.text || "").trim() || ({image:"Photo",video:"Video",voice:"Voice message",audio:"Audio",file:"Attachment"}[inboxMessageType(latest)] || "Message")) : "",
        lastAt: latest && latest.createdAt || "", unread: unread
      });
    });

    (db.rzV2.groups || []).forEach(function(group) {
      var members = Array.isArray(group.members) ? group.members : [];
      if (members.indexOf(user.id) < 0) return;
      var groupMessages = db.rzV2.messages.filter(function(message) { return message.groupId === group.id; })
        .sort(function(a, b) { return Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0); });
      var latest = groupMessages[groupMessages.length - 1] || null;
      var unread = groupMessages.filter(function(message) {
        return inboxMessageFrom(message) !== user.id &&
          (!Array.isArray(message.readBy) || message.readBy.indexOf(user.id) < 0);
      }).length;
      var profiles = inboxMemberProfiles(db, members);
      conversations.push({
        id: group.id, otherUserId: group.id, type: "group", isGroup: true,
        group: {id: group.id, name: String(group.name || "Group"), owner: group.owner || "", members: members.slice(), memberProfiles: profiles},
        user: {id: group.id, username: "", publicUsername: "", displayName: String(group.name || "Group"), avatarUrl: group.avatarUrl || ""},
        lastText: latest ? (String(latest.text || "").trim() || ({image:"Photo",video:"Video",voice:"Voice message",audio:"Audio",file:"Attachment"}[inboxMessageType(latest)] || "Message")) : "New group · start the conversation",
        lastAt: latest && latest.createdAt || group.createdAt || "", unread: unread,
        membersCount: members.length
      });
    });

    conversations.sort(function(a, b) {
      var aTime = Date.parse(a.lastAt || 0) || Date.parse(a.createdAt || 0) || 0;
      var bTime = Date.parse(b.lastAt || 0) || Date.parse(b.createdAt || 0) || 0;
      return bTime - aTime;
    });
    ctx.sendJSON(res, 200, {success: true, conversations: conversations});
    return true;
  }

  if (path === "/api/v2/messages/groups" && method === "POST") {
    var groupBody;
    try { groupBody = await readBody(ctx.req); }
    catch (error) { ctx.sendError(res, 400, error.message); return true; }
    var groupName = clean(ctx, groupBody.name, 80);
    var requested = Array.isArray(groupBody.members) ? groupBody.members : [];
    var memberIds = [user.id];
    for (var index = 0; index < requested.length && memberIds.length < 100; index += 1) {
      var candidate = findUser(db, requested[index]);
      if (!candidate || candidate.status !== "active") {
        ctx.sendError(res, 404, "One or more invited creators could not be found."); return true;
      }
      if (inboxBlocked(db, user.id, candidate.id)) {
        ctx.sendError(res, 403, "A group member is unavailable because of a block setting."); return true;
      }
      if (memberIds.indexOf(candidate.id) < 0) memberIds.push(candidate.id);
    }
    if (!groupName) { ctx.sendError(res, 400, "Add a name for this group."); return true; }
    if (memberIds.length < 2) { ctx.sendError(res, 400, "Add at least one other creator."); return true; }
    var createdAt = new Date().toISOString();
    var group = {id:ctx.uid("group_"),owner:user.id,name:groupName,members:memberIds,createdAt:createdAt};
    db.rzV2.groups.push(group);
    db.rzV2.conversations.push({id:group.id,groupId:group.id,members:memberIds.slice(),createdAt:createdAt});
    db.notifications = db.notifications || [];
    memberIds.filter(function(id) { return id !== user.id; }).forEach(function(id) {
      db.notifications.push({id:ctx.uid("notif_"),userId:id,title:"Added to a RIZORA group",message:"@"+String(user.username || "creator")+" added you to "+groupName+".",type:"message",read:false,createdAt:createdAt});
    });
    ctx.saveDB(db);
    ctx.sendJSON(res, 201, {success:true,group:group});
    return true;
  }

  if (path === "/api/v2/messages/share") return false;

  var targetMatch = path.match(/^\/api\/v2\/messages\/([^/]+)(?:\/typing)?\/?$/);
  if (!targetMatch) return false;
  var target = "";
  try { target = decodeURIComponent(targetMatch[1]); } catch (_) { ctx.sendError(res,400,"That conversation link is invalid."); return true; }
  if (!target || target.length > 180) { ctx.sendError(res,400,"That conversation is invalid."); return true; }

  var group = (db.rzV2.groups || []).find(function(item) { return item.id === target && Array.isArray(item.members) && item.members.indexOf(user.id) >= 0; });
  if (method === "POST" && /\/typing\/?$/.test(path)) {
    var typingBody;
    try { typingBody = await readBody(ctx.req); }
    catch (error) { ctx.sendError(res,400,error.message); return true; }
    if (!group) {
      var typingRecipient = findUser(db,target);
      if (!typingRecipient || typingRecipient.status !== "active" || typingRecipient.id === user.id || inboxBlocked(db,user.id,typingRecipient.id)) {
        ctx.sendError(res,404,"Conversation not found."); return true;
      }
    }
    db.rzV2.chatTyping = db.rzV2.chatTyping || {};
    db.rzV2.chatTyping[user.id] = {conversationId:target,active:typingBody.active === true,updatedAt:new Date().toISOString()};
    ctx.saveDB(db);
    var typingMembers = group ? group.members : [target];
    var typing = typingMembers.filter(function(id) { return id !== user.id; }).map(function(id) {
      var record = db.rzV2.chatTyping[id];
      return {userId:id,active:!!(record && record.conversationId === target && record.active && Date.now() - Date.parse(record.updatedAt || 0) < 8000)};
    });
    ctx.sendJSON(res,200,{success:true,typing:typing});
    return true;
  }

  if (method === "GET") {
    var memberIds, isGroup = !!group, other = null;
    if (isGroup) {
      memberIds = group.members.slice();
    } else {
      other = findUser(db, target);
      if (!other || other.status !== "active" || other.id === user.id || inboxBlocked(db,user.id,other.id)) {
        ctx.sendError(res,404,"Conversation not found."); return true;
      }
      memberIds = [user.id,other.id];
    }
    var conversation = db.rzV2.conversations.find(function(item) {
      var members = Array.isArray(item.members) ? item.members : [];
      return isGroup ? (item.groupId === group.id || item.id === group.id) :
        (!item.groupId && members.length === 2 && members.indexOf(user.id) >= 0 && members.indexOf(other.id) >= 0);
    });
    if (!conversation && !isGroup) {
      conversation = {id:ctx.uid("conversation_"),members:memberIds.slice(),createdAt:new Date().toISOString()};
      db.rzV2.conversations.push(conversation);
      ctx.saveDB(db);
    }
    var thread = db.rzV2.messages.filter(function(message) {
      if (isGroup) return message.groupId === group.id;
      if (message.groupId) return false;
      var fromId = inboxMessageFrom(message),toId = inboxMessageTo(message);
      return (fromId === user.id && toId === other.id) || (fromId === other.id && toId === user.id);
    }).slice(-200);
    var changed = false;
    thread.forEach(function(message) {
      if (inboxMessageFrom(message) !== user.id) {
        message.readBy = Array.isArray(message.readBy) ? message.readBy : [];
        if (message.readBy.indexOf(user.id) < 0) { message.readBy.push(user.id); changed = true; }
      }
    });
    if (changed) ctx.saveDB(db);
    var views = thread.map(function(message) { return inboxMessageView(db,message,user.id,isGroup?null:other.id,isGroup); });
    if (isGroup) {
      ctx.sendJSON(res,200,{success:true,isGroup:true,group:{id:group.id,name:group.name||"Group",owner:group.owner||"",members:group.members.slice(),memberProfiles:inboxMemberProfiles(db,group.members)},user:null,messages:views,streak:null});
    } else {
      var directStreakKey = [user.id,other.id].sort().join(":");
      ctx.sendJSON(res,200,{success:true,isGroup:false,user:publicUser(db,other),messages:views,streak:db.rzV2.chatStreaks[directStreakKey]||{count:0},otherUserIsTyping:false});
    }
    return true;
  }

  if (method === "POST") {
    var messageBody;
    try { messageBody = await readBody(ctx.req); }
    catch (error) { ctx.sendError(res,400,error.message); return true; }
    var text = clean(ctx,messageBody.text,2000);
    var mediaId = String(messageBody.mediaId || "").trim();
    var media = mediaId ? ((db.rzV2.media || []).find(function(item) { return item && item.id === mediaId && item.ownerId === user.id; }) || null) : null;
    if (mediaId && !media) { ctx.sendError(res,404,"Message media not found or is not owned by your account."); return true; }
    if (!text && !media) { ctx.sendError(res,400,"Add a message or attachment before sending."); return true; }
    if (blocked(text)) { ctx.sendError(res,422,"That message is not allowed."); return true; }
    var recipient = group ? null : findUser(db,target);
    if (!group && (!recipient || recipient.status !== "active" || recipient.id === user.id || inboxBlocked(db,user.id,recipient.id))) {
      ctx.sendError(res,404,"Conversation not found."); return true;
    }
    if (group && group.members.indexOf(user.id) < 0) { ctx.sendError(res,403,"You are not a member of this group."); return true; }
    var parent = messageBody.replyTo ? db.rzV2.messages.find(function(item) {
      return item.id === String(messageBody.replyTo) && (group ? item.groupId === group.id : !item.groupId && ((inboxMessageFrom(item) === user.id && inboxMessageTo(item) === recipient.id) || (inboxMessageFrom(item) === recipient.id && inboxMessageTo(item) === user.id)));
    }) : null;
    if (messageBody.replyTo && !parent) { ctx.sendError(res,404,"The message you are replying to is no longer available."); return true; }
    var now = new Date().toISOString();
    var message = {
      id:ctx.uid("msg_"),fromUserId:user.id,toUserId:recipient ? recipient.id : null,
      from:user.id,to:recipient ? recipient.id : null,groupId:group ? group.id : null,
      text:text,mediaId:media ? media.id : null,mediaUrl:media ? String(media.url || "") : "",mimeType:media ? String(media.mimeType || "") : "",
      messageType:media ? (["image","video","voice","audio","file"].indexOf(String(messageBody.messageType || messageBody.type || "").toLowerCase()) >= 0 ? String(messageBody.messageType || messageBody.type).toLowerCase() : mediaMessageType(media)) : "text",
      type:media ? (["image","video","voice","audio","file"].indexOf(String(messageBody.messageType || messageBody.type || "").toLowerCase()) >= 0 ? String(messageBody.messageType || messageBody.type).toLowerCase() : mediaMessageType(media)) : "text",
      replyTo:parent ? parent.id : null,read:false,readBy:[user.id],reactions:{},createdAt:now
    };
    db.rzV2.messages.push(message);
    var updatedStreak = null;
    if (!group) {
      updatedStreak = updateInboxStreak(db,user.id,recipient.id);
      var directConversation = db.rzV2.conversations.find(function(item) {
        var members = Array.isArray(item.members) ? item.members : [];
        return !item.groupId && members.length === 2 && members.indexOf(user.id) >= 0 && members.indexOf(recipient.id) >= 0;
      });
      if (!directConversation) db.rzV2.conversations.push({id:ctx.uid("conversation_"),members:[user.id,recipient.id],createdAt:now});
    }
    db.notifications = db.notifications || [];
    (group ? group.members.filter(function(id) { return id !== user.id; }) : [recipient.id]).forEach(function(id) {
      db.notifications.push({id:ctx.uid("notif_"),userId:id,title:group ? group.name : "New message",message:"@"+String(user.username || "creator")+" sent you a message.",type:"message",read:false,createdAt:now});
    });
    ctx.saveDB(db);
    ctx.sendJSON(res,201,{success:true,message:inboxMessageView(db,message,user.id,recipient&&recipient.id,!!group),streak:updatedStreak||null});
    return true;
  }

  ctx.sendError(res,405,"This message action is not supported.");
  return true;
}

async function handleRizoraGrowth(ctx) {
  var db=ctx.db,req=ctx.req,res=ctx.res,user=ctx.getCurrentUser(db,req);
  var url=new URL(req.url,"http://rizora.local"),path=url.pathname,method=String(req.method||"GET").toUpperCase();
  var momentumNow = ctx.now == null ? Date.now() : Number(ctx.now);
  if (!Number.isFinite(momentumNow)) momentumNow = Date.now();
  ensureGrowth(db);publishDueSchedules(db,ctx);
  if (await handleInboxMessageRoutes(ctx,user,path,method)) return true;


  if (path === "/api/v2/growth/momentum" && method === "GET") {
    if (!user) { ctx.sendError(res, 401, "Authentication required."); return true; }
    var momentumTimeZoneQuery = url.searchParams.get("timezone") || "UTC";
    ctx.sendJSON(res, 200, Object.assign({ success: true },
      buildCreatorMomentum(db, user, momentumNow, momentumTimeZoneQuery)));
    return true;
  }

  if (path === "/api/v2/growth/momentum" && method === "PATCH") {
    if (!user || !activeUser(user)) {
      ctx.sendError(res, 403, "Your account cannot update creator goals right now.");
      return true;
    }
    var momentumBody = await readBody(req);
    var weeklyPostTarget = Number(momentumBody.weeklyPostTarget);
    if (!Number.isInteger(weeklyPostTarget) || weeklyPostTarget < 1 || weeklyPostTarget > 7) {
      ctx.sendError(res, 400, "Choose a weekly post goal between 1 and 7.");
      return true;
    }
    var momentumRecord = db.rzV2.creatorMomentum[user.id] ||
      (db.rzV2.creatorMomentum[user.id] = {});
    momentumRecord.weeklyPostTarget = weeklyPostTarget;
    momentumRecord.updatedAt = new Date().toISOString();
    ctx.saveDB(db);
    ctx.sendJSON(res, 200, Object.assign({ success: true },
      buildCreatorMomentum(db, user, momentumNow, momentumBody.timezone || "UTC")));
    return true;
  }

  if (path === "/api/v2/activation" && method === "GET") {
    if (!user) { ctx.sendError(res,401,"Authentication required."); return true; }
    var anonymousId = String(url.searchParams.get("anonymousId") || "").slice(0,80),changed=false;
    if (anonymousId && !/^[a-zA-Z0-9_-]{16,80}$/.test(anonymousId)) anonymousId = "";
    var priorActivation = JSON.stringify(db.rzV2.creatorActivation[user.id] || null);
    var activation = activationFor(db,user);
    if (JSON.stringify(db.rzV2.creatorActivation[user.id] || null) !== priorActivation) changed=true;
    if (anonymousId) {
      db.rzV2.activationEvents.forEach(function(event) {
        if (event && event.type === "signup_started" && event.anonymousId === anonymousId && !event.userId) {
          event.userId = user.id;changed=true;
        }
      });
    }
    var signupEventExists = db.rzV2.activationEvents.some(function(event) {
      return event && event.type === "signup_completed" && event.userId === user.id;
    });
    if (!signupEventExists) {
      pushActivationEvent(db,ctx,{type:"signup_completed",userId:user.id,anonymousId:anonymousId,createdAt:activation.signupAt || new Date().toISOString(),surface:"auth"});
      changed=true;
    }
    if(changed)ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,activation:activation});
    return true;
  }

  if (path === "/api/v2/activation" && method === "PATCH") {
    if (!user || !activeUser(user)) { ctx.sendError(res,403,"Your account cannot update onboarding right now."); return true; }
    var laneBody = await readBody(req), lane = String(laneBody.creatorLane || "").trim();
    if (CREATOR_LANES.indexOf(lane) < 0) { ctx.sendError(res,400,"Choose a valid creator category."); return true; }
    var laneRecord = db.rzV2.creatorActivation[user.id] || (db.rzV2.creatorActivation[user.id] = {});
    laneRecord.creatorLane = lane;
    laneRecord.updatedAt = new Date().toISOString();
    pushActivationEvent(db,ctx,{type:"onboarding_lane_selected",userId:user.id,surface:"onboarding"});
    ctx.saveDB(db);
    ctx.sendJSON(res,200,{success:true,activation:activationFor(db,user)});
    return true;
  }

  if (path === "/api/v2/activation/events" && method === "POST") {
    var eventBody = await readBody(req);
    var eventType = String(eventBody.event || "");
    var allowedEvents = ["signup_started","composer_opened","post_publish_started","post_publish_failed"];
    if (allowedEvents.indexOf(eventType) < 0) { ctx.sendError(res,400,"That activation event is not supported."); return true; }
    var eventAnonymousId = String(eventBody.anonymousId || "").slice(0,80);
    if (eventAnonymousId && !/^[a-zA-Z0-9_-]{16,80}$/.test(eventAnonymousId)) eventAnonymousId = "";
    if (eventType === "signup_started" && !eventAnonymousId) { ctx.sendError(res,400,"A valid session identifier is required."); return true; }
    if (eventType !== "signup_started" && !user) { ctx.sendError(res,401,"Authentication required."); return true; }
    var eventDeviceClass = ["mobile","tablet","desktop","unknown"].indexOf(eventBody.deviceClass) >= 0 ? eventBody.deviceClass : "unknown";
    var eventSurface = ["landing","auth","create","unknown"].indexOf(eventBody.surface) >= 0 ? eventBody.surface : "unknown";
    var accepted = activationEventAllowed(db,ctx,user,eventAnonymousId,eventType,eventDeviceClass,eventSurface);
    if (accepted) ctx.saveDB(db);
    ctx.sendJSON(res,accepted?202:200,{success:true,accepted:accepted});
    return true;
  }

  if(path==="/api/v2/drafts"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var drafts=db.rzV2.drafts.filter(function(d){return d.userId===user.id;}).slice().sort(function(a,b){return new Date(b.updatedAt)-new Date(a.updatedAt);}).slice(0,100);
    ctx.sendJSON(res,200,{success:true,drafts:drafts});return true;
  }
  if(path==="/api/v2/drafts"&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot save creator content right now.");return true;}
    var b=await readBody(req),title=clean(ctx,b.title,160),text=clean(ctx,b.text||b.caption,4000),mediaUrl=clean(ctx,b.mediaUrl,1200);
    var pollQuestion=clean(ctx,b.pollQuestion,240),pollOptions=(Array.isArray(b.pollOptions)?b.pollOptions:[]).map(function(option){return clean(ctx,option,120);}).filter(Boolean).slice(0,4);
    if(blocked([title,text,mediaUrl,pollQuestion].concat(pollOptions))){ctx.sendError(res,422,"That draft content is not allowed.");return true;}
    var requestedDraftId=clean(ctx,b.id,160),draft=requestedDraftId?db.rzV2.drafts.find(function(item){return item.id===requestedDraftId&&item.userId===user.id;}):null;
    // A locally cached draft can outlive a manually deleted server copy. Recreate
    // it as a new account draft instead of trapping the creator in a 404 loop.
    if(requestedDraftId&&!draft)requestedDraftId="";
    var nowIso=new Date().toISOString(),isNewDraft=!draft;
    if(!draft){draft={id:ctx.uid("draft_"),userId:user.id,createdAt:nowIso};db.rzV2.drafts.push(draft);}
    draft.title=title||"Untitled draft";draft.text=text;draft.mediaUrl=mediaUrl;
    draft.mediaStyle=normalizePostMediaStyle(b.mediaStyle);
    draft.peopleTags=Array.isArray(b.peopleTags)?b.peopleTags.slice(0,10):[];
    draft.pollQuestion=pollQuestion;draft.pollOptions=pollOptions;draft.collab=clean(ctx,b.collab,80);draft.scheduledFor=clean(ctx,b.scheduledFor,80);
    draft.updatedAt=nowIso;
    ctx.saveDB(db);ctx.sendJSON(res,isNewDraft?201:200,{success:true,draft:draft});return true;
  }
  var draftMatch=path.match(/^\/api\/v2\/drafts\/([^/]+)$/);
  if(draftMatch&&(method==="PATCH"||method==="DELETE")){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot edit creator content right now.");return true;}
    var draft=db.rzV2.drafts.find(function(d){return d.id===draftMatch[1]&&d.userId===user.id;});
    if(!draft){ctx.sendError(res,404,"Draft not found.");return true;}
    if(method==="DELETE"){db.rzV2.drafts.splice(db.rzV2.drafts.indexOf(draft),1);ctx.saveDB(db);ctx.sendJSON(res,200,{success:true});return true;}
    var dbb=await readBody(req);
    if(dbb.title!=null)draft.title=clean(ctx,dbb.title,160);
    if(dbb.text!=null)draft.text=clean(ctx,dbb.text,4000);
    if(dbb.mediaUrl!=null)draft.mediaUrl=clean(ctx,dbb.mediaUrl,1200);
    if(dbb.mediaStyle!=null)draft.mediaStyle=normalizePostMediaStyle(dbb.mediaStyle);
    if(dbb.peopleTags!=null)draft.peopleTags=Array.isArray(dbb.peopleTags)?dbb.peopleTags.slice(0,10):[];
    if(dbb.pollQuestion!=null)draft.pollQuestion=clean(ctx,dbb.pollQuestion,240);
    if(dbb.pollOptions!=null)draft.pollOptions=(Array.isArray(dbb.pollOptions)?dbb.pollOptions:[]).map(function(option){return clean(ctx,option,120);}).filter(Boolean).slice(0,4);
    if(dbb.collab!=null)draft.collab=clean(ctx,dbb.collab,80);
    if(dbb.scheduledFor!=null)draft.scheduledFor=clean(ctx,dbb.scheduledFor,80);
    if(blocked([draft.title,draft.text,draft.mediaUrl,draft.pollQuestion].concat(draft.pollOptions||[]))){ctx.sendError(res,422,"That draft content is not allowed.");return true;}
    draft.updatedAt=new Date().toISOString();ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,draft:draft});return true;
  }
  var draftPublish=path.match(/^\/api\/v2\/drafts\/([^/]+)\/publish$/);
  if(draftPublish&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot publish creator content right now.");return true;}
    var draftToPublish=db.rzV2.drafts.find(function(d){return d.id===draftPublish[1]&&d.userId===user.id;});
    if(!draftToPublish){ctx.sendError(res,404,"Draft not found.");return true;}
    try{var published=makePost(db,ctx,user,draftToPublish);db.rzV2.drafts.splice(db.rzV2.drafts.indexOf(draftToPublish),1);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,post:decoratePost(db,published)});}
    catch(error){ctx.sendError(res,422,error.message);}
    return true;
  }

  if(path==="/api/v2/schedules"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var schedules=db.rzV2.schedules.filter(function(s){return s.userId===user.id;}).slice().sort(function(a,b){return new Date(a.scheduledFor)-new Date(b.scheduledFor);}).slice(0,100);
    ctx.sendJSON(res,200,{success:true,schedules:schedules});return true;
  }
  if(path==="/api/v2/schedules"&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot schedule creator content right now.");return true;}
    var sb=await readBody(req),scheduledFor=clean(ctx,sb.scheduledFor,80),when=new Date(scheduledFor);
    if(!Number.isFinite(when.getTime())){ctx.sendError(res,400,"Choose a valid publish time.");return true;}
    if(when.getTime()<=Date.now()+30000){ctx.sendError(res,400,"Choose a future publish time.");return true;}
    if(when.getTime()>Date.now()+90*24*60*60*1000){ctx.sendError(res,400,"Schedules can be up to 90 days ahead.");return true;}
    var content={text:clean(ctx,sb.text||sb.caption,4000),mediaUrl:clean(ctx,sb.mediaUrl,1200),mediaStyle:normalizePostMediaStyle(sb.mediaStyle),peopleTags:Array.isArray(sb.peopleTags)?sb.peopleTags.slice(0,10):[]};
    if(!content.text&&!content.mediaUrl){ctx.sendError(res,400,"Add text or media before scheduling.");return true;}
    if(blocked([content.text,content.mediaUrl])){ctx.sendError(res,422,"That scheduled content is not allowed.");return true;}
    var schedule={id:ctx.uid("schedule_"),userId:user.id,scheduledFor:new Date(when).toISOString(),status:"scheduled",content:content,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    db.rzV2.schedules.push(schedule);ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,schedule:schedule});return true;
  }
  var schedulePublish=path.match(/^\/api\/v2\/schedules\/([^/]+)\/publish$/);
  if(schedulePublish&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot publish creator content right now.");return true;}
    var scheduleToPublish=db.rzV2.schedules.find(function(s){return s.id===schedulePublish[1]&&s.userId===user.id;});
    if(!scheduleToPublish){ctx.sendError(res,404,"Schedule not found.");return true;}
    if(scheduleToPublish.status!=="scheduled"){ctx.sendError(res,409,"This schedule is no longer pending.");return true;}
    try{var manualPost=makePost(db,ctx,user,scheduleToPublish.content||{});scheduleToPublish.status="published";scheduleToPublish.publishedPostId=manualPost.id;scheduleToPublish.publishedAt=new Date().toISOString();scheduleToPublish.updatedAt=new Date().toISOString();ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,post:decoratePost(db,manualPost),schedule:scheduleToPublish});}
    catch(error){ctx.sendError(res,422,error.message);}
    return true;
  }

  if(path==="/api/v2/polls"&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot publish polls right now.");return true;}
    var pollBody=await readBody(req),question=clean(ctx,pollBody.question,240),optionsInput=Array.isArray(pollBody.options)?pollBody.options:[];
    var options=optionsInput.map(function(label,index){return{id:"option_"+(index+1),label:clean(ctx,label,120)};}).filter(function(option){return option.label;}).slice(0,4);
    if(!question||options.length<2){ctx.sendError(res,400,"A poll needs a question and at least two options.");return true;}
    if(blocked([question].concat(options.map(function(o){return o.label;})))){ctx.sendError(res,422,"That poll content is not allowed.");return true;}
    var pollPost=makePost(db,ctx,user,{text:clean(ctx,pollBody.text||"",4000),mediaUrl:clean(ctx,pollBody.mediaUrl||"",1200),mediaStyle:pollBody.mediaStyle,peopleTags:pollBody.peopleTags,poll:{question:question,options:options,expiresAt:pollBody.expiresAt?new Date(pollBody.expiresAt).toISOString():null}});
    ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,post:decoratePost(db,pollPost)});return true;
  }
  var pollVote=path.match(/^\/api\/v2\/polls\/([^/]+)\/vote$/);
  if(pollVote&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot vote right now.");return true;}
    var targetPost=db.rzV2.posts.find(function(p){return p.id===pollVote[1]&&p.poll;});
    if(!targetPost){ctx.sendError(res,404,"Poll not found.");return true;}
    if(targetPost.poll.expiresAt&&new Date(targetPost.poll.expiresAt).getTime()<=Date.now()){ctx.sendError(res,409,"This poll has ended.");return true;}
    var voteBody=await readBody(req),optionId=clean(ctx,voteBody.optionId,80);
    if(!targetPost.poll.options.some(function(option){return option.id===optionId;})){ctx.sendError(res,400,"That poll option is invalid.");return true;}
    var existingVote=db.rzV2.pollVotes.find(function(v){return v.postId===targetPost.id&&v.userId===user.id;});
    if(existingVote){existingVote.optionId=optionId;existingVote.updatedAt=new Date().toISOString();}else{db.rzV2.pollVotes.push({id:ctx.uid("vote_"),postId:targetPost.id,userId:user.id,optionId:optionId,createdAt:new Date().toISOString()});}
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,post:decoratePost(db,targetPost)});return true;
  }

  if(path==="/api/v2/discover"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var blockedUsers=new Set((db.rzV2.blocks||[]).filter(function(block){return block.userId===user.id||block.targetUserId===user.id;}).map(function(block){return block.userId===user.id?block.targetUserId:block.userId;}));
    var allPosts=(db.rzV2.posts||[]).filter(function(post){return post.deleted!==true&&(post.visibility!=="private"||post.userId===user.id)&&!blockedUsers.has(post.userId);}),now=Date.now();
    function postScore(post){var m=postMetrics(db,post),ageHours=Math.max(.5,(now-new Date(post.createdAt).getTime())/3600000);return (m.likes+m.comments*2+m.saves*2+m.reposts*3+m.pollVotes)/Math.pow(ageHours+2,.65);}
    var trendingPosts=allPosts.sort(function(a,b){return postScore(b)-postScore(a);}).slice(0,12).map(function(p){return decoratePost(db,p);}).filter(Boolean);
    var hashtagCounts={};
    allPosts.slice(-500).forEach(function(post){(post.hashtags||[]).forEach(function(tag){hashtagCounts[tag]=Number(hashtagCounts[tag]||0)+1;});});
    var trendingHashtags=Object.keys(hashtagCounts).sort(function(a,b){return hashtagCounts[b]-hashtagCounts[a];}).slice(0,15).map(function(tag){return{tag:tag,posts:hashtagCounts[tag]};});
    var creatorMap={};
    (db.users||[]).forEach(function(target){
      if(target.id===user.id||target.status!=="active"||blockedUsers.has(target.id))return;
      var followers=(db.rzV2.follows||[]).filter(function(f){return f.followingId===target.id;}).length;
      var targetPosts=allPosts.filter(function(p){return p.userId===target.id;}).length;
      if(!followers&&!targetPosts&&target.official!==true)return;
      var verified=target.verified===true||target.verificationStatus==="verified";
      var followed=(db.rzV2.follows||[]).some(function(f){return f.followerId===user.id&&f.followingId===target.id;});
      creatorMap[target.id]={user:publicUser(db,target),followers:followers,posts:targetPosts,followed:followed,score:followers*2+targetPosts+(verified?50:0)};
    });
    var creators=Object.keys(creatorMap).map(function(key){return creatorMap[key];}).sort(function(a,b){return b.score-a.score;}).slice(0,12);
    ctx.sendJSON(res,200,{success:true,trendingHashtags:trendingHashtags,creators:creators,posts:trendingPosts});return true;
  }

  var collabInvite=path.match(/^\/api\/v2\/posts\/([^/]+)\/collaborators\/invite$/);
  if(collabInvite&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot manage collaborations right now.");return true;}
    var collabPost=db.rzV2.posts.find(function(p){return p.id===collabInvite[1]&&p.userId===user.id;});
    if(!collabPost){ctx.sendError(res,404,"Post not found or not owned by you.");return true;}
    var inviteBody=await readBody(req),invitee=findUser(db,inviteBody.username||inviteBody.userId);
    if(!invitee){ctx.sendError(res,404,"Creator not found.");return true;}
    if(invitee.id===user.id){ctx.sendError(res,400,"You cannot invite yourself.");return true;}
    if((collabPost.collaboratorIds||[]).includes(invitee.id)){ctx.sendError(res,409,"That creator is already a collaborator.");return true;}
    if(db.rzV2.collaborationInvites.some(function(i){return i.postId===collabPost.id&&i.inviteeId===invitee.id&&i.status==="pending";})){ctx.sendError(res,409,"An invite is already pending.");return true;}
    var invite={id:ctx.uid("collab_"),postId:collabPost.id,inviterId:user.id,inviteeId:invitee.id,status:"pending",createdAt:new Date().toISOString()};
    db.rzV2.collaborationInvites.push(invite);db.notifications=db.notifications||[];db.notifications.push({id:ctx.uid("notif_"),userId:invitee.id,title:"Collaboration invite",message:"@"+user.username+" invited you to collaborate on a post.",type:"collaboration",read:false,createdAt:new Date().toISOString()});ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,invite:invite});return true;
  }

  if(path==="/api/v2/collaborations/inbox"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var inbox=db.rzV2.collaborationInvites.filter(function(i){return i.inviteeId===user.id;}).slice().reverse().slice(0,100).map(function(invite){
      var post=db.rzV2.posts.find(function(p){return p.id===invite.postId;}),inviter=(db.users||[]).find(function(u){return u.id===invite.inviterId;});
      return{id:invite.id,status:invite.status,createdAt:invite.createdAt,post:post?decoratePost(db,post):null,inviter:publicUser(db,inviter)};
    });
    ctx.sendJSON(res,200,{success:true,invites:inbox});return true;
  }

  if(path==="/api/v2/collaborations"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var collaborations=db.rzV2.collaborations.filter(function(c){return c.ownerId===user.id||(c.collaboratorIds||[]).indexOf(user.id)>=0;}).slice().reverse().slice(0,100).map(function(c){
      var post=db.rzV2.posts.find(function(p){return p.id===c.postId;});
      return{collaboration:c,post:post?decoratePost(db,post):null};
    });
    ctx.sendJSON(res,200,{success:true,collaborations:collaborations});return true;
  }

  var collabRespond=path.match(/^\/api\/v2\/collaborations\/([^/]+)\/respond$/);
  if(collabRespond&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot respond to collaborations right now.");return true;}
    var responseBody=await readBody(req),inviteRecord=db.rzV2.collaborationInvites.find(function(i){return i.id===collabRespond[1]&&i.inviteeId===user.id;});
    if(!inviteRecord){ctx.sendError(res,404,"Collaboration invite not found.");return true;}
    if(inviteRecord.status!=="pending"){ctx.sendError(res,409,"This invitation is already resolved.");return true;}
    var action=String(responseBody.action||"").toLowerCase(),invitePost=db.rzV2.posts.find(function(p){return p.id===inviteRecord.postId;});
    if(!invitePost){ctx.sendError(res,404,"The invited post no longer exists.");return true;}
    if(action==="accept"){
      inviteRecord.status="accepted";inviteRecord.respondedAt=new Date().toISOString();invitePost.collaboratorIds=invitePost.collaboratorIds||[];if(!invitePost.collaboratorIds.includes(user.id))invitePost.collaboratorIds.push(user.id);
      db.rzV2.collaborations.push({id:ctx.uid("collab_"),postId:invitePost.id,ownerId:inviteRecord.inviterId,collaboratorIds:invitePost.collaboratorIds.slice(),createdAt:new Date().toISOString()});
      db.notifications=db.notifications||[];db.notifications.push({id:ctx.uid("notif_"),userId:inviteRecord.inviterId,title:"Collaboration accepted",message:"@"+user.username+" accepted your RIZORA collaboration invite.",type:"collaboration",read:false,createdAt:new Date().toISOString()});
    }else if(action==="decline"){inviteRecord.status="declined";inviteRecord.respondedAt=new Date().toISOString();}else{ctx.sendError(res,400,"Use accept or decline.");return true;}
    ctx.saveDB(db);ctx.sendJSON(res,200,{success:true,invite:inviteRecord});return true;
  }

  if(path==="/api/v2/messages/share"&&method==="POST"){
    if(!user||!activeUser(user)){ctx.sendError(res,403,"Your account cannot share messages right now.");return true;}
    var shareBody=await readBody(req),recipient=findUser(db,shareBody.recipientUsername||shareBody.recipientUserId),sharedPost=db.rzV2.posts.find(function(p){return p.id===clean(ctx,shareBody.postId,100);});
    if(!recipient){ctx.sendError(res,404,"Recipient not found.");return true;}
    if(!sharedPost){ctx.sendError(res,404,"Post not found.");return true;}
    var optionalText=clean(ctx,shareBody.text,500);if(blocked(optionalText)){ctx.sendError(res,422,"That message is not allowed.");return true;}
    var msg={id:ctx.uid("msg_"),fromUserId:user.id,toUserId:recipient.id,text:optionalText||"Shared a RIZORA post with you.",sharedPostId:sharedPost.id,read:false,createdAt:new Date().toISOString()};
    db.rzV2.messages.push(msg);db.notifications=db.notifications||[];db.notifications.push({id:ctx.uid("notif_"),userId:recipient.id,title:"A creator shared a post with you",message:"@"+user.username+" shared a RIZORA post in messages.",type:"message",read:false,createdAt:new Date().toISOString()});ctx.saveDB(db);ctx.sendJSON(res,201,{success:true,message:msg});return true;
  }

  if(path==="/api/v2/analytics/content"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var ownPosts=(db.rzV2.posts||[]).filter(function(p){return p.userId===user.id&&p.deleted!==true&&p.visibility!=="private";}).map(function(post){
      var metrics=postMetrics(db,post);
      return{id:post.id,createdAt:post.createdAt,text:post.text,mediaUrl:post.mediaUrl,poll:!!post.poll,metrics:metrics,engagementScore:metrics.likes+metrics.comments*2+metrics.saves*2+metrics.reposts*3+metrics.pollVotes};
    }).sort(function(a,b){return b.engagementScore-a.engagementScore;}).slice(0,100);
    ctx.sendJSON(res,200,{success:true,posts:ownPosts});return true;
  }

  if(path==="/api/v2/analytics/export"&&method==="GET"){
    if(!user){ctx.sendError(res,401,"Authentication required.");return true;}
    var exportPosts=(db.rzV2.posts||[]).filter(function(p){return p.userId===user.id&&p.deleted!==true&&p.visibility!=="private";}),rows=[["post_id","created_at","text","likes","comments","saves","reposts","poll_votes"]];
    exportPosts.forEach(function(post){var metrics=postMetrics(db,post);rows.push([post.id,post.createdAt,post.text,metrics.likes,metrics.comments,metrics.saves,metrics.reposts,metrics.pollVotes]);});
    var csv=rows.map(function(row){return row.map(csvCell).join(",");}).join("\n");
    res.writeHead(200,{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="rizora-content-analytics.csv"',"Cache-Control":"no-store"});res.end(csv);return true;
  }

  return false;
}

module.exports = { handleRizoraGrowth, publishDueSchedules, recordSuccessfulPublish, buildCreatorMomentum };

