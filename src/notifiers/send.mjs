import {
  formatSlackMessage,
  formatDiscordMessage,
  formatTelegramMessage
} from "./formatters.mjs";

export async function dispatchAlerts({ event, summary, channels, dryRun = true, fetchImpl = fetch }) {
  const results = [];
  for (const channel of channels) {
    if (!channel.enabled || !channel.target) continue;

    if (dryRun) {
      results.push({
        channelId: channel.id,
        channelKind: channel.kind,
        status: "dry_run",
        detail: `Simulated send to ${channel.label}`
      });
      continue;
    }

    try {
      if (channel.kind === "slack") {
        const body = formatSlackMessage(event, summary);
        const res = await fetchImpl(channel.target, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`Slack HTTP ${res.status}`);
        results.push({ channelId: channel.id, channelKind: channel.kind, status: "sent", detail: `HTTP ${res.status}` });
      } else if (channel.kind === "discord") {
        const body = formatDiscordMessage(event, summary);
        const res = await fetchImpl(channel.target, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`Discord HTTP ${res.status}`);
        results.push({ channelId: channel.id, channelKind: channel.kind, status: "sent", detail: `HTTP ${res.status}` });
      } else if (channel.kind === "telegram") {
        const token = channel.extra?.botToken;
        if (!token) throw new Error("Missing Telegram botToken");
        const payload = { chat_id: channel.target, ...formatTelegramMessage(event, summary) };
        const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
        results.push({ channelId: channel.id, channelKind: channel.kind, status: "sent", detail: `HTTP ${res.status}` });
      } else if (channel.kind === "email") {
        const apiKey = channel.extra?.resendApiKey;
        const from = channel.extra?.from || "alerts@pingmrr.local";
        if (!apiKey) throw new Error("Missing Resend API key");
        const slackText = formatSlackMessage(event, summary).text;
        const res = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            from,
            to: [channel.target],
            subject: slackText,
            text: slackText
          })
        });
        if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
        results.push({ channelId: channel.id, channelKind: channel.kind, status: "sent", detail: `HTTP ${res.status}` });
      }
    } catch (err) {
      results.push({
        channelId: channel.id,
        channelKind: channel.kind,
        status: "failed",
        detail: err instanceof Error ? err.message : String(err)
      });
    }
  }
  return results;
}
