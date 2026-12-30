"use strict";

const assert = require("node:assert/strict");
const integrations = require("../rizora-integrations");
const crypto = require("node:crypto");
const { validatePaystackPayment, verifyPaystackSignature } = require("../rizora-paystack");
const { authContactForUser, authProviderIdentityMatchesUser } = require("../rizora-auth-identity");

const ENV_KEYS = [
  "NODE_ENV",
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_PRIVATE_MEDIA_BUCKET",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY"
];
const previousEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
const previousFetch = global.fetch;

function setEnv() {
  process.env.NODE_ENV = "test";
  process.env.SUPABASE_URL = "https://project.example.supabase.co";
  process.env.SUPABASE_ANON_KEY = "test-publishable-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  process.env.SUPABASE_PRIVATE_MEDIA_BUCKET = "rizora-private-media";
  process.env.CLOUDINARY_CLOUD_NAME = "rizora-test";
  process.env.CLOUDINARY_API_KEY = "test-cloudinary-key";
  process.env.CLOUDINARY_API_SECRET = "test-cloudinary-secret";
  process.env.TURNSTILE_SITE_KEY = "test-turnstile-site-key";
  process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

async function main() {
  assert.deepEqual(authContactForUser({ email: "creator@example.test", emailVerified: true, phone: "+2348012345678", phoneVerified: true }), {
    email: "creator@example.test",
    phone: ""
  });
  assert.deepEqual(authContactForUser({ email: "creator@example.test", emailVerified: false, phone: "+2348012345678", phoneVerified: true }), {
    email: "",
    phone: "+2348012345678"
  });
  assert.equal(authContactForUser({ username: "creator" }), null);
  assert.equal(authProviderIdentityMatchesUser(
    { id: "new-supabase-id", email: "Creator@Example.test" },
    { email: "creator@example.test", phone: "" }
  ), true);
  assert.equal(authProviderIdentityMatchesUser(
    { id: "new-supabase-id", email: "other@example.test" },
    { email: "creator@example.test", phone: "" }
  ), false);
  assert.equal(authProviderIdentityMatchesUser(
    { id: "new-supabase-id", phone: "+2348012345678" },
    { email: "", phone: "+2348012345678" }
  ), true);
  setEnv();
  const status = integrations.integrationStatus();
  assert.equal(status.auth, true);
  assert.equal(status.privateStorage, true);
  assert.equal(status.publicStorage, true);
  assert.equal(status.challenge, true);
  assert.equal(status.challengeRequired, true);
  assert.equal(status.challengeConfigState, "ready");

  const upload = integrations.createCloudinaryUploadIntent({
    id: "media-test-1",
    ownerId: "user-test-1",
    mimeType: "image/png"
  });
  assert.equal(upload.provider, "cloudinary");
  assert.equal(upload.overwrite, false);
  assert.equal(upload.resourceType, "image");
  assert.match(upload.signature, /^[a-f0-9]{40}$/);
  assert.equal(upload.signature, integrations.cloudinarySignature({
    public_id: upload.publicId,
    timestamp: upload.timestamp,
    overwrite: false
  }, process.env.CLOUDINARY_API_SECRET));

  const cloudinaryResponse = {
    public_id: upload.publicId,
    version: "1731610000",
    bytes: 2048,
    secure_url: "https://res.cloudinary.com/rizora-test/image/upload/v1731610000/rizora/user-test-1/media-test-1.png",
    signature: integrations.cloudinarySignature({ public_id: upload.publicId, version: "1731610000" }, process.env.CLOUDINARY_API_SECRET)
  };
  assert.equal(integrations.verifyCloudinaryUpload({ intent: upload, response: cloudinaryResponse, expectedBytes: 2048 }), true,
    "Cloudinary's documented standard delivery URL must be accepted.");
  assert.equal(integrations.verifyCloudinaryUpload({ intent: upload, response: cloudinaryResponse, expectedBytes: 2049 }), false);
  const privateCdnResponse = {
    ...cloudinaryResponse,
    secure_url: "https://rizora-test-res.cloudinary.com/image/upload/v1731610000/rizora/user-test-1/media-test-1.png"
  };
  assert.equal(integrations.verifyCloudinaryUpload({ intent: upload, response: privateCdnResponse, expectedBytes: 2048 }), true,
    "The Cloudinary private-CDN hostname must also be accepted.");
  const wrongAccountResponse = {
    ...cloudinaryResponse,
    secure_url: "https://res.cloudinary.com/another-account/image/upload/v1731610000/rizora/user-test-1/media-test-1.png"
  };
  assert.equal(integrations.verifyCloudinaryUpload({ intent: upload, response: wrongAccountResponse, expectedBytes: 2048 }), false,
    "A media URL belonging to another Cloudinary account must be rejected.");
  const wrongResourceResponse = {
    ...cloudinaryResponse,
    secure_url: "https://res.cloudinary.com/rizora-test/video/upload/v1731610000/rizora/user-test-1/media-test-1.png"
  };
  assert.equal(integrations.verifyCloudinaryUpload({ intent: upload, response: wrongResourceResponse, expectedBytes: 2048 }), false,
    "The delivery resource type must match the signed upload intent.");

  let supabaseRequest;
  global.fetch = async (url, options) => {
    supabaseRequest = { url: String(url), options };
    return jsonResponse({
      signedURL: "/storage/v1/object/upload/sign/rizora-private-media/user-test/media-test.mp4",
      token: "temporary-upload-token"
    });
  };
  const privateUpload = await integrations.createPrivateUploadIntent({ objectPath: "user-test/media-test.mp4" });
  assert.equal(privateUpload.bucket, "rizora-private-media");
  assert.equal(new URL(privateUpload.uploadUrl).origin, process.env.SUPABASE_URL);
  assert.equal(new URL(privateUpload.uploadUrl).searchParams.get("token"), "temporary-upload-token");
  assert.equal(supabaseRequest.options.headers.apikey, process.env.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(supabaseRequest.options.headers["x-upsert"], "false");

  global.fetch = async (url, options) => {
    supabaseRequest = { url: String(url), options };
    return jsonResponse({ signedURL: "/object/sign/rizora-private-media/user-test/media-test.mp3?token=temporary-read-token" });
  };
  const privateDownload = await integrations.createPrivateDownloadUrl("user-test/media-test.mp3", 900);
  assert.equal(new URL(privateDownload).origin, process.env.SUPABASE_URL);
  assert.equal(new URL(privateDownload).pathname, "/storage/v1/object/sign/rizora-private-media/user-test/media-test.mp3");
  assert.equal(new URL(privateDownload).searchParams.get("token"), "temporary-read-token");
  assert.deepEqual(JSON.parse(supabaseRequest.options.body), { expiresIn: 900 });

  const uploadBytes = Buffer.from("private-audio");
  global.fetch = async (url, options) => {
    supabaseRequest = { url: String(url), options };
    return jsonResponse({ Key: "user-test/generated.mp3" });
  };
  const privateObject = await integrations.uploadPrivateObject("user-test/generated.mp3", uploadBytes, "audio/mpeg");
  assert.equal(privateObject.bucket, "rizora-private-media");
  assert.equal(supabaseRequest.options.method, "POST");
  assert.equal(supabaseRequest.options.headers["Content-Type"], "audio/mpeg");
  assert.equal(supabaseRequest.options.headers["x-upsert"], "false");
  assert.equal(Buffer.from(supabaseRequest.options.body).toString(), "private-audio");

  let turnstileRequest;
  global.fetch = async (url, options) => {
    turnstileRequest = { url: String(url), options };
    return jsonResponse({ success: true });
  };
  const turnstile = await integrations.verifyTurnstile("single-use-test-token", "192.0.2.1");
  const turnstileBody = new URLSearchParams(turnstileRequest.options.body);
  assert.equal(turnstile.success, true);
  assert.equal(turnstileRequest.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.equal(turnstileBody.get("secret"), "test-turnstile-secret");
  assert.equal(turnstileBody.get("response"), "single-use-test-token");
  assert.equal(turnstileBody.get("remoteip"), "192.0.2.1");

  global.fetch = async () => jsonResponse({ success: false, "error-codes": ["invalid-input-secret"] });
  await assert.rejects(
    () => integrations.verifyTurnstile("single-use-test-token"),
    error => error.code === "TURNSTILE_SECRET_INVALID" && /secret key/i.test(error.message)
  );
  global.fetch = async () => jsonResponse({ success: false, "error-codes": ["timeout-or-duplicate"] });
  await assert.rejects(
    () => integrations.verifyTurnstile("expired-token"),
    error => error.code === "TURNSTILE_TOKEN_EXPIRED" && /expired|already used/i.test(error.message)
  );
  const savedSiteKey = process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SITE_KEY;
  assert.equal(integrations.integrationStatus().challengeConfigState, "missing_site_key");
  await assert.rejects(
    () => integrations.verifyTurnstile("single-use-test-token"),
    error => error.code === "TURNSTILE_CONFIG_INCOMPLETE" && /TURNSTILE_SITE_KEY/i.test(error.message)
  );
  process.env.TURNSTILE_SITE_KEY = savedSiteKey;

  let authRequest;
  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({ message: "OTP queued" });
  };
  await integrations.sendAuthOtp({ email: "creator@example.test", createUser: true, metadata: { username: "creator" }, captchaToken: "turnstile-otp-token" });
  assert.equal(authRequest.url, process.env.SUPABASE_URL + "/auth/v1/otp");
  assert.equal(authRequest.options.headers.apikey, "test-publishable-key");
  assert.deepEqual(JSON.parse(authRequest.options.body), { create_user: true, email: "creator@example.test", data: { username: "creator" }, gotrue_meta_security: { captcha_token: "turnstile-otp-token" } });

  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({ access_token: "otp-access-token", user: { id: "otp-user" } });
  };
  await integrations.verifyAuthOtp({ email: "creator@example.test", token: "123456", type: "email", captchaToken: "turnstile-verify-token" });
  assert.equal(authRequest.url, process.env.SUPABASE_URL + "/auth/v1/verify");
  assert.deepEqual(JSON.parse(authRequest.options.body), { token: "123456", type: "email", email: "creator@example.test", gotrue_meta_security: { captcha_token: "turnstile-verify-token" } });

  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({ access_token: "password-access-token", user: { id: "password-user" } });
  };
  await integrations.signInWithPassword({ email: "creator@example.test" }, "Passw0rd!", "turnstile-password-token");
  assert.deepEqual(JSON.parse(authRequest.options.body), { email: "creator@example.test", password: "Passw0rd!", gotrue_meta_security: { captcha_token: "turnstile-password-token" } });

  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({ error_code: "captcha_failed" }, 400);
  };
  await assert.rejects(() => integrations.signInWithPassword({ email: "creator@example.test" }, "Passw0rd!", "rejected-turnstile-token"),
    error => error.status === 403 && error.providerCode === "captcha_failed" && /Cloudflare security token/i.test(error.message));

  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({});
  };
  await integrations.requestPasswordRecovery("creator@example.test", "turnstile-recovery-token", "https://rizora.com.ng/login");
  assert.deepEqual(JSON.parse(authRequest.options.body), { email: "creator@example.test", gotrue_meta_security: { captcha_token: "turnstile-recovery-token" } });

  global.fetch = async (url, options) => {
    authRequest = { url: String(url), options };
    return jsonResponse({ access_token: "google-access-token", user: { id: "google-user" } });
  };
  const googleSession = await integrations.signInWithIdToken("google", "google-id-token", undefined, "turnstile-google-token");
  assert.equal(googleSession.user.id, "google-user");
  assert.equal(authRequest.url, process.env.SUPABASE_URL + "/auth/v1/token?grant_type=id_token");
  assert.equal(authRequest.options.headers.apikey, "test-publishable-key");
  assert.deepEqual(JSON.parse(authRequest.options.body), {
    provider: "google",
    id_token: "google-id-token",
    gotrue_meta_security: { captcha_token: "turnstile-google-token" }
  });

  const paystackOrder = {
    reference: "RZ-TEST-ORDER-1",
    userId: "user-test-1",
    amountNaira: 4000,
    currency: "NGN",
    plan: "premium"
  };
  const validPaystackCharge = {
    reference: "RZ-TEST-ORDER-1",
    amount: 400000,
    currency: "NGN",
    metadata: JSON.stringify({ userId: "user-test-1", plan: "premium" })
  };
  assert.equal(validatePaystackPayment(validPaystackCharge, paystackOrder), true);
  assert.equal(validatePaystackPayment({ ...validPaystackCharge, reference: "OTHER-REFERENCE" }, paystackOrder), false);
  assert.equal(validatePaystackPayment({ ...validPaystackCharge, amount: 399000 }, paystackOrder), false);
  assert.equal(validatePaystackPayment({ ...validPaystackCharge, currency: "USD" }, paystackOrder), false);
  assert.equal(validatePaystackPayment({
    ...validPaystackCharge,
    metadata: JSON.stringify({ userId: "another-user", plan: "premium" })
  }, paystackOrder), false);
  assert.equal(validatePaystackPayment({
    ...validPaystackCharge,
    metadata: JSON.stringify({ userId: "user-test-1", plan: "premium_plus" })
  }, paystackOrder), false);
  assert.equal(validatePaystackPayment({
    ...validPaystackCharge,
    metadata: "{not-json"
  }, paystackOrder), true, "unparseable optional metadata should not invalidate exact order details");

  const webhookBody = JSON.stringify({ event: "charge.success", data: validPaystackCharge });
  const webhookSignature = crypto.createHmac("sha512", "paystack-test-secret").update(webhookBody).digest("hex");
  assert.equal(verifyPaystackSignature(webhookBody, webhookSignature, "paystack-test-secret"), true);
  assert.equal(verifyPaystackSignature(webhookBody + " ", webhookSignature, "paystack-test-secret"), false);
  assert.equal(verifyPaystackSignature(webhookBody, "invalid-signature", "paystack-test-secret"), false);

  console.log("RIZORA provider integration tests: PASS");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  global.fetch = previousFetch;
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
});
