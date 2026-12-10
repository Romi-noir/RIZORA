"use strict";

const assert = require("node:assert/strict");
const { Writable } = require("node:stream");
const { once } = require("node:events");
const { handleRizoraMedia } = require("../rizora-v2-media-backend");

const originalEnv = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_PRIVATE_MEDIA_BUCKET: process.env.SUPABASE_PRIVATE_MEDIA_BUCKET,
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET
};
const originalFetch = global.fetch;

function request(url, method, body) {
  return {
    url, method, headers: {}, socket: { remoteAddress: "127.0.0.1" },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body));
    }
  };
}

function context({ url, method, body, db, user }) {
  const res = {};
  return {
    res,
    ctx: {
      req: request(url, method, body), res, db,
      saveDB() {},
      getCurrentUser() { return user || null; },
      sendJSON(_res, status, data) { res.status = status; res.data = data; },
      sendError(_res, status, message) { res.status = status; res.data = { error: message }; }
    }
  };
}

async function main() {
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "supabase-service-test-key";
  process.env.SUPABASE_PRIVATE_MEDIA_BUCKET = "rizora-private-media";
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;

  const user = { id: "user-1", username: "creator", status: "active" };
  const db = { users: [user], rzV2: { media: [], mediaUploads: [], mediaUsage: {}, posts: [], stories: [], comments: [] }, musicCatalog: [], creatorProfiles: {} };
  let privateFetches = 0;
  global.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target.includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ signedURL: "/storage/v1/object/upload/sign/rizora-private-media/user-1/uploaded.jpg", token: "signed-upload-token" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (target.includes("/storage/v1/object/rizora-private-media/")) {
      privateFetches++;
      return new Response(Buffer.from("image-data"), { status: 200, headers: { "Content-Type": "image/jpeg", "Content-Length": "10", "Accept-Ranges": "bytes" } });
    }
    throw new Error("Unexpected storage request: " + target);
  };

  const sign = context({ url: "/api/v2/media/uploads/sign", method: "POST", body: { filename: "creator-cover.jpg", mimeType: "image/jpeg", size: 10, purpose: "public" }, db, user });
  assert.equal(await handleRizoraMedia(sign.ctx), true);
  assert.equal(sign.res.status, 201);
  assert.equal(sign.res.data.provider, "supabase", "Public uploads should fall back to configured Supabase storage when Cloudinary is absent.");
  assert.equal(sign.res.data.upload.provider, "supabase");
  assert.match(sign.res.data.upload.uploadUrl, /^https:\/\/supabase\.test\/storage\/v1\/object\/upload\/sign\//);
  assert.equal(new URL(sign.res.data.upload.uploadUrl).searchParams.get("token"), "signed-upload-token");

  const complete = context({ url: "/api/v2/media/uploads/complete", method: "POST", body: { uploadId: sign.res.data.uploadId, bytes: 10, mimeType: "image/jpeg" }, db, user });
  assert.equal(await handleRizoraMedia(complete.ctx), true);
  assert.equal(complete.res.status, 201);
  assert.equal(complete.res.data.media.id, sign.res.data.mediaId);
  const record = db.rzV2.media[0];
  assert.equal(record.provider, "supabase");
  assert.equal(record.bucket, "rizora-private-media");
  assert.equal(record.objectPath, "user-1/" + record.id + ".jpg");

  db.rzV2.posts.push({ id: "post-1", userId: user.id, mediaUrl: record.url, visibility: "public", deleted: false });
  const publicResponse = new Writable({ write(chunk, _encoding, callback) { this.body = Buffer.concat([this.body || Buffer.alloc(0), chunk]); callback(); } });
  publicResponse.writeHead = function(status, headers) { this.status = status; this.headers = headers; return this; };
  const publicRequest = request(record.url, "GET");
  const publicContext = {
    req: publicRequest, res: publicResponse, db,
    saveDB() {},
    getCurrentUser() { return null; },
    sendJSON(_res, status, data) { publicResponse.status = status; publicResponse.data = data; },
    sendError(_res, status, message) { publicResponse.status = status; publicResponse.data = { error: message }; }
  };
  const streamed = once(publicResponse, "finish");
  assert.equal(await handleRizoraMedia(publicContext), true);
  await streamed;
  assert.equal(publicResponse.status, 200);
  assert.equal(publicResponse.headers["Cache-Control"], "public, max-age=3600");
  assert.equal(publicResponse.body.toString(), "image-data");
  assert.equal(privateFetches, 2, "The private Supabase object must be verified at completion and streamed for a public post.");

  const privateDb = { users: [user], rzV2: { media: [record], mediaUploads: [], mediaUsage: {}, posts: [], stories: [], comments: [] }, musicCatalog: [], creatorProfiles: {} };
  const privateRes = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  privateRes.writeHead = function(status) { this.status = status; return this; };
  const denied = {
    req: request(record.url, "GET"), res: privateRes, db: privateDb, saveDB() {},
    getCurrentUser() { return null; },
    sendJSON(_res, status, data) { privateRes.status = status; privateRes.data = data; },
    sendError(_res, status, message) { privateRes.status = status; privateRes.data = { error: message }; }
  };
  assert.equal(await handleRizoraMedia(denied), true);
  assert.equal(privateRes.status, 401, "An unattached private object must not be served anonymously.");

  console.log("RIZORA public media Supabase fallback: PASS");
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
