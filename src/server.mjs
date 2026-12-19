import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig, ROOT_DIR, SUPPORTED_PROVIDERS } from "./config.mjs";
import { openDatabase } from "./db.mjs";
import { processIncomingWebhook } from "./providers/index.mjs";
import {
  formatSlackMessage,
  formatDiscordMessage,
  formatTelegramMessage,
  formatDailyDigest,
  buildRecoveryEmailDraft
} from "./notifiers/formatters.mjs";
import { dispatchAlerts } from "./notifiers/send.mjs";
import { buildSimulatedRawPayload } from "./sample-events.mjs";

const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload)
  });
  res.end(payload);
}

function readRawBody(req, maxBytes = 1_048_576) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function seedEnvChannels(repo, defaults) {
  if (repo.listChannels().length > 0) return;
  if (defaults.slackWebhookUrl) {
    repo.upsertChannel({
      id: "ch_slack_default",
      kind: "slack",
      label: "Slack #revenue",
      target: defaults.slackWebhookUrl,
      enabled: true
    });
  }
  if (defaults.discordWebhookUrl) {
    repo.upsertChannel({
      id: "ch_discord_default",
      kind: "discord",
      label: "Discord #alerts",
      target: defaults.discordWebhookUrl,
      enabled: true
    });
  }
  if (defaults.telegramBotToken && defaults.telegramChatId) {
    repo.upsertChannel({
      id: "ch_telegram_default",
      kind: "telegram",
      label: "Telegram Founder Chat",
      target: defaults.telegramChatId,
      enabled: true,
      extra: { botToken: defaults.telegramBotToken }
    });
  }
  if (defaults.resendApiKey && defaults.alertEmailTo) {
    repo.upsertChannel({
      id: "ch_email_default",
      kind: "email",
      label: "Email Digest",
      target: defaults.alertEmailTo,
      enabled: true,
      extra: { resendApiKey: defaults.resendApiKey, from: defaults.alertEmailFrom }
    });
  }
}

