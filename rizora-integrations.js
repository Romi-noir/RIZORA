"use strict";

const { authProviderIdentityMatchesUser } = require("./rizora-auth-identity");

const crypto = require("crypto");

const PRIVATE_BUCKET_DEFAULT = "rizora-private-media";

function envValue(...names) {
  for (const name of names) {
    const value = String(process.env[name] || "").trim();
    if (value) return value;
  }
  return "";
}

function integrationsConfig() {
  const supabaseUrl = envValue("SUPABASE_URL").replace(/\/+$/, "");
  const supabaseAnonKey = envValue("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY");
  const supabaseServiceKey = envValue("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");
  const cloudinaryCloudName = envValue("CLOUDINARY_CLOUD_NAME");
  const cloudinaryApiKey = envValue("CLOUDINARY_API_KEY");
  const cloudinaryApiSecret = envValue("CLOUDINARY_API_SECRET");
  const turnstileSiteKey = envValue("TURNSTILE_SITE_KEY", "CLOUDFLARE_TURNSTILE_SITE_KEY");
  const turnstileSecretKey = envValue("TURNSTILE_SECRET_KEY", "CLOUDFLARE_TURNSTILE_SECRET_KEY");
  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    supabasePrivateBucket: envValue("SUPABASE_PRIVATE_MEDIA_BUCKET") || PRIVATE_BUCKET_DEFAULT,
    cloudinaryCloudName,
    cloudinaryApiKey,
    cloudinaryApiSecret,
    turnstileSiteKey,
    turnstileSecretKey
  };
}

function integrationStatus() {
  const config = integrationsConfig();
  const hasSiteKey = Boolean(config.turnstileSiteKey);
  const hasSecretKey = Boolean(config.turnstileSecretKey);
  return {
    auth: Boolean(config.supabaseUrl && config.supabaseAnonKey),
    passwordMigration: Boolean(config.supabaseUrl && config.supabaseServiceKey),
    privateStorage: Boolean(config.supabaseUrl && config.supabaseServiceKey),
    publicStorage: Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret),
    challenge: hasSiteKey && hasSecretKey,
    challengeRequired: process.env.NODE_ENV === "production" || hasSiteKey || hasSecretKey,
    challengeConfigState: hasSiteKey && hasSecretKey ? "ready" : hasSiteKey ? "missing_secret_key" : hasSecretKey ? "missing_site_key" : "missing_both",
    turnstileSiteKey: config.turnstileSiteKey || ""
  };
}

function integrationError(message, status = 503, code = "INTEGRATION_NOT_CONFIGURED") {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requireSupabaseAuth() {
  const config = integrationsConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    throw integrationError("Supabase Auth is not configured on RIZORA yet.");
  }
  return config;
}

function requireSupabaseAdmin() {
  const config = integrationsConfig();
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    throw integrationError("Supabase private storage is not configured on RIZORA yet.");
  }
  return config;
}

function requireCloudinary() {
  const config = integrationsConfig();
  if (!config.cloudinaryCloudName || !config.cloudinaryApiKey || !config.cloudinaryApiSecret) {
    throw integrationError("Cloudinary uploads are not configured on RIZORA yet.");
  }
  return config;
}

async function responseJson(response) {
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (_) { body = {}; }
  if (!response.ok) {
    const providerCode = String(body.code || body.error_code || body.error || "").slice(0, 80);
    const captchaFailure = /captcha|turnstile/i.test(providerCode);
    const error = new Error(captchaFailure ? "Supabase rejected the Cloudflare security token. Reload the page and complete the security check again." : "The connected provider could not complete that request.");
    error.status = captchaFailure ? 403 : response.status >= 500 ? 502 : response.status;
    error.providerStatus = response.status;
    error.providerCode = providerCode;
    throw error;
  }
  return body;
}

async function providerJson(url, options = {}) {
  const response = await fetch(url, Object.assign({
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" }
  }, options));
  return responseJson(response);
}

