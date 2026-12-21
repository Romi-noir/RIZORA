"use strict";

/**
 * Calculate public creator counts from the canonical social records.
 * Account-level counters are cached/legacy fields and may be stale.
 */
function calculateCreatorSocialStats(db, userId) {
  const social = db && db.rzV2 && typeof db.rzV2 === "object" ? db.rzV2 : {};
  const posts = (Array.isArray(social.posts) ? social.posts : []).filter(post =>
    post && post.userId === userId && post.visibility !== "private" && post.deleted !== true
  );
  const publicPostIds = new Set(posts.map(post => post.id));
  const follows = Array.isArray(social.follows) ? social.follows : [];
  const likes = Array.isArray(social.likes) ? social.likes : [];

  return {
    posts: posts.length,
    followers: follows.filter(row => row && row.followingId === userId).length,
    following: follows.filter(row => row && row.followerId === userId).length,
    likes: likes.filter(row => row && publicPostIds.has(row.postId)).length
  };
}

module.exports = { calculateCreatorSocialStats };
