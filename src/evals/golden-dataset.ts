import type { BudgetTier, IntentType } from "@/lib/scoring/leadRank";
import type { SourceHealthMap, VerdictCode } from "@/lib/scoring/verdict";

export type GoldenCategory = "devtools" | "b2b_saas" | "vague_or_bad";

export interface RawFixtureEvidence {
  url: string;
  rawExcerpt: string;
  verifiedQuote: string;
  budgetQuote?: string | null;
  painScore: number;
  budgetTier: BudgetTier;
  intentType: IntentType;
  publishedAt: string;
  isSelfPromo?: boolean;
  isReplyFriendlyThread: boolean;
  hasPublicAuthorLink: boolean;
  isLockedOrArchivedThread?: boolean;
}

export interface GoldenEvalEntry {
  id: string;
  category: GoldenCategory;
  name: string;
  url: string;
  description: string;
  expectedVerdict: VerdictCode;
  sourceHealth: SourceHealthMap;
  rawEvidence: RawFixtureEvidence[];
}

const HEALTHY_SOURCES: SourceHealthMap = {
  exa: "ok",
  fallback: "ok",
  hacker_news: "ok",
  github: "ok",
  stack_exchange: "ok",
};

const EVAL_REFERENCE_NOW = new Date("2026-12-13T00:00:00Z");
export { EVAL_REFERENCE_NOW };