function supabaseHeaders(config, { admin = false, accessToken = "" } = {}) {
  const key = admin ? config.supabaseServiceKey : config.supabaseAnonKey;
  const token = accessToken || (admin ? config.supabaseServiceKey : "");
  if (!key) throw integrationError("Supabase is not configured on RIZORA yet.");
  return {
    apikey: key,
    Authorization: "Bearer " + (token || key),
    "Content-Type": "application/json",
    Accept: "application/json"
  };
}

async function supabaseAuthRequest(pathname, body, options = {}) {
  const config = options.admin ? requireSupabaseAdmin() : requireSupabaseAuth();
  return providerJson(config.supabaseUrl + "/auth/v1" + pathname, {
    method: options.method || "POST",
    headers: supabaseHeaders(config, options),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function addSupabaseCaptcha(body, captchaToken) {
  const token = String(captchaToken || "").trim();
  if (token) body.gotrue_meta_security = { captcha_token: token };
  return body;
}

async function sendAuthOtp({ email, phone, createUser, metadata, captchaToken }) {
  const body = { create_user: createUser === true };
  if (email) body.email = email;
  if (phone) body.phone = phone;
  if (metadata && typeof metadata === "object") body.data = metadata;
  addSupabaseCaptcha(body, captchaToken);
  return supabaseAuthRequest("/otp", body);
}

async function verifyAuthOtp({ email, phone, token, type, captchaToken }) {
  const body = { token: String(token || ""), type: String(type || "") };
  if (email) body.email = email;
  if (phone) body.phone = phone;
  addSupabaseCaptcha(body, captchaToken);
  return supabaseAuthRequest("/verify", body);
}

async function signInWithPassword(identity, password, captchaToken) {
  const body = typeof identity === "string" ? { email: identity, password } : Object.assign({}, identity || {}, { password });
  addSupabaseCaptcha(body, captchaToken);
  return supabaseAuthRequest("/token?grant_type=password", body);
}

async function signInWithIdToken(provider, idToken, nonce, captchaToken) {
  const body = { provider: String(provider || ""), id_token: String(idToken || "") };
  if (nonce) body.nonce = String(nonce);
  addSupabaseCaptcha(body, captchaToken);
  return supabaseAuthRequest("/token?grant_type=id_token", body);
}

async function createLegacySupabaseUser({ email, phone, password, metadata }) {
  const body = { password, user_metadata: metadata || {} };
  if (email) { body.email = email; body.email_confirm = true; }
  if (phone) { body.phone = phone; body.phone_confirm = true; }
  return supabaseAuthRequest("/admin/users", body, { admin: true });
}

async function requestPasswordRecovery(email, captchaToken, redirectTo) {
  const params = redirectTo ? "?redirect_to=" + encodeURIComponent(redirectTo) : "";
  const body = addSupabaseCaptcha({ email }, captchaToken);
  return supabaseAuthRequest("/recover" + params, body);
}

async function updateSupabasePassword(accessToken, password) {
  return supabaseAuthRequest("/user", { password }, { method: "PUT", accessToken });
}

async function updateSupabaseUserPasswordById(userId, password, identity) {
  const id = String(userId || "").trim();
  if (!id) throw integrationError("A verified Supabase user ID is required for password migration.", 400, "AUTH_ID_REQUIRED");
  if (!identity || (!identity.email && !identity.phone)) {
    throw integrationError("A verified email or phone is required to check the linked provider identity.", 409, "AUTH_IDENTITY_REQUIRED");
  }
  // Never mutate a provider account using a stale local ID. First read the
  // record with service-role access and require an exact contact match.
  const lookup = await supabaseAuthRequest("/admin/users/" + encodeURIComponent(id), undefined, { method: "GET", admin: true });
  const providerUser = lookup.user || lookup;
  if (!authProviderIdentityMatchesUser(providerUser, identity)) {
    throw integrationError("The linked provider ID does not match this RIZORA account. Use a verified sign-in code to relink it.", 409, "AUTH_IDENTITY_MISMATCH");
  }
  return supabaseAuthRequest("/admin/users/" + encodeURIComponent(id), { password: String(password || "") }, { method: "PUT", admin: true });
}

async function deleteSupabaseUserById(userId, identity) {
  const id=String(userId||"").trim();
  if(!id)throw integrationError("A verified provider account ID is required.",400,"AUTH_ID_REQUIRED");
  if(!identity||(!identity.email&&!identity.phone))throw integrationError("A verified email or phone is required before deleting the linked provider account.",409,"AUTH_IDENTITY_REQUIRED");
  try{
    const lookup=await supabaseAuthRequest("/admin/users/"+encodeURIComponent(id),undefined,{method:"GET",admin:true});
    const providerUser=lookup.user||lookup;
    if(!authProviderIdentityMatchesUser(providerUser,identity))throw integrationError("The linked provider account does not match the verified RIZORA identity.",409,"AUTH_IDENTITY_MISMATCH");
    try{
      return await supabaseAuthRequest("/admin/users/"+encodeURIComponent(id),undefined,{method:"DELETE",admin:true});
    }catch(error){
      if(Number(error&&error.status)===404)return {deleted:true,alreadyDeleted:true};
      throw error;
    }
  }catch(error){
    if(Number(error&&error.status)===404)return {deleted:true,alreadyDeleted:true};
    throw error;
  }
}

async function verifyTurnstile(token, remoteIp) {
  const config = integrationsConfig();
  const hasSiteKey = Boolean(config.turnstileSiteKey);
  const hasSecretKey = Boolean(config.turnstileSecretKey);
  if (!hasSiteKey || !hasSecretKey) {
    if (!hasSiteKey && !hasSecretKey && process.env.NODE_ENV !== "production") {
      return { success: true, skipped: true };
    }
    throw integrationError(
      "Cloudflare Turnstile is not configured correctly. Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY on the RIZORA Render service.",
      503,
      "TURNSTILE_CONFIG_INCOMPLETE"
    );
  }

  const responseToken = String(token || "").trim();
  if (!responseToken) {
    throw integrationError("Complete the Cloudflare security check before continuing.", 400, "TURNSTILE_REQUIRED");
  }
  if (responseToken.length > 2048) {
    throw integrationError("The Cloudflare security token is invalid. Complete the check again.", 400, "TURNSTILE_TOKEN_INVALID");
  }

  const body = new URLSearchParams({ secret: config.turnstileSecretKey, response: responseToken });
  if (remoteIp) body.set("remoteip", String(remoteIp));
  let response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(10000)
    });
  } catch (_) {
    throw integrationError("RIZORA could not reach Cloudflare to verify the security check. Check the connection and try again.", 503, "TURNSTILE_UNAVAILABLE");
  }

  let result = {};
  try {
    result = await response.json();
  } catch (_) {
    throw integrationError("Cloudflare returned an unreadable verification response. Try again.", 503, "TURNSTILE_BAD_RESPONSE");
  }
  if (!response.ok) {
    throw integrationError("Cloudflare security verification is temporarily unavailable. Try again shortly.", 503, "TURNSTILE_PROVIDER_ERROR");
  }
  if (result.success !== true) {
    const codes = Array.isArray(result["error-codes"]) ? result["error-codes"].map(code => String(code)) : [];
    if (codes.includes("missing-input-secret") || codes.includes("invalid-input-secret")) {
      throw integrationError("RIZORA's Cloudflare secret key is missing or invalid. Check that TURNSTILE_SECRET_KEY matches the Turnstile widget in Cloudflare.", 503, "TURNSTILE_SECRET_INVALID");
    }
    if (codes.includes("timeout-or-duplicate")) {
      throw integrationError("The Cloudflare check expired or was already used. Complete the security check again.", 403, "TURNSTILE_TOKEN_EXPIRED");
    }
    if (codes.includes("missing-input-response") || codes.includes("invalid-input-response")) {
      throw integrationError("Cloudflare could not validate this security token. Complete the security check again.", 403, "TURNSTILE_TOKEN_REJECTED");
    }
    if (codes.includes("internal-error")) {
      throw integrationError("Cloudflare is temporarily unable to verify this security check. Try again shortly.", 503, "TURNSTILE_PROVIDER_ERROR");
    }
    throw integrationError(
      "Cloudflare rejected the security check" + (codes.length ? " (" + codes.join(", ") + ")" : "") + ". Reload the page and try again.",
      403,
      "TURNSTILE_REJECTED"
    );
  }
  return result;
}

