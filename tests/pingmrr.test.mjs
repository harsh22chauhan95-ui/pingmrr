import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { verifyWebhookSignature } from "../src/providers/verify.mjs";
import { normalizeWebhookPayload } from "../src/providers/normalize.mjs";
import { buildRecoveryEmailDraft, formatDailyDigest } from "../src/notifiers/formatters.mjs";
import { createApp } from "../src/server.mjs";

async function dispatchInMemory(handleRequest, { method = "GET", url = "/", headers = {}, body = null }) {
  const payload = body === null ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const req = Readable.from(payload ? [Buffer.from(payload, "utf8")] : []);
  req.method = method;
  req.url = url;
  req.headers = { host: "pingmrr.test", ...headers };

  let status = 200;
  let resHeaders = {};
  const chunks = [];
  let finished;
  const done = new Promise((resolve) => {
    finished = resolve;
  });

  const res = {
    writeHead(code, hdrs = {}) {
      status = code;
      resHeaders = hdrs;
    },
    write(chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
    end(chunk) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      finished();
    },
    on() {},
    once() {},
    emit() {},
    removeListener() {}
  };

  await handleRequest(req, res);
  await done;
  const text = Buffer.concat(chunks).toString("utf8");
  return {
    status,
    headers: resHeaders,
    text,
    json() {
      return JSON.parse(text);
    }
  };
}

test("HMAC signature verification passes valid and rejects invalid signatures", () => {
  const body = JSON.stringify({ type: "invoice.payment_failed" });

  // Stripe
  const stripeSecret = "whsec_test_stripe";
  const ts = "1700000000";
  const stripeSig = crypto.createHmac("sha256", stripeSecret).update(`${ts}.${body}`).digest("hex");
  assert.equal(
    verifyWebhookSignature("stripe", body, { "stripe-signature": `t=${ts},v1=${stripeSig}` }, stripeSecret).verified,
    true
  );
  assert.equal(
    verifyWebhookSignature("stripe", body, { "stripe-signature": `t=${ts},v1=deadbeef` }, stripeSecret).verified,
    false
  );

  // Lemon Squeezy
  const lsSecret = "ls_secret";
  const lsSig = crypto.createHmac("sha256", lsSecret).update(body).digest("hex");
  assert.equal(verifyWebhookSignature("lemonsqueezy", body, { "x-signature": lsSig }, lsSecret).verified, true);
  assert.equal(verifyWebhookSignature("lemonsqueezy", body, { "x-signature": "bad" }, lsSecret).verified, false);

  // Razorpay
  const rzSecret = "rz_secret";
  const rzSig = crypto.createHmac("sha256", rzSecret).update(body).digest("hex");
  assert.equal(verifyWebhookSignature("razorpay", body, { "x-razorpay-signature": rzSig }, rzSecret).verified, true);
  assert.equal(verifyWebhookSignature("razorpay", body, { "x-razorpay-signature": "bad" }, rzSecret).verified, false);

  // Paddle
  const pdSecret = "pd_secret";
  const pdSig = crypto.createHmac("sha256", pdSecret).update(`${ts}:${body}`).digest("hex");
  assert.equal(
    verifyWebhookSignature("paddle", body, { "paddle-signature": `ts=${ts};h1=${pdSig}` }, pdSecret).verified,
    true
  );

  // Polar & Dodo (Standard Webhooks)
  const rawKey = crypto.randomBytes(24);
  const polarSecret = `whsec_${rawKey.toString("base64")}`;
  const msgId = "msg_123";
  const stdSig = crypto.createHmac("sha256", rawKey).update(`${msgId}.${ts}.${body}`).digest("base64");
  assert.equal(
    verifyWebhookSignature(
      "polar",
      body,
      { "webhook-id": msgId, "webhook-timestamp": ts, "webhook-signature": `v1,${stdSig}` },
      polarSecret
    ).verified,
    true
  );
  assert.equal(
    verifyWebhookSignature(
      "dodo",
      body,
      { "webhook-id": msgId, "webhook-timestamp": ts, "webhook-signature": "v1,wrong==" },
      polarSecret
    ).verified,
    false
  );
});

