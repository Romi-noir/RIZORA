"use strict";

function creatorPublicSlug(user) {
  const preferred = String(user && user.publicUsername || "").trim().replace(/^@/, "");
  const fallback = String(user && user.username || "").trim().replace(/^@/, "");
  const handle = (/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(preferred) ? preferred : fallback)
    .trim()
    .replace(/^@/, "");
  return /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(handle) ? handle : "";
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function escapeXml(value) {
  return escapeHtml(value);
}

function normalizeBaseUrl(value) {
  const fallback = "https://rizora.com.ng";
  try {
    const parsed = new URL(String(value || fallback));
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return fallback;
    return parsed.origin;
  } catch (_) {
    return fallback;
  }
}

function buildCreatorSitemap(baseUrl, users) {
  const base = normalizeBaseUrl(baseUrl);
  const seen = new Set();
  const urls = [`${base}/`, `${base}/info`, `${base}/romi-noir`];

  for (const user of Array.isArray(users) ? users : []) {
    if (!user || (user.status && String(user.status).toLowerCase() !== "active")) continue;
    const slug = creatorPublicSlug(user);
    if (!slug || seen.has(slug.toLowerCase())) continue;
    seen.add(slug.toLowerCase());
    urls.push(`${base}/creator/${encodeURIComponent(slug)}`);
  }

  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(url => `<url><loc>${escapeXml(url)}</loc></url>`).join("") +
    "</urlset>";
}

function safeAvatarUrl(value, baseUrl) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw, baseUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (raw.startsWith("//")) return "";
    return parsed.href;
  } catch (_) {
    return "";
  }
}