function cloudinarySignature(params, secret) {
  const serialized = Object.keys(params).filter(key => params[key] !== undefined && params[key] !== null && params[key] !== "")
    .sort().map(key => key + "=" + params[key]).join("&") + secret;
  return crypto.createHash("sha1").update(serialized, "utf8").digest("hex");
}

function createCloudinaryUploadIntent({ id, ownerId, mimeType }) {
  const config = requireCloudinary();
  const safeOwner = String(ownerId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  if (!safeOwner || !id) throw integrationError("A valid media upload could not be prepared.", 400, "MEDIA_INTENT_INVALID");
  const resourceType = String(mimeType || "").startsWith("image/") ? "image" : "video";
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = "rizora/" + safeOwner + "/" + String(id).replace(/[^a-zA-Z0-9_-]/g, "");
  const params = { public_id: publicId, timestamp, overwrite: false };
  return {
    provider: "cloudinary",
    cloudName: config.cloudinaryCloudName,
    apiKey: config.cloudinaryApiKey,
    timestamp,
    publicId,
    overwrite: false,
    resourceType,
    signature: cloudinarySignature(params, config.cloudinaryApiSecret),
    uploadUrl: "https://api.cloudinary.com/v1_1/" + encodeURIComponent(config.cloudinaryCloudName) + "/" + resourceType + "/upload"
  };
}

function verifyCloudinaryUpload({ intent, response, expectedBytes }) {
  const config = requireCloudinary();
  if (!intent || !response || response.public_id !== intent.publicId) return false;
  let parsed;
  try { parsed = new URL(String(response.secure_url || "")); } catch (_) { return false; }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;

  // Cloudinary's standard delivery URL is:
  // res.cloudinary.com/<cloud_name>/<resource_type>/upload/...
  // Its private-CDN host is <cloud_name>-res.cloudinary.com/<resource_type>/upload/...
  const host = parsed.hostname.toLowerCase();
  const cloudName = config.cloudinaryCloudName.toLowerCase();
  const pathParts = parsed.pathname.split("/").filter(Boolean).map(part => {
    try { return decodeURIComponent(part); } catch (_) { return part; }
  });
  let resourceTypeIndex = -1;
  if (host === "res.cloudinary.com") {
    if (pathParts[0] !== config.cloudinaryCloudName) return false;
    resourceTypeIndex = 1;
  } else if (host === cloudName + "-res.cloudinary.com" || host === cloudName + ".res.cloudinary.com") {
    resourceTypeIndex = 0;
  } else {
    return false;
  }

  if (pathParts[resourceTypeIndex] !== intent.resourceType || pathParts[resourceTypeIndex + 1] !== "upload") return false;
  const uploadParts = pathParts.slice(resourceTypeIndex + 2);
  const publicIdParts = String(intent.publicId).split("/");
  const publicIdIndex = uploadParts.findIndex((part, index) =>
    publicIdParts.every((expected, offset) => {
      const actual = uploadParts[index + offset] || "";
      if (offset === publicIdParts.length - 1) return actual.startsWith(expected + ".") || actual === expected;
      return actual === expected;
    })
  );
  if (publicIdIndex < 0) return false;
  if (!uploadParts.slice(0, publicIdIndex).includes("v" + String(response.version))) return false;
  if (Number(response.bytes) !== Number(expectedBytes)) return false;
  if (!Number.isSafeInteger(Number(response.version)) || Number(response.version) <= 0) return false;

  const expectedSignature = cloudinarySignature({ public_id: response.public_id, version: response.version }, config.cloudinaryApiSecret);
  const actual = String(response.signature || "").toLowerCase();
  return actual.length === expectedSignature.length && /^[a-f0-9]{40}$/.test(actual) &&
    crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expectedSignature));
}

