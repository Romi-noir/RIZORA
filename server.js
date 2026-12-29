// RIZORA Backend — Version 8.1.0
// Clean copy-paste version

"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createCsrfToken, csrfTokenForRequest, requiresCsrf, validateCsrfRequest } = require("./rizora-csrf");
const { validatePaystackPayment, verifyPaystackSignature } = require("./rizora-paystack");
const { authContactForUser, authProviderIdentityMatchesUser } = require("./rizora-auth-identity");
require("dotenv").config();
const { Pool } = require("pg");
const { OAuth2Client } =
  require("google-auth-library");
const { configured: rizoraEmailConfigured, sendRizoraWelcomeEmail, sendRizoraEmail } = require("./rizora-email");
const { handleRizoraV2 } = require("./rizora-v2-backend");
const { handleRizoraCommunityHQ } = require("./rizora-community-hq");
const { handleRizoraGrowth, publishDueSchedules } = require("./rizora-v2-growth");
const { handleRizoraGlobal } = require("./rizora-v2-global");
const { handleRizoraSeries } = require("./rizora-v2-series");
const { handleRizoraEvents } = require("./rizora-v2-events");
const { handleRizoraLabs } = require("./rizora-v2-labs");
const { handleRizoraEnterprise } = require("./rizora-v2-enterprise");
const { handleRizoraLive } = require("./rizora-v2-live");
const { handleRizoraChatExtensions } = require("./rizora-v2-chat-extensions");
const { handleRizoraMusic } = require("./rizora-v2-music");
const { handleRizoraAudio, startAudioWorker, stopAudioWorker } = require("./rizora-audio-engine");
const { handleRizoraMedia, storeGeneratedAudio } = require("./rizora-v2-media-backend");
const { handleRizoraMessaging } = require("./rizora-v2-messaging");
const { handleRizoraAccountDeletion } = require("./rizora-account-deletion");
const { buildCreatorSitemap, creatorPublicSlug, renderCreatorProfilePage } = require("./rizora-seo");
const { calculateCreatorSocialStats } = require("./rizora-creator-stats");
const {
  integrationStatus,
  integrationsConfig,
  fetchPrivateObject,
  sendAuthOtp,
  verifyAuthOtp,
  verifyTurnstile,
  updateSupabasePassword,
  updateSupabaseUserPasswordById,
  deleteSupabaseUserById,
  deletePrivateObject,
  deleteCloudinaryObject,
  signInWithPassword,
  signInWithIdToken,
  createLegacySupabaseUser,
  requestPasswordRecovery
} = require("./rizora-integrations");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const APP_URL =
  String(process.env.APP_URL || "https://rizora.com.ng").trim();

const NODE_ENV =
  String(process.env.NODE_ENV || "development").trim();

const IS_PRODUCTION = NODE_ENV === "production";

const RIZORA_CORS_ORIGINS = new Set([
  "https://rizora.com.ng",
  "https://www.rizora.com.ng",
  "https://rizora.vercel.app",
  "https://rizora-frontend-clean-drhvxsswx-royal-saents.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  ...String(process.env.RIZORA_CORS_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
]);

function setRizoraCorsHeaders(req, res) {
  const origin = String(req.headers.origin || "");
  if (origin && RIZORA_CORS_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token");
  res.setHeader("Access-Control-Expose-Headers", "X-RIZORA-CSRF-Token");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Vary", "Origin");
}


const PAYSTACK_SECRET_KEY =
  String(process.env.PAYSTACK_SECRET_KEY || "").trim();

const PAYSTACK_PUBLIC_KEY =
  String(process.env.PAYSTACK_PUBLIC_KEY || "").trim();


const GOOGLE_CLIENT_ID =
  String(
    process.env.GOOGLE_CLIENT_ID ||
    process.env.GOOGLE_WEB_CLIENT_ID ||
    ""
  ).trim();

const googleOAuthClient =
  GOOGLE_CLIENT_ID
    ? new OAuth2Client(
        GOOGLE_CLIENT_ID
      )
    : null;

const ROOT = __dirname;
const DB_DIR = path.join(ROOT, "database");
const DB_FILE = path.join(DB_DIR, "db.json");
const DATABASE_URL = String(process.env.DATABASE_URL || "").trim();
let postgresPool = null;
let dbCache = null;
let dbPersistenceReady = false;
let dbWriteQueue = Promise.resolve();

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BODY_SIZE =
  Number(process.env.MAX_BODY_SIZE || 1024 * 1024);

const REFERRAL_SIGNUP_REWARD = 100;

const RIZORA_PLANS = {
  premium:{
    name:"Premium",
    amount:5000,
    currency:"NGN"
  },
  premium_plus:{
    name:"Premium+",
    amount:14000,
    currency:"NGN"
  }
};
const REFERRAL_MILESTONE_REWARD = 250;

const SUPER_ADMINS = new Set(
  String(process.env.SUPER_ADMINS || "romi,israel")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
);

const loginAttempts = new Map();
const signupAttempts = new Map();
const aiRateLimits = new Map();
const musicAudioRateLimits = new Map();
const musicVoiceRateLimits = new Map();
let cachedMusicVoiceOptions = {expiresAt:0, voices:[]};

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_MAX_ATTEMPTS = 10;


// ============================================================
// DATABASE
// ============================================================

function ensureDatabase() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_FILE)) {
    const initialDB = {
      users: [],
      tasks: [],
      taskCompletions: [],
      auditLogs: [],
      referrals: [],
      sessions: []
    };

    fs.writeFileSync(
      DB_FILE,
      JSON.stringify(initialDB, null, 2),
      "utf8"
    );
  }
}

function normalizeDB(db) {
  const normalized = db && typeof db === "object" ? db : {};
  normalized.users ||= [];
  normalized.tasks ||= [];
  normalized.taskCompletions ||= [];
  normalized.taskAttempts ||= [];
  normalized.auditLogs ||= [];
  normalized.referrals ||= [];
  normalized.sessions ||= [];
  normalized.pointsLedger ||= [];
  normalized.creatorProfiles ||= {};
  normalized.analytics ||= {};
  normalized.communityPosts ||= [];
  normalized.experiments ||= [];
  normalized.userSettings ||= {};
  normalized.supportTickets ||= [];
  normalized.emailEvents ||= [];
  normalized.payments ||= [];
  normalized.subscriptions ||= [];
  normalized.paymentEvents ||= [];
 normalized.liveSessions ||= [];
 normalized.creatorCoins ||= [];
 normalized.walletTransactions ||= [];
 normalized.gifts ||= [];
 return normalized;
}

function loadLocalDB() {
  ensureDatabase();

  try {
    return normalizeDB(
      JSON.parse(
        fs.readFileSync(DB_FILE, "utf8")
      )
    );
  } catch (error) {
    console.error("Database load error:", error);
    return normalizeDB({});
  }
}

function saveLocalDB(db) {
  ensureDatabase();

  const tempFile = `${DB_FILE}.tmp`;

  fs.writeFileSync(
    tempFile,
    JSON.stringify(db, null, 2),
    "utf8"
  );

  fs.renameSync(tempFile, DB_FILE);
}

function loadDB() {
  if (dbCache) return dbCache;
  dbCache = loadLocalDB();
  return dbCache;
}

function queuePostgresSave() {
  if (!postgresPool || !dbCache) return;

  const snapshot = JSON.stringify(dbCache);

  dbWriteQueue = dbWriteQueue
    .then(function() {
      return postgresPool.query(
        `INSERT INTO rizora_state (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id)
         DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [snapshot]
      );
    })
    .catch(function(error) {
      console.error(
        "RIZORA PostgreSQL persistence error:",
        error && error.message ? error.message : error
      );
    });
}

function saveDB(db) {
  dbCache = normalizeDB(db);
  saveLocalDB(dbCache);
  if (dbPersistenceReady) {
    queuePostgresSave();
  }
}

async function initializePersistentDatabase() {
  if (!DATABASE_URL) {
    dbCache = loadLocalDB();
    dbPersistenceReady = true;
    console.warn(
      "RIZORA persistence: DATABASE_URL is not configured; using local JSON storage."
    );
    return;
  }

  postgresPool = new Pool({
    connectionString: DATABASE_URL,
    max: 4,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });

  try {
    await postgresPool.query(
      `CREATE TABLE IF NOT EXISTS rizora_state (
        id SMALLINT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`
    );

    const result = await postgresPool.query(
      "SELECT data FROM rizora_state WHERE id = 1"
    );

    if (result.rows.length && result.rows[0].data) {
      dbCache = normalizeDB(result.rows[0].data);
      saveLocalDB(dbCache);
      console.log("RIZORA persistence: PostgreSQL state loaded.");
    } else {
      dbCache = loadLocalDB();

      await postgresPool.query(
        `INSERT INTO rizora_state (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(dbCache)]
      );

      console.log("RIZORA persistence: PostgreSQL initialized from local state.");
    }

    dbPersistenceReady = true;
  } catch (error) {
    // A suspended or stale Render database must not take the whole auth service
    // offline. Keep the API available with local storage until DATABASE_URL is
    // repaired; writes can be migrated back when PostgreSQL is healthy again.
    console.error("RIZORA PostgreSQL unavailable; using local JSON storage:", error && error.message ? error.message : error);
    try { await postgresPool.end(); } catch (_) {}
    postgresPool = null;
    dbCache = loadLocalDB();
    dbPersistenceReady = false;
  }
}

async function flushDBPersistence() {
  if (!postgresPool || !dbCache) return;
  queuePostgresSave();
  await dbWriteQueue;
}



// ============================================================
// HELPERS
// ============================================================

function now() {
  return Date.now();
}

function uid(prefix = "") {
  return (
    prefix +
    crypto.randomBytes(12).toString("hex") +
    Date.now().toString(36)
  );
}

function uniqueGoogleUsername(
  db,
  displayName,
  email
) {
  const rawBase =
    String(
      displayName ||
      String(email || "")
        .split("@")[0] ||
      "creator"
    )
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "")
      .slice(0, 24);

  let base =
    rawBase.length >= 3
      ? rawBase
      : "creator";

  let username = base;

  while(
    db.users.some(
      (user) =>
        normalizeUsername(
          user.username
        ) === username
    )
  ){
    username =
      `${base}${crypto
        .randomBytes(3)
        .toString("hex")}`;

    username =
      username.slice(
        0,
        30
      );
  }

  return username;
}
function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function cleanString(value, max = 500) {
  return String(value || "").trim().slice(0, max);
}

function refreshPlanStatus(user) {
  if (!user) return user;

  if (
    user.planExpiry &&
    new Date(user.planExpiry).getTime() <= Date.now()
  ) {
    user.plan = "free";
    user.planExpiry = null;
    user.verificationBoost = 0;
  }

  return user;
}

function createRizoraSubscription(db,user,payment){
  db.subscriptions ||= [];

  const existing =
    db.subscriptions.find(
      item =>
        item.reference === payment.reference &&
        item.userId === user.id
    );

  if(existing){
    existing.status = "active";
    existing.plan = payment.plan || existing.plan;
    existing.expiresAt = user.planExpiry;
    return existing;
  }

  const subscription = {
    id: uid("sub_"),
    userId: user.id,
    plan: payment.plan || "premium",
    provider: "paystack",
    reference: payment.reference,
    status: "active",
    autoRenew: false,
    startedAt: new Date().toISOString(),
    expiresAt: user.planExpiry,
    createdAt: new Date().toISOString()
  };

  db.subscriptions.unshift(subscription);

  if(db.subscriptions.length > 5000){
    db.subscriptions =
      db.subscriptions.slice(0,5000);
  }

  return subscription;
}

function recordPaymentEvent(db,event){
  db.paymentEvents ||= [];

  db.paymentEvents.unshift({
    id: uid("payment_event_"),
    ...event,
    createdAt: new Date().toISOString()
  });

  if(db.paymentEvents.length > 10000){
    db.paymentEvents =
      db.paymentEvents.slice(0,10000);
  }
}

function getActiveSubscription(db,userId){
  db.subscriptions ||= [];

  return db.subscriptions.find(
    item =>
      item.userId === userId &&
      item.status === "active"
  ) || null;
}


function cancelRizoraSubscription(db,userId){
  db.subscriptions ||= [];

  const subscription =
    db.subscriptions.find(
      item =>
        item.userId === userId &&
        item.status === "active"
    );

  if(!subscription){
    return null;
  }

  subscription.autoRenew = false;
  subscription.status = "cancelled_pending_expiry";
  subscription.cancelledAt =
    new Date().toISOString();

  return subscription;
}


function getUserSubscriptionHistory(db,userId){
  db.subscriptions ||= [];

  return db.subscriptions.filter(
    item => item.userId === userId
  );
}


function getUserPlan(user) {
  if (!user) return "free";

  refreshPlanStatus(user);

  return String(user.plan || "free").toLowerCase();
}

function isOwnerAccount(user) {
  return !!(
    user &&
    isConfiguredSuperAdminUsername(user.username)
  );
}

function hasPremium(user) {
  if (isOwnerAccount(user)) {
    return true;
  }

  const plan = getUserPlan(user);

  return (
    plan === "premium" ||
    plan === "premium_plus"
  );
}

function hasPremiumPlus(user) {
  if (isOwnerAccount(user)) {
    return true;
  }

  return (
    getUserPlan(user) === "premium_plus"
  );
}

function requirePremium(user) {
  return hasPremium(user);
}

function requirePremiumPlus(user) {
  return hasPremiumPlus(user);
}
function json(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  const origin = res.getHeader("Access-Control-Allow-Origin") || "https://rizora.com.ng";

  const csrfResponseHeader = res.getHeader("X-RIZORA-CSRF-Token");
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-CSRF-Token",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Expose-Headers": "X-RIZORA-CSRF-Token",
    "Vary": "Origin",
    ...(csrfResponseHeader ? { "X-RIZORA-CSRF-Token": String(csrfResponseHeader) } : {}),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "geolocation=(), camera=(self), microphone=(self)",
    ...extraHeaders
  });

  res.end(body);
  return true;
}

function sendJSON(res, statusCode, data) {
  return json(res, statusCode, data);
}

function sendError(res, statusCode, message) {
  return json(res, statusCode, {
    error: message
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};

  header.split(";").forEach((part) => {
    const index = part.indexOf("=");

    if (index === -1) return;

    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  });

  return cookies;
}

function getBearerToken(req) {
  const auth = req.headers.authorization || "";

  if (!auth.toLowerCase().startsWith("bearer ")) {
    return "";
  }

  return auth.slice(7).trim();
}

function getSessionToken(req) {
  const bearer = getBearerToken(req);

  if (bearer) {
    return bearer;
  }

  const cookies = parseCookies(req);

  return cookies.rizora_session || "";
}

function appendSetCookie(res, value) {
  const current = res.getHeader("Set-Cookie");
  if (current === undefined) {
    res.setHeader("Set-Cookie", value);
    return;
  }
  res.setHeader("Set-Cookie", Array.isArray(current) ? current.concat(value) : [current, value]);
}

function setSessionCookie(res, token) {
  appendSetCookie(
    res,
    `rizora_session=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${SESSION_TTL_MS / 1000}; SameSite=None; Secure; Priority=High`
  );
}

function clearSessionCookie(res) {
  appendSetCookie(
    res,
    "rizora_session=; HttpOnly; Path=/; Max-Age=0; SameSite=None; Secure"
  );
}


function setCSRFCookie(res, suppliedToken) {
  const token = /^[a-f0-9]{64}$/i.test(String(suppliedToken || ""))
    ? String(suppliedToken)
    : createCsrfToken();

  appendSetCookie(
    res,
    `rizora_csrf=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_MS / 1000}; SameSite=None; Secure`
  );
  res.setHeader("X-RIZORA-CSRF-Token", token);
  return token;
}


function clearCSRFCookie(res) {
  appendSetCookie(
    res,
    "rizora_csrf=; Path=/; Max-Age=0; SameSite=None; Secure"
  );
  res.setHeader("X-RIZORA-CSRF-Token", "");
}

function safeUser(user) {
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    email: user.email || "",
    phoneVerified: user.phoneVerified === true,
    authProvider: user.authProvider || "legacy",
    role: user.role || "user",
    restrictedAdmin: isRestrictedAdmin(user),
    status: user.status || "active",
    plan: isOwnerAccount(user) ? "premium_plus" : String(user.plan || "free").toLowerCase(),
    premiumPlus: hasPremiumPlus(user),
    ownerAccount: isOwnerAccount(user),
    points: Number(user.points || 0),
    referralCode: user.referralCode || "",
    socialHandle: user.socialHandle || "",
    referredBy: user.referredBy || null,
    referralCount: Number(user.referralCount || 0),
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null,

    avatarUrl: user.avatarUrl || "",

    verified:
      user.verified === true ||
      user.verificationStatus === "verified",

    verificationStatus:
      user.verificationStatus || "unverified",

    verificationType:
      user.verificationType || null,

    verificationBadgeType:
      user.verificationBadgeType || null,

    official:
      user.official === true,

    accountType:
      user.accountType || null,

    warningCount: Number(user.warningCount || 0),
    lastWarningAt: user.lastWarningAt || null,
    twoFactorEnabled:
      user.twoFactorEnabled === true
  };
}

function rizoraEnvEnabled(name) {
  return /^(1|true|yes)$/i.test(String(process.env[name] || "").trim());
}
async function sendRizoraLocalEmailOtp(db,email,intent,metadata,localUser){
  if(!rizoraEmailConfigured()){const error=new Error("RIZORA email sign-in is not configured yet. Please try again later.");error.status=503;throw error;}
  const otpCode=String(crypto.randomInt(100000,1000000));
  const salt=crypto.randomBytes(16).toString("hex");
  const codeHash=crypto.createHash("sha256").update(salt+":"+otpCode).digest("hex");
  const nowMs=Date.now();
  const challenge={
    id:uid("authotp_"),email,userId:localUser&&localUser.id||null,intent,
    username:cleanString(metadata&&metadata.username||"",30),
    displayName:cleanString(metadata&&metadata.display_name||"",80),
    referralCode:cleanString(metadata&&metadata.referral_code||"",100),
    salt,codeHash,attempts:0,
    createdAt:new Date(nowMs).toISOString(),
    expiresAt:new Date(nowMs+10*60*1000).toISOString()
  };
  db.authEmailOtpChallenges||=[];
  db.authEmailOtpChallenges=db.authEmailOtpChallenges.filter(item=>Date.parse(item.expiresAt||0)>nowMs&&!(item.email===email&&item.intent===intent));
  db.authEmailOtpChallenges.push(challenge);
  if(db.authEmailOtpChallenges.length>1000)db.authEmailOtpChallenges=db.authEmailOtpChallenges.slice(-1000);
  saveDB(db);
  try{
    await sendRizoraEmail({
      to:email,
      subject:intent==="password_reset"?"Reset your RIZORA password":"Your RIZORA sign-in code",
      text:"Your RIZORA verification code is "+otpCode+". It expires in 10 minutes. Do not share this code with anyone.",
      html:'<div style="margin:0;background:#090909;color:#f7f5ff;font-family:Arial,sans-serif;padding:32px 16px"><div style="max-width:520px;margin:0 auto;background:#120c20;border:1px solid #39245d;border-radius:20px;padding:28px"><div style="font-size:12px;letter-spacing:4px;font-weight:800;color:#c084fc">RIZORA</div><h1 style="font-size:24px;margin:18px 0 8px">Your secure sign-in code</h1><p style="color:#c4bdd0;line-height:1.6">Enter this code in RIZORA to continue. It expires in 10 minutes.</p><div style="font-size:34px;letter-spacing:9px;font-weight:850;padding:18px 20px;margin:22px 0;background:#090611;border:1px solid #51327a;border-radius:14px;text-align:center;color:#fff">'+otpCode+'</div><p style="color:#a59ab4;font-size:12px">RIZORA will never ask you to share this code in a chat or phone call.</p></div></div>'
    });
  }catch(error){db.authEmailOtpChallenges=db.authEmailOtpChallenges.filter(item=>item.id!==challenge.id);saveDB(db);throw error;}
}
function verifyRizoraLocalEmailOtp(db,email,intent,code){
  db.authEmailOtpChallenges||=[];
  const challenge=db.authEmailOtpChallenges.find(item=>item.email===email&&item.intent===intent);
  if(!challenge||!Number.isFinite(Date.parse(challenge.expiresAt))||Date.parse(challenge.expiresAt)<=Date.now()){
    if(challenge){db.authEmailOtpChallenges=db.authEmailOtpChallenges.filter(item=>item.id!==challenge.id);saveDB(db);}
    const error=new Error("That code is invalid or expired. Request a new code.");error.status=400;throw error;
  }
  if(Number(challenge.attempts||0)>=5){db.authEmailOtpChallenges=db.authEmailOtpChallenges.filter(item=>item.id!==challenge.id);saveDB(db);const error=new Error("Too many code attempts. Request a new code.");error.status=429;throw error;}
  const suppliedHash=crypto.createHash("sha256").update(String(challenge.salt||"")+":"+code).digest("hex");
  const expectedHash=String(challenge.codeHash||"");
  const matches=/^[a-f0-9]{64}$/i.test(expectedHash)&&crypto.timingSafeEqual(Buffer.from(suppliedHash,"hex"),Buffer.from(expectedHash,"hex"));
  if(!matches){challenge.attempts=Number(challenge.attempts||0)+1;if(challenge.attempts>=5)db.authEmailOtpChallenges=db.authEmailOtpChallenges.filter(item=>item.id!==challenge.id);saveDB(db);const error=new Error("That code is incorrect. Check the email and try again.");error.status=challenge.attempts>=5?429:401;throw error;}
  return challenge;
}
function syncSupabaseIdentity(db, providerUser, body, intent) {
  const providerId = String(providerUser && providerUser.id || "").trim();
  if (!providerId) {
    const error = new Error("Supabase did not return a verified account.");
    error.status = 502;
    throw error;
  }
  const metadata = providerUser.user_metadata || providerUser.raw_user_meta_data || {};
  const email = normalizeEmail(providerUser.email || body.email || "");
  const phone = String(providerUser.phone || body.phone || "").trim();
  const verifiedEmail = Boolean(providerUser.email_confirmed_at || providerUser.confirmed_at || providerUser.email_verified === true);
  const verifiedPhone = Boolean(providerUser.phone_confirmed_at || providerUser.confirmed_at || providerUser.phone_verified === true);
  let user = (db.users || []).find(item => item.supabaseId === providerId);
  if (!user) {
    user = (db.users || []).find(item => email && normalizeEmail(item.email) === email && verifiedEmail);
  }
  if (!user) {
    user = (db.users || []).find(item => phone && (String(item.phone || "").trim() === phone || String(item.phoneNormalized || "").trim() === phone) && verifiedPhone);
  }
  if (user && user.supabaseId && user.supabaseId !== providerId) {
    const error = new Error("This contact is linked to a different sign-in. Use the sign-in method already connected to the account.");
    error.status = 409;
    throw error;
  }
  let created = false;
  if (!user) {
    if (intent !== "signup") {
      const error = new Error("No RIZORA account is linked to that contact yet. Create an account first.");
      error.status = 404;
      throw error;
    }
    const username = normalizeUsername(body.username || metadata.username || metadata.user_name || "");
    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
      const error = new Error("Choose a username with 3–30 letters, numbers, dots, underscores or hyphens.");
      error.status = 400;
      throw error;
    }
    if ((db.users || []).some(item => normalizeUsername(item.username) === username)) {
      const error = new Error("That username is already taken. Choose another one.");
      error.status = 409;
      throw error;
    }
    if (email && (db.users || []).some(item => normalizeEmail(item.email) === email)) {
      const error = new Error("That email already has a RIZORA account. Log in with a code instead.");
      error.status = 409;
      throw error;
    }
    if (phone && (db.users || []).some(item => String(item.phoneNormalized || item.phone || "").trim() === phone)) {
      const error = new Error("That number already has a RIZORA account. Log in with a code instead.");
      error.status = 409;
      throw error;
    }
    const protectedAccount = isConfiguredSuperAdminUsername(username);
    user = {
      id: uid("user_"),
      username,
      displayName: cleanString(body.displayName || metadata.display_name || metadata.full_name || username, 80),
      email: email || "",
      emailVerified: verifiedEmail,
      phone: phone || "",
      phoneNormalized: phone || "",
      phoneVerified: verifiedPhone,
      authProvider: "supabase",
      supabaseId: providerId,
      role: protectedAccount ? "super_admin" : "user",
      status: "active",
      points: 0,
      referralCode: randomReferralCode(username),
      referredBy: null,
      referralCount: 0,
      createdAt: new Date().toISOString(),
      lastLoginAt: null
    };
    db.users.push(user);
    applyReferral(db, user, cleanString(body.referralCode || metadata.referral_code || "", 100), cleanString(body.referralSource || body.source || "",40));
    db.notifications ||= [];
    db.notifications.unshift({
      id: uid("notif_"),
      userId: user.id,
      title: "Welcome to RIZORA",
      message: "Your creator account is ready. Explore your profile, music, messages and creator tools.",
      type: "system",
      read: false,
      createdAt: new Date().toISOString()
    });
    created = true;
  } else {
    user.supabaseId = providerId;
    user.authProvider = "supabase";
    if (email && verifiedEmail) {
      user.email = email;
      user.emailVerified = true;
    }
    if (phone && verifiedPhone) {
      user.phone = phone;
      user.phoneNormalized = phone;
      user.phoneVerified = true;
    }
    if (body.displayName && !user.displayName) user.displayName = cleanString(body.displayName, 80);
  }
  if (user.status && user.status !== "active") {
    const error = new Error("This account is not active.");
    error.status = 403;
    throw error;
  }
  return { user, created, verifiedEmail, verifiedPhone };
}
function isConfiguredSuperAdminUsername(username) {
  const normalized = normalizeUsername(username);
  return SUPER_ADMINS.has(normalized) && Boolean(configuredPasswordForUser(normalized));
}

function isSuperAdmin(user) {
  return !!(
    user &&
    user.status === "active" &&
    (
      user.role === "super_admin" ||
      isConfiguredSuperAdminUsername(user.username)
    )
  );
}

function isRestrictedAdmin(user) {
  return !!(user && (user.restrictedAdmin === true || normalizeUsername(user.username) === "favour"));
}

// Command Centre and privileged product operations are reserved for platform super-admins.
// Favour's private design workspace uses its own narrowly scoped /api/favour/studio route.
function isProductOperator(user) {
  return isSuperAdmin(user);
}

function isAdmin(user) {
  return !!(
    user &&
    user.status === "active" &&
    !isRestrictedAdmin(user) &&
    (
      ["admin", "super_admin"].includes(user.role) ||
      isConfiguredSuperAdminUsername(user.username)
    )
  );
}

function randomReferralCode(username) {
  const base = normalizeUsername(username)
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8);

  return `${base || "user"}${crypto
    .randomBytes(4)
    .toString("hex")
    .toUpperCase()}`;
}

function createEmailVerificationToken(db,user){

  db.emailVerificationTokens ||= [];

  const rawToken =
    crypto.randomBytes(32).toString("hex");

  const tokenHash =
    crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

  db.emailVerificationTokens =
    db.emailVerificationTokens.filter(
      item => item.userId !== user.id
    );

  db.emailVerificationTokens.push({
    id: uid("evt_"),
    userId:user.id,
    tokenHash,
    expiresAt:
      new Date(
        Date.now() + 24 * 60 * 60 * 1000
      ).toISOString(),
    createdAt:
      new Date().toISOString()
  });

  return rawToken;
}


async function sendEmailVerificationEmail(db,user,req){

  const token =
    createEmailVerificationToken(
      db,
      user
    );

  const url =
    getPublicBaseURL(req) +
    "/verify-email?token=" +
    token;

  try{

    await sendRizoraEmail({
      to:user.email,
      subject:"Verify your RIZORA email",
      text:
        "Verify your RIZORA email:\n\n" +
        url,
      html:
        "<h2>Verify your RIZORA email</h2>" +
        "<p><a href=\"" +
        url +
        "\">Verify Email</a></p>"
    });

  }catch(error){

    console.error(
      "RIZORA email verification failed:",
      error.message
    );

  }

}

function queueRizoraWelcomeEmail(db,user,req){
  db.emailEvents ||= [];
  const event={
    id:uid("email_"),
    type:"welcome",
    userId:user.id,
    to:normalizeEmail(user.email),
    status:"queued",
    attempts:0,
    lastAttemptAt:null,
    createdAt:new Date().toISOString()
  };
  db.emailEvents.unshift(event);
  if(db.emailEvents.length>2000)db.emailEvents=db.emailEvents.slice(0,2000);

  try{
    saveDB(db);
  }catch(_){}

  if(!rizoraEmailConfigured()){
    event.status="skipped";
    event.reason="EMAIL_PROVIDER_NOT_CONFIGURED";
    return {configured:false,queued:false,status:event.status};
  }

  Promise.resolve().then(function(){
    return sendRizoraWelcomeEmail({
      to:user.email,
      username:user.username,
      displayName:user.displayName,
      referralCode:user.referralCode,
      publicUrl:getPublicBaseURL(req)
    });
  }).then(function(result){
    event.status="sent";
    event.provider=result && result.provider || "resend";
    event.providerId=result && result.id || "";
    event.sentAt=new Date().toISOString();
    saveDB(db);
  }).catch(function(error){
    event.status="failed";
    event.reason=String(error && error.message || "Email delivery failed").slice(0,300);
    event.failedAt=new Date().toISOString();
    console.error("RIZORA welcome email failed:",event.reason);
    try{saveDB(db);}catch(_){}
  });

  return {configured:true,queued:true,status:event.status};
}

function queueRizoraVerificationEmail(db,user,action,reason,req){
  db.emailEvents ||= [];
  const normalizedAction=String(action||"").toLowerCase();
  const event={id:uid("email_"),type:"verification_"+normalizedAction,userId:user.id,to:normalizeEmail(user.email),status:"queued",attempts:0,lastAttemptAt:null,createdAt:new Date().toISOString()};
  db.emailEvents.unshift(event);
  if(db.emailEvents.length>2000)db.emailEvents=db.emailEvents.slice(0,2000);

  try{
    saveDB(db);
  }catch(_){}

  if(!rizoraEmailConfigured()){event.status="skipped";event.reason="EMAIL_PROVIDER_NOT_CONFIGURED";return {configured:false,queued:false,status:event.status};}
  const name=String(user.displayName||user.username||"Creator").trim().slice(0,120);
  const username=String(user.publicUsername||user.username||"creator").replace(/^@/,"").trim().slice(0,80);
  const why=String(reason||"").trim().slice(0,500);
  const isVerified=normalizedAction==="approve"||normalizedAction==="verify";
  const statusLabel=isVerified?"verified":normalizedAction;
  const safe=function(v){return String(v||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");};
  const base=getPublicBaseURL(req);
  const subject=isVerified?"Your RIZORA verification is approved":"RIZORA verification update";
  const text=["Hi "+name+",","",isVerified?"Your RIZORA creator account @"+username+" is now verified.":"Your RIZORA verification request for @"+username+" is now "+statusLabel+".",why?"Review note: "+why:"","Open RIZORA: "+base,"","RIZORA · CREATE. GROW ONLY."].filter(Boolean).join("\n");
  const html='<div style="margin:0;background:#090909;color:#f7f7f5;font-family:Arial,Helvetica,sans-serif;padding:32px 16px"><div style="max-width:620px;margin:0 auto;background:#141414;border:1px solid #393833;border-radius:22px;padding:30px"><div style="font-size:12px;letter-spacing:4px;color:#e2c982;font-weight:800">RIZORA</div><h1 style="margin:12px 0 8px;font-size:30px">'+(isVerified?"Verification approved":"Verification update")+'</h1><p style="color:#aaa9a4;line-height:1.7">Hi '+safe(name)+', your account @'+safe(username)+' has a verification status update: <b>'+safe(statusLabel)+'</b>.</p>'+(why?'<div style="margin:18px 0;padding:14px;border-radius:14px;background:#141414;border:1px solid #393833;color:#d0cfc9">Review note: '+safe(why)+'</div>':"")+'<a href="'+safe(base)+'" style="display:inline-block;padding:13px 19px;background:#c7a65a;color:#fff;text-decoration:none;border-radius:12px;font-weight:800">Open RIZORA</a></div></div>';
  event.payload = {
    subject: String(subject || "").slice(0,200),
    text: String(text || "").slice(0,3000),
    html: String(html || "").slice(0,8000)
  };

  try{
    saveDB(db);
  }catch(_){}

  Promise.resolve().then(function(){return sendRizoraEmail({to:user.email,subject:subject,text:text,html:html});}).then(function(result){event.status="sent";event.provider=result&&result.provider||"resend";event.providerId=result&&result.id||"";event.sentAt=new Date().toISOString();saveDB(db);}).catch(function(error){event.status="failed";event.reason=String(error&&error.message||"Email delivery failed").slice(0,300);event.failedAt=new Date().toISOString();console.error("RIZORA verification email failed:",event.reason);try{saveDB(db);}catch(_){}});
  return {configured:true,queued:true,status:event.status};
}

async function retryRizoraEmailEvent(db,event){

  if(!event || !event.userId){
    throw new Error("Invalid email event.");
  }

  if(event.status === "sent"){
    throw new Error("Email already sent.");
  }

  if(Number(event.attempts || 0) >= 5){
    throw new Error("Maximum email retry attempts reached.");
  }

  const user =
    db.users.find(
      u => u.id === event.userId
    );

  if(!user || !user.email){
    throw new Error("User email not found.");
  }

  event.status="retrying";
  saveDB(db);

  event.attempts =
    Number(event.attempts || 0) + 1;

  event.lastAttemptAt =
    new Date().toISOString();

  if(event.type === "welcome"){

    return sendRizoraWelcomeEmail({
      to:user.email,
      username:user.username,
      displayName:user.displayName,
      referralCode:user.referralCode,
      publicUrl:"https://rizora.com.ng"
    });

  }

  if(String(event.type).startsWith("verification_")){

    const payload = event.payload || {};

    return sendRizoraEmail({
      to:user.email,
      subject:payload.subject || "RIZORA verification update",
      text:payload.text || "Your RIZORA verification status has been updated.",
      html:payload.html || "<p>Your RIZORA verification status has been updated.</p>"
    });

  }

  throw new Error("Unsupported email event type.");
}
function getPublicBaseURL(req) {
  const configured =
    String(process.env.RIZORA_PUBLIC_URL || "").trim().replace(/\/+$/,"");
  if (configured) return configured;

  const forwardedHost =
    String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = forwardedHost || String(req.headers.host || "").trim();

  if (host && /(^|\.)rizora\.com\.ng$/i.test(host)) {
    return "https://" + host.replace(/\/+$/,"");
  }

  return "https://rizora.com.ng";
}


// ============================================================
// PASSWORD HASHING
// ============================================================


function hashPasswordSync(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.pbkdf2Sync(
    String(password),
    salt,
    120000,
    64,
    "sha512"
  );
  return salt + ":" + derived.toString("hex");
}

function ensureOfficialPlatformAccount(db) {
  let account = db.users.find(function(user) {
    return normalizeUsername(user.username) === "rizora";
  });

  const configuredPassword = String(
    process.env.RIZORA_OFFICIAL_PASSWORD || ""
  ).trim();
  const configuredEmail = normalizeEmail(
    process.env.RIZORA_OFFICIAL_EMAIL ||
    "official@rizora.com.ng"
  );

  if (!account) {
    account = {
      id: "usr_rizora",
      username: "rizora",
      publicUsername: "rizora",
      displayName: "RIZORA",
      email: configuredEmail,
      passwordHash: configuredPassword
        ? hashPasswordSync(configuredPassword)
        : "",
      passwordSetupRequired: !configuredPassword,
      role: "official_platform",
      status: "active",
      points: 0,
      referralCode: randomReferralCode("rizora"),
      referredBy: null,
      referralCount: 0,
      verified: true,
      verificationStatus: "verified",
      verificationType: "official_platform",
      official: true,
      accountType: "platform",
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      avatarUrl: "/rizora-mark.webp"
    };

    db.users.push(account);
  } else {
    account.publicUsername = "rizora";
    account.displayName = "RIZORA";
    account.email = account.email || configuredEmail;
    account.role = "official_platform";
    account.status = "active";
    account.verified = true;
    account.verificationStatus = "verified";
    account.verificationType = "official_platform";
    account.official = true;
    account.accountType = "platform";
    account.avatarUrl = account.avatarUrl || "/rizora-mark.webp";

    if (configuredPassword) {
      account.passwordHash = hashPasswordSync(configuredPassword);
      account.passwordSetupRequired = false;
    }
  }

  return account;
}

function configuredPasswordForUser(username) {
  const normalized = normalizeUsername(username);

  if (normalized === "romi" || normalized === "romi.noir") {
    return String(
      process.env.RIZORA_ROMI_PASSWORD ||
      process.env.RIZORA_SUPER_ADMIN_PASSWORD ||
      ""
    ).trim();
  }

  if (normalized === "israel" || normalized === "superadmin2") {
    return String(
      process.env.RIZORA_SUPERADMIN2_PASSWORD ||
      process.env.RIZORA_ISRAEL_ADMIN_PASSWORD ||
      process.env.RIZORA_SUPER_ADMIN_PASSWORD ||
      ""
    ).trim();
  }

  return "";
}

function hasConfiguredSuperAdminPassword() {
  return Boolean(
    configuredPasswordForUser("romi") ||
    configuredPasswordForUser("israel")
  );
}

function ensureConfiguredSuperAdminAccounts(db) {
  if (!hasConfiguredSuperAdminPassword()) return false;

  const configured = [
    {
      username: "romi",
      publicUsername: "romi.noir",
      socialHandle: "romi.noir",
      email: normalizeEmail(
        process.env.RIZORA_SUPER_ADMIN_EMAIL ||
        "romi@rizora.com.ng"
      ),
      displayName: "RoMi"
    },
    {
      username: "israel",
      publicUsername: "israel",
      socialHandle: "",
      email: normalizeEmail(
        process.env.RIZORA_ISRAEL_ADMIN_EMAIL ||
        "israel@rizora.com.ng"
      ),
      displayName: "Israel"
    }
  ];

  let changed = false;

  for (const item of configured) {
    const password = configuredPasswordForUser(item.username);

    if (!password) {
      continue;
    }

    let user = db.users.find(
      (entry) =>
        normalizeUsername(entry.username) === item.username
    );

    if (!user) {
      user = {
        id: uid("usr_"),
        username: item.username,
        publicUsername: item.publicUsername,
        displayName: item.displayName,
        email: item.email,
        emailVerified: true,
        socialHandle: item.socialHandle,
        passwordHash: hashPasswordSync(password),
        passwordSetupRequired: false,
        role: "super_admin",
        status: "active",
        points: 0,
        referralCode: randomReferralCode(item.username),
        referredBy: null,
        referralCount: 0,
        verified: true,
        verificationStatus: "verified",
        verificationType:
          item.username === "romi"
            ? "official_creator"
            : "super_admin",
        official: true,
        accountType:
          item.username === "romi"
            ? "creator"
            : "super_admin",
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
        avatarUrl: "/rizora-mark.webp"
      };
      db.users.push(user);
      changed = true;
      continue;
    }

    if (!normalizeEmail(user.email) && item.email) {
      user.email = item.email;
      changed = true;
    }
    if (user.emailVerified !== true) {
      user.emailVerified = true;
      changed = true;
    }
    if (user.publicUsername !== item.publicUsername) {
      user.publicUsername = item.publicUsername;
      changed = true;
    }

    if (
      item.socialHandle &&
      user.socialHandle !== item.socialHandle
    ) {
      user.socialHandle = item.socialHandle;
      changed = true;
    }

    if (user.role !== "super_admin") {
      user.role = "super_admin";
      changed = true;
    }

    if (user.status !== "active") {
      user.status = "active";
      changed = true;
    }

    if (user.plan !== "premium_plus") {
      user.plan = "premium_plus";
      changed = true;
    }

    if (
      user.verified !== true ||
      user.verificationStatus !== "verified"
    ) {
      user.verified = true;
      user.verificationStatus = "verified";
      changed = true;
    }

    if (
      user.official !== true ||
      user.accountType !== (
        item.username === "romi"
          ? "creator"
          : "super_admin"
      ) ||
      user.verificationType !== (
        item.username === "romi"
          ? "official_creator"
          : "super_admin"
      )
    ) {
      user.official = true;
      user.accountType =
        item.username === "romi"
          ? "creator"
          : "super_admin";

      user.verificationType =
        item.username === "romi"
          ? "official_creator"
          : "super_admin";

      changed = true;
    }

    if (!user.referralCode) {
      user.referralCode = randomReferralCode(user.username);
      changed = true;
    }

    if (
      item.username === "romi" &&
      (
        user.verificationStatus !== "verified" ||
        user.verified !== true ||
        user.verificationType !== "official_creator" ||
        user.official !== true ||
        user.accountType !== "creator"
      )
    ) {
      user.verified = true;
      user.verificationStatus = "verified";
      user.verificationType = "official_creator";
      user.official = true;
      user.accountType = "creator";
      changed = true;
    }

    user.passwordHash = hashPasswordSync(password);
    user.passwordSetupRequired = false;
    changed = true;
  }

  return changed;
}


function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");

    crypto.pbkdf2(
      password,
      salt,
      120000,
      64,
      "sha512",
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(
          `${salt}:${derivedKey.toString("hex")}`
        );
      }
    );
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve, reject) => {
    if (
      !storedHash ||
      !storedHash.includes(":")
    ) {
      resolve(false);
      return;
    }

    const [salt, originalHash] =
      storedHash.split(":");

    crypto.pbkdf2(
      password,
      salt,
      120000,
      64,
      "sha512",
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        const derivedHash =
          derivedKey.toString("hex");

        const a =
          Buffer.from(
            originalHash,
            "hex"
          );

        const b =
          Buffer.from(
            derivedHash,
            "hex"
          );

        if (a.length !== b.length) {
          resolve(false);
          return;
        }

        resolve(
          crypto.timingSafeEqual(a, b)
        );
      }
    );
  });
}



