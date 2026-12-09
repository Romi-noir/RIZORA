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

function normalizedLoginHandle(value) {
  return String(value || "").trim().toLowerCase().replace(/^@+/, "");
}

function findAuthUserByIdentifier(users, identifier) {
  const list = Array.isArray(users) ? users : [];
  const raw = String(identifier || "").trim();
  if (!raw) return null;

  if (raw.includes("@") && !raw.startsWith("@")) {
    const email = raw.toLowerCase();
    return list.find(user => String(user && user.email || "").trim().toLowerCase() === email) || null;
  }

  if (/^\\+[1-9]\\d{7,14}$/.test(raw)) {
    return list.find(user => String(user && (user.phoneNormalized || user.phone) || "").trim() === raw) || null;
  }

  const handle = normalizedLoginHandle(raw);
  if (!handle) return null;
  const internal = list.find(user => normalizedLoginHandle(user && user.username) === handle);
  if (internal) return internal;
  const matches = list.filter(user => normalizedLoginHandle(user && user.publicUsername) === handle);
  return matches.length === 1 ? matches[0] : null;
}

module.exports = { authContactForUser, findAuthUserByIdentifier, normalizedLoginHandle };