function encodeObjectPath(value) {
  return String(value || "").split("/").map(encodeURIComponent).join("/");
}

async function createPrivateUploadIntent({ objectPath }) {
  const config = requireSupabaseAdmin();
  const bucket = config.supabasePrivateBucket;
  const url = config.supabaseUrl + "/storage/v1/object/upload/sign/" + encodeURIComponent(bucket) + "/" + encodeObjectPath(objectPath);
  let result;
  try {
    result = await providerJson(url, {
      method: "POST",
      headers: Object.assign(supabaseHeaders(config, { admin: true }), { "x-upsert": "false" }),
      body: JSON.stringify({ upsert: false })
    });
  } catch (error) {
    const networkCode = String(error && (error.code || error.cause && error.cause.code) || "").toUpperCase();
    if (["ENOTFOUND","EAI_AGAIN","ECONNRESET","ECONNREFUSED","ETIMEDOUT","UND_ERR_CONNECT_TIMEOUT"].includes(networkCode) || /fetch failed|network error/i.test(String(error && error.message || ""))) {
      throw integrationError("RIZORA device storage is temporarily unreachable. Your file is still on this device; please retry after storage reconnects.", 503, "STORAGE_UNAVAILABLE");
    }
    throw error;
  }
  const signed = String(result.signedURL || result.signedUrl || result.url || "");
  const token = String(result.token || "");
  if (!signed && !token) throw integrationError("Supabase Storage did not return a signed upload.", 502, "STORAGE_SIGN_FAILED");
  let uploadUrl = signed;
  if (uploadUrl && !/^https?:\/\//i.test(uploadUrl)) {
    if (uploadUrl.startsWith("/storage/v1/")) uploadUrl = config.supabaseUrl + uploadUrl;
    else uploadUrl = config.supabaseUrl + "/storage/v1/" + uploadUrl.replace(/^\/+/, "");
  }
  if (!uploadUrl) uploadUrl = config.supabaseUrl + "/storage/v1/object/upload/sign/" + encodeURIComponent(bucket) + "/" + encodeObjectPath(objectPath);
  if (token && !new URL(uploadUrl).searchParams.has("token")) {
    const parsed = new URL(uploadUrl);
    parsed.searchParams.set("token", token);
    uploadUrl = parsed.href;
  }
  if (new URL(uploadUrl).origin !== new URL(config.supabaseUrl).origin) {
    throw integrationError("Supabase Storage returned an invalid upload address.", 502, "STORAGE_SIGN_INVALID");
  }
  return { provider: "supabase", bucket, objectPath, uploadUrl, token };
}