export function createApp({ env = process.env, fetchImpl = fetch, seedDemo = true } = {}) {
  const config = loadConfig(env);
  const repo = openDatabase(config.dbPath, { seedDemo });
  seedEnvChannels(repo, config.defaults);

  function maskChannel(ch) {
    return {
      ...ch,
      targetPreview:
        ch.target.length > 26 ? `${ch.target.slice(0, 18)}...${ch.target.slice(-6)}` : ch.target,
      hasBotToken: Boolean(ch.extra?.botToken),
      hasResendApiKey: Boolean(ch.extra?.resendApiKey),
      extra: undefined
    };
  }

  function formatPreviews(event, summary) {
    return {
      slack: formatSlackMessage(event, summary),
      discord: formatDiscordMessage(event, summary),
      telegram: formatTelegramMessage(event, summary),
      recoveryDraft: event.eventType === "payment_failed" ? buildRecoveryEmailDraft(event) : null
    };
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    const method = (req.method || "GET").toUpperCase();

    try {
      // Health check
      if (method === "GET" && pathname === "/health") {
        return sendJson(res, 200, {
          ok: true,
          service: "pingmrr",
          dryRun: config.dryRun,
          providers: SUPPORTED_PROVIDERS.map((p) => p.id)
        });
      }

      // Real multi-MoR webhook ingestion: POST /webhooks/:provider
      const webhookMatch = pathname.match(/^\/webhooks\/([a-z0-9_-]+)$/i);
      if (method === "POST" && webhookMatch) {
        const provider = webhookMatch[1].toLowerCase();
        const rawBody = await readRawBody(req);
        const result = processIncomingWebhook({
          provider,
          rawBody,
          headers: req.headers,
          secret: config.secrets[provider] || ""
        });
        if (!result.ok) {
          return sendJson(res, result.status, { ok: false, error: result.error });
        }

        const saved = repo.insertEvent(result.event, {
          isDemo: false,
          rawPayload: result.rawPayload
        });
        const summary = repo.getSummary();
        const deliveries = await dispatchAlerts({
          event: saved,
          summary,
          channels: repo.listChannels(),
          dryRun: config.dryRun,
          fetchImpl
        });
        for (const d of deliveries) {
          repo.recordDelivery({ eventId: saved.id, ...d });
        }

        return sendJson(res, 200, {
          ok: true,
          verification: result.verification.mode,
          event: saved,
          deliveries
        });
      }

      // Dashboard summary & state
      if (method === "GET" && pathname === "/api/dashboard") {
        const events = repo.listEvents({
          limit: Number(url.searchParams.get("limit") || 50),
          provider: url.searchParams.get("provider") || "",
          eventType: url.searchParams.get("eventType") || ""
        });
        const summary = repo.getSummary();
        const digest = formatDailyDigest(summary, events);
        const webhooks = SUPPORTED_PROVIDERS.map((p) => ({
          ...p,
          webhookUrl: `${config.baseUrl}/webhooks/${p.id}`,
          signatureRequired: Boolean(config.secrets[p.id])
        }));

        return sendJson(res, 200, {
          ok: true,
          dryRun: config.dryRun,
          summary,
          digest,
          webhooks,
          channels: repo.listChannels().map(maskChannel),
          deliveries: repo.listRecentDeliveries(15),
          events: events.map((ev) => ({
            ...ev,
            recoveryDraft: ev.eventType === "payment_failed" ? buildRecoveryEmailDraft(ev) : null
          }))
        });
      }

      // Interactive simulator endpoint (works on landing page + dashboard)
      if (method === "POST" && pathname === "/api/simulate") {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const provider = String(body.provider || "stripe").toLowerCase();
        const eventType = String(body.eventType || "payment_failed").toLowerCase();
        const persist = body.persist !== false;

        const rawPayload = buildSimulatedRawPayload(provider, eventType);
        const result = processIncomingWebhook({
          provider,
          rawBody: JSON.stringify(rawPayload),
          headers: {},
          secret: ""
        });
        if (!result.ok) {
          return sendJson(res, 400, { ok: false, error: result.error });
        }

        let saved = result.event;
        let deliveries = [];
        if (persist) {
          saved = repo.insertEvent(result.event, { isDemo: true, rawPayload });
          const summary = repo.getSummary();
          deliveries = await dispatchAlerts({
            event: saved,
            summary,
            channels: repo.listChannels(),
            dryRun: config.dryRun,
            fetchImpl
          });
          for (const d of deliveries) {
            repo.recordDelivery({ eventId: saved.id, ...d });
          }
          return sendJson(res, 200, {
            ok: true,
            event: saved,
            rawPayload,
            summary,
            previews: formatPreviews(saved, summary),
            deliveries
          });
        }

        const summary = repo.getSummary();
        return sendJson(res, 200, {
          ok: true,
          event: saved,
          rawPayload,
          summary,
          previews: formatPreviews(saved, summary),
          deliveries
        });
      }

      // Toggle failed payment recovered status
      const recoverMatch = pathname.match(/^\/api\/events\/([a-z0-9_-]+)\/recover$/i);
      if (method === "POST" && recoverMatch) {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const updated = repo.markEventRecovered(recoverMatch[1], body.recovered !== false);
        if (!updated) return sendJson(res, 404, { ok: false, error: "Event not found" });
        return sendJson(res, 200, { ok: true, event: updated, summary: repo.getSummary() });
      }

      // Save / update alert channel
      if (method === "POST" && pathname === "/api/channels") {
        const rawBody = await readRawBody(req);
        const body = JSON.parse(rawBody || "{}");
        const kind = String(body.kind || "").toLowerCase();
        if (!["slack", "discord", "telegram", "email"].includes(kind)) {
          return sendJson(res, 400, { ok: false, error: "Unsupported channel kind" });
        }
        const target = String(body.target || "").trim();
        if (!target) {
          return sendJson(res, 400, { ok: false, error: "Channel target URL/ID/email is required" });
        }
        const saved = repo.upsertChannel({
          id: body.id || `ch_${kind}`,
          kind,
          label: String(body.label || `${kind.toUpperCase()} Alerts`).trim(),
          target,
          enabled: body.enabled !== false,
          extra: {
            botToken: body.botToken || "",
            resendApiKey: body.resendApiKey || "",
            from: body.from || config.defaults.alertEmailFrom || ""
          }
        });
        return sendJson(res, 200, { ok: true, channel: maskChannel(saved) });
      }

      const deleteChannelMatch = pathname.match(/^\/api\/channels\/([a-z0-9_-]+)$/i);
      if (method === "DELETE" && deleteChannelMatch) {
        repo.deleteChannel(deleteChannelMatch[1]);
        return sendJson(res, 200, { ok: true });
      }

      // Waitlist signup (Stage 3 validation capture)
      if (method === "POST" && pathname === "/api/waitlist") {
        const rawBody = await readRawBody(req);
        const body = JSON.parse(rawBody || "{}");
        const saved = repo.addWaitlist({
          email: body.email,
          providers: body.providers || [],
          mrrBand: body.mrrBand || "",
          source: body.source || "landing"
        });
        return sendJson(res, saved.duplicate ? 200 : 201, {
          ok: true,
          duplicate: saved.duplicate,
          waitlistCount: repo.countWaitlist(),
          message: saved.duplicate
            ? "You're already on the early-access list — we'll notify you first."
            : "Spot reserved! Early testers get 50% off for life ($6/mo Starter)."
        });
      }

      if (method === "GET" && pathname === "/api/waitlist") {
        if (config.adminToken) {
          const auth = req.headers.authorization || "";
          if (auth !== `Bearer ${config.adminToken}`) {
            return sendJson(res, 401, { ok: false, error: "Unauthorized" });
          }
        }
        return sendJson(res, 200, {
          ok: true,
          count: repo.countWaitlist(),
          entries: repo.listWaitlist()
        });
      }

      // Static pages
      if (method === "GET") {
        const routeFile =
          pathname === "/"
            ? "index.html"
            : pathname === "/dashboard"
              ? "dashboard.html"
              : pathname.replace(/^\/+/, "");
        const safePath = path.normalize(path.join(PUBLIC_DIR, routeFile));
        if (!safePath.startsWith(PUBLIC_DIR)) {
          return sendJson(res, 403, { ok: false, error: "Forbidden" });
        }
        if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
          const ext = path.extname(safePath).toLowerCase();
          res.writeHead(200, { "content-type": MIME_TYPES[ext] || "application/octet-stream" });
          return fs.createReadStream(safePath).pipe(res);
        }
      }

      return sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : "Internal server error"
      });
    }
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  return { server, handleRequest, config, repo };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const { server, config } = createApp();
  server.listen(config.port, () => {
    console.log(`PingMRR running at ${config.baseUrl} (dryRun=${config.dryRun})`);
    console.log(`Founder Console: ${config.baseUrl}/dashboard`);
  });
}