function base32Decode(input) {
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean=String(input||"").replace(/=+$/,"").toUpperCase().replace(/[^A-Z2-7]/g,"");
  let bits=0,value=0,bytes=[];
  for(const ch of clean){
    const idx=alphabet.indexOf(ch); if(idx<0) continue;
    value=(value<<5)|idx; bits+=5;
    if(bits>=8){bytes.push((value>>>(bits-8))&255);bits-=8;}
  }
  return Buffer.from(bytes);
}
function totpCodeForServer(secret, timestampMs) {
  const key=base32Decode(secret);
  const counter=Math.floor((Number(timestampMs||Date.now())/1000)/30);
  const buf=Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter/0x100000000),0);
  buf.writeUInt32BE(counter>>>0,4);
  const digest=crypto.createHmac("sha1",key).update(buf).digest();
  const offset=digest[digest.length-1]&15;
  const num=((digest[offset]&127)<<24)|(digest[offset+1]<<16)|(digest[offset+2]<<8)|digest[offset+3];
  return String(num%1000000).padStart(6,"0");
}
function verifyTotpCode(secret, code) {
  const normalized=String(code||"").replace(/\s/g,"");
  if(!/^\d{6}$/.test(normalized)) return false;
  for(const drift of [-1,0,1]) if(totpCodeForServer(secret,Date.now()+drift*30000)===normalized) return true;
  return false;
}

// ============================================================
// REQUEST BODY
// ============================================================

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let settled = false;

    req.setEncoding("utf8");

    req.on("data", chunk => {
      if (settled) return;
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_SIZE) {
        settled = true;
        reject(new Error("Request body too large."));
        try { req.destroy(); } catch (_) {}
      }
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const body = raw.trim();
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });

    req.on("error", error => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}


async function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let settled = false;

    req.setEncoding("utf8");

    req.on("data", chunk => {
      if (settled) return;
      raw += chunk;

      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_SIZE) {
        settled = true;
        reject(new Error("Request body too large."));
        try { req.destroy(); } catch (_) {}
      }
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(raw);
    });

    req.on("error", error => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}


async function readLargeJSONBody(req, limit) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let settled = false;
    req.setEncoding("utf8");
    req.on("data", chunk => {
      if (settled) return;
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > limit) {
        settled = true;
        reject(new Error("Request body too large."));
        try { req.destroy(); } catch (_) {}
      }
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      const body = raw.trim();
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch (_) { reject(new Error("Invalid JSON body.")); }
    });
    req.on("error", error => { if (!settled) { settled = true; reject(error); } });
  });
}

// ============================================================
// RATE LIMITING
// ============================================================

function checkRateLimit(
  map,
  key,
  windowMs,
  maxAttempts
) {
  const current = now();

  const existing = map.get(key);

  if (
    !existing ||
    current - existing.startedAt > windowMs
  ) {
    map.set(key, {
      startedAt: current,
      count: 1
    });

    return true;
  }

  existing.count += 1;

  if (existing.count > maxAttempts) {
    return false;
  }

  return true;
}


// ============================================================
// AUDIT
// ============================================================

function audit(
  db,
  action,
  actor,
  details = {}
) {
  db.auditLogs.unshift({
    id: uid("audit_"),

    action,

    actor: actor
      ? {
          id: actor.id,
          username: actor.username,
          role: actor.role
        }
      : null,

    details,

    createdAt:
      new Date().toISOString()
  });

  if (db.auditLogs.length > 2000) {
    db.auditLogs.length = 2000;
  }
}


// ============================================================
// AUTH / SESSIONS
// ============================================================

function cleanupSessions(db) {
  const current = now();

  if (!db.sessions) {
    db.sessions = [];
    return;
  }

  if (!Array.isArray(db.sessions)) {
    const sessions = [];

    for (
      const [key, session] of
      Object.entries(db.sessions)
    ) {
      if (
        !session ||
        typeof session !== "object"
      ) {
        continue;
      }

      if (
        session.expiresAt &&
        new Date(session.expiresAt)
          .getTime() > current
      ) {
        if (!session.token) {
          session.token = key;
        }

        sessions.push(session);
      }
    }

    db.sessions = sessions;
    return;
  }

  db.sessions = db.sessions.filter(
    (session) => {
      if (
        !session ||
        typeof session !== "object"
      ) {
        return false;
      }

      if (!session.expiresAt) {
        return false;
      }

      return (
        new Date(
          session.expiresAt
        ).getTime() > current
      );
    }
  );
}

// ============================================================
// AUTH RATE LIMIT + SECURITY HELPERS
// ============================================================

const AUTH_RATE_LIMIT_WINDOW_MS =
  15 * 60 * 1000;

const AUTH_RATE_LIMIT_MAX_ATTEMPTS =
  10;

function getRequestIP(req){
  return String(
    req?.headers?.["x-forwarded-for"] ||
    req?.socket?.remoteAddress ||
    ""
  )
  .split(",")[0]
  .trim();
}

function checkAuthRateLimit(db, req, action){

  db.authRateLimits ||= [];

  const nowTime = Date.now();

  db.authRateLimits =
    db.authRateLimits.filter(
      item =>
        nowTime - item.createdAt <
        AUTH_RATE_LIMIT_WINDOW_MS
    );

  const key =
    action + ":" + getRequestIP(req);

  const attempts =
    db.authRateLimits.filter(
      item => item.key === key
    ).length;

  if(
    attempts >= AUTH_RATE_LIMIT_MAX_ATTEMPTS
  ){
    return false;
  }

  db.authRateLimits.push({
    key,
    action,
    createdAt: nowTime
  });

  return true;
}


function recordFailedLogin(db,user){

  if(!user){
    return;
  }

  user.failedLoginAttempts =
    Number(user.failedLoginAttempts || 0) + 1;

  if(
    user.failedLoginAttempts >= 5
  ){
    user.lockedUntil =
      new Date(
        Date.now() + 15 * 60 * 1000
      ).toISOString();
  }
}


function clearFailedLogin(user){

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;

}

function createSession(
  db,
  userId,
  req
) {
  cleanupSessions(db);

  const token =
    crypto.randomBytes(48).toString("hex");

  const session = {
    id: uid("session_"),
    token,
    userId,
    ip:
      req?.socket?.remoteAddress || "",
    userAgent:
      String(req?.headers?.["user-agent"] || "").slice(0,300),
    createdAt:
      new Date().toISOString(),
    lastActiveAt:
      new Date().toISOString(),
    expiresAt:
      new Date(
        now() + SESSION_TTL_MS
      ).toISOString()
  };

  db.sessions.push(session);

  return token;
}

function getCurrentUser(
  db,
  req
) {
  cleanupSessions(db);

  const bearerToken =
    getBearerToken(req);

  const cookieToken =
    parseCookies(req).rizora_session || "";

  const tokens = [];

  if (bearerToken) {
    tokens.push(bearerToken);
  }

  if (
    cookieToken &&
    cookieToken !== bearerToken
  ) {
    tokens.push(cookieToken);
  }

  for (const token of tokens) {
    const session =
      db.sessions.find(
        (item) =>
          item.token === token &&
          new Date(item.expiresAt).getTime() > now()
      );

    if (!session) {
      continue;
    }

    const user =
      db.users.find(
        (item) =>
          item.id === session.userId
      );

    if (user) {

      session.lastActiveAt =
        new Date().toISOString();

      return user;
    }
  }

  return null;
}

// ============================================================
// TASKS
// ============================================================


const TASK_COOLDOWN_MS = 7 * 60 * 1000;

const RIZORA_FEATURE_LAYER_V1 = true;

function rizoraTaskSeen(db, userId, taskId) {
  db.taskSeen ||= {};
  const state = db.taskSeen[userId];

  if (Array.isArray(state)) {
    return state.includes(taskId);
  }

  if (state && typeof state === "object") {
    const completed = Array.isArray(state.completed) ? state.completed : [];
    return completed.includes(taskId);
  }

  return false;
}

function rizoraMarkTaskSeen(db, userId, taskId) {
  db.taskSeen ||= {};
  const current = db.taskSeen[userId];

  if (Array.isArray(current)) {
    const completed = current.includes(taskId) ? current.slice() : current.concat(taskId);
    db.taskSeen[userId] = completed.slice(-1000);
    return;
  }

  const state =
    current && typeof current === "object"
      ? current
      : {};

  const completed = Array.isArray(state.completed)
    ? state.completed.slice()
    : [];

  if (!completed.includes(taskId)) {
    completed.push(taskId);
  }

  state.completed = completed.slice(-1000);

  if (!state.generated || typeof state.generated !== "object") {
    state.generated = {};
  }

  db.taskSeen[userId] = state;
}



/* ============================================================
   RIZORA_FRESH_TASK_ENGINE
   ============================================================ */

const RIZORA_GENERATED_ACTIONS = [
  { key: "post", name: "Create a new piece of creator content" },
  { key: "profile", name: "Improve one part of your creator profile" },
  { key: "engage", name: "Meaningfully engage with another creator" },
  { key: "review", name: "Review one of your recent posts" },
  { key: "audience", name: "Study your audience and choose one content idea" },
  { key: "hook", name: "Create a stronger hook for your next post" },
  { key: "caption", name: "Improve a caption for your next post" },
  { key: "plan", name: "Plan your next three creator posts" }
];

const RIZORA_GENERATED_PLATFORMS = [
  { key: "tiktok", name: "TikTok" },
  { key: "instagram", name: "Instagram" },
  { key: "youtube", name: "YouTube" },
  { key: "x", name: "X" },
  { key: "facebook", name: "Facebook" }
];

function rizoraTaskSeenState(db, userId) {
  db.taskSeen ||= {};

  const current = db.taskSeen[userId];

  if (Array.isArray(current)) {
    const state = {
      completed: current.slice(-1000),
      generated: {}
    };
    db.taskSeen[userId] = state;
    return state;
  }

  if (!current || typeof current !== "object") {
    db.taskSeen[userId] = {
      completed: [],
      generated: {}
    };
    return db.taskSeen[userId];
  }

  if (!Array.isArray(current.completed)) {
    current.completed = [];
  }

  if (!current.generated || typeof current.generated !== "object" || Array.isArray(current.generated)) {
    current.generated = {};
  }

  return current;
}

function rizoraGeneratedSeen(db, userId, key) {
  const state = rizoraTaskSeenState(db, userId);
  return !!state.generated[`generated:${key}`];
}

function rizoraMarkGeneratedSeen(db, userId, key) {
  const state = rizoraTaskSeenState(db, userId);
  state.generated[`generated:${key}`] = Date.now();

  const generatedKeys = Object.keys(state.generated);
  if (generatedKeys.length > 1000) {
    generatedKeys
      .sort((a, b) => Number(state.generated[a]) - Number(state.generated[b]))
      .slice(0, generatedKeys.length - 1000)
      .forEach((item) => delete state.generated[item]);
  }
}