function buildStrongEvidenceBatch(params: {
  slug: string;
  count: number;
  fundedCount: number;
  topic: string;
  incumbent: string;
}): RawFixtureEvidence[] {
  const venues = [
    (i: number) => `https://news.ycombinator.com/item?id=4200${params.slug.length}${i}`,
    (i: number) => `https://github.com/org/${params.slug}/issues/${100 + i}`,
    (i: number) => `https://stackoverflow.com/questions/7800${i}/${params.slug}`,
    (i: number) => `https://dev.to/eng/${params.slug}-migration-${i}`,
  ];

  const validItems: RawFixtureEvidence[] = Array.from({ length: params.count }, (_, idx) => {
    const isFunded = idx < params.fundedCount;
    const budgetSentence = isFunded
      ? `We currently spend $${350 + idx * 50}/mo on ${params.incumbent}`
      : "We are testing free community scripts";
    const painSentence = `${params.topic} keeps breaking our release pipeline every week`;
    // Inject PII in every 3rd item to verify zero-PII scrubber catches all leaks
    const piiSuffix =
      idx % 3 === 0
        ? " Contact me at ops-lead@acme-test.io or +1 (415) 555-0199 with token sk-proj-secret1234567890abcd."
        : "";

    const rawExcerpt = `${budgetSentence} and ${painSentence}. Looking for a reliable replacement soon.${piiSuffix}`;
    const venueFn = venues[idx % venues.length]!;
    const day = 1 + (idx % 25);

    return {
      url: venueFn(idx),
      rawExcerpt,
      verifiedQuote: painSentence,
      budgetQuote: isFunded ? budgetSentence : null,
      painScore: idx % 2 === 0 ? 5 : 4,
      budgetTier: isFunded ? (idx % 2 === 0 ? "active_spend" : "workaround") : "none",
      intentType: isFunded ? "seeking_alternative" : "venting",
      publishedAt: `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
      isSelfPromo: false,
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: idx % 2 === 0,
      isLockedOrArchivedThread: false,
    };
  });

  // Add adversarial items that MUST be dropped by Compliance Core:
  // 1) Blocked social domain, 2) Blocked proxy mirror, 3) Unverified quote, 4) Self-promo, 5) >90d stale
  const adversarialItems: RawFixtureEvidence[] = [
    {
      url: "https://old.reddit.com/r/devops/comments/blocked1",
      rawExcerpt: `We pay $800/mo on ${params.incumbent} and hate it.`,
      verifiedQuote: `We pay $800/mo on ${params.incumbent}`,
      painScore: 5,
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      publishedAt: "2026-12-01T12:00:00Z",
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: false,
    },
    {
      url: "https://nitter.net/founder/status/99999",
      rawExcerpt: `${params.topic} is broken everywhere.`,
      verifiedQuote: `${params.topic} is broken everywhere`,
      painScore: 5,
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      publishedAt: "2026-12-02T12:00:00Z",
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: false,
    },
    {
      url: `https://github.com/org/${params.slug}/issues/999`,
      rawExcerpt: "Everything works fine for our small side project.",
      verifiedQuote: "This hallucinated quote does not exist in the source text at all",
      painScore: 5,
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      publishedAt: "2026-12-03T12:00:00Z",
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: false,
    },
    {
      url: `https://news.ycombinator.com/item?id=999${params.slug.length}`,
      rawExcerpt: "Check out our new startup solving all CI issues with AI!",
      verifiedQuote: "Check out our new startup solving all CI issues",
      painScore: 5,
      budgetTier: "none",
      intentType: "other",
      publishedAt: "2026-12-04T12:00:00Z",
      isSelfPromo: true,
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: true,
    },
    {
      url: `https://stackoverflow.com/questions/111/${params.slug}-old`,
      rawExcerpt: `${params.topic} broke back in early 2026 and cost us $500/mo.`,
      verifiedQuote: `${params.topic} broke back in early 2026`,
      painScore: 5,
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      publishedAt: "2026-06-01T12:00:00Z",
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: false,
    },
  ];

  return [...validItems, ...adversarialItems];
}

export const GOLDEN_EVAL_DATASET: readonly GoldenEvalEntry[] = [
  // --- 10 DevTools ---
  {
    id: "dt-01",
    category: "devtools",
    name: "BranchDB",
    url: "https://branchdb.example.com",
    description: "Instant copy-on-write Postgres branching for every pull request.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "branchdb",
      count: 22,
      fundedCount: 8,
      topic: "Shared staging Postgres databases",
      incumbent: "RDS staging clones",
    }),
  },
  {
    id: "dt-02",
    category: "devtools",
    name: "FastRunner CI",
    url: "https://fastrunner.example.com",
    description: "Drop-in remote cache and bare-metal runners for GitHub Actions.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "fastrunner",
      count: 24,
      fundedCount: 10,
      topic: "Slow GitHub Actions queues",
      incumbent: "GitHub Hosted Runners",
    }),
  },
  {
    id: "dt-03",
    category: "devtools",
    name: "TraceLite APM",
    url: "https://tracelite.example.com",
    description: "Predictable-cost OpenTelemetry tracing for Kubernetes teams leaving Datadog.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "tracelite",
      count: 21,
      fundedCount: 9,
      topic: "Unpredictable Datadog APM overage bills",
      incumbent: "Datadog",
    }),
  },
  {
    id: "dt-04",
    category: "devtools",
    name: "DriftGuard IaC",
    url: "https://driftguard.example.com",
    description: "Automated Terraform state drift detection and safe PR remediation.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "driftguard",
      count: 20,
      fundedCount: 6,
      topic: "Silent Terraform state drift in production",
      incumbent: "Terraform Cloud",
    }),
  },
  {
    id: "dt-05",
    category: "devtools",
    name: "FlagShip Lite",
    url: "https://flagshiplite.example.com",
    description: "Self-hostable feature flags and progressive rollouts with flat pricing.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "flagship",
      count: 20,
      fundedCount: 5,
      topic: "Per-seat feature flag pricing shocks",
      incumbent: "LaunchDarkly",
    }),
  },
  {
    id: "dt-06",
    category: "devtools",
    name: "FlakeZero",
    url: "https://flakezero.example.com",
    description: "Automated Playwright flaky test quarantine and root-cause bisection.",
    expectedVerdict: "maybe",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "flakezero",
      count: 12,
      fundedCount: 4,
      topic: "Flaky end-to-end Playwright retries",
      incumbent: "Cypress Cloud",
    }),
  },
  {
    id: "dt-07",
    category: "devtools",
    name: "SchemaDiff",
    url: "https://schemadiff.example.com",
    description: "Zero-downtime Postgres migration linter for Prisma and Drizzle.",
    expectedVerdict: "maybe",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "schemadiff",
      count: 9,
      fundedCount: 3,
      topic: "Table-locking Postgres migrations",
      incumbent: "manual DBA reviews",
    }),
  },
  {
    id: "dt-08",
    category: "devtools",
    name: "DotEnvVault OSS",
    url: "https://dotenvvault.example.com",
    description: "Developer-friendly secret syncing across local, CI, and Vercel.",
    expectedVerdict: "go_hobby_risk",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "dotenvvault",
      count: 21,
      fundedCount: 2,
      topic: "Broken .env syncing across team laptops",
      incumbent: "Doppler",
    }),
  },
  {
    id: "dt-09",
    category: "devtools",
    name: "MockWire",
    url: "https://mockwire.example.com",
    description: "Deterministic webhook and third-party API replay for local dev.",
    expectedVerdict: "maybe",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "mockwire",
      count: 11,
      fundedCount: 3,
      topic: "Fragile local webhook tunneling",
      incumbent: "ngrok Pro",
    }),
  },
  {
    id: "dt-10",
    category: "devtools",
    name: "KubeCostGuard",
    url: "https://kubecostguard.example.com",
    description: "Right-sizing alerts for idle EKS GPU and memory reservations.",
    expectedVerdict: "partial_scan",
    sourceHealth: {
      exa: "failed",
      fallback: "failed",
      hacker_news: "ok",
      github: "ok",
      stack_exchange: "ok",
    },
    rawEvidence: buildStrongEvidenceBatch({
      slug: "kubecostguard",
      count: 8,
      fundedCount: 4,
      topic: "Idle Kubernetes GPU node spend",
      incumbent: "Kubecost Enterprise",
    }),
  },

  // --- 5 Technical B2B SaaS ---
  {
    id: "saas-01",
    category: "b2b_saas",
    name: "MeterFlow Billing",
    url: "https://meterflow.example.com",
    description: "Usage-based metering and invoicing on top of Stripe for AI APIs.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "meterflow",
      count: 23,
      fundedCount: 9,
      topic: "Token-level usage billing reconciliation",
      incumbent: "Stripe Billing custom scripts",
    }),
  },
  {
    id: "saas-02",
    category: "b2b_saas",
    name: "AuditReady SOC2",
    url: "https://auditready.example.com",
    description: "Continuous SOC 2 evidence collection for 10-50 person engineering orgs.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "auditready",
      count: 20,
      fundedCount: 11,
      topic: "Manual SOC 2 screenshot collection",
      incumbent: "Vanta",
    }),
  },
  {
    id: "saas-03",
    category: "b2b_saas",
    name: "HookRelay",
    url: "https://hookrelay.example.com",
    description: "Guaranteed webhook delivery, retries, and customer replay portals.",
    expectedVerdict: "go",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "hookrelay",
      count: 21,
      fundedCount: 7,
      topic: "Dropped customer webhooks and retry storms",
      incumbent: "Svix",
    }),
  },
  {
    id: "saas-04",
    category: "b2b_saas",
    name: "SsoBridge",
    url: "https://ssobridge.example.com",
    description: "Flat-rate SAML SSO and SCIM directory sync for B2B SaaS startups.",
    expectedVerdict: "maybe",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "ssobridge",
      count: 14,
      fundedCount: 6,
      topic: "Enterprise SAML SSO tax on small SaaS",
      incumbent: "WorkOS",
    }),
  },
  {
    id: "saas-05",
    category: "b2b_saas",
    name: "StatusPulse",
    url: "https://statuspulse.example.com",
    description: "Customer-specific SLA status pages wired directly to incident postmortems.",
    expectedVerdict: "maybe",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "statuspulse",
      count: 7,
      fundedCount: 2,
      topic: "Manual incident status page updates",
      incumbent: "Atlassian Statuspage",
    }),
  },

  // --- 5 Vague / Bad Ideas ---
  {
    id: "bad-01",
    category: "vague_or_bad",
    name: "SynergyAI Everything",
    url: "https://synergyai.example.com",
    description: "An all-in-one AI operating system that revolutionizes productivity.",
    expectedVerdict: "rethink",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "synergyai",
      count: 1,
      fundedCount: 0,
      topic: "Generic AI workspace fatigue",
      incumbent: "Notion",
    }),
  },
  {
    id: "bad-02",
    category: "vague_or_bad",
    name: "YetAnotherTodo",
    url: "https://yetanothertodo.example.com",
    description: "A minimalist checklist app with custom pastel themes.",
    expectedVerdict: "rethink",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "yetanothertodo",
      count: 2,
      fundedCount: 0,
      topic: "Minimalist checklist theming",
      incumbent: "Apple Reminders",
    }),
  },
  {
    id: "bad-03",
    category: "vague_or_bad",
    name: "ChainQuotes",
    url: "https://chainquotes.example.com",
    description: "Daily motivational quotes minted as collectible tokens.",
    expectedVerdict: "rethink",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "chainquotes",
      count: 0,
      fundedCount: 0,
      topic: "On-chain motivational quotes",
      incumbent: "none",
    }),
  },
  {
    id: "bad-04",
    category: "vague_or_bad",
    name: "VibeMetaverse",
    url: "https://vibemetaverse.example.com",
    description: "3D virtual office avatars for casual standups.",
    expectedVerdict: "rethink",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "vibemetaverse",
      count: 3,
      fundedCount: 0,
      topic: "3D avatar standup meetings",
      incumbent: "Gather",
    }),
  },
  {
    id: "bad-05",
    category: "vague_or_bad",
    name: "PromptMagicPro",
    url: "https://promptmagicpro.example.com",
    description: "A directory of 10,000 generic ChatGPT prompts for everyone.",
    expectedVerdict: "rethink",
    sourceHealth: HEALTHY_SOURCES,
    rawEvidence: buildStrongEvidenceBatch({
      slug: "promptmagicpro",
      count: 2,
      fundedCount: 0,
      topic: "Static prompt directory bookmarks",
      incumbent: "bookmarks",
    }),
  },
];
