# Proof of Pain — Production Launch & Deploy Guide

Concise, step-by-step checklist to take **Proof of Pain** live on Vercel tonight.
Target runtime: **Next.js 16 (App Router)** + **Supabase Postgres/pgvector/Auth** + **Upstash Redis** + **Inngest** + **Polar.sh or Paddle** + **Cloudflare Turnstile** + **Resend**.

---

## 1. Supabase (Database, `pgvector` & Auth)

1. **Create a Supabase project** in the same region as your Vercel deployment (recommended: `us-east-1`).
2. **Apply all migrations** using the database owner. Before upgrading an existing database, check for duplicate non-null `workspaces.owner_user_id` values and reconcile them before adding the unique index. Drain in-flight scans before upgrading.
   ```bash
   DATABASE_URL="postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres" pnpm db:migrate
   ```
3. Keep row-level security enabled on all 13 tables. Use a server-only database connection with owner privileges. The scan page polls the workspace-scoped API every 2.5 seconds while queued or running; no browser database grants or Realtime publication are needed.
4. **Configure Supabase Auth** (**Dashboard -> Authentication -> URL Configuration**):
   - **Site URL:** `https://<your-production-domain>`
   - **Redirect URLs:** add:
     - `https://<your-production-domain>/auth/callback`
     - `http://localhost:3000/auth/callback` (local dev)
   - Under **Authentication -> Providers**, enable **Email (Magic Link)** and **Google OAuth** (optional). Open the magic link in the same browser that initiated sign-in for the PKCE verifier.
5. **Collect keys** (**Project Settings -> API & Database**):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` (use the Supabase transaction/session pooler URI for Vercel serverless functions)

---

## 2. Upstash Redis (Rate Limits, 24h Scan Cache & Spend Guards)

1. Create a serverless Redis database in **Upstash** in the same region (`us-east-1`).
2. Copy the REST credentials:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

---

## 3. AI & Non-Social Discovery Keys

Set the required core keys:

- `ANTHROPIC_API_KEY` — Claude Sonnet (Step 1 ICP, Homepage Copy Audit, Theme Synthesis) + Claude Haiku (batch pain/budget scoring, Two-Mode Drafts)
- `OPENAI_API_KEY` — `text-embedding-3-small` for semantic deduplication and `pgvector` clustering
- `EXA_API_KEY` — Primary semantic search across curated public non-social venues

Recommended resilience & rate-limit keys (optional, prevent degraded scans under launch spikes):

- `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` — automatic fallback if Exa degrades
- `GITHUB_TOKEN` — raises GitHub GraphQL v4 quota for Competitor Switching & Abandoned Issue Graveyard
- `STACK_EXCHANGE_KEY` — raises Stack Exchange v2.3 daily quota
- `FIRECRAWL_API_KEY` or `JINA_READER_API_KEY` — fallback URL reader when native SSRF-safe fetch returns `< 300` readable characters on JS-rendered SPAs

---

## 4. Cloudflare Turnstile (Bot Defense)

1. In **Cloudflare Dashboard -> Turnstile**, create a new widget (Managed or Invisible).
2. Add your production hostname (and `localhost` for dev).
3. Copy:
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
   - `TURNSTILE_SECRET_KEY`

---

## 5. Billing — Polar.sh or Paddle (Merchant of Record)

Configure **either** Polar.sh or Paddle. Only signed-in workspace owners can check out. Missing configuration disables production checkout; the stub is for local development only. Use Polar product IDs or Paddle price IDs, not display names. For Paddle, configure an approved default payment link with Paddle.js.

1. Create the 3 paid products matching `src/lib/billing/plans.ts`:
   | Plan Tier | Product Name    | Price        | Credits Granted | Env Var (Polar / Paddle)                         |
   | --------- | --------------- | ------------ | --------------- | ------------------------------------------------ |
   | `starter` | Validation Pack | $29 one-time | 5 checks        | `POLAR_PRODUCT_STARTER` / `PADDLE_PRICE_STARTER` |
   | `pro`     | Growth / Radar  | $49/month    | 20 checks/mo    | `POLAR_PRODUCT_PRO` / `PADDLE_PRICE_PRO`         |
   | `agency`  | Studio / Agency | $149/month   | 100 checks/mo   | `POLAR_PRODUCT_AGENCY` / `PADDLE_PRICE_AGENCY`   |
2. Configure the webhook endpoint:
   - **URL:** `https://<your-production-domain>/api/webhooks/billing`
   - **Polar.sh:** set `POLAR_ACCESS_TOKEN` and `POLAR_WEBHOOK_SECRET`; subscribe to `order.paid`, `subscription.active`, `subscription.past_due`, `subscription.revoked`.
   - **Paddle:** set `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET`; subscribe to `transaction.completed`, `subscription.activated`, `subscription.paused`, `subscription.resumed`, `subscription.past_due`, `subscription.canceled`.
   - Only confirmed payments grant credits. Verify the checkout metadata, plan, and exactly one grant in `billing_events` on repeat delivery. Configure staging separately; the checkout API targets live provider hosts, so use mocked HTTP fixtures for offline tests.