async function createPrivateDownloadUrl(objectPath, expiresIn = 600) {
  const config = requireSupabaseAdmin();
  const safePath = String(objectPath || "").trim();
  if (!safePath || safePath.startsWith("/") || safePath.includes("..") || safePath.includes(String.fromCharCode(92))) {
    throw integrationError("The private media path is invalid.", 400, "STORAGE_PATH_INVALID");
  }
  const seconds = Math.max(60, Math.min(3600, Math.floor(Number(expiresIn) || 600)));
  const url = config.supabaseUrl + "/storage/v1/object/sign/" +
    encodeURIComponent(config.supabasePrivateBucket) + "/" + encodeObjectPath(safePath);
  const result = await providerJson(url, {
    method: "POST",
    headers: supabaseHeaders(config, { admin: true }),
    body: JSON.stringify({ expiresIn: seconds })
  });
  let signed = String(result.signedURL || result.signedUrl || result.signed_url || "");
  if (!signed) throw integrationError("Supabase Storage did not return a signed media URL.", 502, "STORAGE_SIGN_FAILED");
  if (!(signed.startsWith("https://") || signed.startsWith("http://"))) {
    const relative = signed.startsWith("/storage/v1/") ? signed : "/storage/v1/" + (signed.startsWith("/") ? signed.slice(1) : signed);
    signed = config.supabaseUrl + relative;
  }
  let parsed;
  try { parsed = new URL(signed); } catch (_) { throw integrationError("Supabase Storage returned an invalid signed media URL.", 502, "STORAGE_SIGN_INVALID"); }
  if (parsed.origin !== new URL(config.supabaseUrl).origin ||
      parsed.protocol !== "https:" ||
      !parsed.pathname.startsWith("/storage/v1/object/sign/") ||
      !parsed.searchParams.has("token")) {
    throw integrationError("Supabase Storage returned an untrusted signed media URL.", 502, "STORAGE_SIGN_INVALID");
  }
  return parsed.toString();
}

