# PingMRR (MVP v0.1)

Unified **revenue, churn, and failed-payment alerts** for Stripe, Lemon Squeezy, Polar, Dodo Payments, Paddle, and Razorpay — sent straight to Slack, Discord, Telegram, or Email.

Zero runtime dependencies (pure Node.js 24 + built-in `node:sqlite`, `node:crypto`, and `fetch`).

## Quick Start (30 Seconds)

```powershell
cd c:\product\lanes\trustmrr\products\pingmrr
node src/server.mjs
```

- **Landing page + live simulator + waitlist:** `http://localhost:3080`
- **Founder Console (MRR rollup, webhooks, channels, recovery emails):** `http://localhost:3080/dashboard`
- **Health check:** `http://localhost:3080/health`

## Run Automated Tests

```powershell
node --test tests/pingmrr.test.mjs
```

## Production Setup Checklist
1. Copy `.env.example` → `.env` (or set env vars in Railway / Render / Fly.io).
2. Set `BASE_URL` to your HTTPS domain (e.g. `https://pingmrr.com`).
3. Set `DRY_RUN=false` to enable real Slack / Discord / Telegram / Resend sends.
4. Add webhook signing secrets (`STRIPE_WEBHOOK_SECRET`, `LEMONSQUEEZY_WEBHOOK_SECRET`, `POLAR_WEBHOOK_SECRET`, `DODO_WEBHOOK_SECRET`, `PADDLE_WEBHOOK_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) to enforce strict HMAC verification.
5. Set `ADMIN_TOKEN` to protect `GET /api/waitlist` in production.

## Supported Webhook Endpoints
- `POST /webhooks/stripe`
- `POST /webhooks/lemonsqueezy`
- `POST /webhooks/polar`
- `POST /webhooks/dodo`
- `POST /webhooks/paddle`
- `POST /webhooks/razorpay`