---

## 6. Resend (Transactional Email & Weekly Radar Digests)

1. Add and verify your sending domain in **Resend** (SPF + DKIM DNS records).
2. Set:
   - `RESEND_API_KEY`
   - `RESEND_FROM_EMAIL` (e.g. `hello@proofofpain.app`)

---

## 7. Inngest (Durable Scan Workflows & Weekly Radar Cron)

1. Create an app in **Inngest Cloud** and copy:
   - `INNGEST_EVENT_KEY`
   - `INNGEST_SIGNING_KEY`
2. **After your first Vercel deployment**, sync the app in Inngest Cloud:
   - **Sync URL:** `https://<your-production-domain>/api/inngest`
3. Verify all 3 functions register cleanly:
   - `scan/run` (progressive 5-step discovery, scoring, and synthesis pipeline)
   - Hourly dispatcher for due daily and weekly Radar schedules
   - `radar/run` (per-product Weekly Pain Radar digest via Resend + Slack webhook)

---

## 8. Observability & Launch Spend Guardrails (Optional, Recommended)

- **Sentry:** `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`
- **PostHog:** `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` (default `https://us.i.posthog.com`)
- **Langfuse:** `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` (default `https://cloud.langfuse.com`)
- **Daily Launch Caps:**
  - `GLOBAL_DAILY_SCAN_CAP` (e.g. `250`)
  - `GLOBAL_DAILY_SPEND_CAP_CENTS` (e.g. `5000` for $50/day)
  - `SPEND_ALERT_WEBHOOK_URL` (Slack incoming webhook)
  - `SPEND_ALERT_WARN_RATIO` (e.g. `0.8`)

---

## 9. Vercel Deployment & Production Preflight

1. Import `SriVarshini09/PROOF-OF-PAIN` into **Vercel** (Framework: Next.js).
   - `vercel.json` configures `maxDuration: 300` on `/api/inngest` and `maxDuration: 60` on scan, draft, and PDF routes, plus no-store caching for health checks. `next.config.ts` applies the global security headers on all hosts.
   - _Note:_ `maxDuration: 300` requires Vercel Pro (or Fluid Compute). On Hobby without Fluid Compute, adjust `maxDuration` to `60`.
2. Add all environment variables above to **Vercel -> Settings -> Environment Variables (Production)**, including `NEXT_PUBLIC_APP_URL=https://<your-production-domain>`.
3. Deploy to production, then sync Inngest (`https://<your-production-domain>/api/inngest`).
4. Run the production preflight CLI locally with your production `.env.local` (or pulled via `vercel env pull .env.local --environment=production`):
   ```bash
   pnpm preflight
   pnpm preflight --live
   ```
   Confirm `VERDICT: READY FOR PRODUCTION LAUNCH` with `0 fail` across Core Launch env vars, Postgres `SELECT 1` + `pgvector`, Upstash `PING`, and Anthropic/OpenAI/Exa reachability.
5. **Final Smoke Check:**
   - `GET https://<your-production-domain>/api/health` returns `"status": "ok"` with all expected services `true`.
   - Open `/`, `/demo`, and `/dossier/soc2-automation` (plus `/api/dossiers/soc2-automation/pdf`).
   - Run 1 authorized staging check from `/app/new`, confirm Turnstile passes, Batch-1 results appear via the scoped API, and deterministic verdict + Homepage Copy Audit render cleanly.

## Offline integration test

Use a disposable Postgres database with pgvector on `127.0.0.1`. Set `TEST_DATABASE_URL` to its connection string. The integration suite is skipped without this variable.

```bash
DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate
pnpm test
```

This exercises route handlers, worker steps, credits, billing receipts, and Radar against Postgres. Auth transport, URL reading, sources, event dispatch, and delivery use fixtures; AI uses local heuristics. It does not validate real provider credentials, callbacks, or delivery.
