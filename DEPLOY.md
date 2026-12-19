# 3-Minute Deploy Guide (PingMRR)

> Note on Render's free tier: free instances sleep after inactivity and reset ephemeral disk on redeploy. That is completely fine for collecting initial feedback and testing the simulator. **Before collecting real waitlist leads or paying users**, either add a persistent disk / Railway volume at `/app/data` or swap `src/db.mjs` to a hosted database (e.g., Turso/LibSQL or Postgres/Supabase).

## Option A — Render (Free, Easiest)
1. Push `c:\product\lanes\trustmrr\products\pingmrr\` to a **new GitHub repository** (e.g. `pingmrr`).
2. Go to [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service** → Docker).
3. Select your `pingmrr` repo → Render reads `render.yaml` automatically.
4. Click **Deploy** → wait ~60 seconds → copy your live HTTPS URL (e.g. `https://pingmrr.onrender.com`).
5. Set `BASE_URL` in Render's Environment tab to that exact HTTPS URL.

## Option B — Railway (Persistent Volume Ready)
1. Push `pingmrr` to GitHub.
2. Go to [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub repo**.
3. Add a **Volume** mounted at `/app/data` so SQLite persists across redeploys.
4. Add env vars:
   - `BASE_URL=https://<your-app>.up.railway.app`
   - `ADMIN_TOKEN=<random-long-secret>`
   - `DRY_RUN=true` (switch to `false` once you connect real Slack/Discord webhooks)
5. Railway generates your public HTTPS URL automatically.

## Verify After Deploy
- `https://<your-url>/health` → returns `{ "ok": true, ... }`
- `https://<your-url>/` → landing page + simulator + waitlist
- `https://<your-url>/dashboard` → Founder Console
- `GET https://<your-url>/api/waitlist` with header `Authorization: Bearer <ADMIN_TOKEN>` → see your waitlist leads!

## Security Before Sharing Widely
- Set `ADMIN_TOKEN` so nobody else can read `GET /api/waitlist`.
- Once you connect real billing webhooks, add each provider's signing secret (`STRIPE_WEBHOOK_SECRET`, etc.) so forged webhooks are rejected with `401`.
