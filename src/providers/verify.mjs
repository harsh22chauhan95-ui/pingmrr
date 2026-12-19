import crypto from "node:crypto";

function safeEqualHex(expectedHex, providedHex) {
  const a = Buffer.from(String(expectedHex || "").toLowerCase(), "utf8");
  const b = Buffer.from(String(providedHex || "").toLowerCase(), "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseKvHeader(header) {
  const out = {};
  for (const part of String(header || "").split(/[,;]/)) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function verifyWebhookSignature(provider, rawBody, headers, secret) {
  if (!secret) {
    return { verified: true, mode: "unsigned_dev_mode" };
  }

  const h = {};
  for (const [k, v] of Object.entries(headers || {})) {
    h[k.toLowerCase()] = Array.isArray(v) ? v[0] : String(v || "");
  }

  if (provider === "stripe") {
    const kv = parseKvHeader(h["stripe-signature"]);
    if (!kv.t || !kv.v1) return { verified: false, reason: "Missing stripe-signature t/v1" };
    const signed = `${kv.t}.${rawBody}`;
    const expected = crypto.createHmac("sha256", secret).update(signed).digest("hex");
    return safeEqualHex(expected, kv.v1)
      ? { verified: true, mode: "hmac_sha256" }
      : { verified: false, reason: "Invalid Stripe signature" };
  }

  if (provider === "lemonsqueezy") {
    const sig = h["x-signature"];
    if (!sig) return { verified: false, reason: "Missing x-signature" };
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    return safeEqualHex(expected, sig)
      ? { verified: true, mode: "hmac_sha256" }
      : { verified: false, reason: "Invalid Lemon Squeezy signature" };
  }

  if (provider === "razorpay") {
    const sig = h["x-razorpay-signature"];
    if (!sig) return { verified: false, reason: "Missing x-razorpay-signature" };
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    return safeEqualHex(expected, sig)
      ? { verified: true, mode: "hmac_sha256" }
      : { verified: false, reason: "Invalid Razorpay signature" };
  }

  if (provider === "paddle") {
    const kv = parseKvHeader(h["paddle-signature"]);
    if (!kv.ts || !kv.h1) return { verified: false, reason: "Missing paddle-signature ts/h1" };
    const signed = `${kv.ts}:${rawBody}`;
    const expected = crypto.createHmac("sha256", secret).update(signed).digest("hex");
    return safeEqualHex(expected, kv.h1)
      ? { verified: true, mode: "hmac_sha256" }
      : { verified: false, reason: "Invalid Paddle signature" };
  }

  if (provider === "polar" || provider === "dodo") {
    // Standard Webhooks spec (webhook-id.webhook-timestamp.body)
    const msgId = h["webhook-id"] || "";
    const timestamp = h["webhook-timestamp"] || "";
    const sigHeader = h["webhook-signature"] || "";
    if (!msgId || !timestamp || !sigHeader) {
      return { verified: false, reason: "Missing Standard Webhooks headers" };
    }
    const cleanSecret = secret.startsWith("whsec_") ? Buffer.from(secret.slice(6), "base64") : Buffer.from(secret, "utf8");
    const signed = `${msgId}.${timestamp}.${rawBody}`;
    const expectedB64 = crypto.createHmac("sha256", cleanSecret).update(signed).digest("base64");
    const candidates = sigHeader.split(" ").map((item) => item.replace(/^v1,/, "").trim());
    const matched = candidates.some((cand) => {
      const a = Buffer.from(expectedB64, "utf8");
      const b = Buffer.from(cand, "utf8");
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    return matched
      ? { verified: true, mode: "standard_webhooks_hmac" }
      : { verified: false, reason: `Invalid ${provider} webhook signature` };
  }

  return { verified: false, reason: `Unsupported provider: ${provider}` };
}