function renderCreatorProfilePage(options) {
  const input = options || {};
  const base = normalizeBaseUrl(input.baseUrl);
  const creator = input.creator || {};
  const profile = input.profile || {};
  const handle = creatorPublicSlug(creator);
  if (!handle) throw new Error("A valid public creator handle is required.");

  const isRoMiNoir = handle.toLowerCase() === "romi.noir";
  const displayName = isRoMiNoir ? "RoMi Noir" : (String(creator.displayName || handle).trim().slice(0, 120) || handle);
  const bio = String(profile.bio || "").trim().slice(0, 500);
  const description = bio || (isRoMiNoir ? "RoMi Noir is an artist, developer and creator of RIZORA." : `${displayName} is a creator on RIZORA.`);
  const pageTitle = isRoMiNoir ? "RoMi Noir — Artist, Developer & RIZORA Creator" : `${displayName} (@${handle}) | RIZORA`;
  const canonical = `${base}/creator/${encodeURIComponent(handle)}`;
  const avatar = safeAvatarUrl(creator.avatarUrl || profile.avatarUrl, base);
  const suppliedStats = input.stats && typeof input.stats === "object" ? input.stats : {};
  const stats = {
    posts: Math.max(0, Number(suppliedStats.posts != null ? suppliedStats.posts : creator.posts) || 0),
    followers: Math.max(0, Number(suppliedStats.followers != null ? suppliedStats.followers : creator.followers) || 0),
    following: Math.max(0, Number(suppliedStats.following != null ? suppliedStats.following : creator.following) || 0),
    likes: Math.max(0, Number(suppliedStats.likes != null ? suppliedStats.likes : creator.likes) || 0)
  };
  const posts = Array.isArray(input.posts) ? input.posts.slice(0, 24) : [];
  const postMarkup = posts.length ? posts.map(post => {
    const media = safeAvatarUrl(post.mediaUrl, base);
    const mime = String(post.mimeType || "").toLowerCase();
    let mediaMarkup = "";
    if (media && (mime.startsWith("video/") || /\.(mp4|webm|mov)(?:[?#]|$)/i.test(media))) {
      mediaMarkup = `<video controls playsinline preload="metadata" src="${escapeHtml(media)}"></video>`;
    } else if (media && (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg)(?:[?#]|$)/i.test(media))) {
      mediaMarkup = `<audio controls preload="none" src="${escapeHtml(media)}"></audio>`;
    } else if (media) {
      mediaMarkup = `<img loading="lazy" src="${escapeHtml(media)}" alt="Creator post">`;
    }
    return `<article class="public-post">${mediaMarkup}<p>${escapeHtml(String(post.text || "").slice(0, 2000))}</p><time>${escapeHtml(post.createdAt ? new Date(post.createdAt).toLocaleDateString("en-US") : "")}</time></article>`;
  }).join("") : '<p class="posts-empty">No public posts yet.</p>';
  const verified = creator.verified === true || creator.verificationStatus === "verified";
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: displayName,
    alternateName: isRoMiNoir ? ["Ajiboye Hallelujah Oluwaromi", "romi.noir", "@romi.noir"] : `@${handle}`,
    url: canonical,
    description
  };
  if (avatar) person.image = avatar;

  const htmlJson = JSON.stringify(person).replace(/</g, "\\u003c");
  const avatarMarkup = avatar
    ? `<img class="avatar" src="${escapeHtml(avatar)}" alt="${escapeHtml(displayName)}" width="112" height="112">`
    : `<div class="avatar avatar-placeholder" aria-hidden="true">${escapeHtml(displayName.slice(0, 1).toUpperCase())}</div>`;
  const verifiedMarkup = verified ? '<span class="verified" aria-label="Verified creator">Verified</span>' : "";
  const bioMarkup = bio ? `<p class="bio">${escapeHtml(bio)}</p>` : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="RIZORA">
<meta property="og:title" content="${escapeHtml(pageTitle)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}">
${avatar ? `<meta property="og:image" content="${escapeHtml(avatar)}">` : ""}
<meta name="twitter:card" content="${avatar ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${escapeHtml(pageTitle)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<script type="application/ld+json">${htmlJson}</script>
<style>
:root{color-scheme:light dark;--ink:#ffffff;--surface:#f6f4fa;--text:#17131f;--muted:#625d6d;--gold:#8558e8;--line:#e5e0ed}@media(prefers-color-scheme:dark){:root{--ink:#0f0d14;--surface:#191520;--text:#f7f4fc;--muted:#aaa2b5;--line:#342d40}}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--text);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header,main,footer{width:min(100% - 36px,760px);margin-inline:auto}header{padding:26px 0;border-bottom:1px solid var(--line)}
.brand{color:var(--text);font-size:14px;font-weight:750;letter-spacing:.22em;text-decoration:none}main{padding:64px 0 72px}
.card{padding:36px;border:1px solid var(--line);border-radius:20px;background:var(--surface)}.avatar{display:block;width:112px;height:112px;border-radius:50%;object-fit:cover;border:1px solid var(--line)}
.avatar-placeholder{display:grid;place-items:center;background:var(--surface);color:var(--gold);font-size:36px;font-weight:700}.identity{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:26px}
h1{margin:0;font-size:clamp(28px,5vw,42px);line-height:1.15}.handle{margin:6px 0 0;color:var(--muted)}.verified{padding:4px 9px;border:1px solid var(--gold);border-radius:999px;color:var(--gold);font-size:12px;font-weight:650}
.bio{margin:24px 0 0;white-space:pre-wrap;color:#dedbd5}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:30px;padding-top:22px;border-top:1px solid var(--line);color:var(--muted);text-align:center}.stats span{display:grid;gap:2px}.stats strong{color:var(--text);font-size:20px}.public-posts{margin-top:32px}.public-posts h2{font-size:20px}.public-post-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.public-post{min-width:0;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}.public-post img,.public-post video{display:block;width:100%;max-height:260px;object-fit:cover;border-radius:9px}.public-post audio{width:100%}.public-post p{overflow-wrap:anywhere;white-space:pre-wrap}.public-post time,.posts-empty{color:var(--muted);font-size:12px}@media(max-width:560px){.stats{gap:4px}.stats strong{font-size:17px}.public-post-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
footer{padding:22px 0 30px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}footer a{color:var(--gold)}
@media(max-width:560px){main{padding:36px 0}.card{padding:25px}}
</style>
</head>
<body>
<header><a class="brand" href="${escapeHtml(base)}/">RIZORA</a></header>
<main><article class="card" itemscope itemtype="https://schema.org/Person">
${avatarMarkup}<div class="identity"><h1 itemprop="name">${escapeHtml(displayName)}</h1>${verifiedMarkup}</div>
<p class="handle" itemprop="alternateName">@${escapeHtml(handle)}</p>${bioMarkup}
<div class="stats" aria-label="Creator statistics"><span><strong>${stats.posts.toLocaleString("en-US")}</strong> posts</span><span><strong>${stats.followers.toLocaleString("en-US")}</strong> followers</span><span><strong>${stats.following.toLocaleString("en-US")}</strong> following</span><span><strong>${stats.likes.toLocaleString("en-US")}</strong> likes</span></div>
<section class="public-posts"><h2>Posts</h2><div class="public-post-grid">${postMarkup}</div></section>
</article></main>
<footer>© 2026 RIZORA. All rights reserved. Owned by RoMi Noir.</footer>
</body>
</html>`;
}

module.exports = {
  buildCreatorSitemap,
  creatorPublicSlug,
  renderCreatorProfilePage
};
