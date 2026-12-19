import { verifyWebhookSignature } from "./verify.mjs";
import { normalizeWebhookPayload } from "./normalize.mjs";
import { SUPPORTED_PROVIDERS } from "../config.mjs";

const PROVIDER_IDS = new Set(SUPPORTED_PROVIDERS.map((p) => p.id));

export function isSupportedProvider(provider) {
  return PROVIDER_IDS.has(String(provider || "").toLowerCase());
}

export function processIncomingWebhook({ provider, rawBody, headers, secret }) {
  const cleanProvider = String(provider || "").toLowerCase();
  if (!isSupportedProvider(cleanProvider)) {
    return { ok: false, status: 404, error: `Unsupported provider: ${cleanProvider}` };
  }

  const verification = verifyWebhookSignature(cleanProvider, rawBody, headers, secret);
  if (!verification.verified) {
    return { ok: false, status: 401, error: verification.reason || "Invalid signature" };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody || "{}");
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body" };
  }

  const event = normalizeWebhookPayload(cleanProvider, parsed);
  return {
    ok: true,
    status: 200,
    verification,
    event,
    rawPayload: parsed
  };
}