async function uploadPrivateObject(objectPath, buffer, mimeType) {
  const config = requireSupabaseAdmin();
  const safePath = String(objectPath || "").trim();
  if (!safePath || safePath.startsWith("/") || safePath.includes("..") || safePath.includes(String.fromCharCode(92))) {
    throw integrationError("The private media path is invalid.", 400, "STORAGE_PATH_INVALID");
  }
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw integrationError("The private media upload is empty.", 400, "STORAGE_FILE_EMPTY");
  }
  const url = config.supabaseUrl + "/storage/v1/object/" +
    encodeURIComponent(config.supabasePrivateBucket) + "/" + encodeObjectPath(safePath);
  const headers = supabaseHeaders(config, { admin: true });
  headers["Content-Type"] = String(mimeType || "application/octet-stream");
  headers["x-upsert"] = "false";
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: buffer,
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    const status = response.status === 413 ? 413 : response.status >= 500 ? 502 : 503;
    throw integrationError("Generated media could not be saved to private Supabase Storage.", status, "STORAGE_UPLOAD_FAILED");
  }
  return { bucket: config.supabasePrivateBucket, objectPath: safePath };
}

async function fetchPrivateObject(objectPath, range = "") {
  const config = requireSupabaseAdmin();
  const url = config.supabaseUrl + "/storage/v1/object/" + encodeURIComponent(config.supabasePrivateBucket) + "/" + encodeObjectPath(objectPath);
  const headers = supabaseHeaders(config, { admin: true });
  if (range) headers.Range = String(range).slice(0, 100);
  return fetch(url, { headers, signal: AbortSignal.timeout(30000) });
}

async function deletePrivateObject(objectPath, bucketName) {
  const config = requireSupabaseAdmin();
  const bucket = String(bucketName || config.supabasePrivateBucket || "").trim();
  if (!bucket) throw integrationError("The private media bucket could not be identified.", 400, "STORAGE_BUCKET_REQUIRED");
  const url = config.supabaseUrl + "/storage/v1/object/" + encodeURIComponent(bucket);
  return providerJson(url, {
    method: "DELETE",
    headers: supabaseHeaders(config, { admin: true }),
    body: JSON.stringify({ prefixes: [String(objectPath || "")] })
  });
}

async function deleteCloudinaryObject({ publicId, resourceType }) {
  const config = requireCloudinary();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, timestamp };
  const form = new URLSearchParams(Object.assign({}, params, { api_key: config.cloudinaryApiKey, signature: cloudinarySignature(params, config.cloudinaryApiSecret) }));
  return providerJson("https://api.cloudinary.com/v1_1/" + encodeURIComponent(config.cloudinaryCloudName) + "/" + (resourceType === "image" ? "image" : "video") + "/destroy", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form.toString()
  });
}

module.exports = {
  integrationStatus,
  integrationsConfig,
  integrationError,
  sendAuthOtp,
  verifyAuthOtp,
  signInWithPassword,
  signInWithIdToken,
  createLegacySupabaseUser,
  requestPasswordRecovery,
  updateSupabasePassword,
  updateSupabaseUserPasswordById,
  deleteSupabaseUserById,
  verifyTurnstile,
  cloudinarySignature,
  createCloudinaryUploadIntent,
  verifyCloudinaryUpload,
  createPrivateUploadIntent,
  createPrivateDownloadUrl,
  uploadPrivateObject,
  fetchPrivateObject,
  deletePrivateObject,
  deleteCloudinaryObject
};
