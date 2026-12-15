import type {
  Competitor,
  HomepageAudit,
  OutreachDraft,
  PainCluster,
  SourceHealthEntry,
} from "@/db/schema";
import type { StreamedEvidenceItem, StreamedProduct, StreamedScan } from "@/hooks/useScanStream";
import { calculateLeadRank, type BudgetTier, type IntentType } from "@/lib/scoring/leadRank";
import { computeBudgetProofMatrix, type BudgetProofMatrixSummary } from "@/lib/scoring/matrix";
import { computeVerdict } from "@/lib/scoring/verdict";

export interface DemoScanFixture {
  scan: StreamedScan;
  product: StreamedProduct;
  competitors: Competitor[];
  evidence: StreamedEvidenceItem[];
  painClusters: PainCluster[];
  homepageAudit: HomepageAudit;
  outreachDrafts: Record<string, OutreachDraft[]>;
  matrix: BudgetProofMatrixSummary;
}

const DEMO_SCAN_ID = "demo-auditpulse-0000-0000-000000000001";
const DEMO_PRODUCT_ID = "demo-auditpulse-prod-0000-000000000001";

interface RawDemoProof {
  id: string;
  source: "hacker_news" | "github" | "stack_exchange" | "exa";
  canonicalUrl: string;
  authorHandle: string;
  authorPublicLink: string | null;
  daysAgo: number;
  excerptClean: string;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
}

