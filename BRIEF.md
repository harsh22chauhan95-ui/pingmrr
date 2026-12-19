# Product Brief: PingMRR (Working Name)

- **Idea ID:** `IDEA-02`
- **Slug:** `pingmrr`
- **Lane:** `trustmrr`
- **Status:** `Stage 3 — Rapid Validation`
- **Pricing Target:** Free (1 provider, weekly digest only) → **\$12/mo** Starter (unlimited alerts, 3 providers) → **\$24/mo** Pro (unlimited providers, multi-product rollup, Slack + Discord + Email + Telegram, recovery link alerts)

## 1. One-Line Pitch
**"Every sale, churn, and failed payment across Stripe, Lemon Squeezy, Paddle, Polar, Dodo Payments, and Razorpay — sent to one Slack/Discord/Email feed with zero dashboard tab-switching."**

## 2. The Problem
Solo founders and small SaaS teams (especially outside the US) rarely run on a single clean Stripe account. They run:
- Product A on **Stripe** or **Paddle**
- Product B on **Lemon Squeezy** or **Polar**
- India/global traffic on **Razorpay** or **Dodo Payments**
- Mobile app on **RevenueCat**

Result:
1. They miss **failed payments** and silent **cancellations** for days until MRR already dropped.
2. Checking 3–4 dashboards every morning wastes time and gives no unified "did my business grow this week?" view.
3. Most tools (like `Stripe Report`, Baremetrics, ChartMogul) are either **Stripe-only** or charge **\$50–\$200/mo** — overkill for \$500–\$20k MRR founders.

## 3. What v1 Actually Does (MVP Scope)
1. **Read-only connect (zero risk to user's money):** User pastes a read-only API key / connects webhooks for 1+ billing providers (MVP starts with **Stripe + Lemon Squeezy + Polar + Dodo Payments**, then adds **Paddle + Razorpay** next).
2. **Real-time money alerts** (Slack, Discord, Email, Telegram):
   - New paid signup / upgrade (with plan, country, total MRR)
   - Cancellation / downgrade (with plan, tenure, total MRR lost)
   - **Failed payment alert** (with customer email + direct invoice/retry link so founder recovers the revenue fast!)
3. **Daily / Weekly Morning Digest:** One clean message showing Yesterday's Revenue, Net New MRR, Churned MRR, Failed Payments to recover, and Active Subscribers across *all* connected products.
4. **Live Interactive Sandbox Mode:** Landing page lets anyone preview a realistic Slack/Discord feed in 5 seconds *before* creating an account.

### Explicitly OUT of v1 (Do Not Overbuild)
- Full BI charts / cohort heatmaps / LTV modeling (ChartMogul territory)
- Automated dunning email sequences (keep v1 alert-only + 1-click copy-paste recovery email draft)
- Team RBAC, SSO, complex accounting exports

## 4. Target Customers (ICP)
1. **Primary:** Bootstrapped indie hackers & solo SaaS founders earning **\$500–\$30,000 MRR** across 1–5 micro-SaaS products (especially global/non-US founders using Lemon Squeezy, Polar, Paddle, Dodo Payments, or Razorpay alongside Stripe).
2. **Secondary:** Micro-SaaS portfolio operators / acquirers (e.g., buyers on TrustMRR!) who own 2–10 acquired apps on different payment accounts and want **one morning Slack rollup** instead of logging into 6 dashboards.
3. **Tertiary:** Small SaaS/dev agencies monitoring client retainers and subscription launches.

## 5. Exact Distribution Channel (First 10 Paying Customers)
- **Zero-cost direct communities:** X (`#buildinpublic`), Indie Hackers, `r/SaaS`, `r/indiehackers`, `r/microsaas`, and founders listed on TrustMRR.
- **Slack App Directory & Discord bot directories:** Long-tail passive discovery (same moat that drives `Meet For Slack` to ~\$3.9k MRR).
- **Free SEO micro-tools:** `"Multi-platform MRR calculator"`, `"Lemon Squeezy vs Paddle vs Polar fees"`, `"Failed payment recovery email generator"`.
- **Cold DM / Email angle (short, helpful):** *"Noticed you're running [App] on [Lemon Squeezy/Polar] — built a tiny \$12/mo bot that pings Slack/Discord the second a payment fails or a sub cancels across all your MoRs so you don't leak MRR. Want a free 14-day link to test?"*

## 6. Unit Economics & Exit Math
- **Gross margin:** ~90–95% (tiny webhook/cron infra, zero mandatory LLM token burn).
- **\$500 MRR:** ~42 users at \$12/mo (or 25 users on blended \$20/mo).
- **\$1,000 MRR:** ~84 users at \$12/mo (or ~55 blended).
- **Optional TrustMRR exit at \$1k MRR (\$12k ARR):** ~\$14k–\$34k (1.2×–2.85× ARR, fintech tools trend higher).
