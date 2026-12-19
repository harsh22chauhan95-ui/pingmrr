import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || "3080", 10);
  return {
    port: Number.isFinite(port) ? port : 3080,
    baseUrl: (env.BASE_URL || `http://localhost:${Number.isFinite(port) ? port : 3080}`).replace(/\/$/, ""),
    dbPath: env.PINGMRR_DB_PATH === ":memory:"
      ? ":memory:"
      : env.PINGMRR_DB_PATH
        ? path.resolve(ROOT_DIR, env.PINGMRR_DB_PATH)
        : path.join(ROOT_DIR, "data", "pingmrr.sqlite"),
    adminToken: env.ADMIN_TOKEN || "",
    dryRun: String(env.DRY_RUN ?? "true").toLowerCase() !== "false",
    secrets: {
      stripe: env.STRIPE_WEBHOOK_SECRET || "",
      lemonsqueezy: env.LEMONSQUEEZY_WEBHOOK_SECRET || "",
      polar: env.POLAR_WEBHOOK_SECRET || "",
      dodo: env.DODO_WEBHOOK_SECRET || "",
      paddle: env.PADDLE_WEBHOOK_SECRET || "",
      razorpay: env.RAZORPAY_WEBHOOK_SECRET || ""
    },
    defaults: {
      slackWebhookUrl: env.SLACK_WEBHOOK_URL || "",
      discordWebhookUrl: env.DISCORD_WEBHOOK_URL || "",
      telegramBotToken: env.TELEGRAM_BOT_TOKEN || "",
      telegramChatId: env.TELEGRAM_CHAT_ID || "",
      resendApiKey: env.RESEND_API_KEY || "",
      alertEmailFrom: env.ALERT_EMAIL_FROM || "",
      alertEmailTo: env.ALERT_EMAIL_TO || ""
    }
  };
}

export const SUPPORTED_PROVIDERS = [
  { id: "stripe", name: "Stripe", color: "#635bff", badge: "ST", kind: "Gateway" },
  { id: "lemonsqueezy", name: "Lemon Squeezy", color: "#f59e0b", badge: "LS", kind: "MoR" },
  { id: "polar", name: "Polar", color: "#3b82f6", badge: "PL", kind: "MoR" },
  { id: "dodo", name: "Dodo Payments", color: "#10b981", badge: "DD", kind: "MoR" },
  { id: "paddle", name: "Paddle", color: "#06b6d4", badge: "PD", kind: "MoR" },
  { id: "razorpay", name: "Razorpay", color: "#38bdf8", badge: "RZ", kind: "India / Global" }
];