function rizoraGenerateFreshTasks(db, userId) {
  const candidates = [];

  for (const action of RIZORA_GENERATED_ACTIONS) {
    for (const platform of RIZORA_GENERATED_PLATFORMS) {
      const key = `${action.key}:${platform.key}`;

      if (rizoraGeneratedSeen(db, userId, key)) continue;

      candidates.push({
        id: `generated_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        type: "generated",
        generated: true,
        sourceKey: key,
        title: `${action.name} on ${platform.name}`,
        description:
          `${action.name} on ${platform.name}. ` +
          `Keep it authentic and focused on creator growth.`,
        platform: platform.key,
        points: 10,
        reward: 10,
        active: true,
        creatorId: null,
        creatorUsername: "RIZORA"
      });
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const fresh = candidates.slice(0, 4);

  for (const task of fresh) {
    rizoraMarkGeneratedSeen(db, userId, task.sourceKey);
  }

  return fresh;
}

const DEFAULT_TASKS = [
  {
    id: "rizora_tiktok",
    title: "Follow @official_rizora.hq on TikTok",
    description: "Follow the official RIZORA TikTok account.",
    points: 100,
    type: "social_follow",
    platform: "tiktok",
    url: "https://www.tiktok.com/@official_rizora.hq",
    active: true
  },
  {
    id: "rizora_instagram",
    title: "Follow @rizora.hq on Instagram",
    description: "Follow the official RIZORA Instagram account.",
    points: 75,
    type: "social_follow",
    platform: "instagram",
    url: "https://www.instagram.com/rizora.hq",
    active: true
  },
  {
    id: "rizora_x",
    title: "Follow @Rizora_hq on X",
    description: "Follow the official RIZORA X account.",
    points: 75,
    type: "social_follow",
    platform: "x",
    url: "https://x.com/Rizora_hq",
    active: true
  },
  {
    id: "romi_tiktok",
    title: "Follow @romi.noir on TikTok",
    description: "Follow RoMi on TikTok.",
    points: 75,
    type: "social_follow",
    platform: "tiktok",
    url: "https://www.tiktok.com/@romi.noir",
    active: true
  },
  {
    id: "rizora_explore",
    title: "Explore RIZORA",
    description: "Explore the RIZORA creator platform.",
    points: 50,
    type: "engagement",
    url: "/",
    active: true
  },
  {
    id: "rizora_share",
    title: "Share RIZORA",
    description: "Share your referral link. Points unlock after a new creator signs up through it.",
    points: 50,
    type: "social_share",
    url: "/",
    active: true
  },
  {
    id: "rizora_create",
    title: "Create your first post",
    description: "Create and publish content.",
    points: 100,
    type: "creator",
    url: "/",
    active: true
  },
  {
    id: "rizora_profile",
    title: "Complete your profile",
    description: "Make your RIZORA profile ready.",
    points: 75,
    type: "profile",
    url: "/",
    active: true
  },
  {
    id: "rizora_invite",
    title: "Invite a creator",
    description: "Invite another creator to RIZORA.",
    points: 150,
    type: "referral",
    url: "/",
    active: true
  }
];

function seedTasks(db) {
  const officialRewardIds = new Set([
    "rizora_tiktok",
    "rizora_instagram",
    "rizora_x",
    "romi_tiktok",
    "rizora_explore",
    "rizora_share",
    "rizora_create",
    "rizora_profile",
    "rizora_invite"
  ]);

  for (const task of DEFAULT_TASKS) {
    const existing = db.tasks.find(
      x => x.id === task.id
    );

    if (!existing) {
      db.tasks.push({
        ...task,
        createdAt: new Date().toISOString()
      });
      continue;
    }

    // Preserve admin/user task state, but repair missing defaults and
    // keep the documented official reward values authoritative.
    if (officialRewardIds.has(task.id)) {
      Object.assign(existing, {
        title: task.title,
        description: task.description,
        type: task.type,
        platform: task.platform,
        url: task.url,
        active: true,
        points: task.points,
        reward: task.points
      });
    } else {
      existing.title ||= task.title;
      existing.description ||= task.description;
      existing.type ||= task.type;
      existing.platform ||= task.platform;
      existing.url ||= task.url;
      if (typeof existing.active !== "boolean") existing.active = task.active !== false;
      if (!Number.isFinite(Number(existing.points))) existing.points = task.points;
    }
  }
}

function getCooldown(db, userId) {
  db.taskCooldowns ||= {};

  const state =
    db.taskCooldowns[userId];

  if (!state) {
    return {
      active: false,
      remainingMs: 0,
      nextAvailableAt: null
    };
  }

  const next =
    new Date(
      state.nextAvailableAt
    ).getTime();

  const remaining =
    Math.max(
      0,
      next - Date.now()
    );

  return {
    active: remaining > 0,
    remainingMs: remaining,
    nextAvailableAt:
      remaining > 0
        ? state.nextAvailableAt
        : null
  };
}

function startCooldown(
  db,
  userId,
  taskId
) {
  db.taskCooldowns ||= {};

  const next =
    new Date(
      Date.now() + TASK_COOLDOWN_MS
    ).toISOString();

  db.taskCooldowns[userId] = {
    lastTaskId: taskId,
    nextAvailableAt: next
  };

  return next;
}

function addLedger(
  db,
  userId,
  type,
  amount,
  details
) {
  db.pointsLedger ||= [];

  db.pointsLedger.push({
    id:
      "ledger_" +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2),
    userId,
    type,
    amount,
    details: details || {},
    createdAt:
      new Date().toISOString()
  });
}

function validURL(value) {
  try {
    const u =
      new URL(
        String(value || "").trim()
      );

    if (
      u.protocol !== "http:" &&
      u.protocol !== "https:"
    ) {
      return "";
    }

    return u.toString();

  } catch {
    return "";
  }
}
// REFERRALS
// ============================================================

function applyReferral(db,newUser,referralCode,sourceLabel){
  db.referrals ||= [];
  const existingReferral=db.referrals.find(referral=>referral.referredUserId===newUser.id);
  if(existingReferral){newUser.referredBy ||= existingReferral.referrerId;return existingReferral;}
  if(newUser.referredBy)return null;
  const code=cleanString(referralCode,100);
  if(!code)return null;
  const inviter=db.users.find(user=>user.referralCode&&user.referralCode.toLowerCase()===code.toLowerCase());
  if(!inviter||inviter.id===newUser.id)return null;
  newUser.referredBy=inviter.id;
  const referral={
    id:uid("ref_"),referrerId:inviter.id,referredUserId:newUser.id,code:inviter.referralCode,
    reward:0,pendingReward:REFERRAL_SIGNUP_REWARD,memberReward:REFERRAL_MILESTONE_REWARD,
    source:cleanString(sourceLabel,40)||"direct",createdAt:new Date().toISOString(),
    activatedAt:null,activationType:"",status:"pending_activation"
  };
  db.referrals.push(referral);
  return referral;
}

function activateReferralIfEligible(db,referredUser,activationType){
  if(!db||!referredUser||referredUser.status!=="active")return null;
  const communityOffer=db.communityHQ&&db.communityHQ.settings;
  if(!communityOffer||communityOffer.spotlightEnabled!==true||!Number.isFinite(Number(communityOffer.spotlightCost))||Number(communityOffer.spotlightCost)<100){
    db.referrals ||= [];
    const readyReferral=db.referrals.find(item=>item.referredUserId===referredUser.id&&item.status==="pending_activation");
    if(readyReferral&&!readyReferral.activationReadyAt){
      readyReferral.activationReadyAt=new Date().toISOString();
      readyReferral.activationType=cleanString(activationType,50)||"verified_app_action";
      saveDB(db);
    }
    return null;
  }
  db.referrals ||= [];
  const referral=db.referrals.find(item=>item.referredUserId===referredUser.id&&item.status==="pending_activation");
  if(!referral)return null;
  const inviter=(db.users||[]).find(item=>item.id===referral.referrerId);
  if(!inviter||inviter.id===referredUser.id||inviter.status!=="active")return null;
  const inviterReward=Math.max(0,Math.floor(Number(referral.pendingReward||REFERRAL_SIGNUP_REWARD)));
  const memberReward=Math.max(0,Math.floor(Number(referral.memberReward||REFERRAL_MILESTONE_REWARD)));
  const now=new Date().toISOString();
  referral.status="completed";referral.reward=inviterReward;referral.memberReward=memberReward;
  referral.activatedAt=now;referral.activationType=cleanString(activationType,50)||"verified_app_action";
  referral.pendingReward=0;
  inviter.referralCount=Number(inviter.referralCount||0)+1;
  inviter.points=Number(inviter.points||0)+inviterReward;
  referredUser.points=Number(referredUser.points||0)+memberReward;
  addLedger(db,inviter.id,"referral_reward",inviterReward,{referralId:referral.id,referredUserId:referredUser.id,activationType:referral.activationType});
  addLedger(db,referredUser.id,"referral_welcome_reward",memberReward,{referralId:referral.id,referrerId:inviter.id,activationType:referral.activationType});
  db.notifications ||= [];
  db.notifications.unshift({id:uid("notif_"),userId:inviter.id,title:"Your referral is active",message:"A creator you invited completed their first verified RIZORA action. "+inviterReward+" points were added to your balance.",type:"activity",read:false,createdAt:now});
  db.notifications.unshift({id:uid("notif_"),userId:referredUser.id,title:"Welcome reward unlocked",message:"Your first verified RIZORA action unlocked "+memberReward+" welcome points.",type:"activity",read:false,createdAt:now});
  saveDB(db);
  return referral;
}

const HOOKS = [
  "POV: you finally stopped overthinking and posted it.",
  "Nobody talks about this part of being a creator...",
  "This is your sign to stop waiting.",
  "I wish I knew this before I started creating.",
  "You are probably doing this wrong.",
  "Wait till you see the ending.",
  "Here is what actually changed everything for me.",
  "Small creators need to hear this."
];

const HASHTAGS = [
  "#fyp",
  "#viral",
  "#creator",
  "#contentcreator",
  "#tiktok",
  "#reels",
  "#growth",
  "#trending",
  "#explore",
  "#rizora"
];

const CAPTIONS = [
  "Building quietly. The results will speak.",
  "No pressure. Just progress.",
  "One post at a time.",
  "Still learning. Still creating.",
  "The journey is just getting started.",
  "Create it. Post it. Improve it.",
  "Small steps. Big aura.",
  "Consistency > motivation."
];

function randomItems(
  array,
  amount = 5
) {
  const copy = [...array];

  for (
    let i = copy.length - 1;
    i > 0;
    i--
  ) {
    const j =
      Math.floor(
        Math.random() * (i + 1)
      );

    [
      copy[i],
      copy[j]
    ] = [
      copy[j],
      copy[i]
    ];
  }

  return copy.slice(
    0,
    amount
  );
}


// ============================================================
// ADMIN HELPERS
// ============================================================

function requireAdmin(
  res,
  user
) {
  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );

    return false;
  }

  if (!isAdmin(user)) {
    sendError(
      res,
      403,
      "Admin access required."
    );

    return false;
  }

  return true;
}

function requireSuperAdmin(
  res,
  user
) {
  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );

    return false;
  }

  if (!isSuperAdmin(user)) {
    sendError(
      res,
      403,
      "Product operations access required."
    );

    return false;
  }

  return true;
}

function requireProductOperator(res, user) {
  if (!user) {
    sendError(res, 401, "Authentication required.");
    return false;
  }
  if (!isProductOperator(user)) {
    sendError(res, 403, "Product operations access required.");
    return false;
  }
  return true;
}


// ============================================================
// ADMIN STATS
// ============================================================

function getAdminStats(db) {
  const totalUsers =
    db.users.length;

  const activeUsers =
    db.users.filter(
      (user) =>
        user.status === "active"
    ).length;

  const blockedUsers =
    db.users.filter(
      (user) =>
        user.status === "blocked"
    ).length;

  const admins =
    db.users.filter(
      (user) =>
        user.role === "admin"
    ).length;

  const superAdmins =
    db.users.filter(
      (user) =>
        user.role === "super_admin"
    ).length;

  const totalPoints =
    db.users.reduce(
      (sum, user) =>
        sum +
        Number(user.points || 0),
      0
    );

  const totalTaskCompletions =
    db.taskCompletions.length;

  const totalReferrals =
    db.referrals.length;

  return {
    totalUsers,
    activeUsers,
    blockedUsers,
    admins,
    superAdmins,
    totalPoints,
    totalTaskCompletions,
    totalReferrals,

    emails:{
      total:
        (db.emailEvents || []).length,

      sent:
        (db.emailEvents || []).filter(
          e => e.status === "sent"
        ).length,

      failed:
        (db.emailEvents || []).filter(
          e => e.status === "failed"
        ).length,

      queued:
        (db.emailEvents || []).filter(
          e => e.status === "queued"
        ).length
    }
  };
}


// ============================================================
// STATIC FILES
// ============================================================

const MIME_TYPES = {
  ".html":
    "text/html; charset=utf-8",

  ".js":
    "application/javascript; charset=utf-8",

  ".css":
    "text/css; charset=utf-8",

  ".json":
    "application/json; charset=utf-8",

  ".webmanifest":
    "application/manifest+json",

  ".png":
    "image/png",

  ".jpg":
    "image/jpeg",

  ".jpeg":
    "image/jpeg",

  ".gif":
    "image/gif",

  ".svg":
    "image/svg+xml",

  ".ico":
    "image/x-icon",

  ".webp":
    "image/webp",

  ".txt":
    "text/plain; charset=utf-8"
};

const PUBLIC_ROOT_FILES = new Set([
  "rizora-loader.css", "rizora-loader.js", "rizora-ui-reactants.css",
  "rizora-landing-splash.css", "rizora-chatroom.css", "rizora-snap-notifications.css", "rizora-presentation-stability.css",
  "index.html", "work-with-rizora.html", "verification.html", "terms.html", "privacy.html", "delete-account.html", "copyright.html", "info.html", "rizora-info-refresh.css", "romi-noir.html", "favour-studio.html", "favour-studio.css", "favour-studio.js", "favour-studio.webmanifest", "rizora-community-hq-ui.js", "rizora-community-hq.css", "manifest.json", "robots.txt", "sitemap.xml", "service-worker.js", "sw.js", "rizora-cover.png", "rizora-mark.webp", "rizora-space.png",
  "rizora-theme.js",
  "rizora-v2-studio.css",
  "rizora-v2-studio-page.css",
  "rizora-v2-studio-tools.css",
  "rizora-v2-studio-daw.css",
  "rizora-v2-community-fixes.css",
  "rizora-v2-product-refresh.css",
  "rizora-v2-layout-repair.css", "rizora-v2-creator-experience.css",
  "rizora-public-nav-fixed.css",
  "rizora-icon-32.png",
  "rizora-icon-128.png",
  "rizora-brand-system.css",
  "rizora-v2-monochrome.css",
  "rizora-theme.css",
  "rizora-v2-player-responsive.css",
  "rizora-v2-landing-mobile.css",
  "rizora-v2-studio-page.js",
  "rizora-audio-studio.js",
  "rizora-audio-studio.css",
  "rizora-links.js",
  "rizora-studio-scroll-fix.css",
  "rizora-v2-player.js",
  "rizora-v2-studio-tools.js",
  "rizora-v2-studio-daw.js",
  "rizora-v2-community-fixes.js",
  "rizora-v2-tagging.js",
  "rizora-owner-command-center.css", "rizora-owner-command-center.js",
  "rizora-landing-splash.js", "rizora-chatroom.js", "rizora-snap-notifications.js", "rizora-focus-logo.js",
  "rizora-v2.css", "rizora-v2.js", "rizora-v2-ads-ui.js", "rizora-v2-business.css", "rizora-v2-business-ui.js",
  "rizora-v2-comments.css", "rizora-v2-comments-ui.js", "rizora-v2-downloads.css", "rizora-v2-downloads.js",
  "rizora-v2-enterprise.css", "rizora-v2-enterprise-ui.js", "rizora-v2-events.css", "rizora-v2-events-ui.js",
  "rizora-v2-experience.css", "rizora-v2-creator-os.css", "rizora-v2-global.css", "rizora-v2-global-ui.js", "rizora-v2-growth.css",
  "rizora-v2-growth-ui.js", "rizora-v2-growth-roadmap.js", "rizora-v2-hub.js", "rizora-v2-labs.css", "rizora-v2-labs-ui.js", "rizora-v2-live.js",
  "rizora-v2-media.css", "rizora-v2-media.js", "rizora-v2-modern.css", "rizora-v2-modern-ui.js",
  "rizora-v2-music-ui.js", "rizora-v2-next.css", "rizora-v2-next.js", "rizora-v2-series.css",
  "rizora-v2-series-ui.js", "rizora-v2-suite.css", "rizora-v2-suite.js", "rizora-v2-upgrades.css",
  "rizora-v2-upgrades-ui.js", "rizora-v2-live-client.js", "rizora-v2-live-media.css", "rizora-v2-voice.js", "rizora-v2-chat-ui.js", "rizora-v2-chat-ui.css"
]);

function isAllowedStaticPath(relativePath) {
  const normalized = String(relativePath || "").replace(/\\/g, "/");
  return PUBLIC_ROOT_FILES.has(normalized) || normalized.startsWith("assets/") || normalized.startsWith("creator/");
}

function serveStatic(
  req,
  res,
  pathname
) {
  let requestedPath = pathname;

  if (requestedPath === "/favour-studio" || requestedPath === "/favour-studio/" || requestedPath === "/favour-command-centre" || requestedPath === "/favour-command-centre/") requestedPath = "/favour-studio.html";
  if (requestedPath === "/login" || requestedPath === "/signup" || requestedPath === "/join") requestedPath = "/index.html";
  if (requestedPath === "/work-with-rizora" || requestedPath === "/work-with-rizora/") requestedPath = "/work-with-rizora.html";
  if (requestedPath === "/verification" || requestedPath === "/verification/") requestedPath = "/verification.html";
  if (requestedPath === "/terms" || requestedPath === "/terms/") requestedPath = "/terms.html";
  if (requestedPath === "/privacy" || requestedPath === "/privacy/") requestedPath = "/privacy.html";
  if (requestedPath === "/delete-account" || requestedPath === "/delete-account/") requestedPath = "/delete-account.html";
  if (requestedPath === "/copyright" || requestedPath === "/copyright/") requestedPath = "/copyright.html";
  if (requestedPath === "/info" || requestedPath === "/info/") requestedPath = "/info.html";
  if (requestedPath === "/romi-noir" || requestedPath === "/romi-noir/") requestedPath = "/romi-noir.html";

  if (
    requestedPath === "/" ||
    requestedPath === ""
  ) {
    requestedPath = "/index.html";
  }

  // Decode URL safely.
  try {
    requestedPath = decodeURIComponent(requestedPath);
  } catch {
    sendError(res, 400, "Bad request.");
    return;
  }

  // Normalize separators and block traversal.
  requestedPath = requestedPath.replace(/\\/g, "/");

  if (
    requestedPath.includes("\0") ||
    requestedPath.includes("..")
  ) {
    sendError(res, 403, "Forbidden.");
    return;
  }

  const relativePath =
    requestedPath.replace(/^\/+/, "");

  if (!isAllowedStaticPath(relativePath)) {
    sendError(res, 404, "File not found.");
    return;
  }

  let filePath =
    path.resolve(
      ROOT,
      relativePath
    );

  const rootPath =
    path.resolve(ROOT);

  if (
    filePath !== rootPath &&
    !filePath.startsWith(rootPath + path.sep)
  ) {
    sendError(res, 403, "Forbidden.");
    return;
  }

  if (!fs.existsSync(filePath)) {
    sendError(
      res,
      404,
      "File not found."
    );
    return;
  }

  let stat = fs.statSync(filePath);

  if (stat.isDirectory()) {
    filePath = path.join(filePath, "index.html");
    if (!filePath.startsWith(rootPath + path.sep) || !fs.existsSync(filePath)) {
      sendError(res, 404, "File not found.");
      return;
    }
    stat = fs.statSync(filePath);
  }

  if (!stat.isFile()) {
    sendError(res, 404, "File not found.");
    return;
  }

  const ext =
    path.extname(filePath).toLowerCase();

  const isHtml =
    ext === ".html";

  const isAsset =
    requestedPath.startsWith("/assets/");

  const cacheControl =
    isHtml
      ? "no-cache, no-store, must-revalidate"
      : isAsset
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600";

  res.writeHead(
    200,
    {
      "Content-Type":
        MIME_TYPES[ext] ||
        "application/octet-stream",

      "Cache-Control":
        cacheControl,

      "Access-Control-Allow-Origin":
        "https://rizora.com.ng"
    }
  );

  fs.createReadStream(
    filePath
  ).on("error", () => {
    if (!res.headersSent) {
      sendError(
        res,
        500,
        "Unable to read file."
      );
    } else {
      res.destroy();
    }
  }).pipe(res);
}

// ============================================================
// REQUEST HANDLER
// ============================================================

function applySecurityHeaders(res){

  res.setHeader(
    "X-Content-Type-Options",
    "nosniff"
  );

  res.setHeader(
    "X-Frame-Options",
    "SAMEORIGIN"
  );

  res.setHeader(
    "Referrer-Policy",
    "strict-origin-when-cross-origin"
  );

  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(self), geolocation=()"
  );

  const connectSources = [
    "'self'",
    "https://rizora-guse.onrender.com",
    "https://api.cloudinary.com",
    "https://challenges.cloudflare.com"
  ];
  try {
    const livekitUrl = new URL(String(process.env.LIVEKIT_URL || "").trim());
    if (["wss:", "ws:"].includes(livekitUrl.protocol)) {
      connectSources.push(livekitUrl.origin);
      livekitUrl.protocol = livekitUrl.protocol === "wss:" ? "https:" : "http:";
      connectSources.push(livekitUrl.origin);
    }
  } catch (_) {}

  try {
    const supabaseOrigin = new URL(process.env.SUPABASE_URL || "").origin;
    if (supabaseOrigin !== "null") connectSources.push(supabaseOrigin);
  } catch (_) {}

  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src " + connectSources.join(" ") + "; frame-src 'self' https://accounts.google.com https://challenges.cloudflare.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://accounts.google.com https://challenges.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com"
  );

  if(
    process.env.NODE_ENV === "production"
  ){
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }

}

let rizoraIntegrationHealthCache = { expiresAt: 0, value: null };

async function rizoraReadOnlyProviderProbe(url, headers) {
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: headers || {},
      signal: AbortSignal.timeout(6500)
    });
    const body = await response.json().catch(() => null);
    return { ok: response.ok, statusCode: response.status, body };
  } catch (error) {
    return { ok: false, statusCode: 0, body: null,
      message: error && error.name === "TimeoutError" ? "Connection timed out." : "Provider could not be reached." };
  }
}

async function buildRizoraIntegrationHealth(forceRefresh) {
  if (!forceRefresh && rizoraIntegrationHealthCache.value && rizoraIntegrationHealthCache.expiresAt > Date.now()) {
    return rizoraIntegrationHealthCache.value;
  }
  const checkedAt = new Date().toISOString();
  const config = integrationsConfig();
  const items = [];
  const add = (key, label, status, message) => items.push({ key, label, status, message, checkedAt });
  const headers = (key) => ({ apikey: key, Authorization: "Bearer " + key });
  const runProbe = async (key, label, configured, endpoint, requestHeaders, successMessage, inspect) => {
    if (!configured) { add(key, label, "not_configured", "Required environment settings are missing."); return; }
    const result = await rizoraReadOnlyProviderProbe(endpoint, requestHeaders);
    if (!result.ok) { add(key, label, "error", result.message || ("Provider returned HTTP " + result.statusCode + ".")); return; }
    const extra = typeof inspect === "function" ? inspect(result.body) : null;
    if (extra && extra.ok === false) { add(key, label, "error", extra.message || "Required provider resource is unavailable."); return; }
    add(key, label, "connected", extra && extra.message || successMessage || "Provider responded successfully.");
  };

  const checks = [];
  checks.push((async () => {
    if (!DATABASE_URL || !postgresPool || !dbPersistenceReady) {
      add("postgres", "RIZORA PostgreSQL", "error", "Production database persistence is not ready."); return;
    }
    try { await postgresPool.query("SELECT 1"); add("postgres", "RIZORA PostgreSQL", "connected", "Database query succeeded."); }
    catch (_) { add("postgres", "RIZORA PostgreSQL", "error", "Database query failed."); }
  })());

  const supabaseHeaders = config.supabaseServiceKey ? headers(config.supabaseServiceKey) : {};
  checks.push(runProbe("supabase_auth", "Supabase authentication",
    Boolean(config.supabaseUrl && config.supabaseAnonKey),
    config.supabaseUrl ? config.supabaseUrl + "/auth/v1/health" : "https://invalid.invalid",
    config.supabaseAnonKey ? headers(config.supabaseAnonKey) : {},
    "Supabase Auth health endpoint responded."));
  checks.push(runProbe("supabase_storage", "Supabase private media storage",
    Boolean(config.supabaseUrl && config.supabaseServiceKey),
    config.supabaseUrl ? config.supabaseUrl + "/storage/v1/bucket" : "https://invalid.invalid",
    supabaseHeaders,
    "Supabase Storage responded and the configured private bucket was found.",
    (body) => {
      const bucketName = String(config.supabasePrivateBucket || "rizora-private-media");
      const buckets = Array.isArray(body) ? body : (body && Array.isArray(body.data) ? body.data : []);
      const exists = buckets.some((bucket) => bucket && [bucket.name, bucket.id].map(String).includes(bucketName));
      return exists ? { ok: true } : { ok: false, message: "Storage API responded, but the configured private bucket '" + bucketName + "' was not found." };
    }));

  checks.push(runProbe("groq", "Groq AI and transcription", Boolean(process.env.GROQ_API_KEY),
    "https://api.groq.com/openai/v1/models", { Authorization: "Bearer " + String(process.env.GROQ_API_KEY || "") },
    "Groq API key accepted; model catalogue responded."));
  checks.push(runProbe("gemini", "Google Gemini image analysis", Boolean(process.env.GEMINI_API_KEY),
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash",
    { "x-goog-api-key": String(process.env.GEMINI_API_KEY || "") }, "Gemini model endpoint responded."));
  checks.push(runProbe("paystack", "Paystack payments", Boolean(PAYSTACK_SECRET_KEY),
    "https://api.paystack.co/plan?perPage=1", { Authorization: "Bearer " + PAYSTACK_SECRET_KEY },
    "Paystack read-only plan endpoint accepted the live API key."));
  checks.push(runProbe("elevenlabs", "ElevenLabs audio generation", Boolean(process.env.ELEVENLABS_API_KEY),
    "https://api.elevenlabs.io/v1/user", { "xi-api-key": String(process.env.ELEVENLABS_API_KEY || "") },
    "ElevenLabs account endpoint accepted the API key."));
  checks.push(runProbe("replicate", "Replicate stem separation", Boolean(process.env.REPLICATE_API_TOKEN),
    "https://api.replicate.com/v1/account", { Authorization: "Token " + String(process.env.REPLICATE_API_TOKEN || "") },
    "Replicate account endpoint accepted the API token."));
  checks.push(runProbe("resend", "Resend transactional email", Boolean(process.env.RESEND_API_KEY),
    "https://api.resend.com/domains", { Authorization: "Bearer " + String(process.env.RESEND_API_KEY || "") },
    "Resend domains endpoint accepted the API key.",
    (body) => {
      const from = String(process.env.RIZORA_EMAIL_FROM || "RIZORA <noreply@rizora.com.ng>");
      const match = from.match(/@([^>\s]+)/);
      const domainName = match ? match[1].toLowerCase() : "";
      const domains = body && Array.isArray(body.data) ? body.data : [];
      const domain = domains.find((item) => item && String(item.name || "").toLowerCase() === domainName);
      if (!domainName || !domain) return { ok: false, message: "Resend API key works, but the configured sender domain was not found." };
      if (String(domain.status || "").toLowerCase() !== "verified") return { ok: false, message: "Resend API key works, but the sender domain is not verified." };
      return { ok: true, message: "Resend API key accepted and the RIZORA sender domain is verified." };
    }));
  checks.push(runProbe("audius", "Audius music search", true,
    "https://api.audius.co/v1/tracks/search?query=RIZORA&limit=1&app_name=RIZORA",
    process.env.AUDIUS_API_KEY ? { "x-api-key": String(process.env.AUDIUS_API_KEY) } : {},
    "Audius search endpoint responded."));

  const jamendoClient = String(process.env.JAMENDO_CLIENT_ID || "").trim();
  const jamendoApproved = /^(1|true|yes|approved)$/i.test(String(process.env.JAMENDO_PLAY_APPROVED || "").trim());
  if (jamendoClient && !jamendoApproved) add("jamendo", "Jamendo catalogue", "paused", "Paused until Jamendo confirms RIZORA’s applicable playback and commercial-use permissions.");
  else checks.push(runProbe("jamendo", "Jamendo catalogue", Boolean(jamendoClient && jamendoApproved),
    "https://api.jamendo.com/v3.0/tracks/?client_id=" + encodeURIComponent(jamendoClient) + "&format=json&limit=1&search=RIZORA",
    {}, "Jamendo read-only catalogue request responded."));

  const musicBrainzApproved = /^(1|true|yes|approved)$/i.test(String(process.env.MUSICBRAINZ_COMMERCIAL_USE_APPROVED || "").trim());
  if (!musicBrainzApproved) add("musicbrainz", "MusicBrainz metadata", "paused", "Paused until the required commercial-use arrangement is confirmed.");
  else checks.push(runProbe("musicbrainz", "MusicBrainz metadata", true,
    "https://musicbrainz.org/ws/2/recording/?query=RIZORA&fmt=json&limit=1",
    { "User-Agent": String(process.env.MUSICBRAINZ_USER_AGENT || "RIZORA/8.1.0") },
    "MusicBrainz read-only metadata lookup responded."));

  const lyricsApproved = /^(1|true|yes|approved)$/i.test(String(process.env.LRCLIB_LYRICS_DISPLAY_APPROVED || "").trim());
  if (!lyricsApproved) add("lrclib", "LRCLIB lyrics display", "paused", "In-app lyrics remain disabled until display rights are confirmed.");
  else checks.push(runProbe("lrclib", "LRCLIB lyrics", true,
    "https://lrclib.net/api/search?track_name=RIZORA",
    { "User-Agent": String(process.env.LRCLIB_USER_AGENT || "RIZORA/8.1.0") },
    "LRCLIB read-only search responded."));

  const status = integrationStatus();
  add("turnstile", "Cloudflare Turnstile", status.challenge ? "configured" : "not_configured",
    status.challenge ? "Both keys are configured; the live challenge is verified during sign-in." : "The production security challenge needs both site and secret keys.");
  add("google", "Google Sign-In", GOOGLE_CLIENT_ID ? "configured" : "not_configured",
    GOOGLE_CLIENT_ID ? "Client ID is configured; OAuth consent is verified when a user signs in." : "Google client ID is missing.");
  add("cloudinary", "Cloudinary public media", status.publicStorage ? "configured" : "not_configured",
    status.publicStorage ? "Credentials are configured; Supabase private storage remains the fallback." : "Optional provider is not configured; RIZORA uses Supabase private storage instead.");
  add("pollinations", "Pollinations image generation", process.env.POLLINATIONS_API_KEY ? "configured" : "not_configured",
    process.env.POLLINATIONS_API_KEY ? "API key is configured; no image generation was triggered by this health check." : "Image-generation key is missing.");
  add("novai", "NovAI video generation", process.env.NOVAI_API_KEY ? "configured" : "not_configured",
    process.env.NOVAI_API_KEY ? "API key is configured; no video generation was triggered by this health check." : "Video-generation key is missing.");

  await Promise.all(checks);
  const value = { success: true, checkedAt, items };
  rizoraIntegrationHealthCache = { expiresAt: Date.now() + 60000, value };
  return value;
}

async function handleRequest(
  req,
  res
){

  applySecurityHeaders(res);
  setRizoraCorsHeaders(req, res);

  const earlyRequestPath = new URL(req.url, "http://rizora.local").pathname;
  if (requiresCsrf(req, earlyRequestPath) && !validateCsrfRequest(req)) {
    const csrf = csrfTokenForRequest(req);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("X-RIZORA-CSRF-Token", csrf.token);
    setCSRFCookie(res, csrf.token);
    return sendJSON(res, 403, {
      error: "We couldn't verify this request. Refresh the page and try again.",
      code: "CSRF_TOKEN_INVALID"
    });
  }
    
    // ============================================================
/* ============================================================
     RIZORA_VERIFICATION_V2
  ============================================================ */

  const rzVerificationDb =
    loadDB();

  const rzVerificationMethod =
    req.method;

  const rzVerificationPath =
    new URL(
      req.url,
      "http://rizora.local"
    ).pathname;


  if (
    rzVerificationMethod === "GET" &&
    rzVerificationPath === "/api/verification/me"
  ) {

    const user =
      getCurrentUser(
        rzVerificationDb,
        req
      );

    if (!user) {

      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,

        verification: {

          status:
            user.verificationStatus ||
            "unverified",

          verified:
            user.verified === true ||
            user.verificationStatus === "verified",

          verifiedAt:
            user.verifiedAt ||
            null,

          submittedAt:
            user.verificationSubmittedAt ||
            null
        }
      }
    );

    return;
  }


  if (
    rzVerificationMethod === "POST" &&
    rzVerificationPath === "/api/verification/request"
  ) {

    const user =
      getCurrentUser(
        rzVerificationDb,
        req
      );

    if (!user) {

      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    if (
      user.verified === true ||
      user.verificationStatus === "verified"
    ) {

      sendError(
        res,
        400,
        "Your account is already verified."
      );

      return;
    }

    rzVerificationDb.verificationRequests ||=
      [];

    const alreadyPending =
      rzVerificationDb.verificationRequests.some(
        item =>
          item.userId === user.id &&
          item.status === "pending"
      );

    if (alreadyPending) {

      sendError(
        res,
        400,
        "Your verification request is already under review."
      );

      return;
    }

    let body = {};

    try {

      body =
        await readBody(req);

    } catch (error) {

      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    user.verificationStatus =
      "pending";

    user.verificationSubmittedAt =
      new Date().toISOString();

    rzVerificationDb.verificationRequests.push({

      id:
        "verification_" +
        Date.now().toString(36),

      userId:
        user.id,

      status:
        "pending",

      note:
        cleanString(
          body.note,
          1000
        ),

      createdAt:
        new Date().toISOString()
    });

    saveDB(
      rzVerificationDb
    );

    sendJSON(
      res,
      201,
      {
        success: true,
        status: "pending"
      }
    );

    return;
  }


  if (
    rzVerificationMethod === "GET" &&
    rzVerificationPath === "/api/superadmin/verification"
  ) {

    const admin =
      getCurrentUser(
        rzVerificationDb,
        req
      );

    if (
      !isProductOperator(admin)
    ) {

      sendError(
        res,
        403,
        "Product operations access required."
      );

      return;
    }

    rzVerificationDb.verificationRequests ||=
      [];

    const requests =
      rzVerificationDb.verificationRequests
        .slice()
        .reverse()
        .slice(0, 200)
        .map(
          item => {

            const target =
              rzVerificationDb.users.find(
                user =>
                  user.id ===
                  item.userId
              );

            const reviewerVisibleUser = target ? safeUser(target) : null;
            if (isRestrictedAdmin(admin) && reviewerVisibleUser) {
              delete reviewerVisibleUser.email;
              delete reviewerVisibleUser.emailAddress;
              delete reviewerVisibleUser.phone;
              delete reviewerVisibleUser.phoneNumber;
            }
            return {
              ...item,
              user: reviewerVisibleUser
            };
          }
        );

    sendJSON(
      res,
      200,
      {
        success: true,
        requests
      }
    );

    return;
  }


  if (
    rzVerificationMethod === "POST" &&
    rzVerificationPath === "/api/superadmin/verification/grant"
  ) {

    const admin =
      getCurrentUser(
        rzVerificationDb,
        req
      );

    if (
      !isProductOperator(admin)
    ) {

      sendError(
        res,
        403,
        "Product operations access required."
      );

      return;
    }

    let body = {};

    try {

      body =
        await readBody(req);

    } catch (error) {

      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      String(
        body.userId ||
        ""
      ).trim();

    const username =
      String(
        body.username ||
        ""
      ).trim()
      .toLowerCase();

    const target =
      rzVerificationDb.users.find(
        user => {

          const byId =
            userId &&
            user.id === userId;

          const byUsername =
            username &&
            String(
              user.username ||
              ""
            )
            .toLowerCase() ===
            username;

          return !!(
            byId ||
            byUsername
          );
        }
      );

    if (!target) {

      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (!isSuperAdmin(admin) && (
      target.id === admin.id ||
      target.role !== "user" ||
      target.official === true
    )) {
      sendError(res,403,"Product operators may only review standard creator accounts.");
      return;
    }

    target.verified =
      true;

    target.verificationStatus =
      "verified";

    target.verificationType =
      target.official === true
        ? "official"
        : "staff_granted";

    target.verifiedAt =
      new Date().toISOString();

    rzVerificationDb.verificationRequests ||=
      [];

    for (
      const request
      of rzVerificationDb.verificationRequests
    ) {

      if (
        request.userId === target.id &&
        request.status === "pending"
      ) {

        request.status =
          "verified";

        request.reviewedAt =
          new Date().toISOString();

        request.reviewedBy =
          admin.id;
      }
    }

    rzVerificationDb.notifications ||=
      [];

    if (
      target.official !== true
    ) {

      rzVerificationDb.notifications.push({

        id:
          "notif_" +
          Date.now().toString(36),

        userId:
          target.id,

        fromUserId:
          admin.id,

        type:
          "verification",

        text:
          "Your account is now verified.",

        read:
          false,

        createdAt:
          new Date().toISOString()
      });
    }

    audit(
      rzVerificationDb,
      "verification_granted",
      admin,
      {
        targetUserId:
          target.id
      }
    );

    saveDB(
      rzVerificationDb
    );

    sendJSON(
      res,
      200,
      {
        success: true,

        user:
          safeUser(
            target
          )
      }
    );

    return;
  }


  if (
    rzVerificationMethod === "POST" &&
    rzVerificationPath === "/api/superadmin/verification/revoke"
  ) {

    const admin =
      getCurrentUser(
        rzVerificationDb,
        req
      );

    if (
      !isProductOperator(admin)
    ) {

      sendError(
        res,
        403,
        "Product operations access required."
      );

      return;
    }

    let body = {};

    try {

      body =
        await readBody(req);

    } catch (error) {

      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      String(
        body.userId ||
        ""
      ).trim();

    const username =
      String(
        body.username ||
        ""
      ).trim()
      .toLowerCase();

    const target =
      rzVerificationDb.users.find(
        user => {

          const byId =
            userId &&
            user.id === userId;

          const byUsername =
            username &&
            String(
              user.username ||
              ""
            )
            .toLowerCase() ===
            username;

          return !!(
            byId ||
            byUsername
          );
        }
      );

    if (!target) {

      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (!isSuperAdmin(admin) && (
      target.id === admin.id ||
      target.role !== "user" ||
      target.official === true
    )) {
      sendError(res,403,"Product operators may only review standard creator accounts.");
      return;
    }

    if (
      target.official === true
    ) {

      sendError(
        res,
        400,
        "Official RIZORA verification cannot be revoked."
      );

      return;
    }

    target.verified =
      false;

    target.verificationStatus =
      "unverified";

    rzVerificationDb.verificationRequests ||= [];
    for (const request of rzVerificationDb.verificationRequests) {
      if (request.userId === target.id && request.status === "pending") {
        request.status = "rejected";
        request.reviewedAt = new Date().toISOString();
        request.reviewedBy = admin.id;
      }
    }

    rzVerificationDb.notifications ||= [];
    rzVerificationDb.notifications.push({
      id:"notif_"+Date.now().toString(36),userId:target.id,fromUserId:admin.id,
      type:"verification",text:"Your verification request was not approved. You can review your profile details and apply again.",read:false,createdAt:new Date().toISOString()
    });

    target.verificationType =
      null;

    target.verifiedAt =
      null;

    audit(
      rzVerificationDb,
      "verification_revoked",
      admin,
      {
        targetUserId:
          target.id
      }
    );

    saveDB(
      rzVerificationDb
    );

    sendJSON(
      res,
      200,
      {
        success: true,
        verified: false
      }
    );

    return;
  }


  const url =
    new URL(
      req.url,
      `http://${req.headers.host || "localhost"}`
    );

  const pathname =
    url.pathname;

  const method =
    String(req.method || "")
      .toUpperCase();

  // ----------------------------------------------------------
  // CORS PREFLIGHT
  // ----------------------------------------------------------

  if (method === "OPTIONS") {
    setRizoraCorsHeaders(req, res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (method === "GET" && pathname === "/api/auth/csrf") {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    const result = csrfTokenForRequest(req);
    if (result.created) setCSRFCookie(res, result.token);
    else res.setHeader("X-RIZORA-CSRF-Token", result.token);
    return sendJSON(res, 200, { success: true, csrfToken: result.token });
  }

  const db = loadDB();

  cleanupSessions(db);

  // FAVOUR DESIGN & IMPLEMENTATION WORKSPACE — restricted admin scope only.
  if (pathname === "/api/favour/studio") {
    const studioUser = getCurrentUser(db, req);
    if (!studioUser) return sendError(res, 401, "Sign in to open this workspace.");
    const isFavourWorkspaceUser = normalizeUsername(studioUser.username) === "favour" &&
      studioUser.status === "active" && studioUser.role === "admin" && studioUser.restrictedAdmin === true;
    if (!isFavourWorkspaceUser) return sendError(res, 403, "This workspace is assigned to its designated design administrator.");

    const emptyWorkspace = () => ({tasks:[],briefs:[],components:[],reviews:[],notes:[],releases:[],assets:[],profileDesigns:[],featureRequests:[],implementations:[],tokens:{accent:"#8b5cf6",radius:18,spacing:16,font:"Inter"}});
    if (method === "GET") {
      const workspace = db.favourStudio && typeof db.favourStudio === "object"
        ? Object.assign(emptyWorkspace(), db.favourStudio) : emptyWorkspace();
      return sendJSON(res, 200, {success:true,workspace});
    }
    if (method === "POST") {
      let body = {};
      try { body = await readBody(req); } catch (_) { return sendError(res,400,"The workspace request could not be read."); }
      const clean = (value,max) => String(value == null ? "" : value).replace(/\0/g,"").trim().slice(0,max);
      const ws = db.favourStudio && typeof db.favourStudio === "object" ? Object.assign(emptyWorkspace(),db.favourStudio) : emptyWorkspace();
      ["tasks","briefs","components","reviews","notes","releases","assets","profileDesigns","featureRequests","implementations"].forEach(k=>{if(!Array.isArray(ws[k]))ws[k]=[];});
      if(!ws.tokens||typeof ws.tokens!=="object")ws.tokens=emptyWorkspace().tokens;
      const action=clean(body.action,48),stamp=new Date().toISOString(),cap=rows=>rows.slice(0,300);
      if(action==="task_create"){
        const title=clean(body.title,140);if(!title)return sendError(res,400,"Add a title to the work item.");
        ws.tasks.unshift({id:uid("fws_task_"),title,area:clean(body.area,48)||"Product UI",
          priority:["low","normal","high","urgent"].includes(clean(body.priority,12))?clean(body.priority,12):"normal",
          device:["desktop","mobile","both"].includes(clean(body.device,12))?clean(body.device,12):"both",
          description:clean(body.description,2400),status:"backlog",createdAt:stamp,updatedAt:stamp});
        ws.tasks=cap(ws.tasks);
      }else if(action==="task_update"){
        const item=ws.tasks.find(x=>x.id===clean(body.id,100));if(!item)return sendError(res,404,"Work item not found.");
        const status=clean(body.status,24),priority=clean(body.priority,12);
        if(["backlog","design","implementation","review","done"].includes(status))item.status=status;
        if(["low","normal","high","urgent"].includes(priority))item.priority=priority;
        item.updatedAt=stamp;
      }else if(action==="brief_create"){
        const title=clean(body.title,140);if(!title)return sendError(res,400,"Add a title to the design brief.");
        ws.briefs.unshift({id:uid("fws_brief_"),title,surface:clean(body.surface,80),objective:clean(body.objective,1200),
          audience:clean(body.audience,500),requirements:clean(body.requirements,2400),acceptance:clean(body.acceptance,1200),createdAt:stamp,updatedAt:stamp});
        ws.briefs=cap(ws.briefs);
      }else if(action==="component_create"){
        const name=clean(body.name,120);if(!name)return sendError(res,400,"Name the component or wireframe.");
        ws.components.unshift({id:uid("fws_component_"),name,category:clean(body.category,48)||"Component",
          description:clean(body.description,2200),tokenNotes:clean(body.tokenNotes,900),createdAt:stamp});
        ws.components=cap(ws.components);
      }else if(action==="review_create"){
        const screen=clean(body.screen,120);if(!screen)return sendError(res,400,"Enter the screen or flow being reviewed.");
        const result=clean(body.result,24);
        ws.reviews.unshift({id:uid("fws_review_"),screen,device:["desktop","mobile","tablet"].includes(clean(body.device,12))?clean(body.device,12):"mobile",
          result:["pass","needs-work","blocked"].includes(result)?result:"needs-work",findings:clean(body.findings,2200),owner:"favour",createdAt:stamp});
        ws.reviews=cap(ws.reviews);
      }else if(action==="note_create"){
        const title=clean(body.title,140),content=clean(body.content,4000);if(!title||!content)return sendError(res,400,"Add a note title and its content.");
        ws.notes.unshift({id:uid("fws_note_"),title,content,createdAt:stamp});ws.notes=cap(ws.notes);
      }else if(action==="asset_create"){
        const name=clean(body.name,120),type=clean(body.type,48)||"Image",mediaId=clean(body.mediaId,120);
        let url=clean(body.url,1000),mediaRecord=null;
        if(!name)return sendError(res,400,"Add an asset name.");
        if(!["Image","Video","Logo","Icon","Reference","Font","Other"].includes(type))return sendError(res,400,"Choose a valid asset type.");
        if(mediaId){
          mediaRecord=(db.rzV2&&Array.isArray(db.rzV2.media)?db.rzV2.media:[]).find(item=>item.id===mediaId&&item.ownerId===studioUser.id);
          if(!mediaRecord)return sendError(res,404,"The uploaded file was not found in Favour's media library.");
          const mime=String(mediaRecord.mimeType||"").toLowerCase();
          if(type==="Image"&&!mime.startsWith("image/"))return sendError(res,415,"Choose an image file for this asset.");
          if(type==="Video"&&!mime.startsWith("video/"))return sendError(res,415,"Choose a video file for this asset.");
          if((type==="Logo"||type==="Icon")&&!mime.startsWith("image/"))return sendError(res,415,"Logos and icons must be image files.");
          if(!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm)|application\/pdf)$/.test(mime))return sendError(res,415,"This uploaded file type is not supported in the asset register.");
          url=String(mediaRecord.url||"");
        }else{
          if(["Image","Video","Logo","Icon"].includes(type))return sendError(res,400,"Import image and video assets directly from your device.");
          const localPath=/^\/(?!\/)[^\s]*$/.test(url)&&!url.includes("\\\\");let safeRemote=false;
          try{const parsed=new URL(url);safeRemote=parsed.protocol==="https:"&&!parsed.username&&!parsed.password;}catch(_){}
          if(!url||(!localPath&&!safeRemote))return sendError(res,400,"Add an HTTPS reference URL or import the file from your device.");
        }
        ws.assets.unshift({id:uid("fws_asset_"),name,type,url,mediaId:mediaRecord?mediaRecord.id:"",mimeType:mediaRecord?mediaRecord.mimeType:"",bytes:mediaRecord?Number(mediaRecord.bytes||0):0,notes:clean(body.notes,800),createdAt:stamp});ws.assets=cap(ws.assets);
      }else if(action==="release_create"){
        const title=clean(body.title,140);if(!title)return sendError(res,400,"Add a release title.");
        ws.releases.unshift({id:uid("fws_release_"),title,version:clean(body.version,48),summary:clean(body.summary,1800),
          checklist:{designApproved:false,mobileQA:false,desktopQA:false,accessibility:false,implementation:false,releaseReady:false},createdAt:stamp});
        ws.releases=cap(ws.releases);
      }else if(action==="release_check"){
        const release=ws.releases.find(x=>x.id===clean(body.id,100));if(!release)return sendError(res,404,"Release record not found.");
        const key=clean(body.key,40);if(!["designApproved","mobileQA","desktopQA","accessibility","implementation","releaseReady"].includes(key))return sendError(res,400,"Unknown release checklist item.");
        if(!release.checklist||typeof release.checklist!=="object")release.checklist={};release.checklist[key]=body.checked===true;release.updatedAt=stamp;
      }else if(action==="profile_design_create"){
        const name=clean(body.name,120),displayName=clean(body.displayName,80),bio=clean(body.bio,360),accent=clean(body.accent,16),layout=clean(body.layout,24);
        if(!name||!displayName)return sendError(res,400,"Add a design name and profile display name.");
        if(!/^#[0-9a-f]{6}$/i.test(accent))return sendError(res,400,"Choose a valid profile accent colour.");
        if(!["classic","editorial","minimal","creator"].includes(layout))return sendError(res,400,"Choose a supported profile layout.");
        ws.profileDesigns.unshift({id:uid("fws_profile_design_"),name,displayName,bio,accent:accent.toLowerCase(),layout,
          tagline:clean(body.tagline,120),buttonLabel:clean(body.buttonLabel,40)||"Follow",notes:clean(body.notes,1000),createdAt:stamp,updatedAt:stamp});
        ws.profileDesigns=ws.profileDesigns.slice(0,100);
      }else if(action==="profile_design_delete"){
        const before=ws.profileDesigns.length;ws.profileDesigns=ws.profileDesigns.filter(x=>x.id!==clean(body.id,120));
        if(ws.profileDesigns.length===before)return sendError(res,404,"Profile design was not found.");
      }else if(action==="feature_create"){
        const title=clean(body.title,140),objective=clean(body.objective,1600);
        if(!title||!objective)return sendError(res,400,"Add a feature name and a clear objective.");
        ws.featureRequests.unshift({id:uid("fws_feature_"),title,surface:clean(body.surface,80)||"Creator OS",
          priority:["low","normal","high","urgent"].includes(clean(body.priority,12))?clean(body.priority,12):"normal",
          objective,requirements:clean(body.requirements,3600),acceptance:clean(body.acceptance,1800),
          status:"proposed",createdAt:stamp,updatedAt:stamp});
        ws.featureRequests=ws.featureRequests.slice(0,200);
      }else if(action==="feature_update"){
        const item=ws.featureRequests.find(x=>x.id===clean(body.id,120));if(!item)return sendError(res,404,"Feature proposal was not found.");
        const status=clean(body.status,24);if(!["proposed","design","implementation","review","released","declined"].includes(status))return sendError(res,400,"Choose a valid feature stage.");
        item.status=status;item.updatedAt=stamp;
      }else if(action==="implementation_create"){
        const title=clean(body.title,140),targetPath=clean(body.targetPath,180),summary=clean(body.summary,1800);
        if(!title||!summary)return sendError(res,400,"Add an implementation title and change summary.");
        if(targetPath&&!/^[a-zA-Z0-9_.\/-]+$/.test(targetPath))return sendError(res,400,"Use a repository-relative file path.");
        ws.implementations.unshift({id:uid("fws_impl_"),title,targetPath,summary,patch:clean(body.patch,12000),
          tests:clean(body.tests,2200),status:"draft",pullRequestUrl:"",createdAt:stamp,updatedAt:stamp});
        ws.implementations=ws.implementations.slice(0,200);
      }else if(action==="implementation_update"){
        const item=ws.implementations.find(x=>x.id===clean(body.id,120));if(!item)return sendError(res,404,"Implementation record was not found.");
        const status=clean(body.status,24);if(!["draft","ready","in_review","blocked","released"].includes(status))return sendError(res,400,"Choose a valid implementation stage.");
        const prUrl=clean(body.pullRequestUrl,500);
        if(prUrl){let parsed;try{parsed=new URL(prUrl);}catch(_){return sendError(res,400,"Add a valid pull request URL.");}
          if(parsed.protocol!=="https:"||parsed.hostname!=="github.com")return sendError(res,400,"Pull request links must be on GitHub over HTTPS.");}
        item.status=status;if(prUrl)item.pullRequestUrl=prUrl;item.updatedAt=stamp;
      }else if(action==="tokens_update"){
        const accent=clean(body.accent,16),radius=Number(body.radius),spacing=Number(body.spacing);
        if(!/^#[0-9a-f]{6}$/i.test(accent))return sendError(res,400,"Use a valid six-digit colour value.");
        ws.tokens={accent:accent.toLowerCase(),radius:Number.isFinite(radius)?Math.max(4,Math.min(40,Math.round(radius))):18,
          spacing:Number.isFinite(spacing)?Math.max(4,Math.min(32,Math.round(spacing))):16,font:clean(body.font,32)||"Inter"};
      }else{return sendError(res,400,"Unknown workspace action.");}
      db.favourStudio=ws;audit(db,"favour_studio_"+action,studioUser,{action});saveDB(db);
      return sendJSON(res,200,{success:true,workspace:ws});
    }
    return sendError(res,405,"This workspace method is not supported.");
  }


  
    
    

    // PAYSTACK PAYMENT SYSTEM
    // ============================================================

    if (method === "POST" && pathname === "/api/paystack/initialize") {
      const user = getCurrentUser(db, req);
      if (!user) return sendError(res, 401, "Authentication required.");
      if (!PAYSTACK_SECRET_KEY) return sendError(res, 500, "Paystack secret key missing.");
      const body = await readBody(req);
      const plan = String(body.plan || "").trim();
      if (!RIZORA_PLANS[plan]) return sendError(res, 400, "Invalid plan.");
      const amount = RIZORA_PLANS[plan].amount;
      const email = String(user.email || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendError(res, 400, "Add a valid account email address before starting Paystack checkout.");
      }
      const reference = "RIZORA_" + Date.now() + "_" + crypto.randomBytes(4).toString("hex");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      let response;
      let data = {};
      try {
        response = await fetch("https://api.paystack.co/transaction/initialize", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + PAYSTACK_SECRET_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            email, amount: amount * 100, currency: "NGN", reference,
            callback_url: APP_URL + "/payment-success",
            metadata: { userId: user.id, username: user.username, plan }
          }),
          signal: controller.signal
        });
        data = await response.json().catch(() => ({}));
      } catch (error) {
        return sendError(res, 502, error && error.name === "AbortError"
          ? "Paystack initialization timed out. Try again."
          : "Unable to reach Paystack. Try again.");
      } finally {
        clearTimeout(timeout);
      }
      if (!response || !response.ok || !data.status || !data.data || !data.data.authorization_url) {
        return sendError(res, 502, "Paystack initialization failed.");
      }
      const savedReference = String(data.data.reference || reference);
      db.payments.push({
        id: uid(), userId: user.id, reference: savedReference, amount,
        currency: "NGN", plan, status: "pending", createdAt: new Date().toISOString()
      });
      saveDB(db);
      return sendJSON(res, 200, {
        success: true, authorization_url: data.data.authorization_url, reference: savedReference
      });
    }

// ============================================================
// ============================================================
// ADMIN EMAIL EVENTS / RETRY
// ============================================================

if(
  method === "GET" &&
  pathname === "/api/admin/email/events"
){

  const admin =
    getCurrentUser(db,req);

  if(!isAdmin(admin)){
    return sendError(
      res,
      403,
      "Admin access required."
    );
  }

  db.emailEvents ||= [];

  return sendJSON(
    res,
    200,
    {
      success:true,
      events:db.emailEvents.slice(0,100)
    }
  );
}


if(
  method === "POST" &&
  pathname === "/api/admin/email/retry"
){

  const admin =
    getCurrentUser(db,req);

  if(!isAdmin(admin)){
    return sendError(
      res,
      403,
      "Admin access required."
    );
  }

  let body;

  try{
    body = await readBody(req);
  }catch(error){
    return sendError(
      res,
      400,
      "Invalid request."
    );
  }

  const event =
    (db.emailEvents || []).find(
      item => item.id === body.id
    );

  if(!event){
    return sendError(
      res,
      404,
      "Email event not found."
    );
  }

  try{

    const result =
      await retryRizoraEmailEvent(
        db,
        event
      );

    event.status="sent";
    event.provider =
      result.provider || "resend";
    event.providerId =
      result.id || "";
    event.sentAt =
      new Date().toISOString();

    saveDB(db);

    return sendJSON(
      res,
      200,
      {
        success:true,
        event
      }
    );

  }catch(error){

    event.status="failed";
    event.reason =
      String(
        error.message ||
        "Retry failed"
      ).slice(0,300);

    event.failedAt =
      new Date().toISOString();

    saveDB(db);

    return sendError(
      res,
      500,
      event.reason
    );
  }
}

// PAYSTACK VERIFY PAYMENT
// ============================================================
if (method === "GET" && pathname.startsWith("/api/paystack/verify/")) {
  const user = getCurrentUser(db, req);
  if (!user) return sendError(res, 401, "Authentication required.");
  if (!PAYSTACK_SECRET_KEY) return sendError(res, 500, "Paystack secret key missing.");
  const reference = String(pathname.split("/").pop() || "").trim();
  if (!reference || reference.length > 120) return sendError(res, 400, "Invalid payment reference.");
  const payment = (db.payments || []).find(item => item.reference === reference && item.userId === user.id);
  if (!payment) return sendError(res, 404, "Payment reference not found for this account.");
  if (payment.status === "success") return sendJSON(res, 200, { received: true, duplicate: true });

  let response;
  let data = {};
  try {
    response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
      headers: { Authorization: "Bearer " + PAYSTACK_SECRET_KEY },
      signal: AbortSignal.timeout(15000)
    });
    data = await response.json().catch(() => ({}));
  } catch (_) {
    return sendError(res, 502, "Unable to reach Paystack to verify this payment.");
  }
  if (!response || !response.ok || !data.status) return sendError(res, 502, "Paystack could not verify this payment.");

  if (data.data && data.data.status === "success") {
    if (!validatePaystackPayment(data.data, payment)) {
      return sendError(res, 409, "The verified payment details do not match this RIZORA order.");
    }
    const paymentOwner = (db.users || []).find(item => item.id === payment.userId);
    if (!paymentOwner || paymentOwner.id !== user.id) return sendError(res, 404, "Payment account not found.");
    payment.status = "success";
    payment.paidAt = new Date().toISOString();
    recordPaymentEvent(db, {
      type: "payment_success", provider: "paystack", reference: payment.reference,
      userId: payment.userId, plan: payment.plan
    });
    paymentOwner.plan = payment.plan || "premium";
    paymentOwner.verificationBoost = payment.plan === "premium_plus" ? 20 : 10;
    paymentOwner.planExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    createRizoraSubscription(db, paymentOwner, payment);
    saveDB(db);
  }
  return sendJSON(res, 200, data);
}

// PAYSTACK WEBHOOK
// ============================================================
if (method === "POST" && pathname === "/api/paystack/webhook") {
  if (!PAYSTACK_SECRET_KEY) return sendError(res, 500, "Paystack secret key missing.");
  const rawBody = await readRawBody(req);
  let body = {};
  try { body = JSON.parse(rawBody || "{}"); }
  catch (_) { return sendError(res, 400, "Invalid webhook payload."); }

  const signature = req.headers["x-paystack-signature"];
  if (!signature) return sendError(res, 401, "Missing signature.");
  if (!verifyPaystackSignature(rawBody, signature, PAYSTACK_SECRET_KEY)) {
    return sendError(res, 401, "Invalid signature.");
  }

  const delegateEnterpriseWebhook = async function() {
    const replayReq = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      socket: req.socket,
      async *[Symbol.asyncIterator]() { yield Buffer.from(rawBody, "utf8"); }
    };
    return handleRizoraEnterprise({
      req: replayReq, res, db, saveDB, getCurrentUser, isSuperAdmin,
      sendJSON, sendError, cleanString, uid, audit
    });
  };

  if (["charge.success", "charge.failed", "transaction.failed"].includes(body.event)) {
    const reference = String(body.data && body.data.reference || "").trim();
    const payment = (db.payments || []).find(item => item.reference === reference);
    if (payment) {
      if (!validatePaystackPayment(body.data, payment)) {
        return sendError(res, 400, "Paystack transaction does not match the RIZORA order.");
      }
      if (payment.status === "success") {
        return sendJSON(res, 200, { received: true, duplicate: true });
      }

      if (body.event === "charge.success") {
        const paymentOwner = (db.users || []).find(item => item.id === payment.userId);
        if (!paymentOwner) return sendError(res, 404, "Payment account not found.");
        payment.status = "success";
        payment.paidAt = new Date().toISOString();
        recordPaymentEvent(db, {
          type: "payment_success", provider: "paystack", reference: payment.reference,
          userId: payment.userId, plan: payment.plan
        });
        paymentOwner.plan = payment.plan || "premium";
        paymentOwner.verificationBoost = payment.plan === "premium_plus" ? 20 : 10;
        paymentOwner.planExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        createRizoraSubscription(db, paymentOwner, payment);
      } else {
        payment.status = "failed";
        payment.failedAt = new Date().toISOString();
        recordPaymentEvent(db, {
          type: "payment_failed", provider: "paystack", reference: payment.reference,
          userId: payment.userId, plan: payment.plan
        });
      }
      saveDB(db);
    } else {
      const handled = await delegateEnterpriseWebhook();
      if (handled) return;
    }
  } else {
    const handled = await delegateEnterpriseWebhook();
    if (handled) return;
  }

  return sendJSON(res, 200, { received: true });
}