const RAW_DEMO_PROOFS: RawDemoProof[] = [
  {
    id: "demo-ev-01",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42100101",
    authorHandle: "cto_meridian",
    authorPublicLink: "https://meridianops.example.com",
    daysAgo: 4,
    excerptClean:
      "We are paying $18,000 a year for Vanta and still spent 40 engineering hours last week taking manual AWS IAM screenshots for our SOC 2 Type II renewal. Looking for a Terraform-native alternative that pulls evidence straight from CI.",
    verifiedQuote:
      "We are paying $18,000 a year for Vanta and still spent 40 engineering hours last week taking manual AWS IAM screenshots for our SOC 2 Type II renewal.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We are paying $18,000 a year for Vanta",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-02",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/418",
    authorHandle: "sre-kendra",
    authorPublicLink: "https://github.com/sre-kendra",
    daysAgo: 6,
    excerptClean:
      "This GitHub Actions evidence sync issue has been open with wontfix for 5 months. Our enterprise audit deadline is next month and we are evaluating alternatives because broken PR checks block our compliance sign-off.",
    verifiedQuote:
      "This GitHub Actions evidence sync issue has been open with wontfix for 5 months. Our enterprise audit deadline is next month and we are evaluating alternatives",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "Our enterprise audit deadline is next month",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-03",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42100205",
    authorHandle: "devsec_rohan",
    authorPublicLink: "https://rohanbuilds.example.com",
    daysAgo: 9,
    excerptClean:
      "Drata quoted us $24k/yr just to add ISO 27001 and multi-region AWS accounts. Has anyone switched to a developer-first compliance tool with transparent pricing?",
    verifiedQuote:
      "Drata quoted us $24k/yr just to add ISO 27001 and multi-region AWS accounts. Has anyone switched to a developer-first compliance tool with transparent pricing?",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Drata quoted us $24k/yr just to add ISO 27001",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-04",
    source: "github",
    canonicalUrl: "https://github.com/drata/agent-cli/issues/289",
    authorHandle: "ops-tomas",
    authorPublicLink: "https://github.com/ops-tomas",
    daysAgo: 11,
    excerptClean:
      "Marking Linux workstation attestation as enterprise-only breaks our 35-person engineering org. We wrote a brittle Python cron script to export osquery logs into spreadsheets every Friday.",
    verifiedQuote:
      "Marking Linux workstation attestation as enterprise-only breaks our 35-person engineering org. We wrote a brittle Python cron script to export osquery logs into spreadsheets every Friday.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote:
      "We wrote a brittle Python cron script to export osquery logs into spreadsheets every Friday.",
    intentType: "workaround_request",
  },
  {
    id: "demo-ev-05",
    source: "stack_exchange",
    canonicalUrl: "https://security.stackexchange.com/questions/278901",
    authorHandle: "sec_arch_lee",
    authorPublicLink: null,
    daysAgo: 12,
    excerptClean:
      "Our auditor rejected auto-generated screenshots because they lacked git commit hashes and reviewer approvals. We spend $1,500/mo on compliance SaaS plus 2 days per quarter reconciling Jira tickets by hand.",
    verifiedQuote:
      "Our auditor rejected auto-generated screenshots because they lacked git commit hashes and reviewer approvals. We spend $1,500/mo on compliance SaaS",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We spend $1,500/mo on compliance SaaS",
    intentType: "comparing",
  },
  {
    id: "demo-ev-06",
    source: "exa",
    canonicalUrl: "https://devopsforum.example.org/t/soc2-evidence-drift/9912",
    authorHandle: "platform_maya",
    authorPublicLink: "https://mayaplatform.example.com",
    daysAgo: 15,
    excerptClean:
      "Every time we spin up an ephemeral preview environment in AWS, our compliance dashboard flags 80 false-positive alerts. Paying $15k a year for alert fatigue makes zero sense.",
    verifiedQuote:
      "Every time we spin up an ephemeral preview environment in AWS, our compliance dashboard flags 80 false-positive alerts. Paying $15k a year for alert fatigue makes zero sense.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Paying $15k a year for alert fatigue makes zero sense.",
    intentType: "venting",
  },
  {
    id: "demo-ev-07",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42100440",
    authorHandle: "founder_elena",
    authorPublicLink: "https://elenafounder.example.com",
    daysAgo: 18,
    excerptClean:
      "We just lost a $90k enterprise pilot because our SOC 2 observation window slipped by three weeks while waiting on manual vendor risk questionnaires. Need continuous evidence collection that works out of the box.",
    verifiedQuote:
      "We just lost a $90k enterprise pilot because our SOC 2 observation window slipped by three weeks while waiting on manual vendor risk questionnaires.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We just lost a $90k enterprise pilot",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-08",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/502",
    authorHandle: "infra_dan",
    authorPublicLink: "https://github.com/infra-dan",
    daysAgo: 20,
    excerptClean:
      "No maintainer response in 60 days on Terraform drift detection. Our team maintains 14 custom shell scripts just to prove S3 encryption and CloudTrail retention to our auditor.",
    verifiedQuote:
      "No maintainer response in 60 days on Terraform drift detection. Our team maintains 14 custom shell scripts just to prove S3 encryption and CloudTrail retention to our auditor.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "Our team maintains 14 custom shell scripts just to prove S3 encryption",
    intentType: "workaround_request",
  },
  {
    id: "demo-ev-09",
    source: "exa",
    canonicalUrl: "https://cloudsec-community.example.org/posts/vanta-renewal-shock",
    authorHandle: "vp_eng_sam",
    authorPublicLink: null,
    daysAgo: 22,
    excerptClean:
      "Our compliance platform renewal jumped 45% to $22,000/yr with zero new Kubernetes integrations. Actively comparing lighter engineering-first compliance tools before Q3 renewal.",
    verifiedQuote:
      "Our compliance platform renewal jumped 45% to $22,000/yr with zero new Kubernetes integrations. Actively comparing lighter engineering-first compliance tools before Q3 renewal.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Our compliance platform renewal jumped 45% to $22,000/yr",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-10",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/19442",
    authorHandle: "k8s_priya",
    authorPublicLink: null,
    daysAgo: 25,
    excerptClean:
      "We built an internal Lambda pipeline to snapshot RDS backup policies and GitHub branch protection rules because our $1,200/mo compliance tool misses mono-repo CODEOWNERS checks.",
    verifiedQuote:
      "We built an internal Lambda pipeline to snapshot RDS backup policies and GitHub branch protection rules because our $1,200/mo compliance tool misses mono-repo CODEOWNERS checks.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "our $1,200/mo compliance tool misses mono-repo CODEOWNERS checks.",
    intentType: "workaround_request",
  },
  {
    id: "demo-ev-11",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42100811",
    authorHandle: "engmgr_carlos",
    authorPublicLink: "https://carloseng.example.com",
    daysAgo: 27,
    excerptClean:
      "Quarterly access reviews are still a nightmare of CSV exports from Okta, GitHub, and AWS. We pay an external consultant $6,000 every audit cycle just to clean up stale access spreadsheets.",
    verifiedQuote:
      "Quarterly access reviews are still a nightmare of CSV exports from Okta, GitHub, and AWS. We pay an external consultant $6,000 every audit cycle just to clean up stale access spreadsheets.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "We pay an external consultant $6,000 every audit cycle",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-12",
    source: "github",
    canonicalUrl: "https://github.com/drata/agent-cli/issues/331",
    authorHandle: "secops_nina",
    authorPublicLink: "https://github.com/secops-nina",
    daysAgo: 31,
    excerptClean:
      "Audit evidence export times out on repositories with >500 PRs per quarter. Marked wontfix unless we upgrade to enterprise tier; evaluating switching before our August renewal.",
    verifiedQuote:
      "Audit evidence export times out on repositories with >500 PRs per quarter. Marked wontfix unless we upgrade to enterprise tier; evaluating switching before our August renewal.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "evaluating switching before our August renewal.",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-13",
    source: "exa",
    canonicalUrl: "https://saasbuilders.example.org/t/soc2-for-small-teams/4110",
    authorHandle: "cto_hannah",
    authorPublicLink: null,
    daysAgo: 34,
    excerptClean:
      "We are a 12-person B2B SaaS team preparing for our first SOC 2 Type I audit. Current quotes from Drata and Vanta are $14k+ before auditor fees, so we are hacking together Notion checklists.",
    verifiedQuote:
      "Current quotes from Drata and Vanta are $14k+ before auditor fees, so we are hacking together Notion checklists.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "so we are hacking together Notion checklists.",
    intentType: "comparing",
  },
  {
    id: "demo-ev-14",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42101190",
    authorHandle: "infra_ben",
    authorPublicLink: null,
    daysAgo: 38,
    excerptClean:
      "Why do compliance tools still require installing heavy MDM agents on developer laptops when all our production access is short-lived OIDC through GitHub Actions?",
    verifiedQuote:
      "Why do compliance tools still require installing heavy MDM agents on developer laptops when all our production access is short-lived OIDC through GitHub Actions?",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
  {
    id: "demo-ev-15",
    source: "stack_exchange",
    canonicalUrl: "https://security.stackexchange.com/questions/279310",
    authorHandle: "audit_prep_dev",
    authorPublicLink: null,
    daysAgo: 42,
    excerptClean:
      "Mapping SOC 2 CC8.1 change management controls to GitHub pull requests takes our lead engineer a full week every year because our compliance portal cannot parse squash-merged commits.",
    verifiedQuote:
      "Mapping SOC 2 CC8.1 change management controls to GitHub pull requests takes our lead engineer a full week every year",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "takes our lead engineer a full week every year",
    intentType: "workaround_request",
  },
  {
    id: "demo-ev-16",
    source: "exa",
    canonicalUrl: "https://engleaders.example.org/discussions/continuous-compliance",
    authorHandle: "vp_platform_max",
    authorPublicLink: "https://maxplatform.example.com",
    daysAgo: 45,
    excerptClean:
      "We need continuous evidence verification wired directly into Terraform plans so non-compliant IAM policies fail in CI instead of showing up 90 days later in an audit report.",
    verifiedQuote:
      "We need continuous evidence verification wired directly into Terraform plans so non-compliant IAM policies fail in CI instead of showing up 90 days later in an audit report.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "non-compliant IAM policies fail in CI instead of showing up 90 days later",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-17",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42101502",
    authorHandle: "indie_sarah",
    authorPublicLink: null,
    daysAgo: 49,
    excerptClean:
      "SOC 2 compliance feels like pure theater for early-stage startups, wish there were a free open-source checklist so we did not have to deal with auditors at all.",
    verifiedQuote:
      "SOC 2 compliance feels like pure theater for early-stage startups, wish there were a free open-source checklist",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
  {
    id: "demo-ev-18",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/549",
    authorHandle: "cloud_jules",
    authorPublicLink: "https://github.com/cloud-jules",
    daysAgo: 52,
    excerptClean:
      "GCP Workload Identity Federation is still unsupported after 9 months. We are paying $16k/yr and forced to create static JSON service keys just to keep the compliance check green.",
    verifiedQuote:
      "GCP Workload Identity Federation is still unsupported after 9 months. We are paying $16k/yr and forced to create static JSON service keys just to keep the compliance check green.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We are paying $16k/yr",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-19",
    source: "exa",
    canonicalUrl: "https://secops-hub.example.org/threads/iso-27001-evidence-automation",
    authorHandle: "ciso_rachel",
    authorPublicLink: null,
    daysAgo: 57,
    excerptClean:
      "Cross-mapping controls between SOC 2 and ISO 27001 still duplicates 60% of our evidence uploads. Looking for a unified policy-as-code engine with auditor-ready read-only links.",
    verifiedQuote:
      "Cross-mapping controls between SOC 2 and ISO 27001 still duplicates 60% of our evidence uploads. Looking for a unified policy-as-code engine with auditor-ready read-only links.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "duplicates 60% of our evidence uploads",
    intentType: "seeking_alternative",
  },
  {
    id: "demo-ev-20",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42101899",
    authorHandle: "devlead_omar",
    authorPublicLink: null,
    daysAgo: 61,
    excerptClean:
      "Compliance dashboards are annoying to configure when you just want to ship code.",
    verifiedQuote:
      "Compliance dashboards are annoying to configure when you just want to ship code.",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
  {
    id: "demo-ev-21",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/19611",
    authorHandle: "platform_alex",
    authorPublicLink: null,
    daysAgo: 66,
    excerptClean:
      "We already pay $950/mo for a compliance dashboard, mostly for the trust center badge, even though our audit only happens once a year.",
    verifiedQuote:
      "We already pay $950/mo for a compliance dashboard, mostly for the trust center badge, even though our audit only happens once a year.",
    painScore: 3,
    budgetTier: "active_spend",
    budgetQuote: "We already pay $950/mo for a compliance dashboard",
    intentType: "comparing",
  },
  {
    id: "demo-ev-22",
    source: "exa",
    canonicalUrl: "https://devforums.example.org/t/compliance-docs-notes",
    authorHandle: "hobby_dev",
    authorPublicLink: null,
    daysAgo: 72,
    excerptClean:
      "Just reading up on what SOC 2 Type I requires out of curiosity for a side project.",
    verifiedQuote:
      "Just reading up on what SOC 2 Type I requires out of curiosity for a side project.",
    painScore: 2,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "other",
  },
];

export function buildDemoScanFixture(
  referenceDate: Date = new Date("2026-12-13T12:00:00Z")
): DemoScanFixture {
  const evidence: StreamedEvidenceItem[] = RAW_DEMO_PROOFS.map((raw) => {
    const publishedAt = new Date(
      referenceDate.getTime() - raw.daysAgo * 24 * 60 * 60 * 1000
    ).toISOString();

    const rank = calculateLeadRank({
      painScore: raw.painScore,
      budgetTier: raw.budgetTier,
      intentType: raw.intentType,
      ageDays: raw.daysAgo,
      isReplyFriendlyThread: raw.source !== "exa",
      hasPublicAuthorLink: Boolean(raw.authorPublicLink),
      isLockedOrArchivedThread: false,
    });

    return {
      id: raw.id,
      scanId: DEMO_SCAN_ID,
      problemStatementId: null,
      source: raw.source,
      canonicalUrl: raw.canonicalUrl,
      authorHandle: raw.authorHandle,
      authorPublicLink: raw.authorPublicLink,
      publishedAt,
      excerptClean: raw.excerptClean,
      verifiedQuote: raw.verifiedQuote,
      painScore: raw.painScore,
      budgetTier: raw.budgetTier,
      budgetQuote: raw.budgetQuote,
      intentType: raw.intentType,
      leadRank: rank.score,
    };
  }).sort((a, b) => b.leadRank - a.leadRank);

  const sourceHealth = {
    exa: { source: "exa", status: "ok" as const, fetchedCount: 38, latencyMs: 820 },
    hacker_news: { source: "hacker_news", status: "ok" as const, fetchedCount: 44, latencyMs: 410 },
    github: { source: "github", status: "ok" as const, fetchedCount: 29, latencyMs: 650 },
    stack_exchange: {
      source: "stack_exchange",
      status: "ok" as const,
      fetchedCount: 19,
      latencyMs: 390,
    },
  } satisfies Record<"exa" | "hacker_news" | "github" | "stack_exchange", SourceHealthEntry>;

  const verdictResult = computeVerdict({
    evidence: evidence.map((e) => ({
      painScore: e.painScore,
      budgetTier: e.budgetTier,
      ageDays: Math.max(
        0,
        Math.floor((referenceDate.getTime() - new Date(e.publishedAt).getTime()) / 86_400_000)
      ),
    })),
    sourceHealth: {
      exa: sourceHealth.exa.status,
      hacker_news: sourceHealth.hacker_news.status,
      github: sourceHealth.github.status,
      stack_exchange: sourceHealth.stack_exchange.status,
    },
  });

  const matrix = computeBudgetProofMatrix(evidence);

  const product: StreamedProduct = {
    id: DEMO_PRODUCT_ID,
    name: "AuditPulse (Demo: Continuous SOC 2 & ISO 27001 Evidence)",
    canonicalUrl: "https://auditpulse.example.com",
    inferredIcpJson: {
      targetRole: "VP Engineering / Head of DevSecOps / Technical CTO",
      companySize: "15-200 employees (B2B SaaS & Cloud Infra)",
      category: "Policy-as-Code Compliance Automation",
      coreValueProp:
        "Continuous Terraform & CI-native SOC 2 / ISO 27001 evidence verification without manual screenshots or renewal shock.",
      painHypotheses: [
        "Teams paying $15k-$24k/yr for Vanta or Drata still spend 40+ engineering hours capturing manual IAM and PR screenshots.",
        "Abandoned GitHub issues on Linux attestation, GCP OIDC, and Terraform drift force brittle cron scripts.",
      ],
      outreachTone: "technical_peer",
    },
  };

  const scan: StreamedScan = {
    id: DEMO_SCAN_ID,
    productId: DEMO_PRODUCT_ID,
    status: "completed",
    sourceHealthJson: sourceHealth,
    isPartial: verdictResult.isPartial,
    verdict: verdictResult.verdict,
    strongCount: verdictResult.strongCount,
    fundedCount: verdictResult.fundedCount,
    costCents: 3,
    completedAt: referenceDate.toISOString(),
    createdAt: new Date(referenceDate.getTime() - 28_000).toISOString(),
  };

  const competitors: Competitor[] = [
    {
      id: "demo-comp-01",
      productId: DEMO_PRODUCT_ID,
      name: "Vanta",
      url: "https://vanta.com",
      githubRepo: "vanta-inc/compliance-agent",
      trackGraveyard: true,
    },
    {
      id: "demo-comp-02",
      productId: DEMO_PRODUCT_ID,
      name: "Drata",
      url: "https://drata.com",
      githubRepo: "drata/agent-cli",
      trackGraveyard: true,
    },
  ];

  const painClusters: PainCluster[] = [
    {
      id: "demo-cluster-01",
      scanId: DEMO_SCAN_ID,
      label: "Manual Screenshot & Renewal Tax ($15k-$24k/yr)",
      summary:
        "Paying Vanta/Drata customers report 40+ engineering hours per audit cycle capturing manual IAM, PR, and access-review screenshots alongside 45% renewal hikes.",
      evidenceIdsJson: ["demo-ev-01", "demo-ev-03", "demo-ev-05", "demo-ev-09", "demo-ev-11"],
      fundedRatio: 1.0,
    },
    {
      id: "demo-cluster-02",
      scanId: DEMO_SCAN_ID,
      label: "Abandoned GitHub & CI/Terraform Drift Gaps",
      summary:
        "Stale wontfix/enterprise-only GitHub issues around GitHub Actions sync, Linux attestation, GCP OIDC, and Terraform drift push teams to maintain brittle shell scripts.",
      evidenceIdsJson: [
        "demo-ev-02",
        "demo-ev-04",
        "demo-ev-08",
        "demo-ev-12",
        "demo-ev-16",
        "demo-ev-18",
      ],
      fundedRatio: 1.0,
    },
    {
      id: "demo-cluster-03",
      scanId: DEMO_SCAN_ID,
      label: "Audit Delays Blocking Enterprise Deals",
      summary:
        "Multi-week observation window slips, ephemeral AWS preview false positives, and duplicate SOC 2 / ISO 27001 mapping slow down $90k+ enterprise pilots.",
      evidenceIdsJson: ["demo-ev-06", "demo-ev-07", "demo-ev-10", "demo-ev-15", "demo-ev-19"],
      fundedRatio: 1.0,
    },
  ];

  const homepageAudit: HomepageAudit = {
    id: "demo-audit-01",
    scanId: DEMO_SCAN_ID,
    mismatchesJson: [
      {
        homepageCopy: "Streamline your governance, risk, and compliance lifecycle with AI.",
        buyerLanguage:
          "Pull SOC 2 & ISO 27001 evidence straight from Terraform and GitHub Actions - zero manual AWS screenshots.",
        explanation:
          "Buyers never search for governance lifecycle. They complain about 40 engineering hours of manual IAM/PR screenshots while paying $18k/yr.",
        evidenceItemIds: ["demo-ev-01", "demo-ev-05", "demo-ev-16"],
      },
      {
        homepageCopy: "Enterprise-grade trust management platform for modern teams.",
        buyerLanguage:
          "Transparent pricing with GCP OIDC, Linux attestation, and multi-region AWS included - no enterprise-only paywalls.",
        explanation:
          "Incumbent renewal shocks ($22k-$24k/yr) and gating basic Linux/GCP checks behind enterprise tiers are the #1 switching trigger.",
        evidenceItemIds: ["demo-ev-03", "demo-ev-04", "demo-ev-09", "demo-ev-18"],
      },
      {
        homepageCopy: "Automated continuous monitoring across your cloud stack.",
        buyerLanguage:
          "Zero false positives on ephemeral preview environments; fail non-compliant IAM policies in CI before merge.",
        explanation:
          "Generic continuous monitoring triggers skepticism because incumbents flood teams with 80+ false-positive alerts on preview environments.",
        evidenceItemIds: ["demo-ev-06", "demo-ev-08", "demo-ev-16"],
      },
    ],
    heroRewritesJson: [
      {
        headline:
          "SOC 2 & ISO 27001 evidence straight from Terraform and GitHub - zero manual screenshots.",
        subheadline:
          "Stop paying $18k+/yr for compliance dashboards that still cost 40 engineering hours per renewal. AuditPulse verifies IAM, PR approvals, and cloud policies directly in CI.",
        rationale:
          "Directly mirrors verbatim buyer language around manual AWS screenshots, Terraform/CI integration, and incumbent renewal pricing.",
        evidenceItemIds: ["demo-ev-01", "demo-ev-05", "demo-ev-16"],
      },
      {
        headline:
          "Pass enterprise SOC 2 renewals without $24k/yr renewal shocks or brittle cron scripts.",
        subheadline:
          "Built for 15-200 person engineering teams: native Linux attestation, GCP OIDC, and auditor-ready git commit proofs included on every plan.",
        rationale:
          "Addresses the exact switching triggers surfaced in Competitor Graveyard GitHub issues and Hacker News threads.",
        evidenceItemIds: ["demo-ev-03", "demo-ev-04", "demo-ev-18"],
      },
    ],
    objectionsJson: [
      {
        objection:
          "Will our external auditor accept automated CI evidence without manual screenshots?",
        suggestedResponse:
          "Every evidence artifact includes immutable git commit hashes, PR reviewer timestamps, and read-only auditor links mapped to SOC 2 CC8.1 and ISO 27001.",
        evidenceItemIds: ["demo-ev-05", "demo-ev-15", "demo-ev-19"],
      },
      {
        objection: "Will switching mid-year reset our SOC 2 Type II observation window?",
        suggestedResponse:
          "AuditPulse imports historical GitHub PRs and CloudTrail logs retroactively so your observation window stays continuous with zero deal slippage.",
        evidenceItemIds: ["demo-ev-07", "demo-ev-12"],
      },
      {
        objection: "Does it require heavy MDM agents or static cloud service keys?",
        suggestedResponse:
          "No static JSON keys required - supports short-lived AWS/GCP OIDC federation and lightweight osquery attestation for Linux and macOS.",
        evidenceItemIds: ["demo-ev-14", "demo-ev-18"],
      },
    ],
  };

  const outreachDrafts: Record<string, OutreachDraft[]> = {
    "demo-ev-01": [
      {
        id: "demo-draft-01-pub",
        evidenceItemId: "demo-ev-01",
        mode: "public_reply",
        tone: "technical_peer",
        threadContextSummary:
          "Thread discusses AWS IAM screenshot fatigue during SOC 2 Type II renewals; no one has shared an automated CloudTrail + git-signed evidence pattern yet.",
        body: "We ran into the exact same IAM screenshot bottleneck last renewal. What finally got our auditor to drop manual screenshots was exporting a signed JSON bundle from CI on every Terraform apply (IAM policy diff + PR approval SHA + CloudTrail event ID) and sharing a read-only S3/HTML index per control. Happy to share the control-mapping checklist if useful.",
        wordCount: 58,
        editedByUser: false,
      },
      {
        id: "demo-draft-01-dm",
        evidenceItemId: "demo-ev-01",
        mode: "direct_note",
        tone: "technical_peer",
        threadContextSummary:
          "Author posted publicly on HN and linked meridianops.example.com in their public profile.",
        body: "Saw your HN note about spending 40 engineering hours on manual AWS IAM screenshots despite paying $18k/yr. We built AuditPulse specifically to pull auditor-ready SOC 2 evidence straight from Terraform and GitHub Actions without manual screenshots. If you are open to a 10-minute look before your next renewal, happy to send a sandbox link - no pressure either way.",
        wordCount: 59,
        editedByUser: false,
      },
    ],
    "demo-ev-02": [
      {
        id: "demo-draft-02-pub",
        evidenceItemId: "demo-ev-02",
        mode: "public_reply",
        tone: "technical_peer",
        threadContextSummary:
          "GitHub issue #418 marked wontfix for 5 months; several commenters need a quick workaround for GitHub Actions PR approval exports.",
        body: "For anyone blocked before an upcoming audit deadline: you can query the GitHub GraphQL pullRequests endpoint filtered by mergedAt in your observation window, pull approved reviews plus commit SHAs, and emit a deterministic CSV/JSON artifact directly in a scheduled GitHub Action. Auditors generally accept that alongside branch-protection settings JSON.",
        wordCount: 50,
        editedByUser: false,
      },
      {
        id: "demo-draft-02-dm",
        evidenceItemId: "demo-ev-02",
        mode: "direct_note",
        tone: "technical_peer",
        threadContextSummary: "Public GitHub profile link available for sre-kendra.",
        body: "Noticed you were blocked by the wontfix GitHub Actions sync issue ahead of next month enterprise audit. We built a drop-in CI evidence collector that handles PR approvals and branch protection without hitting timeouts. Happy to share the open checklist or a quick test run if it helps you hit your deadline.",
        wordCount: 52,
        editedByUser: false,
      },
    ],
  };

  return {
    scan,
    product,
    competitors,
    evidence,
    painClusters,
    homepageAudit,
    outreachDrafts,
    matrix,
  };
}
