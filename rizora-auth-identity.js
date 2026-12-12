"use strict";

function authContactForUser(user) {
  if (!user) return null;
  const email = String(user.email || "").trim().toLowerCase();
  const phone = String(user.phoneNormalized || user.phone || "").trim();
  if (email && user.emailVerified !== false) return { email, phone: "" };
  if (phone && user.phoneVerified === true) return { email: "", phone };
  if (email) return { email, phone: "" };
  if (phone) return { email: "", phone };
  return null;
}

function authProviderIdentityMatchesUser(providerUser, identity) {
  if (!providerUser || !identity) return false;
  if (identity.email) {
    return String(providerUser.email || "").trim().toLowerCase() === String(identity.email).trim().toLowerCase();
  }
  if (identity.phone) {
    return String(providerUser.phone || "").trim() === String(identity.phone).trim();
  }
  return false;
}

module.exports = { authContactForUser, authProviderIdentityMatchesUser };