if (await handleRizoraAccountDeletion({ req, res, db, getCurrentUser, saveDB, sendJSON, sendError, readBody, uid, sendRizoraEmail, deleteSupabaseUserById, deletePrivateObject, deleteCloudinaryObject, flushDBPersistence, clearSessionCookie, clearCSRFCookie })) return;
  if (await handleRizoraChatExtensions({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError })) return;
  if (await handleRizoraGrowth({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;
  if (await handleRizoraV2({ req, res, db, saveDB, getCurrentUser, isSuperAdmin, isProductOperator, sendJSON, sendError, cleanString, uid, audit })) return;
    if (await handleRizoraGlobal({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;
    if (await handleRizoraEnterprise({ req, res, db, saveDB, getCurrentUser, isSuperAdmin, isProductOperator, sendJSON, sendError, cleanString, uid, audit })) return;
    if (await handleRizoraLive({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, hasPremium })) return;
    if (await handleRizoraAudio({ req, res, db, getCurrentUser, sendJSON, sendError })) return;
    if (await handleRizoraMusic({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, storeGeneratedAudio, selfHostedAudioConfigured: function() {
      return Boolean(DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
    }, musicAudioRequirements: function() {
      const missing = [];
      if (!String(process.env.ELEVENLABS_API_KEY || "").trim()) missing.push("ELEVENLABS_API_KEY");
      const storage = integrationStatus();
      if (IS_PRODUCTION && !storage.publicStorage && !storage.privateStorage) missing.push("persistent RIZORA media storage (Cloudinary or Supabase private storage)");
      return missing;
    }, musicAudioConfigured: function() {
      const storage = integrationStatus();
      return Boolean(String(process.env.ELEVENLABS_API_KEY || "").trim()) && (!IS_PRODUCTION || Boolean(storage.publicStorage || storage.privateStorage));
    }, generateMusicAudio: async function(options) {
      const apiKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
      if (!apiKey) return null;
      if (!checkRateLimit(musicAudioRateLimits, options.userId, 60 * 60 * 1000, 5)) {
        const error = new Error("Audio generation is at its hourly limit. Try again later.");
        error.status = 429;
        throw error;
      }
      let response;
      try {
        response = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
          method: "POST",
          headers: {"xi-api-key": apiKey, "Content-Type": "application/json"},
          body: JSON.stringify({
            prompt: options.prompt,
            music_length_ms: options.durationMs,
            model_id: "music_v2_5",
            force_instrumental: options.forceInstrumental
          }),
          signal: AbortSignal.timeout(120000)
        });
      } catch (_) {
        const error = new Error("The music generation service could not be reached. Try again shortly.");
        error.status = 503;
        throw error;
      }
      if (!response.ok) {
        const error = response.status === 422
          ? new Error("This prompt was rejected. Remove artist names, song titles or copyrighted lyrics and try again.")
          : response.status === 429
          ? new Error("The music generation service is busy. Try again shortly.")
          : response.status === 401 || response.status === 403
            ? new Error("The configured music generation key was rejected.")
            : new Error("The music generation service could not create this track.");
        error.status = response.status === 422 ? 422 : response.status === 429 ? 429 : 503;
        throw error;
      }
      if (!String(response.headers.get("content-type") || "").toLowerCase().startsWith("audio/")) {
        const error = new Error("The generation service returned an unsupported audio format.");
        error.status = 502;
        throw error;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > 25 * 1024 * 1024) {
        const error = new Error("The generated audio exceeded RIZORA’s file limit.");
        error.status = 413;
        throw error;
      }
      return {buffer, mimeType: "audio/mpeg", modelId: "music_v2_5"};
    }, listMusicVoices: async function() {
      const now = Date.now();
      if (cachedMusicVoiceOptions.expiresAt > now) return cachedMusicVoiceOptions.voices;
      const apiKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
      if (!apiKey) return [];
      let response;
      try {
        response = await fetch("https://api.elevenlabs.io/v2/voices?page_size=60&include_total_count=false", {
          headers: {"xi-api-key": apiKey},
          signal: AbortSignal.timeout(20000)
        });
      } catch (_) {
        const error = new Error("The voice service could not be reached. Try again shortly.");
        error.status = 503;
        throw error;
      }
      if (!response.ok) {
        const error = new Error(response.status === 401 || response.status === 403 ? "The configured voice provider key was rejected." : "Available voices could not be loaded.");
        error.status = response.status === 429 ? 429 : 503;
        throw error;
      }
      const data = await response.json().catch(() => ({}));
      const voices = (Array.isArray(data.voices) ? data.voices : []).slice(0, 60).map((voice) => ({
        id: String(voice.voice_id || ""),
        name: String(voice.name || "").slice(0, 80),
        category: String(voice.category || "").slice(0, 40),
        description: String(voice.description || "").slice(0, 180)
      })).filter((voice) => /^[A-Za-z0-9_-]{5,100}$/.test(voice.id) && voice.name);
      cachedMusicVoiceOptions = {expiresAt:now + 5 * 60 * 1000, voices};
      return voices;
    }, generateVoiceAudio: async function(options) {
      const apiKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
      if (!apiKey) return null;
      if (!checkRateLimit(musicVoiceRateLimits, options.userId, 60 * 60 * 1000, 5)) {
        const error = new Error("Voiceover generation is at its hourly limit. Try again later.");
        error.status = 429;
        throw error;
      }
      let response;
      try {
        const url = "https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(options.voiceId) + "/stream?output_format=mp3_44100_128";
        response = await fetch(url, {
          method: "POST",
          headers: {"xi-api-key": apiKey, "Content-Type": "application/json"},
          body: JSON.stringify({
            text: options.text,
            model_id: "eleven_multilingual_v2",
            voice_settings: {stability:0.45, similarity_boost:0.75, style:0.18, use_speaker_boost:true}
          }),
          signal: AbortSignal.timeout(90000)
        });
      } catch (_) {
        const error = new Error("The voice service could not be reached. Try again shortly.");
        error.status = 503;
        throw error;
      }
      if (!response.ok) {
        const error = new Error(response.status === 422 ? "This voice could not read that text. Shorten the text or choose another voice." : response.status === 429 ? "The voice service is busy. Try again shortly." : response.status === 401 || response.status === 403 ? "The configured voice provider key was rejected." : "The voice service could not create this voiceover.");
        error.status = response.status === 422 ? 422 : response.status === 429 ? 429 : 503;
        throw error;
      }
      if (!String(response.headers.get("content-type") || "").toLowerCase().startsWith("audio/")) {
        const error = new Error("The voice service returned an unsupported audio format.");
        error.status = 502;
        throw error;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > 15 * 1024 * 1024) {
        const error = new Error("The voiceover exceeded RIZORA’s audio file limit.");
        error.status = 413;
        throw error;
      }
      return {buffer, mimeType:"audio/mpeg", modelId:"eleven_multilingual_v2"};
    }, generateMusicAI: function(options) {
    const apiKey = String(process.env.GROQ_API_KEY || "").trim();
    if (!apiKey) return null;
    if (!checkRateLimit(aiRateLimits, options.userId, 10 * 60 * 1000, 20)) {
      const error = new Error("Music AI is busy right now. Try again in a few minutes.");
      error.status = 429;
      throw error;
    }
    return rizoraGroqCompletion({
      apiKey,
      model: process.env.GROQ_MODEL,
      messages: options.messages
    });
  } })) return;
    if (await handleRizoraMedia({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError })) return;
    if (await handleRizoraMessaging({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError })) return;
    if (await handleRizoraLabs({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;
    if (await handleRizoraSeries({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;
    if (await handleRizoraEvents({ req, res, db, saveDB, getCurrentUser, sendJSON, sendError, cleanString, uid })) return;

// ----------------------------------------------------------

  // ----------------------------------------------------------
  // SUBSCRIPTIONS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/subscription"
  ) {

    const user = getCurrentUser(db, req);

    if(!user){
      return sendError(res,401,"Authentication required.");
    }

    return sendJSON(res, 200, {
      success:true,
      plan:getUserPlan(user),
      planExpiry:user.planExpiry || null,
      subscription:getActiveSubscription(db,user.id)
    });
  }


  if (
    method === "GET" &&
    pathname === "/api/subscription/history"
  ) {

    const user = getCurrentUser(db, req);

    if(!user){
      return sendError(res,401,"Authentication required.");
    }

    return sendJSON(res, 200, {
      success:true,
      subscriptions:getUserSubscriptionHistory(db,user.id)
    });
  }


  if (
    method === "POST" &&
    pathname === "/api/subscription/cancel"
  ) {

    const user = getCurrentUser(db, req);

    if(!user){
      return sendError(res,401,"Authentication required.");
    }

    const subscription =
      cancelRizoraSubscription(
        db,
        user.id
      );

    if(!subscription){
      return sendError(
        res,
        404,
        "No active subscription found."
      );
    }

    saveDB(db);

    return sendJSON(res, 200, {
      success:true,
      subscription
    });
  }

  // HEALTH
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/health"
  ) {
    let databaseAvailable = Boolean(DATABASE_URL && postgresPool && dbPersistenceReady);
    if (databaseAvailable && process.env.NODE_ENV === "production") {
      try {
        await postgresPool.query("SELECT 1");
      } catch (error) {
        databaseAvailable = false;
        console.error("RIZORA health check: PostgreSQL is unavailable:", error && error.message ? error.message : error);
      }
    }

    const productionPersistenceRequired = process.env.NODE_ENV === "production";
    const ready = !productionPersistenceRequired || databaseAvailable;
    sendJSON(
      res,
      ready ? 200 : 503,
      {
        ok: ready,
        service: "RIZORA",
        version: "8.1.0",
        status: ready ? "online" : "degraded",
        persistence: databaseAvailable ? "postgresql" : (productionPersistenceRequired ? "unavailable" : "local-json"),
        time:
          new Date().toISOString()
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SIGNUP
  // ----------------------------------------------------------

  if (method === "GET" && pathname === "/api/auth/provider-config") {
    sendJSON(res, 200, { success: true, providers: integrationStatus() });
    return;
  }

  if (method === "GET" && pathname === "/api/superadmin/integrations/health") {
    const user = getCurrentUser(db, req);
    if (!requireProductOperator(res, user)) return;
    const health = await buildRizoraIntegrationHealth(url.searchParams.get("refresh") === "1");
    return sendJSON(res, 200, health);
  }

  if (method === "POST" && pathname === "/api/auth/otp/send") {
    if (!checkAuthRateLimit(db, req, "otp_send")) {
      sendError(res, 429, "Too many code requests. Wait a little and try again.");
      return;
    }
    let body;
    try { body = await readBody(req); } catch (error) { sendError(res, 400, error.message); return; }
    const intent = body.intent === "signup" ? "signup" : body.intent === "password_reset" ? "password_reset" : "login";
    let email = normalizeEmail(body.email || (body.channel === "email" ? body.identifier : ""));
    let phone = String(body.phone || (body.channel === "sms" ? body.identifier : "") || "").trim();
    const loginUsername = intent === "signup" ? "" : normalizeUsername(body.username || (body.channel === "username" ? body.identifier : ""));
    let localUser = null;
    if (loginUsername) {
      localUser = (db.users || []).find(item => normalizeUsername(item.username) === loginUsername || normalizeUsername(item.publicUsername) === loginUsername || (loginUsername === "superadmin2" && normalizeUsername(item.username) === "israel"));
      if (!localUser) {
        sendError(res, 404, "No RIZORA account matches that username. Create an account first.");
        return;
      }
      const contact = authContactForUser(localUser);
      if (!contact) {
        sendError(res, 409, "Add an email address or phone number to your account before requesting a sign-in code.");
        return;
      }
      email = contact.email;
      phone = contact.phone;
    }
    if (!!email === !!phone) {
      sendError(res, 400, "Enter a username, email address, or phone number.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(res, 400, "Enter a valid email address.");
      return;
    }
    if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
      sendError(res, 400, "Enter a phone number with its country code, such as +2348012345678.");
      return;
    }
    localUser ||= (db.users || []).find(item =>
      (email && normalizeEmail(item.email) === email) ||
      (phone && String(item.phoneNormalized || item.phone || "").trim() === phone)
    );
    if (intent === "signup" && localUser && localUser.supabaseId) {
      sendError(res, 409, "This contact is already registered. Log in with a code instead.");
      return;
    }
    if (intent !== "signup" && !localUser) {
      sendError(res, 404, "No RIZORA account matches that contact. Create an account first.");
      return;
    }
    let username = "";
    let metadata = {};
    if (intent === "signup") {
      username = normalizeUsername(body.username);
      if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
        sendError(res, 400, "Choose a username with 3–30 letters, numbers, dots, underscores or hyphens.");
        return;
      }
      const sameName = (db.users || []).find(item => normalizeUsername(item.username) === username);
      if (sameName && sameName !== localUser) {
        sendError(res, 409, "That username is already taken. Choose another one.");
        return;
      }
      metadata = {
        username: localUser && localUser.username || username,
        display_name: cleanString(body.displayName || localUser && localUser.displayName || username, 80),
        referral_code: cleanString(body.referralCode || "", 100)
      };
    } else if (localUser) {
      metadata = {
        username: localUser.username,
        display_name: localUser.displayName || localUser.username
      };
    }
    try {
      const supabaseAuthCaptchaEnabled = rizoraEnvEnabled("SUPABASE_AUTH_CAPTCHA_ENABLED");
      if (email && rizoraEnvEnabled("RIZORA_LOCAL_EMAIL_OTP")) {
        await verifyTurnstile(body.turnstileToken, getRequestIP(req));
        await sendRizoraLocalEmailOtp(db, email, intent, metadata, localUser);
        sendJSON(res, 200, {
          success: true,
          message: loginUsername
            ? "A sign-in code has been sent to the email saved on your account."
            : intent === "password_reset"
              ? "A password reset code has been sent to your email."
              : "A sign-in code has been sent to your email.",
          channel: "email"
        });
        return;
      }
      if (!integrationStatus().auth || !supabaseAuthCaptchaEnabled) {
        await verifyTurnstile(body.turnstileToken, getRequestIP(req));
      }
      await sendAuthOtp({
        email: email || undefined,
        phone: phone || undefined,
        createUser: intent === "signup" || Boolean(localUser && !localUser.supabaseId),
        metadata,
        captchaToken: supabaseAuthCaptchaEnabled ? body.turnstileToken : undefined
      });
      sendJSON(res, 200, {
        success: true,
        message: loginUsername
          ? "A sign-in code has been sent to the contact saved on your account."
          : email ? "A sign-in code has been sent to your email." : "A sign-in code has been sent by text.",
        channel: email ? "email" : "sms"
      });
    } catch (error) {
      sendError(res, error.status || 502, error.message || "The sign-in code could not be sent. Try again.");
    }
    return;
  }

  if (method === "POST" && pathname === "/api/auth/otp/verify") {
    if (!checkAuthRateLimit(db, req, "otp_verify")) {
      sendError(res, 429, "Too many code attempts. Request a new code and try again.");
      return;
    }
    let body;
    try { body = await readBody(req); } catch (error) { sendError(res, 400, error.message); return; }
    const intent = body.intent === "signup" ? "signup" : body.intent === "password_reset" ? "password_reset" : "login";
    let email = normalizeEmail(body.email || "");
    let phone = String(body.phone || "").trim();
    const loginUsername = intent === "signup" ? "" : normalizeUsername(body.username || (body.channel === "username" ? body.identifier : ""));
    if (loginUsername) {
      const localUser = (db.users || []).find(item => normalizeUsername(item.username) === loginUsername || normalizeUsername(item.publicUsername) === loginUsername || (loginUsername === "superadmin2" && normalizeUsername(item.username) === "israel"));
      if (!localUser) {
        sendError(res, 404, "No RIZORA account matches that username.");
        return;
      }
      const contact = authContactForUser(localUser);
      if (!contact) {
        sendError(res, 409, "This account does not have a sign-in contact available.");
        return;
      }
      email = contact.email;
      phone = contact.phone;
    }
    const code = String(body.code || body.token || "").replace(/\s+/g, "");
    if (!!email === !!phone || !/^\d{6,8}$/.test(code)) {
      sendError(res, 400, "Enter the 6–8 digit code sent to your email or phone.");
      return;
    }
    if (intent === "signup" || intent === "password_reset") {
      const password = String(body.password || "");
      if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        sendError(res, 400, "Password must be at least 8 characters and include uppercase, lowercase and a number.");
        return;
      }
      if (password !== String(body.confirmPassword || "")) {
        sendError(res, 400, "Passwords do not match.");
        return;
      }
    }
    if (email && rizoraEnvEnabled("RIZORA_LOCAL_EMAIL_OTP")) {
      try {
        await verifyTurnstile(body.turnstileToken, getRequestIP(req));
        const challenge = verifyRizoraLocalEmailOtp(db, email, intent, code);
        let user = challenge.userId ? (db.users || []).find(item => item.id === challenge.userId) : null;
        if (!user) user = (db.users || []).find(item => normalizeEmail(item.email) === email);
        let created = false;
        if (intent === "signup") {
          const username = normalizeUsername(challenge.username || body.username);
          if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) { sendError(res, 400, "The username on this sign-up request is invalid. Start again."); return; }
          if (isConfiguredSuperAdminUsername(username) || username === "superadmin2") { sendError(res, 409, "That username is reserved."); return; }
          const usernameOwner = (db.users || []).find(item => normalizeUsername(item.username) === username && (!user || item.id !== user.id));
          if (usernameOwner) { sendError(res, 409, "That username has just been taken. Choose another one."); return; }
          if (user && user.supabaseId) { sendError(res, 409, "This contact is already linked. Log in with a code instead."); return; }
          if (!user) {
            user = {
              id: uid("user_"), username, publicUsername: username,
              displayName: cleanString(challenge.displayName || body.displayName || username, 80),
              email, emailVerified: true, phone: "", phoneNormalized: "", phoneVerified: false,
              passwordHash: "", passwordSetupRequired: false, authProvider: "local", supabaseId: null,
              role: "user", status: "active", points: 0, plan: "free",
              referralCode: randomReferralCode(username), referredBy: null, referralCount: 0,
              verified: false, verificationStatus: "unverified", verificationType: null,
              official: false, accountType: "creator", createdAt: new Date().toISOString(), lastLoginAt: null
            };
            db.users.push(user);
            applyReferral(db, user, cleanString(challenge.referralCode || body.referralCode || "", 100), cleanString(body.referralSource || body.source || "",40));
            db.notifications ||= [];
            db.notifications.unshift({id:uid("notif_"),userId:user.id,title:"Welcome to RIZORA",message:"Your creator account is ready. Explore your profile, music, messages and creator tools.",type:"system",read:false,createdAt:new Date().toISOString()});
            created = true;
          }
        } else if (!user) { sendError(res, 404, "No RIZORA account matches that email. Create an account first."); return; }

        if (!user || user.status !== "active") { sendError(res, 403, "This account is not active."); return; }
        if ((intent === "signup" || intent === "password_reset") && body.password) {
          user.passwordHash = await hashPassword(String(body.password));
          user.passwordSetupRequired = false;
        }
        user.email = email;
        user.emailVerified = true;
        if (!user.supabaseId) user.authProvider = "local";
        user.lastLoginAt = new Date().toISOString();

        if (user.twoFactorEnabled === true) {
          const twoFactorCode = cleanString(body.twoFactorCode || "", 20);
          if (!twoFactorCode) { sendJSON(res, 401, {success:false,code:"TWO_FACTOR_REQUIRED",error:"Two-factor authentication code required."}); return; }
          if (!verifyTotpCode(user.twoFactorSecret || "", twoFactorCode)) { sendJSON(res, 401, {success:false,code:"TWO_FACTOR_INVALID",error:"Invalid two-factor authentication code."}); return; }
        }

        clearFailedLogin(user);
        db.authEmailOtpChallenges = (db.authEmailOtpChallenges || []).filter(item => item.id !== challenge.id);
        if (created) {
          const welcome = queueRizoraWelcomeEmail(db, user, req);
          user.welcomeEmailQueued = Boolean(welcome && welcome.queued);
        }
        audit(db, created ? "user_signup" : intent === "password_reset" ? "password_reset" : "user_login", user, {provider:"resend",channel:"email"});
        saveDB(db);
        const token = createSession(db, user.id, req);
        saveDB(db);
        setSessionCookie(res, token);
        setCSRFCookie(res);
        sendJSON(res, created ? 201 : 200, {success:true,token,user:safeUser(user),created,verifiedPhone:false,verifiedEmail:true});
      } catch (localOtpError) {
        sendError(res, localOtpError.status || 500, localOtpError.message || "That code could not be verified. Request another code and try again.");
      }
      return;
    }

    const supabaseAuthCaptchaEnabled = rizoraEnvEnabled("SUPABASE_AUTH_CAPTCHA_ENABLED");
    if (!integrationStatus().auth || !supabaseAuthCaptchaEnabled) {
      try {
        await verifyTurnstile(body.turnstileToken, getRequestIP(req));
      } catch (challengeError) {
        sendError(res, challengeError.status || 403, challengeError.message || "Complete the Cloudflare security check and try again.");
        return;
      }
    }
    try {
      const verified = await verifyAuthOtp({
        email: email || undefined,
        phone: phone || undefined,
        token: code,
        type: phone ? "sms" : "email",
        captchaToken: supabaseAuthCaptchaEnabled ? body.turnstileToken : undefined
      });
      const identity = syncSupabaseIdentity(db, verified.user, body, intent);
      if ((intent === "signup" || intent === "password_reset") && body.password) {
        await updateSupabasePassword(String(verified.access_token || ""), String(body.password));
      }
      const user = identity.user;
      user.lastLoginAt = new Date().toISOString();
      const token = createSession(db, user.id, req);
      audit(db, identity.created ? "user_signup" : "user_login", user, { provider: "supabase", channel: phone ? "phone" : "email" });
      if (identity.created) {
        const welcome = queueRizoraWelcomeEmail(db, user, req);
        db.notifications ||= [];
        db.notifications.unshift({
          id: uid("notif_"), userId: user.id, title: "Welcome to RIZORA",
          message: "Your creator account is ready. Explore your profile, music, messages and creator tools.",
          type: "system", read: false, createdAt: new Date().toISOString()
        });
        user.welcomeEmailQueued = Boolean(welcome && welcome.queued);
      }
      saveDB(db);
      setSessionCookie(res, token);
      setCSRFCookie(res);
      sendJSON(res, identity.created ? 201 : 200, {
        success: true,
        token,
        user: safeUser(user),
        created: identity.created,
        verifiedPhone: identity.verifiedPhone,
        verifiedEmail: identity.verifiedEmail
      });
    } catch (error) {
      sendError(res, error.status || 502, error.message || "That code could not be verified. Request another code and try again.");
    }
    return;
  }

  // ----------------------------------------------------------
  // GOOGLE AUTH CONFIG
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/auth/google/config"
  ) {
    sendJSON(
      res,
      200,
      {
        success: true,
        enabled:
          Boolean(
            GOOGLE_CLIENT_ID
          ),
        clientId:
          GOOGLE_CLIENT_ID
      }
    );

    return;
  }
  // ----------------------------------------------------------
  // GOOGLE SIGN IN / SIGN UP
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/auth/google"
  ) {
    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    if (
      !GOOGLE_CLIENT_ID ||
      !googleOAuthClient
    ) {
      sendError(
        res,
        503,
        "Google sign-in is not configured yet."
      );

      return;
    }

    const credential =
      String(
        body.credential ||
        ""
      ).trim();

    if (!credential) {
      sendError(
        res,
        400,
        "Google credential is required."
      );

      return;
    }

    let payload;

    try {
      const ticket =
        await googleOAuthClient.verifyIdToken({
          idToken:
            credential,
          audience:
            GOOGLE_CLIENT_ID
        });

      payload =
        ticket.getPayload();

    } catch (error) {
      console.error(
        "Google token verification failed:",
        error.message
      );

      sendError(
        res,
        401,
        "Invalid Google sign-in credential."
      );

      return;
    }

    const googleSub =
      String(
        payload?.sub ||
        ""
      ).trim();

    const googleEmail =
      normalizeEmail(
        payload?.email
      );

    const emailVerified =
      payload?.email_verified === true;

    const googleName =
      cleanString(
        payload?.name ||
        googleEmail.split("@")[0] ||
        "RIZORA Creator",
        80
      );

    const issuer =
      String(
        payload?.iss ||
        ""
      );

    if (
      !googleSub ||
      !googleEmail ||
      !emailVerified ||
      ![
        "accounts.google.com",
        "https://accounts.google.com"
      ].includes(issuer)
    ) {
      sendError(
        res,
        401,
        "Google account verification failed."
      );

      return;
    }

    if (
      payload?.exp &&
      Number(payload.exp) <
      Math.floor(
        Date.now() / 1000
      )
    ) {
      sendError(
        res,
        401,
        "Google sign-in credential has expired."
      );

      return;
    }

    if (integrationStatus().auth) {
      try {
        const providerSession=await signInWithIdToken("google",credential,undefined,body.turnstileToken);
        const providerUser=providerSession.user||{};
        if(!providerUser.id){sendError(res,502,"Supabase did not return a Google account.");return;}
        providerUser.email_confirmed_at=providerUser.email_confirmed_at||new Date().toISOString();
        const identity=syncSupabaseIdentity(db,providerUser,{
          username:uniqueGoogleUsername(db,googleName,googleEmail),
          displayName:googleName,
          referralCode:body.referralCode
        },"signup");
        const user=identity.user;
        user.googleSub=googleSub;
        user.lastLoginAt=new Date().toISOString();
        const token=createSession(db,user.id,req);
        audit(db,identity.created?"google_signup":"google_login",user,{provider:"supabase",googleSub:googleSub});
        let emailDelivery={configured:rizoraEmailConfigured(),queued:false,status:"existing_account"};
        if(identity.created){emailDelivery=queueRizoraWelcomeEmail(db,user,req);}
        saveDB(db);setSessionCookie(res,token);setCSRFCookie(res);
        sendJSON(res,identity.created?201:200,{success:true,token,user:safeUser(user),created:identity.created,emailDelivery:emailDelivery});
      } catch(error) {
        sendError(res,error.status||502,error.message||"Supabase Google sign-in is unavailable. Try an email or phone code.");
      }
      return;
    }

    try {
      await verifyTurnstile(body.turnstileToken,getRequestIP(req));
    } catch(error) {
      sendError(res,error.status||503,error.message||"Complete the Cloudflare security check and try again.");
      return;
    }

    const existingGoogleUser =
      db.users.find(
        (user) =>
          String(
            user.googleSub ||
            ""
          ) === googleSub
      );

    let user =
      existingGoogleUser ||
      db.users.find(
        (item) =>
          normalizeEmail(
            item.email
          ) === googleEmail
      );

    let googleCreated = false;
    let googleEmailDelivery = {
      configured: rizoraEmailConfigured(),
      queued: false,
      status: "existing_account"
    };

    if(user){

      if(
        user.status !==
        "active"
      ){
        sendError(
          res,
          403,
          "This account is not active."
        );

        return;
      }

      if(
        user.googleSub &&
        user.googleSub !== googleSub
      ){
        sendError(
          res,
          409,
          "This email is already linked to another Google account."
        );

        return;
      }

      user.googleSub =
        googleSub;

      user.authProvider =
        user.passwordHash ? "password+google" : "google";

      user.emailVerified =
        true;

      if(
        !user.displayName
      ){
        user.displayName =
          googleName;
      }

      user.lastLoginAt =
        new Date().toISOString();

    }else{

      const username =
        uniqueGoogleUsername(
          db,
          googleName,
          googleEmail
        );

      user = {
        id:
          uid("user_"),

        username,

        displayName:
          googleName,

        email:
          googleEmail,

        passwordHash:
          null,

        authProvider:
          "google",

        googleSub:

          googleSub,

        emailVerified:
          true,

        role:
          "user",

        status:
          "active",

        points:
          0,

        referralCode:
          randomReferralCode(
            username
          ),

        referredBy:
          null,

        referralCount:
          0,

        createdAt:
          new Date().toISOString(),

        lastLoginAt:
          new Date().toISOString()
      };

      db.users.push(
        user
      );

      googleCreated = true;

      const referral =
        applyReferral(db,user,cleanString(body.referralCode||"",100),cleanString(body.referralSource||body.source||"",40));

      audit(
        db,
        "google_signup",
        user,
        {
          email:
            googleEmail,
          referralApplied:
            Boolean(referral)
        }
      );

      googleEmailDelivery = queueRizoraWelcomeEmail(db,user,req);

      db.notifications ||= [];
      db.notifications.unshift({
        id:uid("notif_"),
        userId:user.id,
        title:"Welcome to RIZORA",
        message:"Your Google creator account is ready. Explore your profile, missions, AI, messages and growth tools.",
        type:"system",
        read:false,
        createdAt:new Date().toISOString()
      });
    }

    if(
      !existingGoogleUser
    ){
      audit(
        db,
        "google_login",
        user,
        {
          googleSub:
            googleSub
        }
      );
    }

    const token =
      createSession(
        db,
        user.id,
        req
      );

    user.lastLoginAt =
      new Date().toISOString();

    saveDB(db);

    setSessionCookie(
      res,
      token
    );

    setCSRFCookie(
      res
    );

    sendJSON(
      res,
      200,
      {
        success:
          true,

        token,

        user:
          safeUser(
            user
          ),
        created: googleCreated,
        emailDelivery: googleEmailDelivery
      }
    );

    return;
  }
  if (
    method === "POST" &&
    pathname === "/api/auth/signup"
  ) {

    if (integrationStatus().auth) {
      sendError(res, 410, "Create your RIZORA account with an email or phone verification code.");
      return;
    }

    if(
      !checkAuthRateLimit(
        db,
        req,
        "signup"
      )
    ){
      return sendError(
        res,
        429,
        "Too many signup attempts. Try again later."
      );
    }
    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const username =
      normalizeUsername(
        body.username
      );

    const email =
      normalizeEmail(
        body.email
      );
    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      sendError(
        res,
        400,
        "A valid email address is required."
      );

      return;
    }

    const password =
      String(
        body.password || ""
      );
    const confirmPassword =
      String(
        body.confirmPassword ||
        ""
      );

    if (!confirmPassword) {
      sendError(
        res,
        400,
        "Please confirm your password."
      );

      return;
    }

    if (password !== confirmPassword) {
      sendError(
        res,
        400,
        "Passwords do not match."
      );

      return;
    }

    if (
      password.length < 8 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      sendError(
        res,
        400,
        "Password must be at least 8 characters and include uppercase, lowercase and a number."
      );

      return;
    }

    const referralCode =
      cleanString(
        body.referralCode ||
        body.referral,
        100
      );

    const socialHandle =
      cleanString(
        body.socialHandle ||
        body.handle ||
        "",
        100
      )
        .replace(/^@+/, "")
        .trim();

    const rateKey =
      req.socket.remoteAddress ||
      "unknown";

    if (
      !checkRateLimit(
        signupAttempts,
        rateKey,
        SIGNUP_WINDOW_MS,
        SIGNUP_MAX_ATTEMPTS
      )
    ) {
      sendError(
        res,
        429,
        "Too many signup attempts. Try again later."
      );

      return;
    }

    if (!username) {
      sendError(
        res,
        400,
        "Username is required."
      );

      return;
    }

    if (
      !/^[a-zA-Z0-9_.-]{3,30}$/
        .test(username)
    ) {
      sendError(
        res,
        400,
        "Username must be 3-30 characters and may contain letters, numbers, dots, underscores or hyphens."
      );

      return;
    }

    if (password.length < 6) {
      sendError(
        res,
        400,
        "Password must be at least 6 characters."
      );

      return;
    }

    if (
      email &&
      !email.includes("@")
    ) {
      sendError(
        res,
        400,
        "Invalid email address."
      );

      return;
    }

    const usernameExists =
      db.users.some(
        (user) =>
          normalizeUsername(
            user.username
          ) === username
      );

    if (usernameExists) {
      sendError(
        res,
        409,
        "Username already exists."
      );

      return;
    }

    if (email) {
      const emailExists =
        db.users.some(
          (user) =>
            normalizeEmail(
              user.email
            ) === email
        );

      if (emailExists) {
        sendError(
          res,
          409,
          "Email is already registered."
        );

        return;
      }
    }

    const passwordHash =
      await hashPassword(
        password
      );

    const isProtected = isConfiguredSuperAdminUsername(username);

    const user = {
      id: uid("user_"),

      username,

      displayName:
        cleanString(
          body.displayName ||
          username,
          80
        ),

      email,

      socialHandle,

      passwordHash,

      role:
        isProtected
          ? "super_admin"
          : "user",

      status: "active",

      points: 0,

      referralCode:
        randomReferralCode(
          username
        ),

      referredBy: null,

      referralCount: 0,

      createdAt:
        new Date().toISOString(),

      lastLoginAt: null
    };

    db.users.push(user);

    const referral =
      applyReferral(db,user,referralCode,cleanString(body.referralSource||body.source||"",40));

    const token =
      createSession(
        db,
        user.id,
        req
      );

    audit(
      db,
      "user_signup",
      user,
      {
        referralApplied:
          Boolean(referral)
      }
    );

    const welcomeEmailDelivery = queueRizoraWelcomeEmail(db,user,req);

    sendEmailVerificationEmail(
      db,
      user,
      req
    );

    db.notifications ||= [];
    db.notifications.unshift({
      id:uid("notif_"),
      userId:user.id,
      title:"Welcome to RIZORA",
      message:"Your creator account is ready. Explore your profile, missions, AI, messages and growth tools.",
      type:"system",
      read:false,
      createdAt:new Date().toISOString()
    });

    saveDB(db);

    setSessionCookie(
      res,
      token
    );

    setCSRFCookie(
      res
    );

    sendJSON(
      res,
      201,
      {
        success: true,
        token,
        user:
          safeUser(user),
        emailDelivery: {
          status: welcomeEmailDelivery.status,
          queued: welcomeEmailDelivery.queued,
          configured: welcomeEmailDelivery.configured
        }
      }
    );

    return;
  }

// ----------------------------------------------------------
// VERIFY EMAIL
// ----------------------------------------------------------

if(
  method === "GET" &&
  pathname === "/api/auth/verify-email"
){

  const url =
    new URL(req.url,"http://localhost");

  const token =
    String(url.searchParams.get("token") || "").trim();

  if(!token){
    return sendError(
      res,
      400,
      "Verification token missing."
    );
  }

  db.emailVerificationTokens ||= [];

  const tokenHash =
    crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

  const record =
    db.emailVerificationTokens.find(
      item =>
        item.tokenHash === tokenHash &&
        new Date(item.expiresAt) > new Date()
    );

  if(!record){
    return sendError(
      res,
      400,
      "Invalid or expired verification token."
    );
  }

  const user =
    db.users.find(
      item => item.id === record.userId
    );

  if(!user){
    return sendError(
      res,
      404,
      "User not found."
    );
  }

  user.emailVerified = true;

  db.emailVerificationTokens =
    db.emailVerificationTokens.filter(
      item => item.id !== record.id
    );

  saveDB(db);

  return sendJSON(
    res,
    200,
    {
      success:true,
      message:"Email verified successfully."
    }
  );
}

  // ----------------------------------------------------------
  // LOGIN
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/auth/login"
  ) {

    if(
      !checkAuthRateLimit(
        db,
        req,
        "login"
      )
    ){
      return sendError(
        res,
        429,
        "Too many login attempts. Try again later."
      );
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const identifier =
      cleanString(
        body.username ||
        body.email ||
        body.identifier,
        100
      ).toLowerCase();

    const password =
      String(
        body.password || ""
      );

    const rateKey =
      `${
        req.socket.remoteAddress ||
        "unknown"
      }:${identifier}`;

    if (
      !checkRateLimit(
        loginAttempts,
        rateKey,
        LOGIN_WINDOW_MS,
        LOGIN_MAX_ATTEMPTS
      )
    ) {
      sendError(
        res,
        429,
        "Too many login attempts. Try again later."
      );

      return;
    }

    if (
      !identifier ||
      !password
    ) {
      sendError(
        res,
        400,
        "Username, email or phone number and password are required."
      );

      return;
    }

    let bootstrapChanged = false;

    if (identifier === "favour") {
      bootstrapChanged = ensureConfiguredFavourAdminAccount(db);
    }

    if (
      (isConfiguredSuperAdminUsername(identifier) || identifier === "superadmin2" || identifier === "romi.noir")
    ) {
      bootstrapChanged = ensureConfiguredSuperAdminAccounts(db);
    }

    let user =
      db.users.find(
        (item) =>
          normalizeUsername(
            item.username
          ) === identifier ||
          normalizeUsername(item.publicUsername) === identifier ||
          normalizeEmail(
            item.email
          ) === identifier ||
          String(item.phoneNormalized || item.phone || "").trim() === identifier
      );

    if (!user && identifier === "superadmin2") {
      user = db.users.find(item => normalizeUsername(item.username) === "israel");
    }
    if (!user) {
      sendError(
        res,
        401,
        "Invalid username/email or password."
      );

      return;
    }

    if(
      user.lockedUntil &&
      new Date(user.lockedUntil) > new Date()
    ){
      return sendError(
        res,
        423,
        "Account temporarily locked. Try again later."
      );
    }

    const localPasswordAuthEnabled = rizoraEnvEnabled("RIZORA_LOCAL_PASSWORD_AUTH");
    const providerAuthEnabled = integrationStatus().auth && !localPasswordAuthEnabled;
    const supabaseAuthCaptchaEnabled = /^(1|true|yes)$/i.test(
      String(process.env.SUPABASE_AUTH_CAPTCHA_ENABLED || "").trim()
    );
    // Turnstile tokens are single-use. By default, RIZORA verifies the token
    // directly with Cloudflare, then calls Supabase without reusing that token.
    // Enable SUPABASE_AUTH_CAPTCHA_ENABLED only when Supabase uses this same widget.
    if (!(providerAuthEnabled && user.supabaseId && supabaseAuthCaptchaEnabled)) {
      try {
        await verifyTurnstile(body.turnstileToken, getRequestIP(req));
      } catch (error) {
        sendError(res, error.status || 503, error.message || "Complete the Cloudflare security check and try again.");
        return;
      }
    }

    let deferredLegacyPasswordMigration = null;
    let validPassword = false;
    if (providerAuthEnabled) {
      if (user.supabaseId) {
        try {
          const storedPhone = String(user.phoneNormalized || user.phone || "").trim();
          const storedEmail = normalizeEmail(user.email);
          const providerIdentity = identifier === storedPhone
            ? { phone: storedPhone }
            : identifier === storedEmail
              ? { email: storedEmail }
              : authContactForUser(user);
          if (!providerIdentity) {
            sendError(res, 409, "Add an email address or phone number before using password sign-in.");
            return;
          }
          const providerSession = await signInWithPassword(providerIdentity, password, supabaseAuthCaptchaEnabled ? body.turnstileToken : undefined);
          const providerUser = providerSession.user || providerSession;
          if (providerUser.id === user.supabaseId) {
            validPassword = true;
          } else if (providerUser.id && authProviderIdentityMatchesUser(providerUser, providerIdentity)) {
            // Repair a stale local provider ID only after Supabase verified the
            // password and the returned email/phone exactly matches this account.
            user.supabaseId = String(providerUser.id);
            user.authProvider = "supabase";
            user.authLinkPending = false;
            bootstrapChanged = true;
            audit(db, "supabase_identity_relinked", user, { provider: "supabase" });
            validPassword = true;
          }
        } catch (error) {
          if (/captcha|turnstile/i.test(String(error.providerCode || ""))) {
            sendError(res, 403, error.message || "Supabase rejected the Cloudflare security token. Reload and complete the security check again.");
            return;
          }
          if (!error.providerStatus || ![400, 401, 422].includes(error.providerStatus)) {
            sendError(res, error.status || 502, "Supabase sign-in is temporarily unavailable. Try a verification code instead.");
            return;
          }
          // Verify the legacy password locally, but do not hold the sign-in
          // response open while two Supabase admin requests attempt migration.
          // The authenticated RIZORA session is independent of that maintenance task.
          const legacyPasswordValid = await verifyPassword(password, user.passwordHash);
          if (legacyPasswordValid) {
            validPassword = true;
            user.authLinkPending = true;
            audit(db, "legacy_password_login_fallback", user, { provider: "supabase" });
            deferredLegacyPasswordMigration = {
              userId: user.id,
              supabaseId: String(user.supabaseId || ""),
              passwordHash: String(user.passwordHash || ""),
              password,
              identity: authContactForUser(user)
            };
          }
        }
      } else {
        validPassword = await verifyPassword(password, user.passwordHash);
        if (validPassword) {
          if (user.email && user.emailVerified === false) return sendError(res, 403, "Please verify your email before logging in.");
          const identity = user.email ? { email: normalizeEmail(user.email) } : (user.phone ? { phone: String(user.phoneNormalized || user.phone).trim() } : null);
          // Supabase linking is a migration step, not a prerequisite for valid local credentials.
          if (identity && integrationStatus().passwordMigration) {
            try {
              const linked = await createLegacySupabaseUser({
                email: identity.email, phone: identity.phone, password,
                metadata: { username: user.username, display_name: user.displayName || user.username }
              });
              const providerUser = linked.user || linked;
              if (!providerUser.id) throw new Error("Supabase did not return a linked account.");
              user.supabaseId = providerUser.id;
              user.authProvider = "supabase";
              user.emailVerified = identity.email ? true : user.emailVerified;
              user.phoneVerified = identity.phone ? true : user.phoneVerified;
              user.authLinkPending = false;
            } catch (error) {
              user.authLinkPending = true;
              audit(db, "legacy_auth_link_deferred", user, { providerStatus: Number(error.providerStatus || 0) || null });
            }
          } else {
            user.authLinkPending = true;
          }
        }
      }
    } else {
      validPassword = await verifyPassword(password, user.passwordHash);
    }

    if (
      !validPassword &&
      isConfiguredSuperAdminUsername(user.username)
    ) {
      const bootstrapPassword = configuredPasswordForUser(user.username);

      if (
        bootstrapPassword &&
        password === bootstrapPassword
      ) {
        validPassword = true;
        user.passwordHash =
          await hashPassword(
            bootstrapPassword
          );
        user.passwordSetupRequired = false;
        bootstrapChanged = true;
      }
    }

    if (!validPassword) {

      recordFailedLogin(
        db,
        user
      );

      saveDB(db);

      audit(
        db,
        "failed_login_attempt",
        user,
        {
          identifier
        }
      );

      sendError(
        res,
        401,
        "Invalid username/email or password."
      );

      return;
    }

    clearFailedLogin(user);

    if(
      user.email &&
      user.emailVerified === false
    ){
      return sendError(
        res,
        403,
        "Please verify your email before logging in."
      );
    }

    if (
      user.status !== "active"
    ) {
      sendError(
        res,
        403,
        "This account is not active."
      );

      return;
    }
    if (user.twoFactorEnabled === true) {
      const twoFactorCode = cleanString(body.twoFactorCode || "", 20);
      if (!twoFactorCode) {
        sendJSON(res, 401, { success:false, code:"TWO_FACTOR_REQUIRED", error:"Two-factor authentication code required." });
        return;
      }
      if (!verifyTotpCode(user.twoFactorSecret || "", twoFactorCode)) {
        sendJSON(res, 401, { success:false, code:"TWO_FACTOR_INVALID", error:"Invalid two-factor authentication code." });
        return;
      }
    }


    user.lastLoginAt =
      new Date().toISOString();

    if (bootstrapChanged) {
      saveDB(db);
    }

    const token =
      createSession(
        db,
        user.id,
        req
      );

    audit(
      db,
      "user_login",
      user
    );

    saveDB(db);

    setSessionCookie(
      res,
      token
    );

    setCSRFCookie(
      res
    );

    sendJSON(
      res,
      200,
      {
        success: true,
        token,
        user:
          safeUser(user)
      }
    );

    // Password migration is best-effort account maintenance. Start it only
    // after the session response has been sent so a slow provider cannot make
    // a successful RIZORA login appear frozen.
    if (deferredLegacyPasswordMigration) {
      const migration = deferredLegacyPasswordMigration;
      setImmediate(function() {
        const currentUser = db.users.find(item => item.id === migration.userId);
        if (!currentUser ||
            String(currentUser.supabaseId || "") !== migration.supabaseId ||
            String(currentUser.passwordHash || "") !== migration.passwordHash) {
          return;
        }
        updateSupabaseUserPasswordById(migration.supabaseId, migration.password, migration.identity)
          .then(function() {
            const latestUser = db.users.find(item => item.id === migration.userId);
            if (!latestUser ||
                String(latestUser.supabaseId || "") !== migration.supabaseId ||
                String(latestUser.passwordHash || "") !== migration.passwordHash) {
              return;
            }
            latestUser.authLinkPending = false;
            audit(db, "legacy_password_migrated_to_supabase", latestUser, { provider: "supabase" });
            saveDB(db);
          })
          .catch(function(migrationError) {
            const latestUser = db.users.find(item => item.id === migration.userId);
            if (!latestUser || String(latestUser.supabaseId || "") !== migration.supabaseId) return;
            audit(db, "legacy_password_migration_deferred", latestUser, {
              provider: "supabase",
              providerStatus: Number(migrationError.providerStatus || 0) || null
            });
            saveDB(db);
          });
      });
    }

    return;
  }

  // ----------------------------------------------------------
  // LOGOUT
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/auth/logout"
  ) {
    const sessionToken =
      getSessionToken(req);

    if (sessionToken) {
      db.sessions =
        db.sessions.filter(
          (session) =>
            session.token !==
            sessionToken
        );

      saveDB(db);
    }

    clearSessionCookie(res);

  clearCSRFCookie(res);

    sendJSON(
      res,
      200,
      {
        success: true
      }
    );

    return;
  }

// ----------------------------------------------------------
// PASSWORD RESET
// ----------------------------------------------------------

if (
  method === "POST" &&
  pathname === "/api/auth/forgot-password"
) {

  let body;

  try {
    body = await readBody(req);
  } catch (_) {
    return sendError(res,400,"Invalid request.");
  }

  const email =
    normalizeEmail(body.email || "");

  if (integrationStatus().auth) {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendError(res,400,"Enter the email address on your RIZORA account.");
    }
    if (!checkAuthRateLimit(db,req,"password_recovery")) {
      return sendError(res,429,"Too many reset requests. Wait a little and try again.");
    }
    try {
      await requestPasswordRecovery(email,body.turnstileToken,getPublicBaseURL(req)+"/login");
    } catch(error) {
      return sendError(res,error.status||502,error.message||"The reset email could not be sent. Try again shortly.");
    }
    return sendJSON(res,200,{success:true,message:"If that email matches a RIZORA account, a password reset link has been sent."});
  }

  try {
    await verifyTurnstile(body.turnstileToken,getRequestIP(req));
  } catch(error) {
    return sendError(res,error.status||503,error.message||"Complete the Cloudflare security check and try again.");
  }

  if (email) {

    const user =
      db.users.find(
        item =>
          normalizeEmail(item.email) === email
      );

    if (user) {

      db.passwordResetTokens ||= [];

      const rawToken =
        crypto.randomBytes(32).toString("hex");

      const tokenHash =
        crypto
          .createHash("sha256")
          .update(rawToken)
          .digest("hex");

      db.passwordResetTokens =
        db.passwordResetTokens.filter(
          item => item.userId !== user.id
        );

      db.passwordResetTokens.push({
        id: uid("prt_"),
        userId:user.id,
        tokenHash,
        expiresAt:
          new Date(
            Date.now() + 30 * 60 * 1000
          ).toISOString(),
        createdAt:
          new Date().toISOString()
      });

      const resetUrl =
        getPublicBaseURL(req) +
        "/reset-password?token=" +
        rawToken;

      saveDB(db);

      try {
        await sendRizoraEmail({
          to:user.email,
          subject:"Reset your RIZORA password",
          text:
            "Use this link to reset your RIZORA password:\n\n" +
            resetUrl,
          html:
            "<p>Reset your RIZORA password.</p>" +
            "<p><a href=\"" +
            resetUrl +
            "\">Reset Password</a></p>"
        });
      } catch (_) {}
    }
  }

  return sendJSON(res,200,{
    success:true,
    message:"If that email exists, a password reset link has been sent."
  });
}


if (
  method === "POST" &&
  pathname === "/api/auth/reset-password"
) {

  let body;

  try {
    body = await readBody(req);
  } catch (_) {
    return sendError(res,400,"Invalid request.");
  }

  const token =
    String(body.token || "").trim();

  const password =
    String(body.password || "");

  if (integrationStatus().auth && body.accessToken) {
    if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      return sendError(res,400,"Password must contain uppercase, lowercase and a number.");
    }
    try {
      await updateSupabasePassword(String(body.accessToken),password);
      return sendJSON(res,200,{success:true,message:"Password reset successful."});
    } catch(error) {
      return sendError(res,error.status||400,error.message||"That reset link has expired. Request a new one.");
    }
  }

  if (!token || !password) {
    return sendError(
      res,
      400,
      "Token and password are required."
    );
  }

  if (
    password.length < 8 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    return sendError(
      res,
      400,
      "Password must contain uppercase, lowercase and a number."
    );
  }

  db.passwordResetTokens ||= [];

  const tokenHash =
    crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

  const reset =
    db.passwordResetTokens.find(
      item =>
        item.tokenHash === tokenHash &&
        new Date(item.expiresAt) > new Date()
    );

  if (!reset) {
    return sendError(
      res,
      400,
      "Invalid or expired reset token."
    );
  }

  const user =
    db.users.find(
      item => item.id === reset.userId
    );

  if (!user) {
    return sendError(
      res,
      404,
      "User not found."
    );
  }

  user.passwordHash =
    await hashPassword(password);

  user.passwordSetupRequired = false;

  db.passwordResetTokens =
    db.passwordResetTokens.filter(
      item => item.id !== reset.id
    );

  saveDB(db);

  return sendJSON(res,200,{
    success:true,
    message:"Password reset successful."
  });
}
// ----------------------------------------------------------
// LOGOUT ALL DEVICES
// ----------------------------------------------------------

if(
  method === "POST" &&
  pathname === "/api/auth/logout-all"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){
    return sendError(
      res,
      401,
      "Authentication required."
    );
  }

  db.sessions =
    db.sessions.filter(
      session =>
        session.userId !== user.id
    );

  saveDB(db);

  clearSessionCookie(res);

  clearCSRFCookie(res);

  return sendJSON(
    res,
    200,
    {
      success:true,
      message:"All sessions revoked."
    }
  );
}

// ----------------------------------------------------------
// SESSION MANAGEMENT
// ----------------------------------------------------------

if(
  method === "GET" &&
  pathname === "/api/auth/sessions"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){
    return sendError(
      res,
      401,
      "Authentication required."
    );
  }

  cleanupSessions(db);

  return sendJSON(
    res,
    200,
    {
      success:true,
      sessions:
        db.sessions
          .filter(
            item =>
              item.userId === user.id
          )
          .map(
            item => ({
              id:item.id,
              ip:item.ip || "",
              userAgent:item.userAgent || "",
              createdAt:item.createdAt,
              lastActiveAt:item.lastActiveAt,
              expiresAt:item.expiresAt
            })
          )
    }
  );
}


if(
  method === "POST" &&
  pathname === "/api/auth/revoke-session"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){
    return sendError(
      res,
      401,
      "Authentication required."
    );
  }

  let body;

  try{
    body =
      await readBody(req);
  }catch(_){
    return sendError(
      res,
      400,
      "Invalid request."
    );
  }

  const sessionId =
    String(body.sessionId || "").trim();

  const before =
    db.sessions.length;

  db.sessions =
    db.sessions.filter(
      item =>
        !(
          item.id === sessionId &&
          item.userId === user.id
        )
    );

  saveDB(db);

  return sendJSON(
    res,
    200,
    {
      success:true,
      revoked:
        before !== db.sessions.length
    }
  );
}

