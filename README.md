# Proof of Pain

Proof of Pain checks whether real people publicly complain about the problem your product solves—using Hacker News, GitHub issues, Stack Exchange, and Claude web search—and gives an honest **Go**, **Maybe**, or **Rethink** verdict based on fixed rules.

## Local Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
3. Apply the Supabase database migration (see [Supabase Migrations](#supabase-migrations) below).
4. Start the Next.js development server:
   ```bash
   pnpm dev
   ```
5. In a second terminal, start the local Inngest dev server so background `search/run` jobs execute locally:
   ```bash
   npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
   ```
6. Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

All environment variables are listed in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude API key |
| `ANTHROPIC_MODEL` | Optional Claude model override (defaults to `claude-haiku-5-5`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (Stripe webhook and Inngest background jobs) |
| `INNGEST_EVENT_KEY` | Inngest event key |
| `INNGEST_SIGNING_KEY` | Inngest webhook signing key |
| `STRIPE_SECRET_KEY` | Stripe secret API key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) |
| `STRIPE_PRICE_SINGLE` | Stripe one-time Price ID for the 1-credit pack |
| `STRIPE_PRICE_THREE` | Stripe one-time Price ID for the 3-credit pack |
| `GITHUB_TOKEN` | GitHub personal access token for REST issue search |
| `STACKEXCHANGE_KEY` | Stack Exchange API v2.3 key |
| `EXA_API_KEY` | Optional Exa API key for semantic web search |
| `FETCHER_HN_ENABLED` | Toggle Hacker News fetcher (`true` / `false`) |
| `FETCHER_GITHUB_ENABLED` | Toggle GitHub issues fetcher (`true` / `false`) |
| `FETCHER_STACKEXCHANGE_ENABLED` | Toggle Stack Exchange fetcher (`true` / `false`) |
| `FETCHER_WEB_ENABLED` | Toggle Claude web search fetcher (`true` / `false`) |
| `FETCHER_EXA_ENABLED` | Toggle Exa semantic web search fetcher (`true` / `false`) |

## Supabase Migrations

Apply `supabase/migrations/0001_initial_schema.sql` to your Supabase Postgres database using the Supabase CLI or the SQL Editor:

```bash
supabase db push
```

This creates all 7 tables (`searches`, `problem_statements`, `results`, `drafts`, `tracker`, `credits`, `purchases`), indexes, transactional SQL functions (`use_credit`, `record_stripe_purchase`), and Row Level Security (RLS) policies on every table.

In your Supabase project under **Authentication → URL Configuration**, add your local and production callback URLs:
- `http://localhost:3000/auth/callback`
- `https://<your-domain>/auth/callback`

## Stripe Test-Mode Webhook Setup

1. In the Stripe Dashboard (Test mode), create two **one-time** Prices:
   - Single credit pack → copy its Price ID into `STRIPE_PRICE_SINGLE`.
   - Three credit pack → copy its Price ID into `STRIPE_PRICE_THREE`.
2. Copy your test secret key (`sk_test_...`) into `STRIPE_SECRET_KEY`.
3. Install and log in to the [Stripe CLI](https://docs.stripe.com/stripe-cli), then forward test-mode webhook events to your local app:
   ```bash
   stripe listen --events checkout.session.completed --forward-to localhost:3000/api/stripe/webhook
   ```
4. Copy the signing secret (`whsec_...`) printed by `stripe listen` into `STRIPE_WEBHOOK_SECRET` in `.env.local` and restart `pnpm dev`.
5. Complete a test checkout from `/app/buy` (or trigger `stripe trigger checkout.session.completed`) and confirm credits are recorded idempotently in `purchases` and `credits`.

## Pre-deployment Setup

Before deploying to production, verify your environment variables and configuration with the preflight CLI:

```bash
pnpm check:env
```

This checks that required API keys, Supabase, Stripe, and Inngest variables are present and well-formed, and reports which data sources are enabled.

## Vercel Deployment

1. Run `pnpm check:env` locally against your target environment values to confirm nothing is missing.
2. Push this repository to GitHub (or your Git provider) and import it as a new project in Vercel.
3. Set the Framework Preset to **Next.js** and install command to `pnpm install`.
4. Add the environment variables from `.env.example` in **Project Settings → Environment Variables** for Production (and Preview if desired).
5. Deploy the project.
6. **Inngest**: Connect the Vercel integration in Inngest (or register `https://<your-domain>/api/inngest`) and verify `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` match.
7. **Stripe**: Create a webhook endpoint pointing to `https://<your-domain>/api/stripe/webhook` subscribed to `checkout.session.completed`, and set its signing secret as `STRIPE_WEBHOOK_SECRET` in Vercel.
8. **Supabase**: Add `https://<your-domain>/auth/callback` to Supabase Auth redirect URLs.

## Toggling Data Sources

Every data source is enabled by default. To turn any source off without affecting the remaining sources, set its environment variable to `false` (or `0`):

```bash
FETCHER_HN_ENABLED=false
FETCHER_GITHUB_ENABLED=false
FETCHER_STACKEXCHANGE_ENABLED=false
FETCHER_WEB_ENABLED=false
FETCHER_EXA_ENABLED=false
```

## Verification Commands

```bash
pnpm test
pnpm lint
pnpm build
```
