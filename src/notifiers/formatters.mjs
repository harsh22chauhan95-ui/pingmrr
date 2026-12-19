const PROVIDER_LABELS = {
  stripe: "Stripe",
  lemonsqueezy: "Lemon Squeezy",
  polar: "Polar",
  dodo: "Dodo Payments",
  paddle: "Paddle",
  razorpay: "Razorpay"
};

const EVENT_META = {
  new_subscription: { label: "New Subscription", tag: "NEW", color: 0x10b981, sign: "+" },
  upgrade: { label: "Plan Upgrade", tag: "UPGRADE", color: 0x3b82f6, sign: "+" },
  renewal: { label: "Renewal Paid", tag: "RENEWAL", color: 0x06b6d4, sign: "+" },
  payment_failed: { label: "Failed Payment", tag: "ACTION NEEDED", color: 0xef4444, sign: "!" },
  subscription_cancelled: { label: "Cancellation", tag: "CHURN", color: 0xf59e0b, sign: "-" },
  other: { label: "Billing Event", tag: "EVENT", color: 0x64748b, sign: "" }
};

export function formatMoney(amountCents, currency = "USD") {
  const value = Number(amountCents || 0) / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: String(currency || "USD").toUpperCase(),
      maximumFractionDigits: value % 1 === 0 ? 0 : 2
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

export function buildRecoveryEmailDraft(event) {
  const firstName = (event.customerName || "").trim().split(" ")[0] || "there";
  const amount = formatMoney(event.amountCents, event.currency);
  const link = event.invoiceUrl || "https://your-app.com/billing";
  const providerName = PROVIDER_LABELS[event.provider] || event.provider;
  return {
    to: event.customerEmail || "customer@example.com",
    subject: `Quick heads-up on your ${event.productName} payment (${amount})`,
    body: [
      `Hi ${firstName},`,
      ``,
      `Just a quick heads-up — your recent ${amount} renewal for ${event.productName} (${event.planName}) via ${providerName} didn't go through.`,
      ``,
      `You can update your card or retry the payment in 10 seconds here:`,
      `${link}`,
      ``,
      `No rush, your workspace stays active while we give it a couple of days. Reply to this email if you hit any snag.`,
      ``,
      `Best,`,
      `Founder`
    ].join("\n")
  };
}

export function formatSlackMessage(event, summary = null) {
  const meta = EVENT_META[event.eventType] || EVENT_META.other;
  const provider = PROVIDER_LABELS[event.provider] || event.provider;
  const amt = formatMoney(event.amountCents, event.currency);
  const mrrLine = summary ? ` | Total MRR: *${formatMoney(summary.totalMrrCents, "USD")}*` : "";
  const recoveryLine =
    event.eventType === "payment_failed"
      ? `\nRecover now: ${event.invoiceUrl || "Open provider dashboard"} (${event.customerEmail || "no email"})`
      : "";

  return {
    text: `[${meta.tag}] ${provider} · ${meta.label}: ${amt} — ${event.productName}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text:
            `*${meta.tag} · ${meta.label}* (${provider})\n` +
            `*${event.productName}* — ${event.planName} (*${meta.sign}${amt}/${event.interval}*)\n` +
            `Customer: ${event.customerName || "Customer"} (${event.customerEmail || "hidden"})${event.country ? ` · ${event.country}` : ""}` +
            mrrLine +
            recoveryLine
        }
      }
    ]
  };
}

export function formatDiscordMessage(event, summary = null) {
  const meta = EVENT_META[event.eventType] || EVENT_META.other;
  const provider = PROVIDER_LABELS[event.provider] || event.provider;
  const amt = formatMoney(event.amountCents, event.currency);
  const fields = [
    { name: "Provider", value: provider, inline: true },
    { name: "Amount", value: `${meta.sign}${amt}/${event.interval}`, inline: true },
    { name: "Customer", value: event.customerEmail || "hidden", inline: true }
  ];
  if (summary) {
    fields.push({ name: "Total MRR", value: formatMoney(summary.totalMrrCents, "USD"), inline: true });
  }
  if (event.eventType === "payment_failed" && event.invoiceUrl) {
    fields.push({ name: "Recovery Link", value: event.invoiceUrl, inline: false });
  }
  return {
    username: "PingMRR",
    embeds: [
      {
        title: `${meta.tag} · ${meta.label} — ${event.productName}`,
        description: `Plan: **${event.planName}**`,
        color: meta.color,
        fields,
        timestamp: event.occurredAt
      }
    ]
  };
}

export function formatTelegramMessage(event, summary = null) {
  const meta = EVENT_META[event.eventType] || EVENT_META.other;
  const provider = PROVIDER_LABELS[event.provider] || event.provider;
  const amt = formatMoney(event.amountCents, event.currency);
  const lines = [
    `<b>${meta.tag} · ${meta.label}</b> (${provider})`,
    `${event.productName} — ${event.planName}`,
    `Amount: <b>${meta.sign}${amt}/${event.interval}</b>`,
    `Customer: ${event.customerName || "Customer"} (${event.customerEmail || "hidden"})`
  ];
  if (summary) {
    lines.push(`Total MRR: <b>${formatMoney(summary.totalMrrCents, "USD")}</b>`);
  }
  if (event.eventType === "payment_failed" && event.invoiceUrl) {
    lines.push(`Recover: ${event.invoiceUrl}`);
  }
  return { parse_mode: "HTML", text: lines.join("\n") };
}

export function formatDailyDigest(summary, events = []) {
  const recentFailed = events.filter((e) => e.eventType === "payment_failed" && !e.recovered);
  const lines = [
    `Daily Revenue Digest — ${new Date().toISOString().slice(0, 10)}`,
    `Total MRR: ${formatMoney(summary.totalMrrCents, "USD")} (Net delta: ${summary.netMrrDeltaCents >= 0 ? "+" : ""}${formatMoney(summary.netMrrDeltaCents, "USD")})`,
    `New MRR: +${formatMoney(summary.newMrrCents, "USD")} (${summary.newCount}) | Churned: -${formatMoney(summary.churnedMrrCents, "USD")} (${summary.cancelCount})`,
    `Failed Payments at Risk: ${formatMoney(summary.failedAtRiskCents, "USD")} (${recentFailed.length} to recover)`,
    ``,
    `Breakdown by Provider:`
  ];
  for (const row of summary.byProvider) {
    const label = PROVIDER_LABELS[row.provider] || row.provider;
    lines.push(
      `• ${label}: +${formatMoney(row.newMrrCents, "USD")} new · -${formatMoney(row.churnedMrrCents, "USD")} churn · ${formatMoney(row.failedAtRiskCents, "USD")} failed`
    );
  }
  return {
    text: lines.join("\n"),
    lines
  };
}