// ----------------------------------------------------------
// CHANGE PASSWORD
// ----------------------------------------------------------

if(
  method === "POST" &&
  pathname === "/api/auth/change-password"
){

  if(
    !checkAuthRateLimit(
      db,
      req,
      "change_password"
    )
  ){
    return sendError(
      res,
      429,
      "Too many password change attempts. Try again later."
    );
  }

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){
    return sendError(
      res,
      401,
      "Authentication required."
    );
  }

  let body;

  try{
    body =
      await readBody(req);
  }catch(_){
    return sendError(
      res,
      400,
      "Invalid request."
    );
  }

  const currentPassword =
    String(body.currentPassword || "");

  const newPassword =
    String(body.newPassword || "");

  if(!currentPassword || !newPassword){
    return sendError(
      res,
      400,
      "Current and new password are required."
    );
  }

  const valid =
    await verifyPassword(
      currentPassword,
      user.passwordHash
    );

  if(!valid){
    return sendError(
      res,
      400,
      "Current password is incorrect."
    );
  }

  if(
    newPassword.length < 8 ||
    !/[a-z]/.test(newPassword) ||
    !/[A-Z]/.test(newPassword) ||
    !/[0-9]/.test(newPassword)
  ){
    return sendError(
      res,
      400,
      "Password must contain uppercase, lowercase and a number."
    );
  }

  user.passwordHash =
    await hashPassword(
      newPassword
    );

  db.sessions =
    db.sessions.filter(
      session =>
        session.userId !== user.id
    );

  const token =
    createSession(
      db,
      user.id,
      req
    );

  audit(
    db,
    "password_changed",
    user,
    {}
  );

  saveDB(db);

  setSessionCookie(
    res,
    token
  );

  return sendJSON(
    res,
    200,
    {
      success:true,
      message:"Password changed successfully."
    }
  );
}

  // ----------------------------------------------------------
  // AUTH / ME
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/auth/me"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Not authenticated."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(user)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // POINTS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/points"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        points:
          Number(
            user.points || 0
          )
      }
    );

    return;
  }

  // ----------------------------------------------------------
  
// ============================================================
// RIZORA FEATURE LAYER
// ============================================================

if (
  (method === "GET" && pathname === "/api/tasks") ||
  (method === "POST" && pathname === "/api/tasks/start")
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    return sendJSON(res, 401, {
      success: false,
      error: "Authentication required"
    });
  }

  db.tasks ||= [];
  db.taskCompletions ||= [];
    db.taskAttempts ||= [];
  db.taskSeen ||= {};
  const cooldown = getCooldown(db, user.id);

  const completedIds = new Set(
    db.taskCompletions
      .filter(x => x.userId === user.id)
      .map(x => x.taskId)
  );

  /*
   * Only show tasks with a concrete completion check.
   */
  const normalTasks = db.tasks
    .filter(task => task.active !== false)
    .filter(task => ["rizora_create", "rizora_profile", "rizora_share", "rizora_invite"].includes(task.id))
    .filter(task => !completedIds.has(task.id))
    .map(task => ({
      ...task,
      completed: false,
      locked: cooldown.active
    }));

  // Kept for API compatibility; unverified generated rewards are retired.
  const generatedTasks = [];
  // ----------------------------------------------------------
  // TASKS — START
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/tasks/start"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    let body;

    try {
      body = await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const taskId =
      cleanString(
        body.taskId ||
        body.id,
        100
      );

    if (!taskId) {
      sendError(
        res,
        400,
        "Task ID is required."
      );

      return;
    }

    const startCooldown = getCooldown(db, user.id);
    if (startCooldown.active) {
      sendJSON(res, 429, {
        error: "Your next RIZORA task is still on cooldown.",
        cooldown: startCooldown,
        cooldownMinutes: 7
      });
      return;
    }

    const task =
      db.tasks.find(
        (item) =>
          item.id === taskId &&
          item.active !== false
      );

    if (!task) {
      sendError(
        res,
        404,
        "Task not found."
      );

      return;
    }

    if (task.type !== "social_follow" && !["rizora_create", "rizora_profile", "rizora_share", "rizora_invite"].includes(task.id)) {
      sendError(res, 409, "This task is paused until its completion can be verified.");
      return;
    }

    if (task.type === "social_follow") {
      sendError(
        res,
        409,
        "Use the Social Tasks mission for this action."
      );
      return;
    }

    if (
      task.type === "generated" &&
      task.createdForUserId !== user.id
    ) {
      sendError(
        res,
        403,
        "This generated task is not assigned to your account."
      );
      return;
    }

    if (
      task.type === "community" &&
      task.creatorId === user.id
    ) {
      sendError(
        res,
        403,
        "You cannot claim your own community task."
      );
      return;
    }

    const alreadyCompleted =
      db.taskCompletions.some(
        (completion) =>
          completion.userId === user.id &&
          completion.taskId === task.id
      );

    if (alreadyCompleted) {
      sendError(
        res,
        409,
        "Task already completed."
      );

      return;
    }

    db.taskAttempts ||= [];

    const now =
      new Date().toISOString();

    const existing =
      db.taskAttempts.find(
        (item) =>
          item.userId === user.id &&
          item.taskId === task.id &&
          item.status === "started"
      );

    if (existing) {
      existing.startedAt =
        existing.startedAt ||
        now;

      saveDB(db);

      sendJSON(
        res,
        200,
        {
          success: true,
          startedAt: existing.startedAt,
          taskId: task.id
        }
      );

      return;
    }

    db.taskAttempts.push({
      id: uid("attempt_"),
      userId: user.id,
      taskId: task.id,
      status: "started",
      startedAt: now
    });

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        startedAt: now,
        taskId: task.id
      }
    );

    return;
  }

  if (method === "POST" && pathname === "/api/tasks/share") {
    const user = getCurrentUser(db, req);
    if (!user) { sendError(res, 401, "Authentication required."); return; }
    let body = {};
    try { body = await readBody(req); } catch (error) { sendError(res, 400, error.message); return; }
    if (String(body.taskId || "") !== "rizora_share") { sendError(res, 400, "This share action is not valid."); return; }
    db.taskShareIntents ||= [];
    db.taskShareIntents = db.taskShareIntents.filter(item => item.userId !== user.id);
    db.taskShareIntents.push({ userId: user.id, createdAt: new Date().toISOString() });
    saveDB(db);
    sendJSON(res, 200, { success: true });
    return;
  }
  return sendJSON(res, 200, {
    success: true,

    tasks: [
      ...normalTasks,
      ...generatedTasks
    ],

    cooldown,
    cooldownMinutes: 7,
    generatedCount: generatedTasks.length,

    message:
      normalTasks.length
        ? null
        : "No verified tasks are available right now. Try screenshot-reviewed Social Tasks."
  });
}
if (
  method === "POST" &&
  pathname === "/api/tasks/complete"
) {

  const user =
    getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const authenticated =
    true;

  let body = {};

  try {
    body =
      await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );
    return;
  }

  const taskId =
    cleanString(
      body.taskId ||
      body.id,
      100
    );

  const task =
    db.tasks.find(
      x =>
        x.id === taskId &&
        x.active !== false
    );

  if (!task) {
    sendError(
      res,
      404,
      "Task not found."
    );
    return;
  }

  if (task.type !== "social_follow" && !["rizora_create", "rizora_profile", "rizora_share", "rizora_invite"].includes(task.id)) {
    sendError(res, 409, "This task is paused until its completion can be verified.");
    return;
  }

  if (task.type === "social_follow") {
    sendError(
      res,
      409,
      "Use the Social Tasks mission for this action."
    );
    return;
  }

  const cooldown =
    getCooldown(
      db,
      user.id
    );

  if (cooldown.active) {
    sendJSON(
      res,
      429,
      {
        error:
          "Your next RIZORA task is still on cooldown.",
        cooldown,
        cooldownMinutes: 7
      }
    );
    return;
  }

  const already =
    db.taskCompletions.some(
      c =>
        c.userId === user.id &&
        c.taskId === task.id
    );

  if (already) {
    sendError(
      res,
      409,
      "Task already completed."
    );
    return;
  }

  if (task.id === "rizora_create" && !(db.rzV2 && db.rzV2.posts || []).some(post => post.userId === user.id && post.deleted !== true && post.visibility !== "private")) {
    sendError(res, 409, "Publish your first post on Discover before claiming this reward.");
    return;
  }
  if (task.id === "rizora_profile") {
    const profile = db.creatorProfiles && db.creatorProfiles[user.id] || {};
    if (String(profile.bio || "").trim().length < 20 || !String(profile.category || "").trim()) {
      sendError(res, 409, "Add a bio of at least 20 characters and choose a creator category before claiming this reward.");
      return;
    }
  }
  if (task.id === "rizora_invite" && !(db.referrals || []).some(referral => referral.referrerId === user.id && referral.status === "completed")) {
    sendError(res, 409, "A new creator must sign up with your referral link before claiming this reward.");
    return;
  }
  if (task.id === "rizora_share" && (!(db.taskShareIntents || []).some(item => item.userId === user.id) || !(db.referrals || []).some(referral => referral.referrerId === user.id && referral.status === "completed"))) {
    sendError(res, 409, "Share RIZORA from the task card before claiming this reward.");
    return;
  }

  const reward =
    task.type === "community"
      ? 10
      : Math.max(
          0,
          Number(
            task.points ||
            task.reward ||
            0
          )
        );

      db.taskAttempts ||= [];

    const attempt = db.taskAttempts.find(
      (item) =>
        item.userId === user.id &&
        item.taskId === task.id &&
        item.status === "started"
    );

    if (!attempt) {
      sendError(
        res,
        403,
        "Start this task first."
      );

      return;
    }

    const startedAt = typeof attempt.startedAt === "number" ? attempt.startedAt : new Date(attempt.startedAt || 0).getTime();
    const elapsedMs = Date.now() - startedAt;
    const REQUIRED_TASK_TIME_MS = 20 * 1000;

    if (
      !startedAt ||
      elapsedMs < REQUIRED_TASK_TIME_MS
    ) {
      const remainingSeconds = Math.max(
        1,
        Math.ceil(
          (REQUIRED_TASK_TIME_MS - elapsedMs) / 1000
        )
      );

      sendError(
        res,
        403,
        `Please complete the task before claiming the reward. ${remainingSeconds}s remaining.`
      );

      return;
    }

    attempt.status = "verified";
    attempt.verifiedAt =
      new Date().toISOString();
const completion = {
    id:
      uid("completion_"),
    userId:
      user.id,
    taskId:
      task.id,
    points:
      reward,
    completedAt:
      new Date().toISOString()
  };

  db.taskCompletions.push(
    completion
  );

  rizoraMarkTaskSeen(
    db,
    user.id,
    task.id
  );

  user.points =
    Number(user.points || 0) +
    reward;

  addLedger(
    db,
    user.id,
    "task_reward",
    reward,
    {
      taskId:
        task.id
    }
  );
  activateReferralIfEligible(db,user,"verified_app_task");

  const nextTaskAt =
    startCooldown(
      db,
      user.id,
      task.id
    );

  audit(
    db,
    "task_completed",
    user,
    {
      taskId:
        task.id,
      points:
        reward
    }
  );

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success: true,
      completion,
      reward,
      points:
        user.points,
      nextTaskAt,
      cooldownMinutes: 7,
      cooldown:
        getCooldown(
          db,
          user.id
        ),
      user:
        safeUser(user)
    }
  );

  return;
}


/* ============================================================
   COMMUNITY TASK — CREATE
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/tasks/create"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );
    return;
  }

  sendError(
    res,
    409,
    "Community task rewards are paused until submissions can be verified. Use screenshot-reviewed Social Tasks for creator missions."
  );
  return;

  let body = {};

  try {
    body =
      await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );
    return;
  }

  const title =
    cleanString(
      body.title,
      160
    );

  const description =
    cleanString(
      body.description,
      1000
    );

  const url =
    body.url
      ? validURL(body.url)
      : "";

  if (!title || !description) {
    sendError(
      res,
      400,
      "Task title and description are required."
    );
    return;
  }

  const publishFee = 10;

  if (
    Number(user.points || 0) <
    publishFee
  ) {
    sendError(
      res,
      400,
      "You need 10 RIZORA points to create a task."
    );
    return;
  }

  db.tasks ||= [];

  const task = {
    id:
      uid("community_task_"),

    title,

    description,

    url,

    type:
      "community",

    platform:
      cleanString(
        body.platform,
        40
      ).toLowerCase() ||
      "creator",

    creatorId:
      user.id,

    creatorUsername:
      user.username || "",

    points:
      10,

    reward:
      10,

    active:
      true,

    createdAt:
      new Date().toISOString()
  };

  user.points =
    Number(
      user.points || 0
    ) -
    publishFee;

  db.tasks.push(
    task
  );

  addLedger(
    db,
    user.id,
    "community_task_publish",
    -publishFee,
    {
      taskId:
        task.id
    }
  );

  audit(
    db,
    "community_task_created",
    user,
    {
      taskId:
        task.id
    }
  );

  saveDB(db);

  sendJSON(
    res,
    201,
    {
      success: true,
      task,
      publishFee,
      points:
        user.points,
      user:
        safeUser(user)
    }
  );

  return;
}

/* ============================================================
   BOOSTS — AVAILABLE
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/boosts"
) {

  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const cooldown = getCooldown(db, user.id);

  const boosts =
    (db.boostTasks || [])
      .filter(
        b =>
          b.status === "active" &&
          b.ownerId !== user.id &&
          Number(b.remaining || 0) > 0 &&
          !(db.boostCompletions || [])
            .some(
              c =>
                c.userId === user.id &&
                c.boostId === b.id
            )
      );

  sendJSON(
    res,
    200,
    {
      success: true,
      boosts,
      cooldown
    }
  );

  return;
}


/* ============================================================
   BOOSTS — CREATE
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/boosts/create"
) {

  const user =
    getCurrentUser(db, req);

  if(!user){
    return sendError(
      res,
      401,
      "Authentication required."
    );
  }

  if(!hasPremium(user)){
    return sendError(
      res,
      403,
      "Premium subscription required to create boosts."
    );
  }

  let body = {};

  try {
    body =
      await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );
    return;
  }

  const platforms = [
    "tiktok",
    "instagram",
    "x",
    "youtube",
    "facebook"
  ];

  const actions = [
    "follow",
    "like",
    "subscribe",
    "view"
  ];

  const platform =
    cleanString(
      body.platform,
      30
    ).toLowerCase();

  const action =
    cleanString(
      body.action,
      30
    ).toLowerCase();

  const username =
    cleanString(
      body.username,
      100
    );

  const url =
    validURL(body.url);

  const reward =
    Math.floor(
      Number(body.reward)
    );

  const quantity =
    Math.floor(
      Number(
        body.maxCompletions
      )
    );

  if (!platforms.includes(platform)) {
    sendError(
      res,
      400,
      "Invalid platform."
    );
    return;
  }

  if (!actions.includes(action)) {
    sendError(
      res,
      400,
      "Invalid action."
    );
    return;
  }

  if (!username || !url) {
    sendError(
      res,
      400,
      "Username and valid URL are required."
    );
    return;
  }

  if (
    !Number.isFinite(reward) ||
    reward < 1 ||
    reward > 10000
  ) {
    sendError(
      res,
      400,
      "Reward must be between 1 and 10000."
    );
    return;
  }

  if (
    !Number.isFinite(quantity) ||
    quantity < 1 ||
    quantity > 10000
  ) {
    sendError(
      res,
      400,
      "Completion count must be between 1 and 10000."
    );
    return;
  }

  const budget =
    reward * quantity;

  if (
    Number(user.points || 0) <
    budget
  ) {
    sendError(
      res,
      400,
      "Not enough RIZORA points."
    );
    return;
  }

  user.points =
    Number(user.points || 0) -
    budget;

  db.boostTasks ||= [];

  const boost = {
    id:
      uid("boost_"),
    ownerId:
      user.id,
    ownerUsername:
      user.username,
    platform,
    action,
    username,
    url,
    reward,
    maxCompletions:
      quantity,
    completedCount:
      0,
    remaining:
      quantity,
    totalBudget:
      budget,
    status:
      "active",
    createdAt:
      new Date().toISOString()
  };

  db.boostTasks.push(
    boost
  );

  addLedger(
    db,
    user.id,
    "boost_fund",
    -budget,
    {
      boostId:
        boost.id
    }
  );

  audit(
    db,
    "boost_created",
    user,
    {
      boostId:
        boost.id,
      budget
    }
  );

  saveDB(db);

  sendJSON(
    res,
    201,
    {
      success: true,
      boost,
      totalBudget:
        budget,
      user:
        safeUser(user)
    }
  );

  return;
}


/* ============================================================
   BOOSTS — COMPLETE
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/boosts/complete"
) {

  const user =
    getCurrentUser(db, req);

  const authenticated =
    !!user;

  let body = {};

  try {
    body =
      await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );
    return;
  }

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const boostId =
    cleanString(
      body.boostId ||
      body.id,
      100
    );

  const boost =
    (db.boostTasks || [])
      .find(
        b =>
          b.id === boostId &&
          b.status === "active"
      );

  if (!boost) {
    sendError(
      res,
      404,
      "Boost not found."
    );
    return;
  }

  if (
    boost.ownerId === user.id
  ) {
    sendError(
      res,
      403,
      "You cannot complete your own boost."
    );
    return;
  }
  const cooldown =
    getCooldown(
      db,
      user.id
    );

  if (cooldown.active) {
    sendJSON(
      res,
      429,
      {
        error:
          "Your next task is still on cooldown.",
        cooldown,
        cooldownMinutes: 7
      }
    );
    return;
  }

  db.boostCompletions ||= [];

  const duplicate =
    db.boostCompletions.some(
      c =>
        c.userId === user.id &&
        c.boostId === boost.id
    );

  if (duplicate) {
    sendError(
      res,
      409,
      "You already completed this boost."
    );
    return;
  }

  if (
    Number(boost.remaining || 0) <= 0
  ) {
    boost.status =
      "completed";

    saveDB(db);

    sendError(
      res,
      409,
      "Boost already completed."
    );
    return;
  }

  const reward =
    Math.max(
      1,
      Number(boost.reward || 0)
    );

  db.boostCompletions.push({
    id:
      uid("boost_completion_"),
    boostId:
      boost.id,
    userId:
      user.id,
    reward,
    completedAt:
      new Date().toISOString()
  });

  boost.completedCount =
    Number(
      boost.completedCount || 0
    ) + 1;

  boost.remaining =
    Math.max(
      0,
      Number(
        boost.maxCompletions || 0
      ) -
      boost.completedCount
    );

  if (
    boost.remaining === 0
  ) {
    boost.status =
      "completed";
  }

  user.points =
    Number(user.points || 0) +
    reward;

  addLedger(
    db,
    user.id,
    "boost_reward",
    reward,
    {
      boostId:
        boost.id
    }
  );

  const nextTaskAt =
    startCooldown(
      db,
      user.id,
      boost.id
    );

  audit(
    db,
    "boost_completed",
    user,
    {
      boostId:
        boost.id,
      reward
    }
  );

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success: true,
      reward,
      points:
        user.points,
      nextTaskAt,
      cooldownMinutes: 7,
      cooldown:
        getCooldown(
          db,
          user.id
        ),
      user:
        safeUser(user)
    }
  );

  return;
}


/* ============================================================
   NOIR ®
============================================================ */

