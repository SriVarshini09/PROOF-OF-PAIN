# Proof of Pain

Commercial Demand & Buyer-Intent Engine for B2B SaaS, DevTools, and AI founders.

## Phase 0 Foundations

- **Framework:** Next.js (App Router, strict TypeScript), Tailwind CSS v4, shadcn/ui (Radix) primitives, `pnpm`
- **Database:** Drizzle ORM + Supabase Postgres + `pgvector` (12 core tables + HNSW cosine index in `drizzle/`)
- **Compliance Core (`src/lib/compliance/`):**
  - SSRF-safe URL reader (`@mozilla/readability` + `turndown` + `linkedom`) with IPv4/IPv6 private-range, DNS, and redirect blocking plus conditional Firecrawl/Jina fallback when readable output is `<300` chars
  - Hard social-domain + mirror-proxy blocklist (`reddit.com`, `linkedin.com`, `x.com`, `twitter.com`, `nitter.*`, `xcancel.com`, `libreddit.*`, `redlib.*`, `teddit.*`, and wrapped proxy paths)
  - Zero-PII scrubber stripping emails, phone numbers, SSNs, cards, IPs, and secret tokens
  - Verbatim quote substring verifier with 90-day freshness and self-promotion gates
- **Deterministic Scoring (`src/lib/scoring/`):**
  - `leadRank.ts`: Pain (0–40) + Budget Proof & Switching Intent (0–30) + Freshness (0–20) + Reachability (-6..+10)
  - `verdict.ts`: `Go`, `Go (Hobby-Risk Warning)`, `Maybe`, `Rethink`, and `Partial Scan` source-health protection
- **Golden Eval Harness (`src/evals/` + `promptfooconfig.yaml`):**
  - 20 curated URLs (10 DevTools, 5 Technical B2B SaaS, 5 vague/bad ideas) with offline compliance & scoring benchmarks

## Scripts

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm eval:offline
pnpm build
pnpm db:generate
```
