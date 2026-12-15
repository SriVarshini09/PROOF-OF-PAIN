import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Privacy Policy & Subprocessors",
  description:
    "How Proof of Pain handles public non-social buyer venues, zero private PII persistence, draft-only outreach, and subprocessors.",
  openGraph: {
    title: "Privacy Policy & Subprocessors — Proof of Pain",
    description:
      "How Proof of Pain handles public non-social buyer venues, zero private PII persistence, draft-only outreach, and subprocessors.",
    url: "/privacy",
  },
  twitter: {
    card: "summary",
    title: "Privacy Policy & Subprocessors — Proof of Pain",
    description:
      "Public non-social buyer venues, zero private PII persistence, and draft-only outreach.",
  },
};

const SUBPROCESSORS = [
  {
    name: "Supabase",
    role: "PostgreSQL database, pgvector embeddings, Realtime streaming, and Auth",
  },
  {
    name: "Upstash",
    role: "Serverless Redis rate limiting, 24-hour scan caching, and webhook idempotency",
  },
  { name: "Inngest", role: "Durable background scan workflow orchestration and retries" },
  {
    name: "Anthropic",
    role: "Claude Sonnet & Claude Haiku structured extraction, scoring, and copy audits",
  },
  {
    name: "OpenAI",
    role: "text-embedding-3-small semantic deduplication and pain theme clustering",
  },
  { name: "Exa", role: "Semantic search across curated public non-social discussion venues" },
  { name: "Cloudflare", role: "Cloudflare Turnstile invisible bot defense and DNS/edge security" },
  { name: "Sentry", role: "Application error monitoring and trace diagnostics" },
  { name: "PostHog", role: "Product funnel analytics and feature flag telemetry" },
  {
    name: "Langfuse",
    role: "LLM observability, token/cost telemetry, and quote-verification monitoring",
  },
  { name: "Resend", role: "Transactional authentication and scan alert emails" },
  {
    name: "Polar.sh / Paddle",
    role: "Merchant-of-Record billing, VAT/GST/sales tax compliance, and receipts",
  },
] as const;

export default function PrivacyPage() {
  return (
    <div className="min-h-screen">
      <header className="bg-card/80 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>
          <Button asChild variant="outline" size="sm">
            <Link href="/terms">Terms of Service</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
        <div className="space-y-3">
          <Badge variant="secondary">Privacy &amp; Data Handling</Badge>
          <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="text-muted-foreground text-sm">
            Effective December 2026 · Proof of Pain is architected from Day 1 for public non-social
            commercial demand verification with strict PII scrubbing.
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ShieldCheck className="size-4" />
            1. Public Non-Social Sources Only
          </h2>
          <p className="text-muted-foreground">
            Proof of Pain queries strictly public, non-social technical and buyer venues (such as
            Hacker News Algolia, public GitHub issues and discussions, Stack Exchange Q&amp;A, and
            curated public web forums via Exa). We enforce a hard domain denylist in code that
            blocks <code>reddit.com</code>, <code>linkedin.com</code>, <code>x.com</code>,{" "}
            <code>twitter.com</code>, and proxy mirrors at both request and ingestion layers.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold">2. Zero Private PII Persistence</h2>
          <p className="text-muted-foreground">
            Before any third-party excerpt or buyer quote is saved to our database, our automated
            PII scrubber strips email addresses, phone numbers, and private identifiers. We only
            retain public author handles and explicitly public website/bio links voluntarily
            published on public profiles.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold">3. Draft-Only Outreach</h2>
          <p className="text-muted-foreground">
            Proof of Pain generates editable draft replies and notes for human review only. We never
            request OAuth posting tokens, never auto-send DMs or replies, and never operate bulk
            messaging integrations on your behalf.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold">4. Account, Cookies &amp; Shareable Dossiers</h2>
          <p className="text-muted-foreground">
            Anonymous visitors receive an HTTP-only visitor token cookie (hashed with SHA-256 on our
            servers) to enable 1 free Turnstile-protected demand check. When you sign in via
            Supabase Auth (Magic Link or Google OAuth), your anonymous workspace is migrated to your
            account. Public Validation Dossiers (<code>/dossier/[slug]</code>) are opt-in and only
            display anonymized outreach conversion counts if you explicitly enable them.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold">5. Subprocessors</h2>
          <p className="text-muted-foreground">
            We rely on the following infrastructure and AI subprocessors to operate Proof of Pain:
          </p>
          <div className="overflow-hidden rounded-lg border">
            <table className="w-full text-left text-xs">
              <thead className="bg-secondary/60 border-b">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Subprocessor</th>
                  <th className="px-4 py-2.5 font-semibold">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {SUBPROCESSORS.map((sub) => (
                  <tr key={sub.name}>
                    <td className="px-4 py-2.5 font-medium">{sub.name}</td>
                    <td className="text-muted-foreground px-4 py-2.5">{sub.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