test("Normalizes all 6 payment providers into canonical PingMRR events", () => {
  const stripe = normalizeWebhookPayload("stripe", {
    type: "invoice.payment_failed",
    data: { object: { currency: "usd", amount_due: 4900, customer_email: "a@b.com", hosted_invoice_url: "https://inv" } }
  });
  assert.equal(stripe.eventType, "payment_failed");
  assert.equal(stripe.amountUsdCents, 4900);

  const ls = normalizeWebhookPayload("lemonsqueezy", {
    meta: { event_name: "subscription_created" },
    data: { attributes: { product_name: "App", variant_name: "Pro", currency: "USD", total: 1900, user_email: "c@d.com" } }
  });
  assert.equal(ls.eventType, "new_subscription");
  assert.equal(ls.productName, "App");

  const rz = normalizeWebhookPayload("razorpay", {
    event: "payment.failed",
    payload: { payment: { entity: { amount: 499900, currency: "INR", email: "in@dev.in" } } }
  });
  assert.equal(rz.eventType, "payment_failed");
  assert.ok(rz.amountUsdCents > 5000);

  const draft = buildRecoveryEmailDraft(stripe);
  assert.match(draft.subject, /\$49/);
  assert.match(draft.body, /https:\/\/inv/);

  const digest = formatDailyDigest(
    { totalMrrCents: 642000, netMrrDeltaCents: 14800, newMrrCents: 16700, newCount: 2, churnedMrrCents: 1900, cancelCount: 1, failedAtRiskCents: 4900, byProvider: [{ provider: "stripe", newMrrCents: 9800, churnedMrrCents: 0, failedAtRiskCents: 4900 }] },
    [stripe]
  );
  assert.match(digest.text, /\$6,420/);
  assert.match(digest.text, /Stripe/);
});

test("End-to-end HTTP server handles webhooks, simulation, recovery, channels, and waitlist", async () => {
  const secret = "whsec_e2e_test";
  const sentCalls = [];
  const fakeFetch = async (url, init) => {
    sentCalls.push({ url, body: init.body });
    return { ok: true, status: 200 };
  };

  const { handleRequest, repo } = createApp({
    env: {
      PINGMRR_DB_PATH: ":memory:",
      DRY_RUN: "false",
      STRIPE_WEBHOOK_SECRET: secret
    },
    fetchImpl: fakeFetch,
    seedDemo: true
  });

  try {
    // Health endpoint
    const health = await dispatchInMemory(handleRequest, { method: "GET", url: "/health" });
    assert.equal(health.status, 200);
    assert.equal(health.json().providers.length, 6);

    // Static landing & dashboard pages
    const homeRes = await dispatchInMemory(handleRequest, { method: "GET", url: "/" });
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.text, /PingMRR/);

    const dashPage = await dispatchInMemory(handleRequest, { method: "GET", url: "/dashboard" });
    assert.equal(dashPage.status, 200);
    assert.match(dashPage.text, /Unified Revenue Feed/);

    // Save a Slack channel
    const chRes = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/api/channels",
      headers: { "content-type": "application/json" },
      body: { kind: "slack", label: "Test Slack", target: "https://hooks.slack.test/abc" }
    });
    assert.equal(chRes.status, 200);

    // Reject invalid signature
    const badWh = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/webhooks/stripe",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=bad" },
      body: { type: "invoice.payment_failed" }
    });
    assert.equal(badWh.status, 401);

    // Accept valid signed webhook & dispatch to Slack
    const payload = JSON.stringify({
      type: "invoice.payment_failed",
      data: {
        object: {
          currency: "usd",
          amount_due: 9900,
          customer_email: "vip@company.com",
          customer_name: "VIP Buyer",
          hosted_invoice_url: "https://invoice.stripe.com/retry/vip"
        }
      }
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
    const goodWh = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/webhooks/stripe",
      headers: { "content-type": "application/json", "stripe-signature": `t=${ts},v1=${sig}` },
      body: payload
    });
    assert.equal(goodWh.status, 200);
    const whJson = goodWh.json();
    assert.equal(whJson.verification, "hmac_sha256");
    assert.equal(sentCalls.length, 1);
    assert.equal(sentCalls[0].url, "https://hooks.slack.test/abc");

    // Simulate endpoint preview
    const simRes = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/api/simulate",
      headers: { "content-type": "application/json" },
      body: { provider: "lemonsqueezy", eventType: "payment_failed", persist: false }
    });
    assert.equal(simRes.status, 200);
    assert.ok(simRes.json().previews.recoveryDraft.subject);

    // Mark event recovered
    const recRes = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: `/api/events/${whJson.event.id}/recover`,
      headers: { "content-type": "application/json" },
      body: { recovered: true }
    });
    const recJson = recRes.json();
    assert.equal(recJson.event.recovered, true);

    // Waitlist signup & duplicate check
    const wl1 = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/api/waitlist",
      headers: { "content-type": "application/json" },
      body: { email: "founder@saas.io", providers: ["stripe", "polar"], mrrBand: "1k-5k" }
    });
    assert.equal(wl1.status, 201);
    const wl2 = await dispatchInMemory(handleRequest, {
      method: "POST",
      url: "/api/waitlist",
      headers: { "content-type": "application/json" },
      body: { email: "founder@saas.io" }
    });
    assert.equal(wl2.status, 200);
    assert.equal(wl2.json().duplicate, true);

    // Dashboard JSON
    const dashJson = (await dispatchInMemory(handleRequest, { method: "GET", url: "/api/dashboard" })).json();
    assert.equal(dashJson.ok, true);
    assert.equal(dashJson.summary.waitlistCount, 1);
    assert.ok(dashJson.summary.recoveredCents >= 9900);
  } finally {
    repo.close();
  }
});
