const FX_TO_USD = {
  USD: 1,
  EUR: 1.09,
  GBP: 1.27,
  INR: 0.0119,
  CAD: 0.72,
  AUD: 0.65
};

export function toUsdCents(amountCents, currency = "USD") {
  const code = String(currency || "USD").toUpperCase();
  const rate = FX_TO_USD[code] ?? 1;
  return Math.round(Number(amountCents || 0) * rate);
}

function normalizeInterval(raw) {
  const val = String(raw || "month").toLowerCase();
  if (val.includes("year") || val.includes("annual")) return "year";
  return "month";
}

function pickProductName(payload, fallback = "SaaS App") {
  return (
    payload?.productName ||
    payload?.product_name ||
    payload?.data?.attributes?.product_name ||
    payload?.data?.product?.name ||
    payload?.metadata?.product_name ||
    fallback
  );
}

export function normalizeWebhookPayload(provider, payload = {}) {
  const now = new Date().toISOString();

  if (provider === "stripe") {
    const rawType = payload.type || "unknown";
    const obj = payload.data?.object || {};
    const currency = String(obj.currency || "usd").toUpperCase();
    const amountCents = Number(
      obj.amount_due ?? obj.amount_paid ?? obj.plan?.amount ?? obj.items?.data?.[0]?.price?.unit_amount ?? 0
    );
    let eventType = "other";
    if (rawType === "customer.subscription.created") eventType = "new_subscription";
    else if (rawType === "customer.subscription.updated") eventType = "upgrade";
    else if (rawType === "customer.subscription.deleted") eventType = "subscription_cancelled";
    else if (rawType === "invoice.payment_failed") eventType = "payment_failed";
    else if (rawType === "invoice.paid" || rawType === "invoice.payment_succeeded") eventType = "renewal";

    return {
      provider: "stripe",
      eventType,
      rawEventName: rawType,
      productName: obj.metadata?.product_name || "Core SaaS (Stripe)",
      planName: obj.lines?.data?.[0]?.description || obj.plan?.nickname || obj.items?.data?.[0]?.price?.nickname || "Pro",
      interval: normalizeInterval(obj.plan?.interval || obj.items?.data?.[0]?.price?.recurring?.interval),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: obj.customer_email || obj.email || "",
      customerName: obj.customer_name || obj.name || "",
      country: obj.customer_address?.country || obj.metadata?.country || "",
      invoiceUrl: obj.hosted_invoice_url || obj.invoice_pdf || "",
      occurredAt: obj.created ? new Date(obj.created * 1000).toISOString() : now
    };
  }

  if (provider === "lemonsqueezy") {
    const rawType = payload.meta?.event_name || payload.type || "unknown";
    const attrs = payload.data?.attributes || {};
    const currency = String(attrs.currency || "USD").toUpperCase();
    const amountCents = Number(attrs.total ?? attrs.subtotal ?? attrs.first_subscription_item?.price ?? 0);
    let eventType = "other";
    if (rawType === "subscription_created") eventType = "new_subscription";
    else if (rawType === "subscription_updated") eventType = "upgrade";
    else if (rawType === "subscription_cancelled" || rawType === "subscription_expired") eventType = "subscription_cancelled";
    else if (rawType === "subscription_payment_failed") eventType = "payment_failed";
    else if (rawType === "subscription_payment_success" || rawType === "order_created") eventType = "renewal";

    return {
      provider: "lemonsqueezy",
      eventType,
      rawEventName: rawType,
      productName: attrs.product_name || "Lemon Squeezy Product",
      planName: attrs.variant_name || "Starter",
      interval: normalizeInterval(attrs.billing_anchor_interval || attrs.variant_name),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: attrs.user_email || "",
      customerName: attrs.user_name || "",
      country: attrs.country || "",
      invoiceUrl: attrs.urls?.receipt || attrs.urls?.update_payment_method || "",
      occurredAt: attrs.created_at || now
    };
  }

  if (provider === "polar") {
    const rawType = payload.type || "unknown";
    const data = payload.data || {};
    const currency = String(data.currency || "USD").toUpperCase();
    const amountCents = Number(data.amount ?? data.price?.price_amount ?? 0);
    let eventType = "other";
    if (rawType === "subscription.created" || rawType === "subscription.active") eventType = "new_subscription";
    else if (rawType === "subscription.updated") eventType = "upgrade";
    else if (rawType === "subscription.canceled" || rawType === "subscription.revoked") eventType = "subscription_cancelled";
    else if (rawType === "order.payment_failed" || rawType === "subscription.past_due") eventType = "payment_failed";
    else if (rawType === "order.paid" || rawType === "order.created") eventType = "renewal";

    return {
      provider: "polar",
      eventType,
      rawEventName: rawType,
      productName: pickProductName(payload, "Polar SaaS"),
      planName: data.price?.name || data.product?.name || "Pro",
      interval: normalizeInterval(data.recurring_interval || data.price?.recurring_interval),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: data.customer?.email || data.user?.email || "",
      customerName: data.customer?.name || data.user?.public_name || "",
      country: data.customer?.billing_address?.country || "",
      invoiceUrl: data.invoice_url || "",
      occurredAt: data.created_at || now
    };
  }

  if (provider === "dodo") {
    const rawType = payload.type || "unknown";
    const data = payload.data || {};
    const currency = String(data.currency || "USD").toUpperCase();
    const amountCents = Number(data.total_amount ?? data.recurring_pre_tax_amount ?? data.amount ?? 0);
    let eventType = "other";
    if (rawType === "subscription.active" || rawType === "subscription.created") eventType = "new_subscription";
    else if (rawType === "subscription.plan_changed") eventType = "upgrade";
    else if (rawType === "subscription.cancelled" || rawType === "subscription.failed") eventType = "subscription_cancelled";
    else if (rawType === "payment.failed") eventType = "payment_failed";
    else if (rawType === "payment.succeeded" || rawType === "subscription.renewed") eventType = "renewal";

    return {
      provider: "dodo",
      eventType,
      rawEventName: rawType,
      productName: data.product_name || "Dodo Product",
      planName: data.plan_name || "Growth",
      interval: normalizeInterval(data.payment_frequency_interval),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: data.customer?.email || "",
      customerName: data.customer?.name || "",
      country: data.billing?.country || "",
      invoiceUrl: data.invoice_url || data.payment_link || "",
      occurredAt: payload.timestamp || now
    };
  }

  if (provider === "paddle") {
    const rawType = payload.event_type || payload.type || "unknown";
    const data = payload.data || {};
    const currency = String(data.currency_code || data.details?.totals?.currency_code || "USD").toUpperCase();
    const amountCents = Number(
      data.details?.totals?.total ?? data.items?.[0]?.price?.unit_price?.amount ?? 0
    );
    let eventType = "other";
    if (rawType === "subscription.created" || rawType === "subscription.activated") eventType = "new_subscription";
    else if (rawType === "subscription.updated") eventType = "upgrade";
    else if (rawType === "subscription.canceled") eventType = "subscription_cancelled";
    else if (rawType === "transaction.payment_failed" || rawType === "subscription.past_due") eventType = "payment_failed";
    else if (rawType === "transaction.completed" || rawType === "transaction.paid") eventType = "renewal";

    return {
      provider: "paddle",
      eventType,
      rawEventName: rawType,
      productName: data.items?.[0]?.price?.product?.name || "Paddle SaaS",
      planName: data.items?.[0]?.price?.name || data.items?.[0]?.price?.description || "Pro",
      interval: normalizeInterval(data.billing_cycle?.interval),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: data.customer?.email || data.custom_data?.email || "",
      customerName: data.customer?.name || "",
      country: data.address?.country_code || "",
      invoiceUrl: data.checkout?.url || data.invoice_url || "",
      occurredAt: payload.occurred_at || now
    };
  }

  if (provider === "razorpay") {
    const rawType = payload.event || "unknown";
    const payment = payload.payload?.payment?.entity || {};
    const subscription = payload.payload?.subscription?.entity || {};
    const currency = String(payment.currency || subscription.currency || "INR").toUpperCase();
    const amountCents = Number(payment.amount ?? subscription.notes?.amount_paise ?? 0);
    let eventType = "other";
    if (rawType === "subscription.activated" || rawType === "subscription.authenticated") eventType = "new_subscription";
    else if (rawType === "subscription.updated") eventType = "upgrade";
    else if (rawType === "subscription.cancelled" || rawType === "subscription.halted") eventType = "subscription_cancelled";
    else if (rawType === "payment.failed" || rawType === "subscription.pending") eventType = "payment_failed";
    else if (rawType === "subscription.charged" || rawType === "payment.captured") eventType = "renewal";

    return {
      provider: "razorpay",
      eventType,
      rawEventName: rawType,
      productName: subscription.notes?.product_name || payment.notes?.product_name || "Razorpay App",
      planName: subscription.notes?.plan_name || payment.description || "Monthly",
      interval: normalizeInterval(subscription.notes?.interval || "month"),
      amountCents,
      currency,
      amountUsdCents: toUsdCents(amountCents, currency),
      customerEmail: payment.email || subscription.notes?.email || "",
      customerName: payment.notes?.name || "",
      country: "IN",
      invoiceUrl: payment.invoice_id ? `https://dashboard.razorpay.com/app/invoices/${payment.invoice_id}` : "",
      occurredAt: payment.created_at ? new Date(payment.created_at * 1000).toISOString() : now
    };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}
