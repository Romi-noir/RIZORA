"use strict";

const crypto = require("node:crypto");

function parseMetadata(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

/* Validate a provider transaction against its locally-created RIZORA order. */
function validatePaystackPayment(data, payment) {
  if (!data || !payment) return false;

  const expectedNaira = Number(
    payment.amountNaira != null ? payment.amountNaira :
    payment.amount != null ? payment.amount :
    payment.priceNaira
  );
  const actualKobo = Number(data.amount);
  const expectedReference = String(payment.reference || "").trim();
  const actualReference = String(data.reference || "").trim();
  const expectedCurrency = String(payment.currency || "NGN").trim().toUpperCase();
  const actualCurrency = String(data.currency || "").trim().toUpperCase();

  if (!expectedReference || actualReference !== expectedReference) return false;
  if (!Number.isFinite(expectedNaira) || expectedNaira <= 0) return false;
  if (!Number.isFinite(actualKobo) || actualKobo !== Math.round(expectedNaira * 100)) return false;
  if (!expectedCurrency || actualCurrency !== expectedCurrency) return false;

  const metadata = parseMetadata(data.metadata);
  const expectedOwner = String(payment.userId || payment.buyerId || payment.memberId || "").trim();
  const metadataOwner = String(metadata.userId || metadata.buyerId || metadata.memberId || "").trim();
  if (expectedOwner && metadataOwner && expectedOwner !== metadataOwner) return false;

  const expectedPlan = String(payment.plan || "").trim();
  const metadataPlan = String(metadata.plan || "").trim();
  if (expectedPlan && metadataPlan && expectedPlan !== metadataPlan) return false;

  return true;
}

function verifyPaystackSignature(rawBody, signature, secret) {
  const suppliedHex = String(signature || "").trim();
  const secretValue = String(secret || "");
  if (!secretValue || !/^[a-f0-9]{128}$/i.test(suppliedHex)) return false;

  const expected = crypto.createHmac("sha512", secretValue)
    .update(String(rawBody == null ? "" : rawBody), "utf8")
    .digest();
  const supplied = Buffer.from(suppliedHex, "hex");
  return supplied.length === expected.length &&
    crypto.timingSafeEqual(supplied, expected);
}

module.exports = {
  validatePaystackPayment,
  verifyPaystackSignature
};
