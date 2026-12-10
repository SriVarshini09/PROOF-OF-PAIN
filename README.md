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
3. Run the development server:
   ```bash
   pnpm dev
   ```

## Environment Variables

See `.env.example` for all 16 variables:

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude API key (`claude-opus-5-5`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (webhooks and Inngest jobs) |
| `INNGEST_EVENT_KEY` | Inngest event key |
| `INNGEST_SIGNING_KEY` | Inngest webhook signing key |
| `STRIPE_SECRET_KEY` | Stripe secret API key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_SINGLE` | Stripe Price ID for 1-credit pack |
| `STRIPE_PRICE_THREE` | Stripe Price ID for 3-credit pack |
| `GITHUB_TOKEN` | GitHub personal access token for REST issue search |
| `STACKEXCHANGE_KEY` | Stack Exchange API v2.3 key |
| `FETCHER_HN_ENABLED` | Toggle Hacker News fetcher (`true` / `false`) |
| `FETCHER_GITHUB_ENABLED` | Toggle GitHub issues fetcher (`true` / `false`) |
| `FETCHER_STACKEXCHANGE_ENABLED` | Toggle Stack Exchange fetcher (`true` / `false`) |
| `FETCHER_WEB_ENABLED` | Toggle Claude web search fetcher (`true` / `false`) |

## Supabase Migration

Apply `supabase/migrations/0001_initial_schema.sql` to your Supabase Postgres database using the Supabase CLI or SQL Editor:

```bash
supabase db push
```

This creates all 7 tables (`searches`, `problem_statements`, `results`, `drafts`, `tracker`, `credits`, `purchases`), indexes, transactional credit/purchase functions (`use_credit`, `record_stripe_purchase`), and Row Level Security policies on every table.

## Toggling Data Sources

Every data source is enabled by default. To disable any source without affecting the others, set its environment variable to `false` or `0`:

```bash
FETCHER_HN_ENABLED=false
FETCHER_GITHUB_ENABLED=false
FETCHER_STACKEXCHANGE_ENABLED=false
FETCHER_WEB_ENABLED=false
```

## Verification Commands

```bash
pnpm test
pnpm lint
pnpm build
```
