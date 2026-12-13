import { ShieldCheck, Database, Scale, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const GUARDRAILS = [
  {
    icon: ShieldCheck,
    title: "Compliance Core",
    description:
      "SSRF-safe URL reader, hard social-domain + mirror-proxy blocklist, zero-PII scrubber, and normalized verbatim quote lock.",
  },
  {
    icon: Database,
    title: "12-Table Drizzle + pgvector Schema",
    description:
      "Workspaces, products, competitors, scans, evidence items with vector(1536), pain clusters, homepage audits, outreach drafts, dossiers, and radar schedules.",
  },
  {
    icon: Scale,
    title: "Deterministic Verdict Engine",
    description:
      "Pure TypeScript Lead Rank (0-100) and Go / Go (Hobby-Risk Warning) / Maybe / Rethink / Partial Scan math with source-health protection.",
  },
  {
    icon: FlaskConical,
    title: "20-URL Golden Eval Harness",
    description:
      "Offline compliance and scoring benchmark across 10 DevTools, 5 Technical B2B SaaS, and 5 vague/bad ideas with Promptfoo CI config.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-10 px-6 py-16">
      <div className="space-y-4">
        <Badge variant="secondary">Phase 0 Foundations</Badge>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Proof of Pain</h1>
        <p className="text-muted-foreground max-w-2xl text-lg">
          Commercial Demand &amp; Buyer-Intent Engine for B2B SaaS, DevTools, and AI founders.
          Strictly public non-social buyer venues, zero PII persistence, verbatim quote
          verification, and deterministic verdict math.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        {GUARDRAILS.map(({ icon: Icon, title, description }) => (
          <Card key={title}>
            <CardHeader>
              <div className="bg-secondary mb-2 flex size-9 items-center justify-center rounded-lg">
                <Icon className="text-foreground size-5" />
              </div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </section>
    </main>
  );
}