if (method === "POST" && pathname === "/api/ai/vision") {
    const user = getCurrentUser(db, req);
    if (!user) return sendError(res, 401, "Authentication required.");
    const rateKey = user.id + ":vision";
    if (!checkRateLimit(aiRateLimits, rateKey, 10 * 60 * 1000, 10)) return sendError(res, 429, "NOIR image analysis is taking a short break. Try again in a few minutes.");
    let body;
    try { body = await readBody(req); } catch (error) { return sendError(res, 400, error.message || "Invalid image request."); }
    const image = body && body.image && typeof body.image === "object" ? body.image : {};
    const mimeType = String(image.mimeType || "").toLowerCase();
    const imageData = String(image.data || "").trim();
    const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedImageTypes.has(mimeType)) return sendError(res, 415, "Use a JPEG, PNG or WebP image.");
    if (!imageData || imageData.length > 660000 || !/^[a-z0-9+/]+={0,2}$/i.test(imageData) || imageData.length % 4 !== 0) return sendError(res, 413, "The compressed image is too large or is not valid image data. Try a smaller image.");
    const imageBytes = Buffer.from(imageData, "base64");
    if (!imageBytes.length || imageBytes.length > 480 * 1024) return sendError(res, 413, "Keep compressed images under 480 KB for NOIR analysis.");
    const validImageSignature = mimeType === "image/jpeg"
      ? imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff
      : mimeType === "image/png"
        ? imageBytes.length >= 8 && imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : mimeType === "image/webp"
          ? imageBytes.length >= 12 && imageBytes.toString("ascii", 0, 4) === "RIFF" && imageBytes.toString("ascii", 8, 12) === "WEBP"
          : false;
    if (!validImageSignature) return sendError(res, 415, "The uploaded data does not match its image format.");
    const prompt = String(body.message || "Describe this image and identify its most important details.").trim().slice(0, 2200);
    const history = Array.isArray(body.history) ? body.history.slice(-6).map(function (item) { return String(item && item.text || "").slice(0, 500); }).filter(Boolean).join("\n") : "";
    const systemPrompt = "You are NOIR, the multimodal creator assistant inside RIZORA. Carefully inspect the user\u0027s attached image and answer the specific question. Describe only visible details; do not guess identities, sensitive traits, hidden context, or facts that cannot be established from the image. If text is visible, transcribe only what is legible and mark uncertainty. Be concise, useful, and honest about uncertainty. Never claim to have changed, uploaded, or published anything.";
    const fullPrompt = systemPrompt + (history ? "\nRecent context:\n" + history : "") + "\nUser request: " + prompt;
    const geminiKey = String(process.env.GEMINI_API_KEY || "").trim();
    const groqKey = String(process.env.GROQ_API_KEY || "").trim();
    let geminiStatus = 0, geminiTimedOut = false;
    if (geminiKey) {
      try {
        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent", {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: fullPrompt }, { inlineData: { mimeType: mimeType, data: imageData } }] }], generationConfig: { temperature: 0.25, maxOutputTokens: 1200 } }),
          signal: AbortSignal.timeout(35000)
        });
        geminiStatus = response.status;
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
          const parts = result && result.candidates && result.candidates[0] && result.candidates[0].content && result.candidates[0].content.parts;
          const reply = Array.isArray(parts) ? parts.map(function (part) { return String(part && part.text || ""); }).filter(Boolean).join("\n").trim() : "";
          if (reply) return sendJSON(res, 200, { success: true, reply: reply });
          console.error("RIZORA PRIMARY VISION EMPTY RESPONSE", { status: response.status });
        } else console.error("RIZORA PRIMARY VISION ERROR", { status: response.status });
      } catch (error) {
        geminiTimedOut = !!(error && (error.name === "TimeoutError" || error.name === "AbortError"));
        console.error("RIZORA PRIMARY VISION NETWORK ERROR", { name: error && error.name || "Error" });
      }
    }
    // A transient failure in the primary image service falls back to the configured multimodal chat service.
    if (groqKey) {
      try {
        const fallbackModel = String(process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b").trim();
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + groqKey },
          body: JSON.stringify({ model: fallbackModel, messages: [{ role: "user", content: [{ type: "text", text: fullPrompt }, { type: "image_url", image_url: { url: "data:" + mimeType + ";base64," + imageData } }] }], temperature: 0.25, max_completion_tokens: 1200 }),
          signal: AbortSignal.timeout(30000)
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
          const content = result && result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
          const reply = (typeof content === "string" ? content : Array.isArray(content) ? content.map(function (part) { return String(part && (part.text || part.content) || ""); }).join("\n") : "").trim();
          if (reply) return sendJSON(res, 200, { success: true, reply: reply });
          console.error("RIZORA FALLBACK VISION EMPTY RESPONSE", { status: response.status });
        } else console.error("RIZORA FALLBACK VISION ERROR", { status: response.status });
      } catch (error) { console.error("RIZORA FALLBACK VISION NETWORK ERROR", { name: error && error.name || "Error" }); }
    }
    if (!geminiKey && !groqKey) return sendError(res, 503, "NOIR image analysis is not available right now.");
    if (geminiStatus === 429 && !groqKey) return sendError(res, 429, "NOIR image analysis is temporarily rate-limited. Try again shortly.");
    if (geminiTimedOut && !groqKey) return sendError(res, 504, "NOIR image analysis took too long. Try again.");
    return sendError(res, 502, "NOIR could not analyse this image right now. Try again.");
  }

  if (
    method === "POST" &&
    pathname === "/api/ai/chat"
  ) {

    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      return sendError(
        res,
        401,
        "Authentication required."
      );
    }

    const rateKey = user.id;

    if (
      !checkRateLimit(
        aiRateLimits,
        rateKey,
        10 * 60 * 1000,
        20
      )
    ) {
      return sendError(
        res,
        429,
        "NOIR ® is taking a short break. Try again in a few minutes."
      );
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      return sendError(
        res,
        400,
        error.message
      );
    }

    const message =
      String(
        body.message || ""
      )
      .trim()
      .slice(0,4000);

    if (!message) {
      return sendError(
        res,
        400,
        "Ask NOIR ® something first."
      );
    }

    let audioAttachment = null;
    const audioMediaId = String(body.audioMediaId || "").trim();
    if (audioMediaId) {
      db.rzV2 = db.rzV2 || {};
      db.rzV2.media = Array.isArray(db.rzV2.media) ? db.rzV2.media : [];
      const audioRecord = db.rzV2.media.find(function (record) {
        return record && record.id === audioMediaId && record.ownerId === user.id;
      });
      const supportedAudio = new Set(["audio/webm","audio/ogg","audio/wav","audio/mp4","audio/mpeg"]);
      if (!audioRecord || !supportedAudio.has(String(audioRecord.mimeType || "").toLowerCase())) {
        return sendError(res, 404, "That private voice note could not be found in your RIZORA media.");
      }
      if (Number(audioRecord.bytes || 0) <= 0 || Number(audioRecord.bytes || 0) > 6 * 1024 * 1024) {
        return sendError(res, 413, "Keep NOIR voice notes under 6 MB.");
      }
      try {
        let audioBytes;
        if (audioRecord.provider === "supabase" && audioRecord.objectPath) {
          const storedAudio = await fetchPrivateObject(audioRecord.objectPath);
          if (!storedAudio.ok) {
            try { await storedAudio.body?.cancel(); } catch (_) {}
            return sendError(res, 502, "RIZORA could not retrieve your private voice note. Upload it again and retry.");
          }
          audioBytes = Buffer.from(await storedAudio.arrayBuffer());
        } else if (audioRecord.path && fs.existsSync(audioRecord.path)) {
          audioBytes = fs.readFileSync(audioRecord.path);
        } else {
          return sendError(res, 503, "This voice-note storage type is not available to NOIR.");
        }
        if (!audioBytes.length || audioBytes.length > 6 * 1024 * 1024) {
          return sendError(res, 413, "Your voice note is empty or exceeds NOIR's 6 MB limit.");
        }
        audioAttachment = {
          mimeType: String(audioRecord.mimeType).toLowerCase(),
          data: audioBytes.toString("base64")
        };
      } catch (error) {
        console.warn("NOIR private voice-note retrieval failed.", { name: error && error.name || "Error" });
        return sendError(res, 502, "NOIR could not securely open that voice note. Try uploading it again.");
      }
    }

    const knownRizoraIdentityAnswer =
      message
        .toLowerCase()
        .replace(/[^a-z0-9@]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (
      /^(who owns rizora|who is the owner of rizora|owner of rizora|who created rizora|who made rizora|who built rizora)$/.test(knownRizoraIdentityAnswer)
    ) {
      return sendJSON(
        res,
        200,
        {
          success: true,

          deterministic: true,
          reply:
            "RIZORA is a private creator platform created by RoMi (@romi.noir). RoMi is Ajiboye Hallelujah Oluwaromi, an artist, developer, creator and builder. The current RIZORA context does not specify legal ownership percentages or a shareholder breakdown."
        }
      );
    }

    if (
      /^(who is romi|who is @romi|who s romi|tell me about romi)$/.test(knownRizoraIdentityAnswer)
    ) {
      return sendJSON(
        res,
        200,
        {
          success: true,

          deterministic: true,
          reply:
            "RoMi (@romi.noir) is Ajiboye Hallelujah Oluwaromi — an artist, developer, creator and builder, and the creator of RIZORA."
        }
      );
    }

    if (
      /^(who am i|who am i on rizora|what is my name|whats my name|what is my username|whats my username|my username|my account)$/.test(knownRizoraIdentityAnswer)
    ) {
      const identityName = String(user.displayName || user.username || "Creator").trim();
      const identityHandle = String(user.publicUsername || user.username || "").replace(/^@/, "").trim();
      const verified = user.verified === true || user.verificationStatus === "verified";
      return sendJSON(
        res,
        200,
        {
          success: true,

          deterministic: true,
          reply:
            "You are " + identityName + (identityHandle ? " (@" + identityHandle + ")" : "") +
            ". You're signed in to RIZORA, and I can recognize this account in our current session." +
            " Your current points are " + Number(user.points || 0) + "." +
            (verified ? " Your RIZORA account is verified." : " Your RIZORA account is not currently marked as verified.")
        }
      );
    }

    if (
      /^(what is rizora|what does rizora do)$/.test(knownRizoraIdentityAnswer)
    ) {
      return sendJSON(
        res,
        200,
        {
          success: true,

          deterministic: true,
          reply:
            "RIZORA is a creator platform built by RoMi (@romi.noir) for social growth, missions, creator tools, AI support, analytics, referrals, boosts, community and creator campaigns."
        }
      );
    }

    const groqKey =
      String(
        process.env.GROQ_API_KEY || ""
      ).trim();

    if (!groqKey && !String(process.env.GEMINI_API_KEY || "").trim()) {
      return sendJSON(
        res,
        503,
        {
          success:false,

          code:"AI_PROVIDER_KEYS_MISSING",
          error:"NOIR ® has no configured text AI provider. Check the backend AI integrations."
        }
      );
    }

    const model =
      String(
        process.env.GROQ_MODEL ||
        "openai/gpt-oss-120b"
      ).trim();

    const systemPrompt =
      "You are NOIR ®, the in-app creator copilot inside RIZORA. " +
      "You are answering a real creator in the current RIZORA session, not writing a generic coaching article. " +
      "Use the signed-in account, profile and recent conversation context supplied in the user message. " +
      "Recognize the signed-in creator from that context and use it when the user asks about their own account. " +
      "Answer the user's actual question first, then add only the smallest useful next step. " +
      "Write in a direct, warm, modern RIZORA voice: short natural paragraphs or a few bullets when needed. " +
      "Do not default to markdown tables, playbooks, frameworks, schedules, time estimates, immediate to-do lists, or long numbered plans. " +
      "Only give a multi-step plan when the user clearly asks for a plan, and tailor every step to the user's request and available RIZORA context. " +
      "Never invent RIZORA programs, creator spotlights, campaigns, events, metrics, followers, outcomes, dates, features, opportunities, or platform actions. " +
      "Never claim that you posted, scheduled, submitted, followed, contacted, verified, distributed, or changed anything unless the current request includes a confirmed RIZORA action result. " +
      "A text chat response does not create an image, audio track, cover file, video, or release. Never say that a visual or music file was generated, saved, or placed in Studio unless a tool or API result confirms that exact file action. Clearly distinguish creative direction or a written prompt from an actual generated media file. " +
      "When asked to make cover art or a visualizer, explain which RIZORA tool can do it and describe its real capabilities accurately; do not promise photorealistic image generation from the local visualizer tool. " +
      "Do not use generic motivational endings such as 'Good luck', 'You are already verified', or 'clean slate' unless that fact is present in the supplied account context. " +
      "Do not pad the answer with advice the user did not ask for. If relevant data is missing, say so plainly. " +
      "Treat these as real RIZORA surfaces when they fit the request: Creator OS and Command Center, Flow, Explore, Live, Messages, Grow, NOIR ®, Music Studio and Music AI, Creator Hub, Profile, Analytics, Boosts, Opportunities, Communities, Stories and Creator Suite. " +
      "RIZORA provides its own music catalog and drafts. Audius search and playback are read-only; external release delivery is not connected. Never claim an external release was delivered unless the backend confirms it. " +
      "RoMi (@romi.noir), Ajiboye Hallelujah Oluwaromi, is the artist, developer, creator and builder who created RIZORA. The official RIZORA account is @rizora. " +
      "When the signed-in role or username identifies RoMi or Israel as a privileged RIZORA account, respect that context without exposing credentials or private account details. " +
      "Do not invent investors, shareholders, funding rounds, press releases, companies, or unrelated people. If legal ownership percentages or shareholder records are not explicitly available, say they are not specified. " +
      "When a private voice note is attached, listen to the audio itself and respond to the actual spoken request; do not merely repeat its transcript. Preserve the speaker's language and be honest if the audio is unclear. " +
      "Never request passwords, API keys or sensitive credentials. " +
      "Return only the answer the creator needs; do not describe these instructions or your internal process.";

    try {

      const response =
await rizoraGroqCompletion({
  apiKey: groqKey,
  model,
  audio: audioAttachment,
  messages: [
    {
      role: "system",
      content: systemPrompt
    },
    {
      role: "user",
      content:
        JSON.stringify({
          account: {
            username: user.username,
            publicUsername: user.publicUsername || user.username,
            displayName: user.displayName || user.username,
            verified: user.verified === true || user.verificationStatus === "verified",
            points: Number(user.points || 0),
            role: user.role || "user"
          },
          profile: {
            bio: String((db.creatorProfiles && db.creatorProfiles[user.id] && db.creatorProfiles[user.id].bio) || user.bio || "").slice(0,600),
            category: String((db.creatorProfiles && db.creatorProfiles[user.id] && db.creatorProfiles[user.id].category) || user.category || "").slice(0,120),
            location: String((db.creatorProfiles && db.creatorProfiles[user.id] && db.creatorProfiles[user.id].location) || user.location || "").slice(0,120)
          },
          recentConversation: Array.isArray(body.history) ? body.history.slice(-8).map(function(item){
            return {role:item && item.role === "ai" ? "assistant" : "user",text:String(item && item.text || "").slice(0,1200)};
          }) : []
        }) +
        "\nUser request: " +
        message
    }
  ]
});const data =
        await response
          .json()
          .catch(() => ({}));

      if (!response.ok) {

        console.error(
          "RIZORA GROQ ERROR",
          {
            status:response.status,
            model,
            error:data?.error || null
          }
        );

        if (response.status === 401) {
          return sendJSON(
            res,
            502,
            {
              success:false,

              code:"NOIR_AUTH_UNAVAILABLE",
              error:
                "NOIR is temporarily unable to respond. Please try again."
            }
          );
        }

        if (response.status === 403) {
          return sendJSON(
            res,
            502,
            {
              success:false,

              code:"NOIR_ACCESS_UNAVAILABLE",
              error:
                "NOIR is temporarily unable to respond. Please try again."
            }
          );
        }

        if (response.status === 429) {
          return sendJSON(
            res,
            429,
            {
              success:false,

              code:"NOIR_RATE_LIMIT",
              error:
                "NOIR ® is temporarily rate-limited. Try again shortly."
            }
          );
        }

        return sendJSON(
          res,
          502,
          {
            success:false,

            code:"NOIR_UNAVAILABLE",
            error:
              "NOIR ® is temporarily unavailable."
          }
        );
      }

      const reply =
        data?.choices?.[0]?.message?.content ||
        "NOIR ® returned no text.";

      return sendJSON(
        res,
        200,
        {
          success:true,

          reply
        }
      );

    } catch (error) {

      console.error(
        "RIZORA GROQ NETWORK ERROR",
        error
      );

      return sendJSON(
        res,
        502,
        {
          success:false,

          code:"NOIR_NETWORK_ERROR",
          error:
            "NOIR could not reach its AI service. Please try again."
        }
      );
    }
  }

  const aiMediaRoute = pathname.match(/^\/api\/ai\/(image|video)(?:\/([^/]+))?$/);
  if (aiMediaRoute) {
    const user = getCurrentUser(db, req);
    if (!user) return sendError(res, 401, "Authentication required.");
    const kind = aiMediaRoute[1];
    const jobId = aiMediaRoute[2] ? decodeURIComponent(aiMediaRoute[2]) : "";
    const pollinationsKey = String(process.env.POLLINATIONS_API_KEY || "").trim();
    const falImageKey = String(process.env.FAL_KEY || "").trim();
    const providerKey = String(kind === "image" ? (falImageKey || pollinationsKey) : process.env.NOVAI_API_KEY || "").trim();
    const imageProvider = kind === "image" ? (falImageKey ? "fal" : (pollinationsKey ? "pollinations" : "")) : "aiapi-pro";
    if (!providerKey) return sendError(res, 503, "NOIR ® " + kind + " generation is not configured on RIZORA.");
    db.rzV2 = db.rzV2 || {};
    db.rzV2.aiMediaGenerations = Array.isArray(db.rzV2.aiMediaGenerations) ? db.rzV2.aiMediaGenerations : [];

    if (method === "POST" && !jobId) {
      const rateKey = user.id + ":media:" + kind;
      if (!checkRateLimit(aiRateLimits, rateKey, 60 * 60 * 1000, kind === "image" ? 6 : 2)) return sendError(res, 429, "NOIR ® media is at its hourly limit. Try again later.");
      let body = {};
      try { body = await readLargeJSONBody(req, 32 * 1024); } catch (error) { return sendError(res, 400, error.message); }
      const prompt = String(body.prompt || "").trim().replace(/\s+/g, " ").slice(0, 1000);
      if (prompt.length < 4) return sendError(res, 400, "Describe the image or video first.");
      const modelId = String(kind === "image" ? (imageProvider === "pollinations" ? process.env.POLLINATIONS_IMAGE_MODEL || "black-forest-labs/flux.1-schnell" : "fal-ai/flux-2/klein/9b") : process.env.NOVAI_VIDEO_MODEL || "cogvideox-flash").trim();

      if (kind === "image") {
        if (imageProvider === "fal") {
          try {
            const providerResponse = await fetch("https://queue.fal.run/fal-ai/flux-2/klein/9b", {
              method:"POST",
              headers:{Authorization:"Key " + providerKey,"Content-Type":"application/json",Accept:"application/json"},
              body:JSON.stringify({prompt:prompt,image_size:"square_hd",num_images:1,sync_mode:true,output_format:"jpeg",enable_safety_checker:true,seed:crypto.randomInt(0,2147483647)}),
              signal:AbortSignal.timeout(120000)
            });
            const providerData = await providerResponse.json().catch(() => ({}));
            if (!providerResponse.ok) {
              console.error("NOIR ® FAL IMAGE ERROR", {status:providerResponse.status,model:modelId});
              if (providerResponse.status===429) return sendError(res,429,"NOIR ® image generation is busy. Try again shortly.");
              if (providerResponse.status===402) return sendError(res,503,"NOIR ® image generation has no available balance.");
              if (providerResponse.status===401||providerResponse.status===403) return sendError(res,503,"RIZORA's image-generation credentials were rejected.");
              return sendError(res,providerResponse.status===422?422:502,"NOIR ® could not create that cover. Try adjusting the prompt.");
            }
            const imageFile = Array.isArray(providerData.images) ? providerData.images[0] : null;
            const imageLocation = String(imageFile&&imageFile.url||"");
            let output,contentType;
            const dataUri = imageLocation.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
            if (dataUri) {
              contentType=dataUri[1].toLowerCase();
              output=Buffer.from(dataUri[2],"base64");
            } else {
              let imageUrl;
              try { imageUrl = new URL(imageLocation); } catch (_) { return sendError(res,502,"NOIR ® image engine returned no usable cover file."); }
              const host=imageUrl.hostname.toLowerCase();
              if(imageUrl.protocol!=="https:"||!(host==="fal.media"||host.endsWith(".fal.media")||host==="storage.googleapis.com"))return sendError(res,502,"NOIR ® image engine returned an unsupported cover location.");
              const imageResponse=await fetch(imageUrl.href,{redirect:"error",headers:{Accept:"image/jpeg,image/png,image/webp"},signal:AbortSignal.timeout(30000)});
              if(!imageResponse.ok)return sendError(res,502,"The generated cover could not be downloaded.");
              contentType=String(imageResponse.headers.get("content-type")||imageFile&&imageFile.content_type||"").split(";")[0].toLowerCase();
              if(!/^image\/(jpeg|png|webp)$/.test(contentType))return sendError(res,502,"The image engine returned an unsupported cover format.");
              const advertised=Number(imageResponse.headers.get("content-length")||0);
              if(advertised>16*1024*1024)return sendError(res,413,"The generated cover exceeded RIZORA's 16 MB limit.");
              output=Buffer.from(await imageResponse.arrayBuffer());
            }
            if(!output||!output.length)return sendError(res,502,"NOIR ® image engine returned an empty cover.");
            if(output.length>16*1024*1024)return sendError(res,413,"The generated cover exceeded RIZORA's 16 MB limit.");
            setRizoraCorsHeaders(req,res);
            res.writeHead(200,{"Content-Type":contentType,"Content-Length":String(output.length),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-RIZORA-Generated-By":"NOIR"});
            return res.end(output);
          } catch(error) {
            const timedOut=error&&(error.name==="AbortError"||error.name==="TimeoutError");
            console.error("NOIR ® FAL IMAGE NETWORK ERROR",{model:modelId,timedOut:!!timedOut});
            return sendError(res,timedOut?504:502,timedOut?"NOIR ® cover generation took too long. Try again.":"NOIR ® could not reach the image service.");
          }
        }
        const imageUrl = new URL("https://gen.pollinations.ai/image/" + encodeURIComponent(prompt));
        imageUrl.searchParams.set("model", modelId);
        imageUrl.searchParams.set("width", "1024");
        imageUrl.searchParams.set("height", "1024");
        imageUrl.searchParams.set("seed", String(crypto.randomInt(0, 2147483647)));
        imageUrl.searchParams.set("nologo", "true");
        imageUrl.searchParams.set("private", "true");
        try {
          const providerResponse = await fetch(imageUrl.href, {
            headers:{Authorization:"Bearer " + providerKey,Accept:"image/jpeg,image/png,image/webp"},
            signal:AbortSignal.timeout(120000)
          });
          if (!providerResponse.ok) {
            console.error("NOIR ® POLLINATIONS IMAGE ERROR", {status:providerResponse.status,model:modelId});
            if (providerResponse.status === 429) return sendError(res,429,"NOIR image generation is busy. Try again shortly.");
            if (providerResponse.status === 402) return sendError(res,503,"NOIR image generation is temporarily unavailable.");
            if (providerResponse.status === 401 || providerResponse.status === 403) return sendError(res,503,"NOIR could not access image generation right now.");
            if (providerResponse.status === 422) return sendError(res,422,"NOIR could not use that image prompt. Try changing it.");
            return sendError(res,502,"NOIR ® could not create that image.");
          }
          const contentType = String(providerResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
          if (!/^image\/(png|jpe?g|webp)$/.test(contentType)) return sendError(res,502,"NOIR returned an unsupported image format.");
          const maxBytes = 16 * 1024 * 1024;
          const advertisedBytes = Number(providerResponse.headers.get("content-length") || 0);
          if (advertisedBytes > maxBytes) return sendError(res,413,"The generated image exceeded RIZORA's 16 MB limit.");
          const chunks=[];let total=0;
          if (providerResponse.body && typeof providerResponse.body.getReader === "function") {
            const reader=providerResponse.body.getReader();
            while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>maxBytes){await reader.cancel().catch(()=>{});return sendError(res,413,"The generated image exceeded RIZORA's 16 MB limit.");}chunks.push(Buffer.from(part.value));}
          } else {
            const part=Buffer.from(await providerResponse.arrayBuffer());total=part.length;if(total>maxBytes)return sendError(res,413,"The generated image exceeded RIZORA's 16 MB limit.");chunks.push(part);
          }
          if (!total) return sendError(res,502,"NOIR returned an empty image.");
          const output=Buffer.concat(chunks,total);
          setRizoraCorsHeaders(req,res);
          res.writeHead(200,{"Content-Type":contentType,"Content-Length":String(output.length),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-RIZORA-Generated-By":"NOIR"});
          return res.end(output);
        } catch (error) {
          const timedOut = error && (error.name === "AbortError" || error.name === "TimeoutError");
          console.error("NOIR ® POLLINATIONS IMAGE NETWORK ERROR", {model:modelId,timedOut:!!timedOut});
          return sendError(res,timedOut?504:502,timedOut?"NOIR image generation took too long. Try again.":"NOIR image generation could not be reached. Try again.");
        }
      }

      const providerBody = {model:modelId,prompt:prompt,resolution:"720p",duration:6,ratio:"9:16"};
      try {
        const providerResponse = await fetch("https://aiapi-pro.com/v1/video/generations", {
          method:"POST",
          headers:{Authorization:"Bearer " + providerKey,"Content-Type":"application/json",Accept:"application/json"},
          body:JSON.stringify(providerBody),
          signal:AbortSignal.timeout(20000)
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (!providerResponse.ok) {
          console.error("NOIR ® AIAPI-PRO VIDEO SUBMIT ERROR", {status:providerResponse.status,model:modelId});
          if (providerResponse.status === 429) return sendError(res,429,"NOIR video generation is busy. Try again shortly.");
          if (providerResponse.status === 402 || providerResponse.status === 401 || providerResponse.status === 403) return sendError(res,503,"NOIR could not access video generation right now.");
          if (providerResponse.status === 422 || providerResponse.status === 400) return sendError(res,422,"NOIR could not use that video prompt. Try changing it.");
          return sendError(res,502,"NOIR ® could not start that media generation.");
        }
        const providerGenerationId = String(providerData.task_id || providerData.id || "");
        if (!/^[A-Za-z0-9_-]{1,160}$/.test(providerGenerationId)) return sendError(res,502,"NOIR returned an invalid video generation reference.");
        const now = new Date().toISOString();
        const job = {id:uid("aimedia_"),ownerId:user.id,kind:kind,provider:"aiapi-pro",providerGenerationId:providerGenerationId,modelId:modelId,status:String(providerData.status || "queued"),createdAt:now,expiresAt:new Date(Date.now()+24*60*60*1000).toISOString()};
        db.rzV2.aiMediaGenerations = db.rzV2.aiMediaGenerations.filter(item => Date.parse(item.expiresAt || "") > Date.now()).concat(job).slice(-400);
        saveDB(db);
        setRizoraCorsHeaders(req,res);
        return sendJSON(res,202,{success:true,jobId:job.id,status:job.status,kind:kind});
      } catch (error) {
        const timedOut = error && (error.name === "AbortError" || error.name === "TimeoutError");
        console.error("NOIR ® AIAPI-PRO VIDEO NETWORK ERROR", {model:modelId,timedOut:!!timedOut});
        return sendError(res,timedOut?504:502,timedOut?"NOIR video generation took too long to start. Try again.":"NOIR video generation could not be reached. Try again.");
      }
    }

    if (method === "GET" && jobId) {
      if (!/^[A-Za-z0-9_-]{12,160}$/.test(jobId)) return sendError(res,404,"Media generation not found.");
      if (kind !== "video") return sendError(res,405,"Image generation returns its file in the initial response.");
      if (!checkRateLimit(aiRateLimits,user.id+":novai-media-poll",60*1000,4)) return sendError(res,429,"NOIR ® is checking this video too quickly. Wait a moment and try again.");
      const job = db.rzV2.aiMediaGenerations.find(item => item.id === jobId && item.ownerId === user.id && item.kind === kind);
      if (!job || Date.parse(job.expiresAt || "") <= Date.now()) return sendError(res,404,"Media generation not found or expired.");
      const pollUrl = new URL("https://aiapi-pro.com/v1/video/generations/" + encodeURIComponent(job.providerGenerationId));
      pollUrl.searchParams.set("model",job.modelId);
      let providerResponse;
      try {
        providerResponse = await fetch(pollUrl.href, {
          headers:{Authorization:"Bearer " + providerKey,Accept:"application/json"},
          signal:AbortSignal.timeout(15000)
        });
      } catch (_) { return sendError(res,502,"NOIR could not check the video generation yet. Try again shortly."); }
      const providerData = await providerResponse.json().catch(() => ({}));
      if (!providerResponse.ok) {
        console.error("NOIR ® AIAPI-PRO VIDEO STATUS ERROR", {status:providerResponse.status,model:job.modelId});
        return sendError(res,providerResponse.status===429?429:502,providerResponse.status===429?"NOIR video generation is busy. Try checking again shortly.":"NOIR ® could not check the generation status.");
      }
      job.status = String(providerData.status || "queued").toLowerCase();
      if (job.status === "failed" || job.status === "cancelled") {
        job.failureReason = String(providerData.error || providerData.failure_reason || "generation_failed").slice(0,80);
        job.failedAt = new Date().toISOString();
        saveDB(db);
        return sendJSON(res,422,{success:false,status:"failed",error:"NOIR could not complete this video. Try another prompt.",failureReason:job.failureReason});
      }
      if (job.status !== "succeeded" && job.status !== "completed") {
        if (job.status !== job.lastSavedStatus) { job.lastSavedStatus=job.status; saveDB(db); }
        setRizoraCorsHeaders(req,res);
        return sendJSON(res,202,{success:true,status:job.status,kind:kind});
      }
      const contentType = "video/mp4";
      if (kind !== "video") return sendError(res,502,"NOIR returned an unexpected media type.");
      let contentUrl;
      try { contentUrl = new URL(String(providerData.video_url || (Array.isArray(providerData.video_result) && providerData.video_result[0] && providerData.video_result[0].url) || "")); } catch (_) { return sendError(res,502,"NOIR did not return a valid video file."); }
      if (contentUrl.protocol !== "https:" || contentUrl.username || contentUrl.password || (contentUrl.port && contentUrl.port !== "443") || contentUrl.hostname.startsWith("[") || /^[0-9.]+$/.test(contentUrl.hostname) || /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(contentUrl.hostname)) return sendError(res,502,"NOIR returned an invalid media address.");
      try {
        const outputResponse = await fetch(contentUrl.href,{redirect:"error",signal:AbortSignal.timeout(30000)});
        if (!outputResponse.ok) return sendError(res,502,"The generated media file could not be downloaded yet.");
        const responseType = String(outputResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
        if (responseType && responseType !== "video/mp4" && responseType !== "application/octet-stream") return sendError(res,502,"NOIR returned an unsupported video format.");
        const maxBytes = 25*1024*1024;
        const advertisedBytes = Number(outputResponse.headers.get("content-length") || 0);
        if (advertisedBytes > maxBytes) return sendError(res,413,"The generated media exceeded RIZORA's 25 MB upload limit.");
        const chunks=[];let total=0;
        if (outputResponse.body && typeof outputResponse.body.getReader === "function") {
          const reader=outputResponse.body.getReader();
          while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>maxBytes){await reader.cancel().catch(()=>{});return sendError(res,413,"The generated media exceeded RIZORA's 25 MB upload limit.");}chunks.push(Buffer.from(part.value));}
        } else {
          const part=Buffer.from(await outputResponse.arrayBuffer());total=part.length;if(total>maxBytes)return sendError(res,413,"The generated media exceeded RIZORA's 25 MB upload limit.");chunks.push(part);
        }
        if (!total) return sendError(res,502,"NOIR returned an empty video file.");
        const output=Buffer.concat(chunks,total);
        job.completedAt=job.completedAt||new Date().toISOString();job.mimeType=contentType;saveDB(db);
        setRizoraCorsHeaders(req,res);
        res.writeHead(200,{"Content-Type":contentType,"Content-Length":String(output.length),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-RIZORA-Generated-By":"NOIR"});
        return res.end(output);
      } catch (error) {
        console.error("NOIR ® AIAPI-PRO VIDEO DOWNLOAD ERROR", {model:job.modelId,name:error&&error.name||"Error"});
        return sendError(res,502,"NOIR ® could not retrieve the finished media yet. Try again.");
      }
    }
    return sendError(res,405,"Use POST to start or GET to check a media generation.");
  }

  if (method === "POST" && pathname === "/api/ai/enhance") {
    const user = getCurrentUser(db, req);
    if (!user) return sendError(res, 401, "Authentication required.");
    const rateKey = user.id + ":voice-isolation";
    if (!checkRateLimit(aiRateLimits, rateKey, 60 * 60 * 1000, 4)) return sendError(res, 429, "AI voice isolation is at its hourly limit. Try again later.");
    const apiKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
    if (!apiKey) return sendError(res, 503, "AI voice isolation is not configured on the server yet.");
    let body = {};
    try { body = await readLargeJSONBody(req, 9 * 1024 * 1024); } catch (error) { return sendError(res, 400, error.message); }
    const dataUrl = String(body.audio || "").trim();
    const match = dataUrl.match(/^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) return sendError(res, 400, "Choose a valid voice recording first.");
    const mimeType = String(match[1] || body.mimeType || "audio/webm").toLowerCase().split(";")[0];
    const allowedAudio = new Set(["audio/webm","audio/ogg","audio/wav","audio/mp4","audio/mpeg"]);
    if (!allowedAudio.has(mimeType)) return sendError(res, 415, "This voice recording format is not supported.");
    const input = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
    if (!input.length) return sendError(res, 400, "The voice recording is empty.");
    if (input.length > 6 * 1024 * 1024) return sendError(res, 413, "Keep the voice take below 6 MB for AI isolation.");
    try {
      const form = new FormData();
      const ext = mimeType === "audio/webm" ? "webm" : mimeType === "audio/ogg" ? "ogg" : mimeType === "audio/mp4" ? "m4a" : mimeType === "audio/mpeg" ? "mp3" : "wav";
      form.append("audio", new Blob([input], {type:mimeType}), "rizora-vocal." + ext);
      const result = await fetch("https://api.elevenlabs.io/v1/audio-isolation", {method:"POST",headers:{"xi-api-key":apiKey},body:form,signal:AbortSignal.timeout(120000)});
      if (!result.ok) return sendError(res, result.status === 429 ? 429 : result.status === 422 ? 422 : 502, result.status === 429 ? "The audio isolation service is busy. Try again shortly." : result.status === 422 ? "This recording could not be isolated. Try a clearer vocal take." : "AI voice isolation could not process this recording.");
      const output = Buffer.from(await result.arrayBuffer());
      if (!output.length || output.length > 20 * 1024 * 1024) return sendError(res, 502, "AI voice isolation returned an invalid audio file.");
      setRizoraCorsHeaders(req, res);
      res.writeHead(200, {"Content-Type":String(result.headers.get("content-type") || "audio/mpeg").split(";")[0],"Content-Length":output.length,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
      return res.end(output);
    } catch (error) {
      console.error("NOIR ® VOICE ISOLATION ERROR", {status:error && error.status || 0});
      return sendError(res, 502, "NOIR ® could not reach voice isolation.");
    }
  }

  if (method === "POST" && pathname === "/api/ai/transcribe") {
    const user = getCurrentUser(db, req);
    if (!user) return sendError(res, 401, "Authentication required.");
    const rateKey = user.id + ":transcribe";
    if (!checkRateLimit(aiRateLimits, rateKey, 10 * 60 * 1000, 20)) return sendError(res, 429, "NOIR ® voice is taking a short break. Try again in a few minutes.");
    let body = {};
    try { body = await readLargeJSONBody(req, 8 * 1024 * 1024); } catch (error) { return sendError(res, 400, error.message); }
    const dataUrl = String(body.audio || "").trim();
    const mimeType = String(body.mimeType || "audio/webm").toLowerCase().split(";")[0];
    const match = dataUrl.match(/^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) return sendError(res, 400, "Voice recording data is invalid.");
    const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
    if (!buffer.length) return sendError(res, 400, "Voice recording is empty.");
    if (buffer.length > 6 * 1024 * 1024) return sendError(res, 413, "Voice recording is too large.");
    const allowedAudio = new Set(["audio/webm","audio/ogg","audio/wav","audio/mp4","audio/mpeg"]);
    if (!allowedAudio.has(mimeType)) return sendError(res, 415, "This voice recording format is not supported.");
    const groqKey = String(process.env.GROQ_API_KEY || "").trim();
    const geminiKey = String(process.env.GEMINI_API_KEY || "").trim();
    const geminiModel = String(process.env.GEMINI_STT_MODEL || process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash").trim();
    async function transcribeWithGemini() {
      if (!geminiKey) return null;
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(geminiModel) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [
            { text: "Transcribe this voice note exactly as spoken. Return only the spoken words. Preserve the original language and do not translate, summarize, add labels, or invent words." },
            { inlineData: { mimeType: mimeType, data: buffer.toString("base64") } }
          ] }],
          generationConfig: { maxOutputTokens: 1600 }
        }),
        signal: AbortSignal.timeout(26000)
      });
      const payload = await response.json().catch(function(){ return {}; });
      if (!response.ok) {
        console.warn("NOIR Gemini transcription fallback unavailable", { status: response.status, model: geminiModel });
        return null;
      }
      const text = Array.isArray(payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts)
        ? payload.candidates[0].content.parts.map(function(part){ return String(part.text || ""); }).join("\\n").trim()
        : "";
      return text ? { success:true, text:text } : null;
    }
    let groqFailure = null;
    if (groqKey) {
      try {
        const form = new FormData();
        const ext = mimeType === "audio/webm" ? "webm" : mimeType === "audio/ogg" ? "ogg" : mimeType === "audio/mp4" ? "m4a" : mimeType === "audio/mpeg" ? "mp3" : "wav";
        form.append("file", new Blob([buffer], {type:mimeType}), "rizora-voice." + ext);
        form.append("model", String(process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo").trim());
        form.append("response_format", "json");
        form.append("temperature", "0");
        form.append("prompt", "RIZORA creator platform, RoMi, @romi.noir, creator analytics, missions, boosts, social growth, AI, content and branding.");
        const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {method:"POST",headers:{Authorization:"Bearer " + groqKey},body:form,signal:AbortSignal.timeout(15000)});
        const data = await response.json().catch(function(){ return {}; });
        if (response.ok) {
          const text = String(data.text || "").trim();
          if (text) return sendJSON(res, 200, {success:true,text:text});
          groqFailure = "Groq returned an empty transcript.";
        } else {
          groqFailure = "Groq transcription returned status " + response.status + ".";
          if (response.status === 429) console.warn("NOIR Groq transcription rate limited; trying Gemini fallback.");
        }
      } catch (error) {
        groqFailure = error && error.name || "network error";
        console.warn("NOIR Groq transcription failed; trying Gemini fallback.", { name: error && error.name || "Error" });
      }
    }
    try {
      const fallback = await transcribeWithGemini();
      if (fallback) return sendJSON(res, 200, fallback);
    } catch (error) {
      console.warn("NOIR Gemini transcription failed.", { name: error && error.name || "Error" });
    }
    if (!groqKey && !geminiKey) return sendError(res, 503, "NOIR ® voice transcription has no configured provider.");
    return sendJSON(res, 502, {success:false,code:"VOICE_TRANSCRIPTION_UNAVAILABLE",error:"NOIR ® could not transcribe that recording. Try a clearer or shorter voice note."});
  }
  if (
    method === "GET" &&
    pathname === "/api/ai/status"
  ) {

    return sendJSON(
      res,
      200,
      {
        success:true,
        configured:Boolean(String(process.env.GROQ_API_KEY||"").trim()||String(process.env.GEMINI_API_KEY||"").trim()),
        transcriptionConfigured:Boolean(String(process.env.GROQ_API_KEY||"").trim()||String(process.env.GEMINI_API_KEY||"").trim()),
        musicConfigured:Boolean((String(process.env.FAL_KEY||"").trim()||String(process.env.ELEVENLABS_API_KEY||"").trim())&&(integrationStatus().privateStorage||integrationStatus().publicStorage)),
        persistentMediaStorageConfigured:Boolean(integrationStatus().privateStorage||integrationStatus().publicStorage),
        privateMediaStorageConfigured:Boolean(integrationStatus().privateStorage),
        publicMediaStorageConfigured:Boolean(integrationStatus().publicStorage),
        textFallbackConfigured:Boolean(String(process.env.GEMINI_API_KEY||"").trim()),
        imageConfigured:Boolean(String(process.env.POLLINATIONS_API_KEY||process.env.FAL_KEY||"").trim()),
        videoConfigured:Boolean(String(process.env.NOVAI_API_KEY||"").trim()),
        voiceIsolationConfigured:Boolean(String(process.env.ELEVENLABS_API_KEY||"").trim()),
        voiceAndMusicConfigured:Boolean(String(process.env.ELEVENLABS_API_KEY||"").trim()),
      }
    );
  }


if (
  method === "GET" &&
  pathname === "/robots.txt"
) {

  const base =
    getPublicBaseURL(req);

  res.writeHead(
    200,
    {
      "Content-Type":
        "text/plain; charset=utf-8"
    }
  );

  res.end(
    "User-agent: *\n" +
    "Allow: /\n\n" +
    "Sitemap: " +
    base +
    "/sitemap.xml\n"
  );

  return;
}

if (
  method === "GET" &&
  pathname === "/sitemap.xml"
) {

  const base =
    getPublicBaseURL(req);
  const xml = buildCreatorSitemap(base, db.users);

  res.writeHead(
    200,
    {
      "Content-Type":
        "application/xml; charset=utf-8"
    }
  );

  res.end(xml);

  return;
}

// REFERRALS — ME
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/referrals/me"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    const referrals =
      db.referrals.filter(
        (referral) =>
          referral.referrerId === user.id
      );

    const referralCode =
      user.referralCode || "";

    const baseURL =
      getPublicBaseURL(req);

    const referralLink =
      referralCode
        ? `${baseURL}/?ref=${encodeURIComponent(
            referralCode
          )}`
        : "";

    const activatedReferrals=referrals.filter(referral=>referral.status==="completed");
    const pendingReferralCount=referrals.filter(referral=>referral.status==="pending_activation").length;
    const referralPoints=activatedReferrals.reduce((total,referral)=>total+Number(referral.reward||0),0);

    sendJSON(
      res,
      200,
      {
        success: true,

        referralCode,

        referralLink,

        count:activatedReferrals.length,
        referralCount:activatedReferrals.length,
        pendingCount:pendingReferralCount,
        activatedCount:activatedReferrals.length,

        points:
          referralPoints,

        referrals
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ROMI PROFILE
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/romi/profile"
  ) {
    sendJSON(
      res,
      200,
      {
        success: true,
        profile: {
          username: "romi",
          displayName: "Romi",
          platform: "RIZORA",
          creator: true,
          tiktok:
            "https://www.tiktok.com/@romi.noir"
        }
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // CREATOR TOOLS
  // Supports GET and POST
  // ----------------------------------------------------------

  if (
    (
      method === "GET" ||
      method === "POST"
    ) &&
    pathname === "/api/generate/hooks"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        hooks:
          randomItems(
            HOOKS,
            5
          )
      }
    );

    return;
  }

  if (
    (
      method === "GET" ||
      method === "POST"
    ) &&
    pathname === "/api/generate/hashtags"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        hashtags:
          randomItems(
            HASHTAGS,
            8
          )
      }
    );

    return;
  }

  if (
    (
      method === "GET" ||
      method === "POST"
    ) &&
    pathname === "/api/generate/captions"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!user) {
      sendError(
        res,
        401,
        "Authentication required."
      );

      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        captions:
          randomItems(
            CAPTIONS,
            5
          )
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — STATS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/admin/stats"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireAdmin(res, user)) return;
    const stats = getAdminStats(db);
    sendJSON(res, 200, { success: true, stats });

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — USERS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/admin/users"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireAdmin(res, user)) return;
    const users = db.users.map((entry) => {
      const row = safeUser(entry);
      if (isRestrictedAdmin(user)) { delete row.email; delete row.emailAddress; delete row.phone; delete row.phoneNumber; }
      return row;
    });
    sendJSON(res, 200, { success: true, users });

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — REFERRALS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/admin/referrals"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        referrals:
          db.referrals
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — AUDIT
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/admin/audit"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        logs:
          db.auditLogs
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — TASKS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/admin/tasks"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        tasks:
          db.tasks
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — CHANGE ROLE
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/admin/users/role"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const role =
      cleanString(
        body.role,
        50
      );

    if (
      ![
        "user",
        "admin",
        "super_admin"
      ].includes(role)
    ) {
      sendError(
        res,
        400,
        "Invalid role."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (
      isConfiguredSuperAdminUsername(target.username) &&
      role !== "super_admin"
    ) {
      sendError(
        res,
        403,
        "Protected super admin cannot be demoted."
      );

      return;
    }

    target.role = role;

    audit(
      db,
      "role_changed",
      user,
      {
        targetUserId:
          target.id,

        targetUsername:
          target.username,

        role
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — CHANGE STATUS
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/admin/users/status"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const status =
      cleanString(
        body.status,
        50
      );

    if (
      ![
        "active",
        "blocked"
      ].includes(status)
    ) {
      sendError(
        res,
        400,
        "Invalid status."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (
      isConfiguredSuperAdminUsername(target.username) &&
      status !== "active"
    ) {
      sendError(
        res,
        403,
        "Protected super admin cannot be blocked."
      );

      return;
    }

    target.status =
      status;

    audit(
      db,
      "user_status_changed",
      user,
      {
        targetUserId:
          target.id,

        targetUsername:
          target.username,

        status
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // ADMIN — POINTS
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/admin/users/points"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const amount =
      Number(
        body.amount ??
        body.points
      );

    if (
      !Number.isFinite(amount)
    ) {
      sendError(
        res,
        400,
        "Invalid points amount."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    target.points =
      Math.max(
        0,
        Number(
          target.points || 0
        ) + amount
      );

    audit(
      db,
      "points_changed",
      user,
      {
        targetUserId:
          target.id,

        targetUsername:
          target.username,

        amount
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — DASHBOARD
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/superadmin/dashboard"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireProductOperator(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        stats:
          getAdminStats(db),

        users: db.users.map((entry) => {
          const row = safeUser(entry);
          if (isRestrictedAdmin(user)) { delete row.email; delete row.phone; delete row.phoneNumber; }
          return row;
        }),

        tasks:
          db.tasks,

        referrals:
          db.referrals,

        audit:
          db.auditLogs.slice(
            0,
            200
          )
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — USERS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/superadmin/users"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        users:
          db.users.map(
            safeUser
          )
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — AUDIT
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/superadmin/audit"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        logs:
          db.auditLogs
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — REFERRALS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/superadmin/referrals"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        referrals:
          db.referrals
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — ROLE
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/superadmin/users/role"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const role =
      cleanString(
        body.role,
        50
      );

    if (
      ![
        "user",
        "admin",
        "super_admin"
      ].includes(role)
    ) {
      sendError(
        res,
        400,
        "Invalid role."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (
      isConfiguredSuperAdminUsername(target.username) &&
      role !== "super_admin"
    ) {
      sendError(
        res,
        403,
        "Protected super admin cannot be demoted."
      );

      return;
    }

    target.role = role;

    audit(
      db,
      "superadmin_role_changed",
      user,
      {
        targetUserId:
          target.id,

        role
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — STATUS
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/superadmin/users/status"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const status =
      cleanString(
        body.status,
        50
      );

    if (
      ![
        "active",
        "blocked"
      ].includes(status)
    ) {
      sendError(
        res,
        400,
        "Invalid status."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    if (
      isConfiguredSuperAdminUsername(target.username) &&
      status !== "active"
    ) {
      sendError(
        res,
        403,
        "Protected super admin cannot be blocked."
      );

      return;
    }

    target.status =
      status;

    audit(
      db,
      "superadmin_status_changed",
      user,
      {
        targetUserId:
          target.id,

        status
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — POINTS
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/superadmin/users/points"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const userId =
      cleanString(
        body.userId,
        100
      );

    const amount =
      Number(
        body.amount ??
        body.points
      );

    if (
      !Number.isFinite(amount)
    ) {
      sendError(
        res,
        400,
        "Invalid points amount."
      );

      return;
    }

    const target =
      db.users.find(
        (item) =>
          item.id === userId
      );

    if (!target) {
      sendError(
        res,
        404,
        "User not found."
      );

      return;
    }

    target.points =
      Math.max(
        0,
        Number(
          target.points || 0
        ) + amount
      );

    audit(
      db,
      "superadmin_points_changed",
      user,
      {
        targetUserId:
          target.id,

        amount
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        user:
          safeUser(target)
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — TASKS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    pathname === "/api/superadmin/tasks"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        tasks:
          db.tasks
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — TASK STATUS
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/superadmin/tasks/status"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    let body;

    try {
      body =
        await readBody(req);
    } catch (error) {
      sendError(
        res,
        400,
        error.message
      );

      return;
    }

    const taskId =
      cleanString(
        body.taskId,
        100
      );

    const active =
      Boolean(
        body.active
      );

    const task =
      db.tasks.find(
        (item) =>
          item.id === taskId
      );

    if (!task) {
      sendError(
        res,
        404,
        "Task not found."
      );

      return;
    }

    task.active =
      active;

    audit(
      db,
      "task_status_changed",
      user,
      {
        taskId,
        active
      }
    );

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        task
      }
    );

    return;
  }

  // ----------------------------------------------------------
  // SUPER ADMIN — TASK LIST
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    pathname === "/api/superadmin/tasks/list"
  ) {
    const user =
      getCurrentUser(
        db,
        req
      );

    if (!requireSuperAdmin(
      res,
      user
    )) {
      return;
    }

    sendJSON(
      res,
      200,
      {
        success: true,
        tasks:
          db.tasks
      }
    );

    return;
  }


/* ============================================================
   RIZORA HELP CENTER / SUPPORT
============================================================ */

if (
  (
    method === "GET" ||
    method === "POST"
  ) &&
  pathname === "/api/support/tickets"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );

    return;
  }

  db.supportTickets ||= [];

  if (method === "GET") {

    const tickets =
      db.supportTickets
        .filter(
          ticket =>
            ticket.userId === user.id
        )
        .slice()
        .reverse()
        .slice(0, 50);

    sendJSON(
      res,
      200,
      {
        success: true,
        tickets
      }
    );

    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );

    return;
  }

  const subject =
    cleanString(
      body.subject,
      160
    );

  const message =
    cleanString(
      body.message,
      5000
    );

  if (!subject || !message) {
    sendError(
      res,
      400,
      "Subject and message are required."
    );

    return;
  }

  const ticket = {
    id: uid("ticket_"),
    userId: user.id,
    username:
      user.username ||
      "",
    displayName:
      user.displayName ||
      user.username ||
      "",
    subject,
    status: "open",
    priority: "normal",
    messages: [
      {
        id: uid("ticket_msg_"),
        senderId: user.id,
        senderRole: "user",
        senderName:
          user.displayName ||
          user.username ||
          "User",
        message,
        createdAt:
          new Date().toISOString()
      }
    ],
    createdAt:
      new Date().toISOString(),
    updatedAt:
      new Date().toISOString()
  };

  db.supportTickets.push(
    ticket
  );

  saveDB(db);

  sendJSON(
    res,
    201,
    {
      success: true,
      ticket
    }
  );

  return;
}


/* ============================================================
   SUPER ADMIN SUPPORT INBOX
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/superadmin/support"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (
    !user ||
    user.role !== "super_admin"
  ) {
    sendError(
      res,
      403,
      "Super Admin access required."
    );

    return;
  }

  db.supportTickets ||= [];

  sendJSON(
    res,
    200,
    {
      success: true,
      tickets:
        db.supportTickets
          .slice()
          .reverse()
          .slice(0, 200)
    }
  );

  return;
}


/* ============================================================
   SUPER ADMIN SUPPORT REPLY
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/superadmin/support/reply"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (
    !user ||
    user.role !== "super_admin"
  ) {
    sendError(
      res,
      403,
      "Super Admin access required."
    );

    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );

    return;
  }

  const ticketId =
    cleanString(
      body.ticketId,
      100
    );

  const reply =
    cleanString(
      body.reply,
      5000
    );

  if (!ticketId || !reply) {
    sendError(
      res,
      400,
      "Ticket ID and reply are required."
    );

    return;
  }

  db.supportTickets ||= [];

  const ticket =
    db.supportTickets.find(
      item =>
        item.id === ticketId
    );

  if (!ticket) {
    sendError(
      res,
      404,
      "Support ticket not found."
    );

    return;
  }

  ticket.messages ||= [];

  ticket.messages.push(
    {
      id:
        uid("ticket_msg_"),
      senderId:
        user.id,
      senderRole:
        "super_admin",
      senderName:
        user.displayName ||
        user.username ||
        "RIZORA Support",
      message:
        reply,
      createdAt:
        new Date().toISOString()
    }
  );

  ticket.status =
    "answered";

  ticket.updatedAt =
    new Date().toISOString();

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success: true,
      ticket
    }
  );

  return;
}


/* ============================================================
   SUPER ADMIN SUPPORT STATUS
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/superadmin/support/status"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (
    !user ||
    user.role !== "super_admin"
  ) {
    sendError(
      res,
      403,
      "Super Admin access required."
    );

    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(
      res,
      400,
      error.message
    );

    return;
  }

  const ticketId =
    cleanString(
      body.ticketId,
      100
    );

  const status =
    cleanString(
      body.status,
      30
    );

  const allowed =
    [
      "open",
      "answered",
      "closed"
    ];

  if (
    !ticketId ||
    !allowed.includes(status)
  ) {
    sendError(
      res,
      400,
      "Invalid ticket status."
    );

    return;
  }

  db.supportTickets ||= [];

  const ticket =
    db.supportTickets.find(
      item =>
        item.id === ticketId
    );

  if (!ticket) {
    sendError(
      res,
      404,
      "Support ticket not found."
    );

    return;
  }

  ticket.status =
    status;

  ticket.updatedAt =
    new Date().toISOString();

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success: true,
      ticket
    }
  );

  return;
}

/* ============================================================
   RIZORA CREATOR INTELLIGENCE
============================================================ */

function creatorProfileFor(db, userId) {
  db.creatorProfiles ||= {};

  if (!db.creatorProfiles[userId]) {
    db.creatorProfiles[userId] = {
      niche: "",
      platforms: [],
      goals: [],
      bio: "",
      strengths: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  return db.creatorProfiles[userId];
}

function creatorAnalyticsFor(db, userId) {
  db.analytics ||= {};

  if (!db.analytics[userId]) {
    db.analytics[userId] = {
      posts: [],
      scores: [],
      ideasGenerated: 0
    };
  }

  return db.analytics[userId];
}

function analyzeCreatorPost(body = {}) {
  const hook = cleanString(body.hook, 1000);
  const caption = cleanString(body.caption, 3000);
  const hashtags = cleanString(body.hashtags, 1500);
  const topic = cleanString(body.topic, 300);

  let hookScore = 45;
  let captionScore = 45;
  let hashtagScore = 45;
  let clarityScore = 45;
  let engagementScore = 45;

  if (hook.length >= 15 && hook.length <= 90) hookScore += 15;
  if (/[?!]/.test(hook)) hookScore += 8;
  if (/\b(secret|truth|mistake|why|how|before|after|nobody|stop|wait|pov)\b/i.test(hook)) hookScore += 15;
  if (/\b(you|your)\b/i.test(hook)) hookScore += 7;

  if (caption.length >= 30 && caption.length <= 500) captionScore += 20;
  if (caption.includes("\n") || caption.length > 80) captionScore += 10;

  const tagList = hashtags
    .split(/[,\s]+/)
    .map(x => x.trim())
    .filter(Boolean);

  if (tagList.length >= 3 && tagList.length <= 8) hashtagScore += 25;
  if (tagList.length > 10) hashtagScore -= 20;

  const totalText = `${topic} ${hook} ${caption}`.trim();

  if (totalText.length >= 40) clarityScore += 20;
  if (/\b(follow|comment|save|share|tell me|what do you think)\b/i.test(totalText)) {
    engagementScore += 30;
  }

  hookScore = Math.max(0, Math.min(100, hookScore));
  captionScore = Math.max(0, Math.min(100, captionScore));
  hashtagScore = Math.max(0, Math.min(100, hashtagScore));
  clarityScore = Math.max(0, Math.min(100, clarityScore));
  engagementScore = Math.max(0, Math.min(100, engagementScore));

  const score = Math.round(
    hookScore * 0.30 +
    captionScore * 0.20 +
    hashtagScore * 0.15 +
    clarityScore * 0.15 +
    engagementScore * 0.20
  );

  const improvements = [];

  if (hookScore < 70) improvements.push("Make the opening more curiosity-driven.");
  if (captionScore < 70) improvements.push("Give the caption a clearer reason to keep reading.");
  if (hashtagScore < 70) improvements.push("Use a smaller, more focused hashtag mix.");
  if (clarityScore < 70) improvements.push("Make the message easier to understand quickly.");
  if (engagementScore < 70) improvements.push("Add a simple interaction prompt.");

  let rating = "Needs Work";
  if (score >= 90) rating = "Elite";
  else if (score >= 80) rating = "Strong";
  else if (score >= 70) rating = "Promising";
  else if (score >= 60) rating = "Needs polish";

  return {
    score,
    rating,
    componentScores: {
      hook: hookScore,
      caption: captionScore,
      hashtags: hashtagScore,
      clarity: clarityScore,
      engagement: engagementScore
    },
    improvements
  };
}

function generateCreatorIdeas(niche = "content") {
  return [
    `3 things I wish I knew about ${niche}.`,
    `Before vs after: ${niche}.`,
    `A hot take about ${niche}.`,
    `A common misconception about ${niche}.`,
    `Beginner vs expert: ${niche}.`,
    `Behind the scenes of my ${niche} process.`,
    `Answer the most common ${niche} question.`,
    `React to a trending ${niche} topic.`,
    `Tell a short story about ${niche}.`,
    `Things nobody tells you about ${niche}.`
  ];
}

/* ============================================================
   CREATOR PROFILE
============================================================ */

if (
  (method === "GET" || method === "POST") &&
  pathname === "/api/creator/profile"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  if (method === "GET") {
    sendJSON(res, 200, {
      success: true,
      profile: creatorProfileFor(db, user.id)
    });
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  const profile = creatorProfileFor(db, user.id);

  profile.niche = cleanString(body.niche, 120);
  profile.platforms = Array.isArray(body.platforms)
    ? body.platforms.slice(0, 10).map(x => cleanString(x, 30))
    : [];
  profile.goals = Array.isArray(body.goals)
    ? body.goals.slice(0, 10).map(x => cleanString(x, 80))
    : [];
  profile.bio = cleanString(body.bio, 500);
  profile.updatedAt = new Date().toISOString();

  saveDB(db);

  sendJSON(res, 200, {
    success: true,
    profile
  });

  return;
}

/* ============================================================
   CREATOR ANALYTICS
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/creator/analytics"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const analytics = creatorAnalyticsFor(db, user.id);

  const scores = Array.isArray(analytics.scores)
    ? analytics.scores
    : [];

  const averageScore = scores.length
    ? Math.round(
        scores.reduce((a, b) => a + Number(b.score || 0), 0) /
        scores.length
      )
    : 0;

  const bestScore = scores.length
    ? Math.max(...scores.map(x => Number(x.score || 0)))
    : 0;

  sendJSON(res, 200, {
    success: true,
    posts: analytics.posts || [],
    scores,
    ideasGenerated: Number(analytics.ideasGenerated || 0),
    averageScore,
    bestScore,
    totalPosts: analytics.posts?.length || 0
  });

  return;
}

/* ============================================================
   POST ANALYSIS
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/creator/analyze"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  const result = analyzeCreatorPost(body);
  const analytics = creatorAnalyticsFor(db, user.id);

  analytics.scores.push({
    id: uid("score_"),
    score: result.score,
    rating: result.rating,
    createdAt: new Date().toISOString()
  });

  if (analytics.scores.length > 100) {
    analytics.scores = analytics.scores.slice(-100);
  }

  saveDB(db);

  sendJSON(res, 200, {
    success: true,
    ...result
  });

  return;
}

/* ============================================================
   IDEAS
============================================================ */

if (
  method === "POST" &&
  pathname === "/api/creator/ideas"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  const ideas = generateCreatorIdeas(
    cleanString(body.niche, 120) || "content"
  );

  const analytics = creatorAnalyticsFor(db, user.id);

  analytics.ideasGenerated =
    Number(analytics.ideasGenerated || 0) + ideas.length;

  saveDB(db);

  sendJSON(res, 200, {
    success: true,
    ideas
  });

  return;
}

/* ============================================================
   LEADERBOARD
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/leaderboard"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const leaderboard = [...db.users]
    .filter(x => x.status === "active")
    .sort((a, b) =>
      Number(b.points || 0) -
      Number(a.points || 0)
    )
    .slice(0, 50)
    .map((item, index) => ({
      rank: index + 1,
      username: item.username,
      displayName: item.displayName || item.username,
      points: Number(item.points || 0)
    }));

  sendJSON(res, 200, {
    success: true,
    leaderboard
  });

  return;
}

if(await handleRizoraCommunityHQ({db,req,res,readBody,getCurrentUser,isProductOperator,sendError,sendJSON,cleanString,uid,getPublicBaseURL,saveDB,audit,addLedger,activateReferralIfEligible}))return;
/* ============================================================
   COMMUNITY
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/community"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  db.communityPosts ||= [];

  sendJSON(res, 200, {
    success: true,
    posts: db.communityPosts
      .slice()
      .reverse()
      .slice(0, 50)
  });

  return;
}

if (
  method === "POST" &&
  pathname === "/api/community"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  const text = cleanString(body.text, 500);

  if (!text) {
    sendError(res, 400, "Community message required.");
    return;
  }

  db.communityPosts ||= [];

  const post = {
    id: uid("community_"),
    userId: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    text,
    createdAt: new Date().toISOString()
  };

  db.communityPosts.push(post);

  if (db.communityPosts.length > 500) {
    db.communityPosts =
      db.communityPosts.slice(-500);
  }

  saveDB(db);

  sendJSON(res, 201, {
    success: true,
    post
  });

  return;
}

/* ============================================================
   EXPERIMENT LAB
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/experiments"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  db.experiments ||= [];

  sendJSON(res, 200, {
    success: true,
    experiments:
      db.experiments
        .filter(x => x.userId === user.id)
        .reverse()
        .slice(0, 50)
  });

  return;
}

if (
  method === "POST" &&
  pathname === "/api/experiments"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  const experiment = {
    id: uid("experiment_"),
    userId: user.id,
    name: cleanString(body.name, 120) || "New experiment",
    hookA: cleanString(body.hookA, 500),
    hookB: cleanString(body.hookB, 500),
    notes: cleanString(body.notes, 1000),
    createdAt: new Date().toISOString()
  };

  db.experiments ||= [];
  db.experiments.push(experiment);

  saveDB(db);

  sendJSON(res, 201, {
    success: true,
    experiment
  });

  return;
}

/* ============================================================
   HISTORY
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/history"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  const ledger =
    (db.pointsLedger || [])
      .filter(x => x.userId === user.id)
      .slice()
      .reverse()
      .slice(0, 100);

  const scores =
    (creatorAnalyticsFor(db, user.id).scores || [])
      .slice()
      .reverse()
      .slice(0, 50)
      .map(x => ({
        type: "content_score",
        amount: x.score,
        details: {
          rating: x.rating
        },
        createdAt: x.createdAt
      }));

  sendJSON(res, 200, {
    success: true,
    history: [
      ...ledger.map(x => ({
        type: x.type,
        amount: x.amount,
        details: x.details || {},
        createdAt: x.createdAt
      })),
      ...scores
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime()
    )
  });

  return;
}

/* ============================================================
   SETTINGS
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/settings"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  db.userSettings ||= {};

  sendJSON(res, 200, {
    success: true,
    settings:
      db.userSettings[user.id] || {
        notifications: true,
        compactMode: false
      }
  });

  return;
}

if (
  method === "POST" &&
  pathname === "/api/settings"
) {
  const user = getCurrentUser(db, req);

  if (!user) {
    sendError(res, 401, "Authentication required.");
    return;
  }

  let body = {};

  try {
    body = await readBody(req);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }

  db.userSettings ||= {};

  db.userSettings[user.id] = {
    notifications: Boolean(body.notifications),
    compactMode: Boolean(body.compactMode)
  };

  saveDB(db);

  sendJSON(res, 200, {
    success: true,
    settings:
      db.userSettings[user.id]
  });

  return;
}

  // ----------------------------------------------------------
  /* ============================================================
   RIZORA VERIFICATION ROUTES
   Inserted immediately before STATIC FRONTEND
============================================================ */


/* ------------------------------------------------------------
   VERIFICATION — MY STATUS
------------------------------------------------------------ */

if (
  method === "GET" &&
  pathname === "/api/verification/me"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );
    return;
  }

  db.verificationRequests ||= [];

  const username =
    normalizeUsername(
      user.username
    );

  const isSuperAdmin =
    user.role === "super_admin" &&
    isConfiguredSuperAdminUsername(username);

  if (isSuperAdmin) {

    user.verified = true;

    user.verificationStatus =
      "verified";

    user.verifiedAt =
      user.verifiedAt ||
      new Date().toISOString();

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        status: "verified",
        verified: true,
        request: null
      }
    );

    return;
  }

  const request =
    db.verificationRequests
      .slice()
      .reverse()
      .find(
        item =>
          item.userId ===
          user.id
      ) || null;

  let status =
    request?.status ||
    user.verificationStatus ||
    "not_submitted";

  if (
    user.verified === true
  ) {
    status = "verified";
  }

  sendJSON(
    res,
    200,
    {
      success: true,
      status,
      verified:
        status === "verified",
      request
    }
  );

  return;
}


/* ------------------------------------------------------------
   VERIFICATION — APPLY
------------------------------------------------------------ */

if (
  method === "POST" &&
  pathname === "/api/verification/apply"
) {

  const user =
    getCurrentUser(
      db,
      req
    );

  if (!user) {
    sendError(
      res,
      401,
      "Authentication required."
    );
    return;
  }

  db.verificationRequests ||= [];

  const username =
    normalizeUsername(
      user.username
    );

  if (
    user.role === "super_admin" &&
    isConfiguredSuperAdminUsername(username)
  ) {

    user.verified = true;

    user.verificationStatus =
      "verified";

    user.verifiedAt =
      user.verifiedAt ||
      new Date().toISOString();

    saveDB(db);

    sendJSON(
      res,
      200,
      {
        success: true,
        status: "verified",
        message:
          "Super Admin verification is already active."
      }
    );

    return;
  }

  let body;

  try {

    body =
      await readBody(req);

  } catch (error) {

    sendError(
      res,
      400,
      error.message ||
      "Invalid request body."
    );

    return;
  }

  const reason =
    cleanString(
      body.reason || "",
      1500
    ).trim();

  const proofUrl =
    cleanString(
      body.proofUrl ||
      body.proof ||
      body.url ||
      "",
      500
    ).trim();

  if (
    reason.length < 10
  ) {

    sendError(
      res,
      400,
      "Please provide more information about your creator identity."
    );

    return;
  }

  if (!proofUrl) {

    sendError(
      res,
      400,
      "A public proof URL is required."
    );

    return;
  }

  try {

    const parsed =
      new URL(
        proofUrl
      );

    if (
      ![
        "http:",
        "https:"
      ].includes(
        parsed.protocol
      )
    ) {
      throw new Error();
    }

  } catch {

    sendError(
      res,
      400,
      "Proof URL must be a valid http or https URL."
    );

    return;
  }

  const pending =
    db.verificationRequests.find(
      item =>
        item.userId ===
        user.id &&
        item.status ===
        "pending"
    );

  if (pending) {

    sendJSON(
      res,
      409,
      {
        success: false,
        status: "pending",
        message:
          "Your verification request is already under review.",
        request: pending
      }
    );

    return;
  }

  if (
    user.verified === true ||
    user.verificationStatus ===
      "verified"
  ) {

    sendJSON(
      res,
      200,
      {
        success: true,
        status: "verified",
        message:
          "Your account is already verified."
      }
    );

    return;
  }

  const now =
    new Date().toISOString();

  const request = {
    id:
      "verification_" +
      Date.now().toString(36) +
      "_" +
      Math.random()
        .toString(36)
        .slice(2, 9),

    userId:
      user.id,

    username:
      user.username,

    displayName:
      user.displayName ||
      user.username,

    reason,

    proofUrl,

    status:
      "pending",

    createdAt:
      now,

    updatedAt:
      now,

    reviewedAt:
      null,

    reviewedBy:
      null
  };

  db.verificationRequests.push(
    request
  );

  user.verificationStatus =
    "pending";

  user.verified =
    false;

  user.updatedAt =
    now;

  saveDB(db);

  sendJSON(
    res,
    201,
    {
      success: true,
      status: "pending",
      message:
        "Verification request submitted successfully.",
      request
    }
  );

  return;
}


/* ------------------------------------------------------------
   VERIFICATION — PUBLIC USER STATUS
------------------------------------------------------------ */

if (
  method === "GET" &&
  pathname.startsWith(
    "/api/verification/user/"
  )
) {

  const username =
    decodeURIComponent(
      pathname.slice(
        "/api/verification/user/".length
      )
    ).trim();

  const target =
    db.users.find(
      item =>
        normalizeUsername(
          item.username
        ) ===
        normalizeUsername(
          username
        )
    );

  if (!target) {

    sendError(
      res,
      404,
      "User not found."
    );

    return;
  }

  const verified =
    target.verified === true ||
    target.verificationStatus ===
      "verified";

  sendJSON(
    res,
    200,
    {
      success: true,
      username:
        target.username,

      displayName:
        target.displayName ||
        target.username,

      verified,

      status:
        verified
          ? "verified"
          : "not_verified"
    }
  );

  return;
}


/* ------------------------------------------------------------
   SUPER ADMIN — VERIFICATION QUEUE
------------------------------------------------------------ */

if (
  method === "GET" &&
  pathname ===
    "/api/superadmin/verification/requests"
) {

  const admin =
    getCurrentUser(
      db,
      req
    );

  if (!admin) {

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;
  }

  const allowed =
    admin.role ===
      "super_admin" &&
    isConfiguredSuperAdminUsername(admin.username);

  if (!allowed) {

    sendError(
      res,
      403,
      "Super Admin access required."
    );

    return;
  }

  db.verificationRequests ||= [];

  const requests =
    db.verificationRequests
      .slice()
      .reverse()
      .map(
        item => {

          const target =
            db.users.find(
              user =>
                user.id ===
                item.userId
            );

          return {
            id:
              item.id,

            userId:
              item.userId,

            username:
              target?.username ||
              item.username,

            displayName:
              target?.displayName ||
              item.displayName,

            reason:
              item.reason,

            proofUrl:
              item.proofUrl,

            status:
              item.status,

            createdAt:
              item.createdAt,

            updatedAt:
              item.updatedAt,

            reviewedAt:
              item.reviewedAt,

            reviewedBy:
              item.reviewedBy
          };

        }
      );

  sendJSON(
    res,
    200,
    {
      success: true,
      requests
    }
  );

  return;
}


/* ------------------------------------------------------------
   SUPER ADMIN — VERIFICATION ACTION
------------------------------------------------------------ */

if (
  method === "POST" &&
  pathname ===
    "/api/superadmin/verification/action"
) {

  const admin =
    getCurrentUser(
      db,
      req
    );

  if (!admin) {

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;
  }

  const allowed =
    admin.role ===
      "super_admin" &&
    isConfiguredSuperAdminUsername(admin.username);

  if (!allowed) {

    sendError(
      res,
      403,
      "Super Admin access required."
    );

    return;
  }

  let body;

  try {

    body =
      await readBody(req);

  } catch (error) {

    sendError(
      res,
      400,
      error.message ||
      "Invalid request body."
    );

    return;
  }

  const requestId =
    cleanString(
      body.requestId || "",
      200
    ).trim();

  const action =
    cleanString(
      body.action || "",
      40
    ).toLowerCase()
     .trim();

  if (!requestId) {

    sendError(
      res,
      400,
      "Verification request ID is required."
    );

    return;
  }

  if (
    ![
      "approve",
      "verify",
      "reject",
      "revoke"
    ].includes(action)
  ) {

    sendError(
      res,
      400,
      "Invalid verification action."
    );

    return;
  }

  db.verificationRequests ||= [];

  const request =
    db.verificationRequests.find(
      item =>
        item.id ===
        requestId
    );

  if (!request) {

    sendError(
      res,
      404,
      "Verification request not found."
    );

    return;
  }

  const target =
    db.users.find(
      user =>
        user.id ===
        request.userId
    );

  if (!target) {

    sendError(
      res,
      404,
      "Verification user not found."
    );

    return;
  }

  const now =
    new Date().toISOString();

  if (
    action === "approve" ||
    action === "verify"
  ) {

    request.status =
      "verified";

    target.verified =
      true;

    target.verificationStatus =
      "verified";

    target.verifiedAt =
      now;

  } else if (
    action === "reject"
  ) {

    request.status =
      "rejected";

    target.verified =
      false;

    target.verificationStatus =
      "rejected";

  } else {

    request.status =
      "revoked";

    target.verified =
      false;

    target.verificationStatus =
      "revoked";

  }

  request.updatedAt =
    now;

  request.reviewedAt =
    now;

  request.reviewedBy =
    admin.username;

  target.updatedAt =
    now;

  db.notifications ||= [];
  db.notifications.unshift({
    id:uid("notif_"),
    userId:target.id,
    title:(action === "approve" || action === "verify") ? "RIZORA verification approved" : "RIZORA verification update",
    message:(action === "approve" || action === "verify") ? "Your creator account is now RIZORA Verified." : "Your verification request is now "+String(action||"updated")+".",
    type:"verification",
    read:false,
    createdAt:now
  });

  const verificationEmailDelivery =
    queueRizoraVerificationEmail(db,target,action,request.reviewNote || request.reason || "",req);

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success: true,

      action,

      message:
        action === "approve" ||
        action === "verify"
          ? "Account verified successfully."
          : action === "reject"
            ? "Verification request rejected."
            : "Verification revoked.",
      emailDelivery: {
        status: verificationEmailDelivery.status,
        queued: verificationEmailDelivery.queued,
        configured: verificationEmailDelivery.configured
      }
    }
  );

  return;
}

/* ============================================================
   RIZORA SOCIAL ROUTES V2
   ============================================================ */

if(method === "GET" && pathname === "/api/social/tasks/review-queue"){
  const admin = getCurrentUser(db, req);
  if(!isProductOperator(admin)){
    sendError(res, 403, "Product operations access required.");
    return;
  }
  ensureRizoraSocialDB(db);
  const reviews = db.socialCompletions
    .filter(item => item.status === "pending")
    .sort((a,b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .slice(0,100)
    .map(item => {
      const task = db.socialTasks.find(row => row.id === item.taskId) || null;
      const creator = db.users.find(row => row.id === item.userId) || null;
      const media = (db.rzV2 && db.rzV2.media || []).find(row => row.id === item.proofMediaId && row.ownerId === item.userId) || null;
      const reviewerVisibleCreator = creator ? safeUser(creator) : null;
      if (isRestrictedAdmin(admin) && reviewerVisibleCreator) {
        delete reviewerVisibleCreator.email;
        delete reviewerVisibleCreator.emailAddress;
        delete reviewerVisibleCreator.phone;
        delete reviewerVisibleCreator.phoneNumber;
      }
      return {
        id:item.id,
        taskId:item.taskId,
        taskTitle:task && task.title || "Social mission",
        reward:Number(item.reward || 0),
        createdAt:item.createdAt,
        user:reviewerVisibleCreator,
        proofMedia:media ? {id:media.id,url:media.url,mimeType:media.mimeType} : null
      };
    });
  sendJSON(res,200,{success:true,reviews});
  return;
}

if(method === "POST" && pathname === "/api/social/tasks/review"){
  const admin = getCurrentUser(db, req);
  if(!isProductOperator(admin)){
    sendError(res, 403, "Product operations access required.");
    return;
  }
  let body;
  try{body=await readBody(req);}catch(error){sendError(res,400,error.message);return;}
  ensureRizoraSocialDB(db);
  const completion = db.socialCompletions.find(item => item.id === cleanString(body.completionId,120) && item.status === "pending");
  if(!completion){sendError(res,404,"Pending mission review not found.");return;}
  const decision = cleanString(body.decision,20).toLowerCase();
  if(decision !== "approve" && decision !== "reject"){
    sendError(res,400,"Choose approve or reject.");
    return;
  }
  const task = db.socialTasks.find(item => item.id === completion.taskId);
  const creator = db.users.find(item => item.id === completion.userId);
  if(decision === "approve"){
    if(!task || task.status !== "active" || !creator || creator.status === "blocked"){
      sendError(res,409,"The campaign or creator is no longer eligible for a reward.");
      return;
    }
    const reward = Math.max(5,Math.floor(rzSocialNumber(completion.reward,0)));
    if(!task.sponsored && rzSocialNumber(task.fundedRemaining,0) < reward){
      sendError(res,409,"The campaign no longer has enough funded rewards.");
      return;
    }
    completion.status="approved";
    completion.reviewedAt=new Date().toISOString();
    completion.reviewedBy=admin.id;
    creator.points=rzSocialNumber(creator.points,0)+reward;
    task.completedCount=rzSocialNumber(task.completedCount,0)+1;
    if(!task.sponsored){
      task.fundedRemaining=Math.max(0,rzSocialNumber(task.fundedRemaining,0)-reward);
      if(task.fundedRemaining<=0)task.status="completed";
    }
    if(typeof pushPointsLedger === "function"){
      try{pushPointsLedger(db,creator.id,"credit",reward,"social_task",{taskId:task.id,completionId:completion.id});}catch(_){}
    }
    activateReferralIfEligible(db,creator,"approved_social_task");
    rzSocialNotify(db,creator.id,"Mission approved","Your proof for \""+(task.title||"social mission")+"\" was approved. "+reward+" points have been added.");
  }else{
    completion.status="rejected";
    completion.reviewedAt=new Date().toISOString();
    completion.reviewedBy=admin.id;
    completion.reviewNote=cleanString(body.note,300);
    if(creator)rzSocialNotify(db,creator.id,"Mission needs new proof",completion.reviewNote||"Your screenshot did not show enough evidence. You can submit a new screenshot and try again.");
  }
  saveDB(db);
  sendJSON(res,200,{success:true,completion:{id:completion.id,status:completion.status,reward:decision === "approve" ? completion.reward : 0}});
  return;
}

if(
  method === "GET" &&
  pathname === "/api/social/tasks"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const tasks =
    db.socialTasks
      .filter(
        task =>
          task.status === "active" &&
          (
            task.creatorId !== user.id ||
            task.sponsored
          )
      )
      .map(
        task => {

          const latestCompletion =
            db.socialCompletions
              .filter(item => item.userId === user.id && item.taskId === task.id)
              .sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] || null;

          const cooldown =
            task.sponsored
              ? rzSocialCooldown(
                  db,
                  user.id,
                  task.id
                )
              : 0;

          return {

            ...task,

            completed:
              task.sponsored
                ? cooldown > 0 || Boolean(latestCompletion && latestCompletion.status === "pending")
                : Boolean(latestCompletion && (!latestCompletion.status || latestCompletion.status === "approved" || latestCompletion.status === "pending")),

            completionStatus:
              latestCompletion && latestCompletion.status || "",

            cooldownMs:
              cooldown

          };

        }
      );

  sendJSON(
    res,
    200,
    {
      success:true,
      tasks
    }
  );

  return;

}

if(
  method === "GET" &&
  pathname === "/api/social/overview"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const completed =
    db.socialCompletions.filter(
      item =>
        item.userId === user.id &&
        item.status !== "pending" &&
        item.status !== "rejected"
    );

  const pendingReviews = db.socialCompletions.filter(
    item => item.userId === user.id && item.status === "pending"
  ).length;

  const campaigns =
    db.socialTasks.filter(
      task =>
        task.creatorId === user.id
    );

  const earned =
    completed.reduce(
      (
        total,
        item
      ) =>
        total +
        rzSocialNumber(
          item.reward,
          0
        ),
      0
    );

  sendJSON(
    res,
    200,
    {
      success:true,

      points:
        rzSocialNumber(
          user.points,
          0
        ),

      completed:
        completed.length,

      pendingReviews,

      earned,

      campaigns:
        campaigns.length
    }
  );

  return;

}

if(
  method === "GET" &&
  pathname === "/api/social/mine"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const campaigns =
    db.socialTasks
      .filter(
        task =>
          task.creatorId === user.id
      )
      .sort(
        (a,b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      );

  sendJSON(
    res,
    200,
    {
      success:true,
      campaigns
    }
  );

  return;

}

if(
  method === "POST" &&
  pathname === "/api/social/tasks/create"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  let body;

  try{

    body =
      await readBody(req);

  }catch(error){

    sendError(
      res,
      400,
      error.message
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const platform =
    cleanString(
      body.platform,
      30
    ).toLowerCase();

  const action =
    cleanString(
      body.action,
      30
    ).toLowerCase();

  const url =
    cleanString(
      body.url,
      1000
    );

  const title =
    cleanString(
      body.title,
      160
    ) ||
    "Creator growth campaign";

  const description =
    cleanString(
      body.description,
      1000
    );

  const reward =
    Math.floor(
      rzSocialNumber(
        body.reward,
        0
      )
    );

  const quantity =
    Math.floor(
      rzSocialNumber(
        body.quantity,
        0
      )
    );

  if(
    !RIZORA_SOCIAL_PLATFORMS.has(
      platform
    )
  ){

    sendError(
      res,
      400,
      "Unsupported social platform."
    );

    return;

  }

  if(
    !RIZORA_SOCIAL_ACTIONS.has(
      action
    )
  ){

    sendError(
      res,
      400,
      "Unsupported social action."
    );

    return;

  }

  if(
    !rzSocialValidURL(url)
  ){

    sendError(
      res,
      400,
      "Enter a valid social URL."
    );

    return;

  }

  if(
    reward <
      RIZORA_SOCIAL_MIN_REWARD ||
    reward >
      RIZORA_SOCIAL_MAX_REWARD
  ){

    sendError(
      res,
      400,
      "Reward must be between 5 and 100 points."
    );

    return;

  }

  if(
    quantity < 1 ||
    quantity >
      RIZORA_SOCIAL_MAX_QUANTITY
  ){

    sendError(
      res,
      400,
      "Quantity must be between 1 and 500."
    );

    return;

  }

  const budget =
    reward * quantity;

  const points =
    rzSocialNumber(
      user.points,
      0
    );

  if(points < budget){

    sendError(
      res,
      400,
      `You need ${budget} points to fund this campaign.`
    );

    return;

  }

  user.points =
    points -
    budget;

  const task = {

    id:
      uid("social_"),

    title,

    description,

    platform,

    action,

    url,

    reward,

    quantity,

    completedCount:0,

    fundedRemaining:
      budget,

    creatorId:
      user.id,

    sponsored:false,

    status:
      "active",

    createdAt:
      new Date().toISOString()

  };

  db.socialTasks.push(
    task
  );

  saveDB(db);

  sendJSON(
    res,
    201,
    {
      success:true,
      task,
      points:
        rzSocialNumber(
          user.points,
          0
        )
    }
  );

  return;

}

if(
  method === "POST" &&
  pathname === "/api/social/tasks/complete"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  let body;

  try{

    body =
      await readBody(req);

  }catch(error){

    sendError(
      res,
      400,
      error.message
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const proofMediaId = cleanString(body.proofMediaId, 120);
  const proofMedia = (db.rzV2 && db.rzV2.media || []).find(
    item => item.id === proofMediaId && item.ownerId === user.id && String(item.mimeType || "").toLowerCase().startsWith("image/")
  );

  if (!proofMedia) {
    sendError(res, 400, "Upload a screenshot as proof before submitting this mission.");
    return;
  }

  const taskId =
    cleanString(
      body.taskId ||
      body.id,
      120
    );

  const task =
    db.socialTasks.find(
      item =>
        item.id === taskId &&
        item.status === "active"
    );

  if(!task){

    sendError(
      res,
      404,
      "Social task not found."
    );

    return;

  }

  if(
    task.creatorId === user.id &&
    !task.sponsored
  ){

    sendError(
      res,
      400,
      "You cannot complete your own campaign."
    );

    return;

  }

  const previous =
    db.socialCompletions
      .filter(item => item.userId === user.id && item.taskId === task.id)
      .sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] || null;

  if (previous && previous.status === "pending") {
    sendError(res, 409, "This mission is already waiting for review.");
    return;
  }

  if(
    task.sponsored
  ){

    const cooldown =
      rzSocialCooldown(
        db,
        user.id,
        task.id
      );

    if(cooldown > 0){

      sendError(
        res,
        429,
        "This mission is on cooldown. Come back later."
      );

      return;

    }

  }else{

    if(previous && (!previous.status || previous.status === "approved")){

      sendError(
        res,
        409,
        "You already completed this campaign."
      );

      return;

    }

  }

  const reward =
    Math.max(
      5,
      Math.floor(
        rzSocialNumber(
          task.reward,
          0
        )
      )
    );

  if(
    !task.sponsored &&
    rzSocialNumber(
      task.fundedRemaining,
      0
    ) < reward
  ){

    sendError(
      res,
      409,
      "This campaign has no funded rewards remaining."
    );

    return;

  }

  const completion = {

    id:
      uid("social_completion_"),

    taskId:
      task.id,

    userId:
      user.id,

    creatorId:
      task.creatorId || null,

    reward,

    proofMediaId,

    status: "pending",

    createdAt:
      new Date().toISOString()

  };

  db.socialCompletions.push(
    completion
  );

  saveDB(db);

  sendJSON(
    res,
    202,
    {
      success:true,

      pendingReview: true,

      reward: 0,

      points:
        rzSocialNumber(
          user.points,
          0
        ),

      user: safeUser(user),

      completion
    }
  );

  return;

}

if(
  method === "POST" &&
  pathname === "/api/social/tasks/cancel"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  let body;

  try{

    body =
      await readBody(req);

  }catch(error){

    sendError(
      res,
      400,
      error.message
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const task =
    db.socialTasks.find(
      item =>
        item.id ===
        cleanString(
          body.taskId ||
          body.id,
          120
        )
    );

  if(!task){

    sendError(
      res,
      404,
      "Campaign not found."
    );

    return;

  }

  if(
    task.creatorId !==
    user.id
  ){

    sendError(
      res,
      403,
      "You cannot cancel this campaign."
    );

    return;

  }

  if(
    task.status !==
    "active"
  ){

    sendError(
      res,
      400,
      "This campaign is already closed."
    );

    return;

  }

  const refund =
    Math.max(
      0,
      rzSocialNumber(
        task.fundedRemaining,
        0
      )
    );

  user.points =
    rzSocialNumber(
      user.points,
      0
    ) +
    refund;

  task.status =
    "cancelled";

  task.fundedRemaining =
    0;

  if(
    typeof pushPointsLedger ===
    "function"
  ){

    try{

      pushPointsLedger(
        db,
        user.id,
        "credit",
        refund,
        "social_campaign_refund",
        {
          taskId:
            task.id
        }
      );

    }catch(_){}

  }

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success:true,
      refund,

      points:
        rzSocialNumber(
          user.points,
          0
        ),

      user
    }
  );

  return;

}

if(
  method === "GET" &&
  pathname === "/api/notifications"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  ensureRizoraSocialDB(db);

  const notifications =
    db.notifications
      .filter(
        item =>
          item.userId === user.id
      )
      .sort(
        (a,b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      )
      .slice(0,100);

  sendJSON(
    res,
    200,
    {
      success:true,
      notifications
    }
  );

  return;

}

if(
  method === "POST" &&
  pathname === "/api/notifications/read"
){

  const user =
    getCurrentUser(
      db,
      req
    );

  if(!user){

    sendError(
      res,
      401,
      "Authentication required."
    );

    return;

  }

  ensureRizoraSocialDB(db);

  for(
    const notification
    of db.notifications
  ){

    if(
      notification.userId ===
      user.id
    ){

      notification.read =
        true;

    }

  }

  saveDB(db);

  sendJSON(
    res,
    200,
    {
      success:true
    }
  );

  return;

}

/* ============================================================
   OFFICIAL VERIFIED PROFILES
============================================================ */

if (
  method === "GET" &&
  pathname === "/api/official/profiles"
) {

  const officialDb =
    loadDB();

  officialDb.officialProfiles ||=
    [];

  sendJSON(
    res,
    200,
    {
      success: true,
      profiles:
        officialDb
          .officialProfiles
          .filter(
            profile =>
              profile &&
              profile.verified === true
          )
          .map(profile => ({
            ...profile
          }))
    }
  );

  return;
}


/* ============================================================
   PUBLIC CREATOR PROFILE
============================================================ */

if (
  method === "GET" &&
  pathname.startsWith("/api/public/creator/")
) {

  const username =
    decodeURIComponent(
      pathname.slice(
        "/api/public/creator/".length
      )
    ).replace(/^@/, "").trim();

  const creator =
    db.users.find(
      user =>
        normalizeUsername(user.username) === normalizeUsername(username) ||
        normalizeUsername(user.publicUsername) === normalizeUsername(username)
    );

  if (!creator) {
    sendError(res, 404, "Creator not found.");
    return;
  }

  const profile =
    creatorProfileFor(
      db,
      creator.id
    );
  const socialStats = calculateCreatorSocialStats(db, creator.id);

  sendJSON(
    res,
    200,
    {
      success:true,
      creator:{
        id:creator.id,
        username:creator.username,
        publicUsername:creator.publicUsername,
        displayName:creator.displayName,
        avatarUrl:creator.avatarUrl||profile.avatarUrl||"",
        posts:socialStats.posts,
        followers:socialStats.followers,
        following:socialStats.following,
        likes:socialStats.likes,
        verified:
          creator.verified === true ||
          creator.verificationStatus === "verified",
        points:Number(creator.points || 0),
        profile
      }
    }
  );

  return;
}


// Resolve all valid creator profile URLs from the current account and social records.
// This prevents a stale static snapshot from hiding newly-created accounts or counts.
if (method === "GET") {
  const profilePath = pathname.match(/^\/creator\/([^/]+)\/?$/);
  if (profilePath) {
    let requestedHandle = "";
    try {
      requestedHandle = decodeURIComponent(profilePath[1]).replace(/^@/, "").trim();
    } catch (_) {
      sendError(res, 400, "Invalid creator handle.");
      return;
    }

    if (creatorPublicSlug({ publicUsername: requestedHandle })) {
      const existingStaticProfile = path.resolve(ROOT, "creator", requestedHandle, "index.html");
      const creator = db.users.find(user =>
        (!user.status || String(user.status).toLowerCase() === "active") &&
        (normalizeUsername(user.publicUsername) === normalizeUsername(requestedHandle) ||
         normalizeUsername(user.username) === normalizeUsername(requestedHandle))
      );

      if (!creator) {
        if (fs.existsSync(existingStaticProfile)) {
          serveStatic(req, res, pathname);
          return;
        }
        sendError(res, 404, "Creator not found.");
        return;
      }

      const profile = (db.creatorProfiles && db.creatorProfiles[creator.id]) || {};
      const rz = db.rzV2 || {};
      const socialStats = calculateCreatorSocialStats(db, creator.id);
      const publicPosts = (Array.isArray(rz.posts) ? rz.posts : []).filter(post =>
        post && post.userId === creator.id && post.visibility !== "private" && post.deleted !== true
      );
      const creatorWithStats = Object.assign({}, creator, socialStats);
      const pagePosts = publicPosts.slice().sort((left, right) =>
        Date.parse(right.createdAt || "") - Date.parse(left.createdAt || "")
      ).slice(0, 24).map(post => {
        const media = post.mediaId && (Array.isArray(rz.media) ? rz.media : []).find(item => item.id === post.mediaId);
        return {
          id: post.id,
          text: post.text || "",
          mediaUrl: post.mediaUrl || media && media.url || "",
          mimeType: post.mimeType || media && media.mimeType || "",
          createdAt: post.createdAt || ""
        };
      });
      const html = renderCreatorProfilePage({
        baseUrl: getPublicBaseURL(req),
        creator: creatorWithStats,
        profile,
        stats: socialStats,
        posts: pagePosts
      });
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate"
      });
      res.end(html);
      return;
    }
  }
}


// STATIC FRONTEND
  // ----------------------------------------------------------

  serveStatic(
    req,
    res,
    pathname
  );
}


// ============================================================
// GLOBAL ERROR HANDLING
// ============================================================

async function requestHandler(
  req,
  res
) {

  // ============================================================
  // RIZORA CORS COMPATIBILITY
  // ============================================================

  setRizoraCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (!res.headersSent) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "geolocation=(), camera=(self), microphone=(self)");
  }
  try {

    await handleRequest(
      req,
      res
    );

  } catch (error) {

    console.error(
      "Request error:",
      error
    );

    if (!res.headersSent) {

      sendError(
        res,
        500,
        "Internal server error."
      );

    } else {

      res.end();

    }
  }
}


// ============================================================
// INITIAL SEEDING
// ============================================================

/* ============================================================
   RIZORA OFFICIAL VERIFIED IDENTITIES V1
============================================================ */

function seedRizoraOfficialIdentities(db) {

  db.officialProfiles ||= [];
  const legacyRizoraLogo = "/rizora-" + "cover.png";
  (db.users || []).forEach(function(account){if(account && account.avatarUrl === legacyRizoraLogo) account.avatarUrl = "/rizora-mark.webp";});

  let romiUser =
    db.users.find(
      user =>
        normalizeUsername(user.username) === "romi" ||
        normalizeUsername(user.publicUsername) === "romi.noir"
    );

  if (!romiUser) {
    romiUser = {
      id: uid("usr_"),
      username: "romi",
      publicUsername: "romi.noir",
      displayName: "RoMi",
      email: normalizeEmail(process.env.RIZORA_SUPER_ADMIN_EMAIL || "romi@rizora.com.ng"),
      socialHandle: "romi.noir",
      passwordHash: "",
      passwordSetupRequired: true,
      role: "super_admin",
      status: "active",
      points: 0,
      referralCode: randomReferralCode("romi"),
      referredBy: null,
      referralCount: 0,
      verified: true,
      verificationStatus: "verified",
      verificationType: "official_creator",
      official: true,
      accountType: "creator",
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      avatarUrl: "/rizora-mark.webp"
    };
    db.users.push(romiUser);
  }

  if (romiUser) {

    romiUser.displayName =
      romiUser.displayName ||
      "RoMi";

    romiUser.publicUsername =
      "romi.noir";

    romiUser.socialHandle =
      "romi.noir";

    romiUser.verified = true;

    romiUser.verificationStatus =
      "verified";

    romiUser.verificationType =
      "official_creator";

    romiUser.official = true;

    romiUser.accountType =
      "creator";

    romiUser.avatarUrl =
      romiUser.avatarUrl ||
      "/rizora-mark.webp";
  }

  const profiles = [
    {
      id: "official_rizora",
      username: "rizora",
      displayName: "RIZORA",
      publicUsername: "rizora",
      bio:
        "Creator growth. Content. Community. AI. Built for creators.",
      avatarUrl: "/rizora-mark.webp",
      verified: true,
      verificationStatus: "verified",
      verificationType: "official_platform",
      official: true,
      accountType: "platform",
      verifiedBadgeUrl: "/assets/rizora_verified_badge.svg",
      links: {
        website: "https://rizora.com.ng/",
        tiktok:
          "https://www.tiktok.com/@official_rizora.hq",
        instagram:
          "https://www.instagram.com/rizora.hq",
        x:
          "https://x.com/Rizora_hq"
      }
    },
    {
      id: "official_romi",
      username: "romi.noir",
      displayName: "RoMi",
      publicUsername: "romi.noir",
      bio:
        "Artist. Digital Creator. Creator of RIZORA.",
      avatarUrl: "/rizora-mark.webp",
      verified: true,
      verificationStatus: "verified",
      verificationType: "official_creator",
      official: true,
      accountType: "creator",
      verifiedBadgeUrl: "/assets/rizora_verified_badge.svg",
      links: {
        tiktok:
          "https://www.tiktok.com/@romi.noir",
        website:
          "https://rizora.com.ng/"
      },
      userId:
        romiUser
          ? romiUser.id
          : null
    }
  ];

  for (const profile of profiles) {

    const existing =
      db.officialProfiles.find(
        item =>
          item.id === profile.id
      );

    if (existing) {
      Object.assign(
        existing,
        profile
      );
    } else {
      db.officialProfiles.push({
        ...profile,
        createdAt:
          new Date().toISOString(),
        updatedAt:
          new Date().toISOString()
      });
    }
  }

  return db;
}

/* ============================================================
   RIZORA GROQ RESILIENT COMPLETION V1
============================================================ */

async function rizoraGroqCompletion(options) {
  const apiKey = String(options.apiKey || "").trim();
  const primaryModel = String(options.model || "openai/gpt-oss-120b").trim();
  const messages = Array.isArray(options.messages) ? options.messages : [];

  async function request(modelName) {
    return fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: modelName,
        messages,
        temperature: 0.7,
        reasoning_effort: "low",
        include_reasoning: false,
        max_completion_tokens: 1200
      })
    });
  }

  async function geminiFallback() {
    const geminiKey = String(process.env.GEMINI_API_KEY || "").trim();
    if (!geminiKey) return null;
    const systemText = messages.filter(item => item && item.role === "system").map(item => String(item.content || "")).join("\n");
    const contents = messages.filter(item => item && item.role !== "system").map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: String(item.content || "").slice(0, 12000) }]
    })).filter(item => item.parts[0].text);
    if (!contents.length) return null;
    const audio = options.audio && typeof options.audio.data === "string" ? options.audio : null;
    if (audio && audio.data) {
      contents[contents.length - 1].parts.push({
        text: "Listen to the attached voice note itself. Answer the spoken request in the speaker’s language and context. Do not return only a transcript unless the creator explicitly asks for transcription."
      });
      contents[contents.length - 1].parts.push({
        inlineData: {
          mimeType: String(audio.mimeType || "audio/webm"),
          data: audio.data
        }
      });
    }
    const model = String(process.env.GEMINI_AUDIO_MODEL || process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash").trim();
    const result = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        systemInstruction: systemText ? { parts: [{ text: systemText }] } : undefined,
        contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
      }),
      signal: AbortSignal.timeout(24000)
    });
    if (!result.ok) {
      console.warn("NOIR Gemini fallback unavailable", { status: result.status, model });
      return null;
    }
    const payload = await result.json().catch(() => ({}));
    const reply = Array.isArray(payload.candidates?.[0]?.content?.parts)
      ? payload.candidates[0].content.parts.map(part => String(part.text || "")).join("\n").trim()
      : "";
    if (!reply) return null;
    return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-RIZORA-AI-Provider": "gemini" }
    });
  }

  async function groqTranscriptionFallback() {
    if (!apiKey || !options.audio || typeof options.audio.data !== "string") return "";
    const mimeType = String(options.audio.mimeType || "audio/webm").toLowerCase();
    const supported = new Set(["audio/webm","audio/ogg","audio/wav","audio/mp4","audio/mpeg"]);
    if (!supported.has(mimeType)) return "";
    const bytes = Buffer.from(options.audio.data, "base64");
    if (!bytes.length || bytes.length > 6 * 1024 * 1024) return "";
    const extension = mimeType === "audio/webm" ? "webm" : mimeType === "audio/ogg" ? "ogg" :
      mimeType === "audio/mp4" ? "m4a" : mimeType === "audio/mpeg" ? "mp3" : "wav";
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mimeType }), "rizora-voice." + extension);
    form.append("model", String(process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo").trim());
    form.append("response_format", "json");
    form.append("temperature", "0");
    form.append("prompt", "RIZORA creator platform, music studio, NOIR, creator tools, social growth and branding.");
    const result = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey },
      body: form,
      signal: AbortSignal.timeout(18000)
    });
    if (!result.ok) {
      console.warn("NOIR voice-note understanding fallback unavailable", { status: result.status });
      return "";
    }
    const payload = await result.json().catch(() => ({}));
    return String(payload.text || "").trim().slice(0, 6000);
  }

  let audioFallbackAttempted = false;
  if (options.audio && options.audio.data) {
    audioFallbackAttempted = true;
    try {
      const audioResponse = await geminiFallback();
      if (audioResponse) return audioResponse;
    } catch (_) {
      console.warn("NOIR multimodal audio understanding failed; trying the private transcription fallback.");
    }
    let transcript = "";
    try {
      transcript = await groqTranscriptionFallback();
    } catch (error) {
      console.warn("NOIR voice-note transcription fallback failed.", { name: error && error.name || "Error" });
    }
    if (!transcript) {
      return new Response(JSON.stringify({
        error: "NOIR could not understand that voice note. Try a clearer recording or upload it again."
      }), {
        status: 502,
        headers: { "Content-Type": "application/json" }
      });
    }
    const lastUserMessage = [...messages].reverse().find(item => item && item.role === "user");
    if (!lastUserMessage) {
      return new Response(JSON.stringify({ error: "NOIR could not read that voice note request." }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    lastUserMessage.content = String(lastUserMessage.content || "") +
      "\n\nVoice note transcript (respond to the spoken meaning; do not merely repeat it):\n" + transcript +
      "\nAnswer the spoken request in context, preserving its language.";
    options.audio = null;
    audioFallbackAttempted = false;
  }

  let response = null;
  let primaryFailure = false;
  if (apiKey) {
    try {
      response = await request(primaryModel);
    } catch (_) {
      primaryFailure = true;
      console.warn("NOIR primary Groq request failed before a response was received.");
    }

    const shouldFallback = !response || (!response.ok && [408, 409, 425, 429, 500, 502, 503, 504].includes(response.status));
    if (shouldFallback && primaryModel !== "openai/gpt-oss-20b") {
      if (response) { try { await response.text(); } catch (_) {} }
      console.warn("NOIR primary model unavailable; trying the secondary Groq model.");
      try {
        response = await request("openai/gpt-oss-20b");
      } catch (_) {
        response = null;
        console.warn("NOIR secondary Groq request failed before a response was received.");
      }
    }
  }

  if (!response || !response.ok) {
    if (response) { try { await response.text(); } catch (_) {} }
    try {
      const fallback = audioFallbackAttempted ? null : await geminiFallback();
      if (fallback) return fallback;
    } catch (_) {
      console.warn("NOIR Gemini fallback request failed before a response was received.");
    }
  }

  if (response) return response;
  return new Response(JSON.stringify({ error: primaryFailure ? "AI providers are unreachable." : "No AI provider returned a response." }), {
    status: 502,
    headers: { "Content-Type": "application/json" }
  });
}

/* ============================================================
   OFFICIAL PROFILE API
============================================================ */
function ensureConfiguredFavourAdminAccount(db) {
  const password = String(process.env.RIZORA_FAVOUR_ADMIN_PASSWORD || "").trim();
  if (!password) return false;
  const username = "favour";
  let user = db.users.find(entry => normalizeUsername(entry.username) === username);
  let changed = false;
  if (!user) {
    user = {
      id: uid("usr_"), username, publicUsername: username, displayName: "Favour",
      email: "", emailVerified: false, passwordHash: hashPasswordSync(password),
      passwordSetupRequired: false, role: "admin", restrictedAdmin: true,
      status: "active", plan: "premium_plus", accountType: "admin", points: 0,
      referralCode: randomReferralCode(username), referredBy: null, referralCount: 0,
      verified: false, verificationStatus: "unverified", official: false,
      createdAt: new Date().toISOString(), lastLoginAt: null,
      avatarUrl: "/assets/rizora-default-avatar.jpg"
    };
    db.users.push(user);
    return true;
  }
  if (!user.passwordHash || user.passwordSetupRequired === true) {
    user.passwordHash = hashPasswordSync(password);
    user.passwordSetupRequired = false;
    changed = true;
  }
  if (user.role !== "admin") { user.role = "admin"; changed = true; }
  if (user.restrictedAdmin !== true) { user.restrictedAdmin = true; changed = true; }
  if (user.status !== "active") { user.status = "active"; changed = true; }
  if (user.plan !== "premium_plus") { user.plan = "premium_plus"; changed = true; }
  if (user.accountType !== "admin") { user.accountType = "admin"; changed = true; }
  if (!user.publicUsername) { user.publicUsername = username; changed = true; }
  if (!user.displayName) { user.displayName = "Favour"; changed = true; }
  if (!user.referralCode) { user.referralCode = randomReferralCode(username); changed = true; }
  return changed;
}

function seedDatabase() {
  const db = loadDB();

  seedTasks(db);
  seedRizoraOfficialIdentities(db);
  ensureOfficialPlatformAccount(db);

  const configuredSuperAdminsChanged =
    ensureConfiguredSuperAdminAccounts(db);
  const favourAdminChanged = ensureConfiguredFavourAdminAccount(db);

  // Re-sync verified identity profiles after account seeding so the
  // official RoMi profile is linked on the first boot too.
  seedRizoraOfficialIdentities(db);

  let changed = configuredSuperAdminsChanged || favourAdminChanged;

  for (
    const username of
    SUPER_ADMINS
  ) {

    let user =
      db.users.find(
        (item) =>
          normalizeUsername(
            item.username
          ) === username
      );

    if (!user) {

      console.log(
        `Super admin account "${username}" does not exist yet.`
      );

      continue;
    }

    if (
      user.role !==
      "super_admin"
    ) {
      user.role =
        "super_admin";

      changed = true;
    }

    if (
      user.status !==
      "active"
    ) {
      user.status =
        "active";

      changed = true;
    }

    if (
      user.plan !==
      "premium_plus"
    ) {
      user.plan =
        "premium_plus";

      changed = true;
    }

    if (
      user.verified !== true ||
      user.verificationStatus !== "verified"
    ) {
      user.verified = true;
      user.verificationStatus = "verified";

      changed = true;
    }

    if (!user.referralCode) {

      user.referralCode =
        randomReferralCode(
          user.username
        );

      changed = true;
    }
  }

  cleanupSessions(db);

  if (changed) {
    saveDB(db);
  } else {
    saveDB(db);
  }
}


// ============================================================
// START SERVER
// ============================================================

ensureDatabase();
seedDatabase();

/* ============================================================
   RIZORA SOCIAL ENGINE V2
   ============================================================ */

const RIZORA_SOCIAL_COOLDOWN_MS =
  7 * 60 * 1000;

const RIZORA_SOCIAL_MIN_REWARD =
  5;

const RIZORA_SOCIAL_MAX_REWARD =
  100;

const RIZORA_SOCIAL_MAX_QUANTITY =
  500;

const RIZORA_SOCIAL_PLATFORMS =
  new Set([
    "tiktok",
    "instagram",
    "x",
    "youtube",
    "facebook",
    "website"
  ]);

const RIZORA_SOCIAL_ACTIONS =
  new Set([
    "follow",
    "like",
    "share",
    "comment",
    "subscribe",
    "visit"
  ]);

function ensureRizoraSocialDB(db){

  db.socialTasks ||= [];
  db.socialCompletions ||= [];
  db.notifications ||= [];

  const official = [
    {
      id:"rz_official_tiktok",

      title:
        "Follow @official_rizora.hq on TikTok",

      description:
        "Follow the official RIZORA TikTok account.",

      platform:"tiktok",

      action:"follow",

      url:
        "https://www.tiktok.com/@official_rizora.hq",

      reward:100,

      sponsored:true
    },

    {
      id:"rz_official_instagram",

      title:
        "Follow @rizora.hq on Instagram",

      description:
        "Follow the official RIZORA Instagram account.",

      platform:"instagram",

      action:"follow",

      url:
        "https://www.instagram.com/rizora.hq",

      reward:75,

      sponsored:true
    },

    {
      id:"rz_official_x",

      title:
        "Follow @Rizora_hq on X",

      description:
        "Follow the official RIZORA X account.",

      platform:"x",

      action:"follow",

      url:
        "https://x.com/Rizora_hq",

      reward:75,

      sponsored:true
    },

    {
      id:"rz_romi_tiktok",

      title:
        "Follow @romi.noir on TikTok",

      description:
        "Follow RoMi's official TikTok account.",

      platform:"tiktok",

      action:"follow",

      url:
        "https://www.tiktok.com/@romi.noir",

      reward:75,

      sponsored:true
    }
  ];

  for(const task of official){
    const exists=db.socialTasks.find(item=>item.id===task.id);
    if(!exists){
      db.socialTasks.push({
        ...task,
        creatorId:null,
        quantity:null,
        completedCount:0,
        fundedRemaining:null,
        status:"active",
        createdAt:new Date().toISOString()
      });
    }else{
      Object.assign(exists,{
        title:task.title,
        description:task.description,
        platform:task.platform,
        action:task.action,
        url:task.url,
        reward:task.reward,
        sponsored:true,
        creatorId:null,
        quantity:null,
        fundedRemaining:null,
        status:exists.status==="completed" ? "active" : (exists.status||"active")
      });
    }
  }
  return db;
}

function rzSocialNumber(
  value,
  fallback
){

  const n =
    Number(value);

  if(
    Number.isFinite(n)
  ){
    return n;
  }

  return fallback || 0;
}

function rzSocialValidURL(
  value
){

  try{

    const parsed =
      new URL(
        String(value || "").trim()
      );

    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:"
    );

  }catch{

    return false;

  }

}

function rzSocialCooldown(
  db,
  userId,
  taskId
){

  const latest =
    db.socialCompletions
      .filter(
        item =>
          item.userId === userId &&
          item.taskId === taskId &&
          item.status !== "pending" &&
          item.status !== "rejected"
      )
      .sort(
        (a,b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      )[0];

  if(!latest){

    return 0;

  }

  const next =
    new Date(
      latest.createdAt
    ).getTime() +
    RIZORA_SOCIAL_COOLDOWN_MS;

  return Math.max(
    0,
    next - Date.now()
  );

}

function rzSocialNotify(
  db,
  userId,
  title,
  message
){

  db.notifications.push({

    id:
      uid("notif_"),

    userId,

    title,

    message,

    type:
      "social",

    read:false,

    createdAt:
      new Date().toISOString()

  });

}

let RIZORA_SCHEDULE_PUBLISHER = null;

const server =
  http.createServer(
    requestHandler
  );

server.on(
  "error",
  (error) => {
    console.error(
      "Server error:",
      error
    );
  }
);

async function startRizoraServer() {
  await initializePersistentDatabase();

  if (DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    startAudioWorker();
    console.log("RIZORA audio worker: ONLINE");
  } else {
    console.warn("RIZORA audio worker is waiting for PostgreSQL and private media storage configuration.");
  }

  RIZORA_SCHEDULE_PUBLISHER = setInterval(() => {
    try {
      const scheduledDb = loadDB();
      publishDueSchedules(scheduledDb, { saveDB, cleanString, uid });
    } catch (error) {
      console.error("RIZORA scheduler error:", error);
    }
  }, 30000);

  server.listen(
    PORT,
    HOST,
    () => {
      console.log("");
      console.log(
        "=========================================="
      );
      console.log(
        "           RIZORA BACKEND"
      );
      console.log(
        "=========================================="
      );
      console.log(
        "Version:  8.1.0"
      );
      console.log(
        `Server:   http://${HOST}:${PORT}`
      );
      console.log(
        `DB:       ${DATABASE_URL ? "Render PostgreSQL" : DB_FILE}`
      );
      console.log(
        "Status:   ONLINE"
      );
      console.log(
        "=========================================="
      );
      console.log("");
    }
  );
}

startRizoraServer().catch(function(error) {
  console.error("RIZORA startup failed:", error);
  process.exitCode = 1;
});


// ============================================================
// SHUTDOWN
// ============================================================

function shutdown(signal) {

  console.log(
    `\n${signal} received. Shutting down...`
  );

  if (RIZORA_SCHEDULE_PUBLISHER) {
    clearInterval(RIZORA_SCHEDULE_PUBLISHER);
  }
  stopAudioWorker();

  Promise.resolve()
    .then(flushDBPersistence)
    .finally(function() {
      return postgresPool ? postgresPool.end() : null;
    })
    .finally(function() {
      server.close(
        () => {
          console.log(
            "RIZORA server stopped."
          );
          process.exit(0);
        }
      );
    });

  setTimeout(
    () => {
      process.exit(1);
    },
    5000
  );
}

process.on(
  "SIGINT",
  () => shutdown("SIGINT")
);

process.on(
  "SIGTERM",
  () => shutdown("SIGTERM")
);

process.on(
  "uncaughtException",
  (error) => {
    console.error(
      "Uncaught exception:",
      error
    );
  }
);

process.on(
  "unhandledRejection",
  (error) => {
    console.error(
      "Unhandled rejection:",
      error
    );
  }
);
























































































































































