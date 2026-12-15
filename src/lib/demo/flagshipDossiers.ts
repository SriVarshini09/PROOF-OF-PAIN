import type { Dossier, PainCluster, Product, Scan, SourceHealthEntry } from "@/db/schema";
import type {
  AnonymizedTrackerStats,
  DossierEvidenceItem,
  DossierViewData,
} from "@/lib/dossiers/service";
import { calculateLeadRank, type BudgetTier, type IntentType } from "@/lib/scoring/leadRank";
import { computeBudgetProofMatrix } from "@/lib/scoring/matrix";
import { computeVerdict, type SourceHealthMap } from "@/lib/scoring/verdict";

export const FLAGSHIP_DOSSIER_SLUGS = [
  "soc2-automation",
  "uptime-monitoring",
  "transactional-email",
] as const;

export type FlagshipDossierSlug = (typeof FLAGSHIP_DOSSIER_SLUGS)[number];

interface RawFlagshipProof {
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

interface RawFlagshipCluster {
  id: string;
  label: string;
  summary: string;
  evidenceIds: string[];
}

interface FlagshipDossierSpec {
  slug: FlagshipDossierSlug;
  category: string;
  tagline: string;
  productId: string;
  scanId: string;
  dossierId: string;
  workspaceId: string;
  productName: string;
  canonicalUrl: string;
  viewsCount: number;
  icp: {
    targetRole: string;
    companySize: string;
    category: string;
    coreValueProp: string;
    painHypotheses: string[];
  };
  trackerStats: AnonymizedTrackerStats;
  proofs: RawFlagshipProof[];
  clusters: RawFlagshipCluster[];
}

const SOC2_PROOFS: RawFlagshipProof[] = [
  {
    id: "fs-soc2-01",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42910101",
    authorHandle: "cto_meridian",
    authorPublicLink: "https://meridianops.example.com",
    daysAgo: 3,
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
    id: "fs-soc2-02",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/612",
    authorHandle: "sre-kendra",
    authorPublicLink: "https://github.com/sre-kendra",
    daysAgo: 5,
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
    id: "fs-soc2-03",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42910205",
    authorHandle: "devsec_rohan",
    authorPublicLink: "https://rohanbuilds.example.com",
    daysAgo: 7,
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
    id: "fs-soc2-04",
    source: "stack_exchange",
    canonicalUrl: "https://security.stackexchange.com/questions/281410",
    authorHandle: "cloudsec_marta",
    authorPublicLink: null,
    daysAgo: 9,
    excerptClean:
      "Our auditor rejected our automated screenshots from our current GRC tool because timestamps did not match AWS CloudTrail logs. We had to write a custom Python script to export 140 IAM policies manually.",
    verifiedQuote:
      "Our auditor rejected our automated screenshots from our current GRC tool because timestamps did not match AWS CloudTrail logs. We had to write a custom Python script",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "We had to write a custom Python script to export 140 IAM policies manually.",
    intentType: "workaround_request",
  },
  {
    id: "fs-soc2-05",
    source: "github",
    canonicalUrl: "https://github.com/drata/agent-releases/issues/314",
    authorHandle: "platform-liam",
    authorPublicLink: "https://github.com/platform-liam",
    daysAgo: 12,
    excerptClean:
      "Linux workstation agent breaks on Ubuntu 24.04 every kernel update and support told us custom Linux checks are enterprise-only. Half our engineering org runs Linux.",
    verifiedQuote:
      "Linux workstation agent breaks on Ubuntu 24.04 every kernel update and support told us custom Linux checks are enterprise-only.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "support told us custom Linux checks are enterprise-only.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-06",
    source: "exa",
    canonicalUrl: "https://community.devops.example.org/t/soc2-renewal-pain/9402",
    authorHandle: "vpeng_diego",
    authorPublicLink: "https://diegoinfra.example.com",
    daysAgo: 14,
    excerptClean:
      "We just got hit with a 35% renewal uplift on our compliance platform ($15k to $20.2k) even though our headcount barely changed. Actively shopping for an alternative before Q2.",
    verifiedQuote:
      "We just got hit with a 35% renewal uplift on our compliance platform ($15k to $20.2k) even though our headcount barely changed. Actively shopping for an alternative before Q2.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "35% renewal uplift on our compliance platform ($15k to $20.2k)",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-07",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42910412",
    authorHandle: "founder_nadia",
    authorPublicLink: "https://nadiaai.example.com",
    daysAgo: 17,
    excerptClean:
      "Enterprise prospect is holding a $90k annual contract until we hand over a clean SOC 2 Type I report. Every incumbent vendor wants a 12-month lock-in and 3 weeks of sales calls.",
    verifiedQuote:
      "Enterprise prospect is holding a $90k annual contract until we hand over a clean SOC 2 Type I report. Every incumbent vendor wants a 12-month lock-in",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Enterprise prospect is holding a $90k annual contract",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-08",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/20188",
    authorHandle: "k8s_tomasz",
    authorPublicLink: null,
    daysAgo: 20,
    excerptClean:
      "Is there a CLI-first way to verify Kubernetes RBAC and GitHub branch protection rules continuously for SOC 2 without paying $1,500/month for a bloated compliance dashboard?",
    verifiedQuote:
      "verify Kubernetes RBAC and GitHub branch protection rules continuously for SOC 2 without paying $1,500/month for a bloated compliance dashboard?",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "without paying $1,500/month for a bloated compliance dashboard?",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-09",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/644",
    authorHandle: "secops-priya",
    authorPublicLink: "https://github.com/secops-priya",
    daysAgo: 23,
    excerptClean:
      "Terraform state drift evidence still fails when using workspaces in Terraform Cloud. We maintain a fragile cron job exporting JSON plans into S3 every Friday.",
    verifiedQuote:
      "Terraform state drift evidence still fails when using workspaces in Terraform Cloud. We maintain a fragile cron job exporting JSON plans into S3 every Friday.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "We maintain a fragile cron job exporting JSON plans into S3 every Friday.",
    intentType: "workaround_request",
  },
  {
    id: "fs-soc2-10",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42910601",
    authorHandle: "ops_chloe",
    authorPublicLink: "https://chloesystems.example.com",
    daysAgo: 26,
    excerptClean:
      "Our compliance vendor's trust center add-on costs an extra $6,000/yr just to share NDAs and SOC 2 PDFs with prospects. We are migrating off as soon as our contract expires.",
    verifiedQuote:
      "Our compliance vendor's trust center add-on costs an extra $6,000/yr just to share NDAs and SOC 2 PDFs with prospects. We are migrating off",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "trust center add-on costs an extra $6,000/yr",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-11",
    source: "exa",
    canonicalUrl: "https://indiehackers.com/post/soc2-costs-killing-seed-startups-991",
    authorHandle: "seed_alex",
    authorPublicLink: "https://alexship.example.com",
    daysAgo: 29,
    excerptClean:
      "Spent $12k on compliance software plus $16k on the CPA audit and our CTO still spent two full sprints chasing Slack approvals and screenshot evidence.",
    verifiedQuote:
      "Spent $12k on compliance software plus $16k on the CPA audit and our CTO still spent two full sprints chasing Slack approvals and screenshot evidence.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Spent $12k on compliance software plus $16k on the CPA audit",
    intentType: "venting",
  },
  {
    id: "fs-soc2-12",
    source: "github",
    canonicalUrl: "https://github.com/drata/agent-releases/issues/389",
    authorHandle: "infra-elena",
    authorPublicLink: "https://github.com/infra-elena",
    daysAgo: 32,
    excerptClean:
      "False positive alerts on ephemeral preview environments flood our Slack every deploy. Maintainers marked environment ignore rules as wontfix last quarter.",
    verifiedQuote:
      "False positive alerts on ephemeral preview environments flood our Slack every deploy. Maintainers marked environment ignore rules as wontfix last quarter.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "flood our Slack every deploy",
    intentType: "venting",
  },
  {
    id: "fs-soc2-13",
    source: "exa",
    canonicalUrl: "https://dev.to/seceng/how-we-automated-soc2-evidence-2026",
    authorHandle: "seceng_omar",
    authorPublicLink: "https://omarsec.example.com",
    daysAgo: 35,
    excerptClean:
      "Current quotes from Drata and Vanta are $14k+ before auditor fees, so we are hacking together Notion checklists and GitHub Actions scripts to pass Type I.",
    verifiedQuote:
      "Current quotes from Drata and Vanta are $14k+ before auditor fees, so we are hacking together Notion checklists",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "so we are hacking together Notion checklists",
    intentType: "comparing",
  },
  {
    id: "fs-soc2-14",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42910890",
    authorHandle: "infra_ben",
    authorPublicLink: null,
    daysAgo: 39,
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
    id: "fs-soc2-15",
    source: "stack_exchange",
    canonicalUrl: "https://security.stackexchange.com/questions/282190",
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
    id: "fs-soc2-16",
    source: "exa",
    canonicalUrl: "https://engleaders.example.org/discussions/continuous-compliance-2026",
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
    id: "fs-soc2-17",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42911102",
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
    id: "fs-soc2-18",
    source: "github",
    canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/699",
    authorHandle: "cloud_jules",
    authorPublicLink: "https://github.com/cloud-jules",
    daysAgo: 53,
    excerptClean:
      "Multi-account GCP Organization sync drops custom IAM bindings silently and shows green until the auditor pulls raw gcloud output. We pay $16k/yr and still double-check everything.",
    verifiedQuote:
      "Multi-account GCP Organization sync drops custom IAM bindings silently and shows green until the auditor pulls raw gcloud output. We pay $16k/yr",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We pay $16k/yr and still double-check everything.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-soc2-19",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/20495",
    authorHandle: "sre_farah",
    authorPublicLink: null,
    daysAgo: 58,
    excerptClean:
      "Quarterly access reviews across Okta, GitHub, and AWS RDS take 12 hours of spreadsheet wrangling because our compliance platform cannot correlate service accounts with team owners.",
    verifiedQuote:
      "Quarterly access reviews across Okta, GitHub, and AWS RDS take 12 hours of spreadsheet wrangling",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "take 12 hours of spreadsheet wrangling",
    intentType: "workaround_request",
  },
  {
    id: "fs-soc2-20",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42911440",
    authorHandle: "ciso_kenji",
    authorPublicLink: "https://kenjisec.example.com",
    daysAgo: 62,
    excerptClean:
      "Comparing Secureframe, Drata, and Vanta for a 45-person fintech: all three quote $18k-$25k/yr and none export raw evidence bundles cleanly if you ever leave.",
    verifiedQuote:
      "Comparing Secureframe, Drata, and Vanta for a 45-person fintech: all three quote $18k-$25k/yr and none export raw evidence bundles cleanly if you ever leave.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "all three quote $18k-$25k/yr",
    intentType: "comparing",
  },
  {
    id: "fs-soc2-21",
    source: "exa",
    canonicalUrl: "https://lobste.rs/s/soc2026/soc2_automation_rant",
    authorHandle: "rust_dev_leo",
    authorPublicLink: null,
    daysAgo: 69,
    excerptClean:
      "Anyone else annoyed by compliance checklists asking for antivirus on Linux servers? Just venting before our annual security questionnaire.",
    verifiedQuote:
      "Anyone else annoyed by compliance checklists asking for antivirus on Linux servers?",
    painScore: 3,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
];

const UPTIME_PROOFS: RawFlagshipProof[] = [
  {
    id: "fs-up-01",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42920101",
    authorHandle: "sre_marcus",
    authorPublicLink: "https://marcusops.example.com",
    daysAgo: 2,
    excerptClean:
      "We are paying $1,400/month for Datadog Synthetics and PagerDuty combined just to ping 60 API endpoints and page 6 engineers. Looking for a simpler uptime + on-call alternative.",
    verifiedQuote:
      "We are paying $1,400/month for Datadog Synthetics and PagerDuty combined just to ping 60 API endpoints and page 6 engineers.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "We are paying $1,400/month for Datadog Synthetics and PagerDuty combined",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-02",
    source: "github",
    canonicalUrl: "https://github.com/louislam/uptime-kuma/issues/5112",
    authorHandle: "ops-hannah",
    authorPublicLink: "https://github.com/ops-hannah",
    daysAgo: 4,
    excerptClean:
      "Multi-region verification is still marked wontfix for single-node setups. We got paged at 3am twice this month from transient US-East blips and our VP approved budget for a hosted multi-region monitor.",
    verifiedQuote:
      "We got paged at 3am twice this month from transient US-East blips and our VP approved budget for a hosted multi-region monitor.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "our VP approved budget for a hosted multi-region monitor.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-03",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42920218",
    authorHandle: "founder_tara",
    authorPublicLink: "https://taracloud.example.com",
    daysAgo: 6,
    excerptClean:
      "Pingdom doubled our annual renewal from $1,800 to $3,700 with zero new features and still lacks Terraform provider support. Ready to switch this week.",
    verifiedQuote:
      "Pingdom doubled our annual renewal from $1,800 to $3,700 with zero new features and still lacks Terraform provider support. Ready to switch this week.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Pingdom doubled our annual renewal from $1,800 to $3,700",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-04",
    source: "stack_exchange",
    canonicalUrl: "https://serverfault.com/questions/1174012",
    authorHandle: "netops_vikram",
    authorPublicLink: null,
    daysAgo: 8,
    excerptClean:
      "Our custom Prometheus Blackbox Exporter setup missed a 22-minute checkout outage because Alertmanager itself went down in the same VPC. We need an external hosted uptime monitor with SLA status pages.",
    verifiedQuote:
      "Our custom Prometheus Blackbox Exporter setup missed a 22-minute checkout outage because Alertmanager itself went down in the same VPC.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "missed a 22-minute checkout outage",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-05",
    source: "github",
    canonicalUrl: "https://github.com/checkly/checkly-cli/issues/981",
    authorHandle: "qa-devon",
    authorPublicLink: "https://github.com/qa-devon",
    daysAgo: 10,
    excerptClean:
      "Browser check overage billing hit us for $620 unexpectedly after a retry loop fired 14,000 runs overnight. Hard spend caps are locked behind enterprise plans.",
    verifiedQuote:
      "Browser check overage billing hit us for $620 unexpectedly after a retry loop fired 14,000 runs overnight. Hard spend caps are locked behind enterprise plans.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "overage billing hit us for $620 unexpectedly",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-06",
    source: "exa",
    canonicalUrl: "https://community.devops.example.org/t/statuspage-pricing-shock/7721",
    authorHandle: "engmgr_sasha",
    authorPublicLink: "https://sashabuilds.example.com",
    daysAgo: 13,
    excerptClean:
      "Atlassian Statuspage wants $399/month just for SSO on a private customer status page plus another $29/user/mo for Opsgenie. Bundling uptime + status page + on-call under $150/mo would be an instant switch.",
    verifiedQuote:
      "Atlassian Statuspage wants $399/month just for SSO on a private customer status page plus another $29/user/mo for Opsgenie.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "Atlassian Statuspage wants $399/month just for SSO",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-07",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42920455",
    authorHandle: "infra_gavin",
    authorPublicLink: "https://gavininfra.example.com",
    daysAgo: 15,
    excerptClean:
      "PagerDuty per-seat pricing crossed $950/month for our 18-person team even though only 4 engineers are on call each week. Actively evaluating alternatives with fair flat pricing.",
    verifiedQuote:
      "PagerDuty per-seat pricing crossed $950/month for our 18-person team even though only 4 engineers are on call each week.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "PagerDuty per-seat pricing crossed $950/month",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-08",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/20911",
    authorHandle: "sre_mei",
    authorPublicLink: null,
    daysAgo: 18,
    excerptClean:
      "We wrote 400 lines of Lambda cron scripts to validate SSL certificate expiry and JSON payload assertions across 90 tenant subdomains, and maintaining it steals half a day every sprint.",
    verifiedQuote:
      "We wrote 400 lines of Lambda cron scripts to validate SSL certificate expiry and JSON payload assertions across 90 tenant subdomains",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "maintaining it steals half a day every sprint.",
    intentType: "workaround_request",
  },
  {
    id: "fs-up-09",
    source: "github",
    canonicalUrl: "https://github.com/betterstack/terraform-provider/issues/204",
    authorHandle: "tf-caleb",
    authorPublicLink: "https://github.com/tf-caleb",
    daysAgo: 21,
    excerptClean:
      "Terraform provider drift destroys escalation policies on apply whenever someone edits an on-call override in the UI. Issue has been open 4 months with no maintainer response.",
    verifiedQuote:
      "Terraform provider drift destroys escalation policies on apply whenever someone edits an on-call override in the UI.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "destroys escalation policies on apply",
    intentType: "venting",
  },
  {
    id: "fs-up-10",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42920701",
    authorHandle: "cto_ananya",
    authorPublicLink: "https://ananyapay.example.com",
    daysAgo: 24,
    excerptClean:
      "Our enterprise fintech SLA requires 30-second multi-region checks with signed incident postmortem PDFs. UptimeRobot's 1-minute checks and false alerts cost us an SLA credit last quarter.",
    verifiedQuote:
      "UptimeRobot's 1-minute checks and false alerts cost us an SLA credit last quarter.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "cost us an SLA credit last quarter.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-11",
    source: "exa",
    canonicalUrl: "https://indiehackers.com/post/uptime-monitoring-bill-shock-412",
    authorHandle: "saas_nico",
    authorPublicLink: "https://nicosaas.example.com",
    daysAgo: 27,
    excerptClean:
      "Paying $240/mo across three separate tools for uptime checks, heartbeat cron monitoring, and a public status page. Why is there no single clean developer tool for all three?",
    verifiedQuote:
      "Paying $240/mo across three separate tools for uptime checks, heartbeat cron monitoring, and a public status page.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Paying $240/mo across three separate tools",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-12",
    source: "stack_exchange",
    canonicalUrl: "https://serverfault.com/questions/1175210",
    authorHandle: "ops_danielle",
    authorPublicLink: null,
    daysAgo: 31,
    excerptClean:
      "How do teams avoid alert fatigue when a single Cloudflare edge hiccup triggers 45 simultaneous endpoint down pages in Slack and SMS?",
    verifiedQuote:
      "avoid alert fatigue when a single Cloudflare edge hiccup triggers 45 simultaneous endpoint down pages in Slack and SMS?",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "workaround_request",
  },
  {
    id: "fs-up-13",
    source: "github",
    canonicalUrl: "https://github.com/status-im/monitor-agent/issues/148",
    authorHandle: "devops-ryo",
    authorPublicLink: "https://github.com/devops-ryo",
    daysAgo: 34,
    excerptClean:
      "Webhook payload signing for incident updates is still missing, so we had to run an nginx proxy in front of our incident automation workflow.",
    verifiedQuote:
      "Webhook payload signing for incident updates is still missing, so we had to run an nginx proxy in front of our incident automation workflow.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "we had to run an nginx proxy in front of our incident automation workflow.",
    intentType: "workaround_request",
  },
  {
    id: "fs-up-14",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42921011",
    authorHandle: "backend_oliver",
    authorPublicLink: null,
    daysAgo: 38,
    excerptClean:
      "Opsgenie deprecation timeline forced us to migrate 14 escalation schedules before Q3. Looking at Incident.io, Better Stack, and lighter developer-first alternatives.",
    verifiedQuote:
      "Opsgenie deprecation timeline forced us to migrate 14 escalation schedules before Q3.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "forced us to migrate 14 escalation schedules before Q3.",
    intentType: "comparing",
  },
  {
    id: "fs-up-15",
    source: "exa",
    canonicalUrl: "https://dev.to/platformeng/why-we-left-enterprise-synthetics-2026",
    authorHandle: "plat_serena",
    authorPublicLink: "https://serenaplat.example.com",
    daysAgo: 41,
    excerptClean:
      "New Relic Synthetics billed us $890 last month mostly for scripted login checks that only run every 5 minutes. Moving to a flat-rate synthetic monitoring API.",
    verifiedQuote:
      "New Relic Synthetics billed us $890 last month mostly for scripted login checks that only run every 5 minutes.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "New Relic Synthetics billed us $890 last month",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-16",
    source: "stack_exchange",
    canonicalUrl: "https://devops.stackexchange.com/questions/21104",
    authorHandle: "cron_keeper",
    authorPublicLink: null,
    daysAgo: 45,
    excerptClean:
      "Silent cron job failures in our nightly billing reconciliation went unnoticed for 4 days until customers emailed support. Need dead-man's-switch heartbeat checks with Slack + SMS escalation.",
    verifiedQuote:
      "Silent cron job failures in our nightly billing reconciliation went unnoticed for 4 days until customers emailed support.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "went unnoticed for 4 days until customers emailed support.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-17",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42921330",
    authorHandle: "indie_kyle",
    authorPublicLink: null,
    daysAgo: 49,
    excerptClean:
      "Just want a free uptime pinger for my weekend side project blog without getting upsold every week.",
    verifiedQuote: "Just want a free uptime pinger for my weekend side project blog",
    painScore: 3,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
  {
    id: "fs-up-18",
    source: "github",
    canonicalUrl: "https://github.com/prometheus/blackbox_exporter/issues/1302",
    authorHandle: "sre-claire",
    authorPublicLink: "https://github.com/sre-claire",
    daysAgo: 52,
    excerptClean:
      "Running multi-region Blackbox probes across 5 AWS regions costs us $180/mo in NAT gateway + EC2 fees plus engineering maintenance whenever probes hang.",
    verifiedQuote:
      "Running multi-region Blackbox probes across 5 AWS regions costs us $180/mo in NAT gateway + EC2 fees plus engineering maintenance",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "costs us $180/mo in NAT gateway + EC2 fees",
    intentType: "comparing",
  },
  {
    id: "fs-up-19",
    source: "exa",
    canonicalUrl: "https://lobste.rs/s/up2026/status_page_incidents",
    authorHandle: "sys_henrik",
    authorPublicLink: "https://henriksys.example.com",
    daysAgo: 57,
    excerptClean:
      "Every time our main API degrades, support spends 30 minutes manually updating our status page because our uptime monitor cannot auto-post verified multi-region incidents.",
    verifiedQuote:
      "support spends 30 minutes manually updating our status page because our uptime monitor cannot auto-post verified multi-region incidents.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "support spends 30 minutes manually updating our status page",
    intentType: "venting",
  },
  {
    id: "fs-up-20",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42921700",
    authorHandle: "vp_infra_maya",
    authorPublicLink: "https://mayainfra.example.com",
    daysAgo: 61,
    excerptClean:
      "We need SOC 2 compliant incident audit trails and 99.95% uptime SLA reporting exported monthly for enterprise customers. Currently gluing together spreadsheets from three monitoring tools.",
    verifiedQuote:
      "We need SOC 2 compliant incident audit trails and 99.95% uptime SLA reporting exported monthly for enterprise customers.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "gluing together spreadsheets from three monitoring tools.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-up-21",
    source: "stack_exchange",
    canonicalUrl: "https://serverfault.com/questions/1176090",
    authorHandle: "api_jonah",
    authorPublicLink: null,
    daysAgo: 66,
    excerptClean:
      "Our GraphQL API returns HTTP 200 even on resolver errors, so basic HTTP status monitors reported 100% uptime while logins were broken for 40 minutes.",
    verifiedQuote:
      "Our GraphQL API returns HTTP 200 even on resolver errors, so basic HTTP status monitors reported 100% uptime while logins were broken for 40 minutes.",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "seeking_alternative",
  },
];

const EMAIL_PROOFS: RawFlagshipProof[] = [
  {
    id: "fs-em-01",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42930101",
    authorHandle: "cto_lucas",
    authorPublicLink: "https://lucaspay.example.com",
    daysAgo: 2,
    excerptClean:
      "SendGrid shared IPs landed our password reset emails in Outlook spam for 3 days and support took 48 hours to respond even though we pay $450/month on Pro. Migrating off this week.",
    verifiedQuote:
      "SendGrid shared IPs landed our password reset emails in Outlook spam for 3 days and support took 48 hours to respond even though we pay $450/month on Pro.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "even though we pay $450/month on Pro.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-02",
    source: "github",
    canonicalUrl: "https://github.com/sendgrid/sendgrid-nodejs/issues/1428",
    authorHandle: "backend-zoe",
    authorPublicLink: "https://github.com/backend-zoe",
    daysAgo: 5,
    excerptClean:
      "Webhook event delivery silently drops bounce payloads under burst load and this issue has been open 6 months with no maintainer response. We cannot risk missing suppression updates.",
    verifiedQuote:
      "Webhook event delivery silently drops bounce payloads under burst load and this issue has been open 6 months with no maintainer response.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "cannot risk missing suppression updates.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-03",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42930219",
    authorHandle: "founder_amara",
    authorPublicLink: "https://amaraapp.example.com",
    daysAgo: 7,
    excerptClean:
      "Mailgun just hiked our legacy plan from $90/mo to $245/mo and removed 30-day log retention unless we upgrade to Scale. Which transactional email API has predictable pricing and 30-day searchable logs?",
    verifiedQuote:
      "Mailgun just hiked our legacy plan from $90/mo to $245/mo and removed 30-day log retention unless we upgrade to Scale.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "hiked our legacy plan from $90/mo to $245/mo",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-04",
    source: "stack_exchange",
    canonicalUrl: "https://stackoverflow.com/questions/79120411",
    authorHandle: "aws_dev_patel",
    authorPublicLink: null,
    daysAgo: 9,
    excerptClean:
      "AWS SES is cheap, but we spent 3 engineering weeks building bounce/complaint SNS handlers, template versioning, and a searchable delivery dashboard just so support can check if an invoice email bounced.",
    verifiedQuote:
      "we spent 3 engineering weeks building bounce/complaint SNS handlers, template versioning, and a searchable delivery dashboard",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "spent 3 engineering weeks building bounce/complaint SNS handlers",
    intentType: "workaround_request",
  },
  {
    id: "fs-em-05",
    source: "exa",
    canonicalUrl: "https://community.saasfounders.example.org/t/postmark-vs-resend-2026/3310",
    authorHandle: "vpeng_noah",
    authorPublicLink: "https://noahstack.example.com",
    daysAgo: 12,
    excerptClean:
      "We send 850k transactional receipts and OTP codes per month ($720/mo spend) and need automatic failover between two providers so a single SMTP outage never blocks user signups.",
    verifiedQuote:
      "We send 850k transactional receipts and OTP codes per month ($720/mo spend) and need automatic failover between two providers",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "850k transactional receipts and OTP codes per month ($720/mo spend)",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-06",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42930488",
    authorHandle: "eng_clara",
    authorPublicLink: "https://claradev.example.com",
    daysAgo: 15,
    excerptClean:
      "Our SendGrid account was suspended automatically during a product launch spike with zero warning, locking out 2,400 new users from magic-link login. Never trusting them again.",
    verifiedQuote:
      "Our SendGrid account was suspended automatically during a product launch spike with zero warning, locking out 2,400 new users from magic-link login.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "locking out 2,400 new users from magic-link login.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-07",
    source: "github",
    canonicalUrl: "https://github.com/mailgun/mailgun.js/issues/492",
    authorHandle: "node-felix",
    authorPublicLink: "https://github.com/node-felix",
    daysAgo: 18,
    excerptClean:
      "EU region endpoint timeout bugs have been open since August and forcing us to keep a custom retry queue in Redis. Enterprise support quoted $1,200/mo for a dedicated account rep.",
    verifiedQuote:
      "EU region endpoint timeout bugs have been open since August and forcing us to keep a custom retry queue in Redis.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Enterprise support quoted $1,200/mo for a dedicated account rep.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-08",
    source: "stack_exchange",
    canonicalUrl: "https://serverfault.com/questions/1177302",
    authorHandle: "deliverability_sam",
    authorPublicLink: null,
    daysAgo: 21,
    excerptClean:
      "Google and Yahoo DMARC/DKIM alignment rules started rejecting our multi-tenant customer-domain emails. Looking for a transactional API with automated DNS verification webhooks.",
    verifiedQuote:
      "Google and Yahoo DMARC/DKIM alignment rules started rejecting our multi-tenant customer-domain emails. Looking for a transactional API with automated DNS verification webhooks.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "rejecting our multi-tenant customer-domain emails.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-09",
    source: "exa",
    canonicalUrl: "https://indiehackers.com/post/transactional-email-deliverability-nightmare-884",
    authorHandle: "founder_jesse",
    authorPublicLink: "https://jessebuilds.example.com",
    daysAgo: 24,
    excerptClean:
      "Switched to dedicated IP on SendGrid ($190/mo) and deliverability actually got worse because their warmup docs are outdated. Happy to pay $100-$200/mo for managed high-reputation transactional streams.",
    verifiedQuote: "Happy to pay $100-$200/mo for managed high-reputation transactional streams.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Happy to pay $100-$200/mo for managed high-reputation transactional streams.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-10",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42930812",
    authorHandle: "staff_ingrid",
    authorPublicLink: "https://ingrideng.example.com",
    daysAgo: 27,
    excerptClean:
      "We need strict separation between marketing broadcasts and sub-2-second OTP auth emails, plus React Email template previews in CI. Currently paying $340/mo across two vendors.",
    verifiedQuote:
      "We need strict separation between marketing broadcasts and sub-2-second OTP auth emails, plus React Email template previews in CI. Currently paying $340/mo across two vendors.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Currently paying $340/mo across two vendors.",
    intentType: "comparing",
  },
  {
    id: "fs-em-11",
    source: "github",
    canonicalUrl: "https://github.com/postmark/postmark.js/issues/219",
    authorHandle: "ts-darius",
    authorPublicLink: "https://github.com/ts-darius",
    daysAgo: 31,
    excerptClean:
      "Batch API still lacks idempotency keys, so network retries occasionally send duplicate invoice emails to enterprise billing contacts. We had to build a Postgres dedupe outbox table.",
    verifiedQuote:
      "Batch API still lacks idempotency keys, so network retries occasionally send duplicate invoice emails to enterprise billing contacts.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "We had to build a Postgres dedupe outbox table.",
    intentType: "workaround_request",
  },
  {
    id: "fs-em-12",
    source: "stack_exchange",
    canonicalUrl: "https://stackoverflow.com/questions/79184420",
    authorHandle: "saas_dev_li",
    authorPublicLink: null,
    daysAgo: 34,
    excerptClean:
      "How are SaaS teams auditing exact rendered HTML of transactional emails sent to enterprise customers 60 days ago? Our current provider purges message bodies after 72 hours.",
    verifiedQuote:
      "auditing exact rendered HTML of transactional emails sent to enterprise customers 60 days ago? Our current provider purges message bodies after 72 hours.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "purges message bodies after 72 hours.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-13",
    source: "exa",
    canonicalUrl: "https://dev.to/cloudarch/escaping-ses-sandbox-hell-2026",
    authorHandle: "arch_mateo",
    authorPublicLink: "https://mateocloud.example.com",
    daysAgo: 37,
    excerptClean:
      "AWS SES rejected our production access request twice with canned replies right before our enterprise pilot. Paying $80/mo for a developer-friendly API that actually verifies fast would have saved us a week.",
    verifiedQuote:
      "AWS SES rejected our production access request twice with canned replies right before our enterprise pilot.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Paying $80/mo for a developer-friendly API",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-14",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42931120",
    authorHandle: "sec_helena",
    authorPublicLink: null,
    daysAgo: 41,
    excerptClean:
      "EU GDPR customers require EU-only email processing and zero body storage in US regions. Finding a transactional API with verifiable EU data residency under $500/mo is surprisingly painful.",
    verifiedQuote:
      "EU GDPR customers require EU-only email processing and zero body storage in US regions. Finding a transactional API with verifiable EU data residency under $500/mo is surprisingly painful.",
    painScore: 5,
    budgetTier: "active_spend",
    budgetQuote: "verifiable EU data residency under $500/mo",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-15",
    source: "github",
    canonicalUrl: "https://github.com/sendgrid/sendgrid-nodejs/issues/1490",
    authorHandle: "ops-karim",
    authorPublicLink: "https://github.com/ops-karim",
    daysAgo: 45,
    excerptClean:
      "Dynamic template diffs break silently in production because there is no Git sync or staging environment support. Our engineers copy-paste Handlebars HTML manually.",
    verifiedQuote:
      "Dynamic template diffs break silently in production because there is no Git sync or staging environment support.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "Our engineers copy-paste Handlebars HTML manually.",
    intentType: "venting",
  },
  {
    id: "fs-em-16",
    source: "stack_exchange",
    canonicalUrl: "https://stackoverflow.com/questions/79221904",
    authorHandle: "otp_builder",
    authorPublicLink: null,
    daysAgo: 49,
    excerptClean:
      "Our login OTP emails take 18 to 45 seconds to arrive on Microsoft 365 domains, causing 12% of new trial signups to abandon before verifying.",
    verifiedQuote:
      "Our login OTP emails take 18 to 45 seconds to arrive on Microsoft 365 domains, causing 12% of new trial signups to abandon before verifying.",
    painScore: 5,
    budgetTier: "workaround",
    budgetQuote: "causing 12% of new trial signups to abandon before verifying.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-17",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42931490",
    authorHandle: "hobby_tim",
    authorPublicLink: null,
    daysAgo: 53,
    excerptClean:
      "Email HTML rendering in Outlook is still stuck in 2007, just complaining while styling my newsletter.",
    verifiedQuote: "Email HTML rendering in Outlook is still stuck in 2007",
    painScore: 3,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
  {
    id: "fs-em-18",
    source: "exa",
    canonicalUrl: "https://lobste.rs/s/em2026/transactional_email_pricing",
    authorHandle: "eng_nina",
    authorPublicLink: "https://ninaops.example.com",
    daysAgo: 57,
    excerptClean:
      "Postmark's pricing jumped once we crossed 300k emails/month ($245 -> $400+/mo). Comparing alternatives that keep 99%+ inbox placement without punitive tier cliffs.",
    verifiedQuote:
      "Postmark's pricing jumped once we crossed 300k emails/month ($245 -> $400+/mo). Comparing alternatives that keep 99%+ inbox placement",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "crossed 300k emails/month ($245 -> $400+/mo).",
    intentType: "comparing",
  },
  {
    id: "fs-em-19",
    source: "github",
    canonicalUrl: "https://github.com/nodemailer/nodemailer/issues/1712",
    authorHandle: "sre-owen",
    authorPublicLink: "https://github.com/sre-owen",
    daysAgo: 61,
    excerptClean:
      "Self-hosting SMTP relays for transactional app mail turned into a full-time blacklist whack-a-mole game. Switching to a managed transactional API this quarter.",
    verifiedQuote:
      "Self-hosting SMTP relays for transactional app mail turned into a full-time blacklist whack-a-mole game. Switching to a managed transactional API this quarter.",
    painScore: 4,
    budgetTier: "workaround",
    budgetQuote: "turned into a full-time blacklist whack-a-mole game.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-20",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42931820",
    authorHandle: "ops_rachel",
    authorPublicLink: "https://rachelcloud.example.com",
    daysAgo: 65,
    excerptClean:
      "Inbound email parsing for support ticket replies broke twice on Mailgun with zero status page updates. Paying $180/mo and actively testing replacements.",
    verifiedQuote:
      "Inbound email parsing for support ticket replies broke twice on Mailgun with zero status page updates. Paying $180/mo and actively testing replacements.",
    painScore: 4,
    budgetTier: "active_spend",
    budgetQuote: "Paying $180/mo and actively testing replacements.",
    intentType: "seeking_alternative",
  },
  {
    id: "fs-em-21",
    source: "stack_exchange",
    canonicalUrl: "https://serverfault.com/questions/1178405",
    authorHandle: "mail_admin_kwame",
    authorPublicLink: null,
    daysAgo: 70,
    excerptClean:
      "Why do transactional providers still hide bounce diagnostic SMTP codes behind a 3-day CSV export instead of streaming them to webhooks in real time?",
    verifiedQuote:
      "hide bounce diagnostic SMTP codes behind a 3-day CSV export instead of streaming them to webhooks in real time?",
    painScore: 4,
    budgetTier: "none",
    budgetQuote: null,
    intentType: "venting",
  },
];

const FLAGSHIP_SPECS: Record<FlagshipDossierSlug, FlagshipDossierSpec> = {
  "soc2-automation": {
    slug: "soc2-automation",
    category: "SOC 2 Automation",
    tagline: "Terraform-native SOC 2 Type II & ISO 27001 evidence automation for cloud teams",
    productId: "00000000-0000-4000-8000-000000000101",
    scanId: "00000000-0000-4000-8000-000000000201",
    dossierId: "00000000-0000-4000-8000-000000000301",
    workspaceId: "00000000-0000-4000-8000-000000000001",
    productName: "SOC 2 Automation (AuditPulse)",
    canonicalUrl: "https://auditpulse.example.com",
    viewsCount: 418,
    icp: {
      targetRole: "CTO / VP Engineering / Head of Security",
      companySize: "15–150 employees (B2B SaaS & FinTech)",
      category: "SOC 2 Compliance Automation",
      coreValueProp:
        "Continuous Terraform- and CI-native SOC 2 evidence collection with transparent pricing and zero screenshot chores.",
      painHypotheses: [
        "Paying $15k–$25k/yr for Vanta or Drata while still taking manual screenshots",
        "Renewal price hikes and enterprise-only Linux/multi-account gates",
        "Abandoned GitHub issues breaking CI/Terraform evidence sync",
      ],
    },
    trackerStats: {
      totalTracked: 18,
      sent: 16,
      replied: 7,
      callBooked: 4,
      paid: 2,
      replyRatePct: 44,
      conversionRatePct: 13,
    },
    proofs: SOC2_PROOFS,
    clusters: [
      {
        id: "fs-soc2-cl-1",
        label: "Incumbent Renewal Shock ($14k–$25k/yr)",
        summary:
          "Engineering leaders report 35% renewal uplifts, $6k trust-center upsells, and 12-month lock-in quotes from Vanta, Drata, and Secureframe.",
        evidenceIds: [
          "fs-soc2-01",
          "fs-soc2-03",
          "fs-soc2-06",
          "fs-soc2-07",
          "fs-soc2-10",
          "fs-soc2-11",
          "fs-soc2-20",
        ],
      },
      {
        id: "fs-soc2-cl-2",
        label: "Manual Screenshot & Spreadsheet Audits",
        summary:
          "Teams still burn 12–40 engineering hours exporting IAM policies, correlating Okta/GitHub access reviews, and mapping squash-merged PRs.",
        evidenceIds: [
          "fs-soc2-04",
          "fs-soc2-09",
          "fs-soc2-13",
          "fs-soc2-15",
          "fs-soc2-18",
          "fs-soc2-19",
        ],
      },
      {
        id: "fs-soc2-cl-3",
        label: "Broken CI, Terraform & Linux Agents",
        summary:
          "Abandoned wontfix GitHub issues on Linux agents, GitHub Actions sync, and ephemeral preview environments block audit sign-off.",
        evidenceIds: ["fs-soc2-02", "fs-soc2-05", "fs-soc2-08", "fs-soc2-12", "fs-soc2-16"],
      },
    ],
  },
  "uptime-monitoring": {
    slug: "uptime-monitoring",
    category: "Uptime Monitoring",
    tagline: "Multi-region synthetic uptime, heartbeat checks, status pages & flat-rate on-call",
    productId: "00000000-0000-4000-8000-000000000102",
    scanId: "00000000-0000-4000-8000-000000000202",
    dossierId: "00000000-0000-4000-8000-000000000302",
    workspaceId: "00000000-0000-4000-8000-000000000001",
    productName: "Uptime Monitoring (PulseWatch)",
    canonicalUrl: "https://pulsewatch.example.com",
    viewsCount: 312,
    icp: {
      targetRole: "Staff SRE / VP Infrastructure / DevOps Lead",
      companySize: "10–120 employees (SaaS, FinTech, API-first)",
      category: "Uptime & Incident Monitoring",
      coreValueProp:
        "Flat-rate multi-region uptime, cron heartbeats, and automated status pages with zero per-seat PagerDuty tax.",
      painHypotheses: [
        "Paying $600–$1,400/mo across Datadog Synthetics, PagerDuty, and Statuspage",
        "False 3am pages from single-region probes and Opsgenie migration deadlines",
        "Brittle self-hosted Blackbox Exporter & Lambda cron scripts",
      ],
    },
    trackerStats: {
      totalTracked: 15,
      sent: 14,
      replied: 6,
      callBooked: 3,
      paid: 2,
      replyRatePct: 43,
      conversionRatePct: 14,
    },
    proofs: UPTIME_PROOFS,
    clusters: [
      {
        id: "fs-up-cl-1",
        label: "Per-Seat & Overage Billing Shock",
        summary:
          "Teams pay $240–$1,400/mo across Datadog, PagerDuty, Pingdom, New Relic, and Statuspage, with surprise overages and doubled renewals.",
        evidenceIds: [
          "fs-up-01",
          "fs-up-03",
          "fs-up-05",
          "fs-up-06",
          "fs-up-07",
          "fs-up-11",
          "fs-up-15",
        ],
      },
      {
        id: "fs-up-cl-2",
        label: "False 3am Pages & Multi-Region Gaps",
        summary:
          "Single-region probes trigger false alerts or miss VPC-local outages and GraphQL HTTP-200 failures, costing real enterprise SLA credits.",
        evidenceIds: ["fs-up-02", "fs-up-04", "fs-up-10", "fs-up-12", "fs-up-19", "fs-up-21"],
      },
      {
        id: "fs-up-cl-3",
        label: "DIY Probe Maintenance & Opsgenie Migrations",
        summary:
          "Engineers spend sprints maintaining Lambda cron scripts, multi-region Blackbox EC2 probes, and migrating off deprecated Opsgenie schedules.",
        evidenceIds: [
          "fs-up-08",
          "fs-up-09",
          "fs-up-13",
          "fs-up-14",
          "fs-up-16",
          "fs-up-18",
          "fs-up-20",
        ],
      },
    ],
  },
  "transactional-email": {
    slug: "transactional-email",
    category: "Transactional Email",
    tagline: "Sub-2-second OTP & transactional email API with EU residency and 30-day logs",
    productId: "00000000-0000-4000-8000-000000000103",
    scanId: "00000000-0000-4000-8000-000000000203",
    dossierId: "00000000-0000-4000-8000-000000000303",
    workspaceId: "00000000-0000-4000-8000-000000000001",
    productName: "Transactional Email (MailRelay)",
    canonicalUrl: "https://mailrelay.example.com",
    viewsCount: 289,
    icp: {
      targetRole: "CTO / Principal Backend Engineer / Growth Engineer",
      companySize: "10–200 employees (B2B SaaS, Marketplaces, Auth-heavy apps)",
      category: "Transactional Email Infrastructure",
      coreValueProp:
        "High-reputation transactional email API with sub-2s OTP delivery, idempotency keys, 30-day searchable logs, and EU residency.",
      painHypotheses: [
        "SendGrid shared-IP spam placement and sudden launch-day account suspensions",
        "Mailgun & Postmark tier-cliff price hikes ($90 -> $245-$400+/mo)",
        "Weeks spent building bounce/log/template tooling on raw AWS SES",
      ],
    },
    trackerStats: {
      totalTracked: 16,
      sent: 15,
      replied: 7,
      callBooked: 3,
      paid: 2,
      replyRatePct: 47,
      conversionRatePct: 13,
    },
    proofs: EMAIL_PROOFS,
    clusters: [
      {
        id: "fs-em-cl-1",
        label: "Spam Placement, OTP Delays & Suspensions",
        summary:
          "Shared IP reputation issues land password resets in Outlook spam, delay OTPs 18–45s, and trigger sudden launch-day SendGrid suspensions.",
        evidenceIds: ["fs-em-01", "fs-em-06", "fs-em-08", "fs-em-09", "fs-em-16", "fs-em-19"],
      },
      {
        id: "fs-em-cl-2",
        label: "Pricing Cliffs & Log Retention Paywalls",
        summary:
          "Mailgun and Postmark tier jumps push growing SaaS bills to $245–$720/mo while stripping 30-day message logs and EU residency.",
        evidenceIds: ["fs-em-03", "fs-em-05", "fs-em-10", "fs-em-14", "fs-em-18", "fs-em-20"],
      },
      {
        id: "fs-em-cl-3",
        label: "Raw SES Tooling & Missing Idempotency",
        summary:
          "Teams burn weeks building SNS bounce handlers, Postgres dedupe outboxes, and Git-synced templates because incumbent SDKs drop webhooks.",
        evidenceIds: [
          "fs-em-02",
          "fs-em-04",
          "fs-em-07",
          "fs-em-11",
          "fs-em-12",
          "fs-em-13",
          "fs-em-15",
        ],
      },
    ],
  },
};

export interface FlagshipDossierSummary {
  slug: FlagshipDossierSlug;
  category: string;
  productName: string;
  tagline: string;
  verdict: NonNullable<Scan["verdict"]>;
  strongCount: number;
  fundedCount: number;
  totalProofs: number;
  topQuote: string;
  topSource: string;
  viewsCount: number;
}

function buildDossierFromSpec(spec: FlagshipDossierSpec, now: Date): DossierViewData {
  const sourceHealth: Record<string, SourceHealthEntry> = {
    exa: {
      source: "exa",
      status: "ok",
      fetchedCount: spec.proofs.filter((p) => p.source === "exa").length * 5,
      latencyMs: 1120,
    },
    hacker_news: {
      source: "hacker_news",
      status: "ok",
      fetchedCount: spec.proofs.filter((p) => p.source === "hacker_news").length * 4,
      latencyMs: 540,
    },
    github: {
      source: "github",
      status: "ok",
      fetchedCount: spec.proofs.filter((p) => p.source === "github").length * 4,
      latencyMs: 790,
    },
    stack_exchange: {
      source: "stack_exchange",
      status: "ok",
      fetchedCount: spec.proofs.filter((p) => p.source === "stack_exchange").length * 4,
      latencyMs: 630,
    },
  };

  const sourceHealthMap: SourceHealthMap = {
    exa: "ok",
    hacker_news: "ok",
    github: "ok",
    stack_exchange: "ok",
  };

  const evidence: DossierEvidenceItem[] = spec.proofs
    .map((raw) => {
      const publishedAt = new Date(now.getTime() - raw.daysAgo * 24 * 60 * 60 * 1000);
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
        source: raw.source,
        canonicalUrl: raw.canonicalUrl,
        authorHandle: raw.authorHandle,
        publishedAt,
        verifiedQuote: raw.verifiedQuote,
        painScore: raw.painScore,
        budgetTier: raw.budgetTier,
        budgetQuote: raw.budgetQuote,
        intentType: raw.intentType,
        leadRank: rank.score,
      };
    })
    .sort((a, b) => b.leadRank - a.leadRank);

  const verdictResult = computeVerdict({
    evidence: spec.proofs.map((p) => ({
      painScore: p.painScore,
      budgetTier: p.budgetTier,
      ageDays: p.daysAgo,
    })),
    sourceHealth: sourceHealthMap,
  });

  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const painClusters: PainCluster[] = spec.clusters.map((cl) => {
    const validIds = cl.evidenceIds.filter((id) => evidenceById.has(id));
    const fundedInCluster = validIds.filter((id) => {
      const item = evidenceById.get(id);
      return item && item.budgetTier !== "none";
    }).length;
    const fundedRatio = validIds.length > 0 ? fundedInCluster / validIds.length : 0;

    return {
      id: cl.id,
      scanId: spec.scanId,
      label: cl.label,
      summary: cl.summary,
      evidenceIdsJson: validIds,
      fundedRatio,
    };
  });

  const completedAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);

  const dossier: Dossier = {
    id: spec.dossierId,
    scanId: spec.scanId,
    slug: spec.slug,
    isPublic: true,
    includeTrackerStats: true,
    viewsCount: spec.viewsCount,
    createdAt: completedAt,
  };

  const scan: Scan = {
    id: spec.scanId,
    productId: spec.productId,
    status: "completed",
    sourceHealthJson: sourceHealth,
    isPartial: verdictResult.isPartial,
    verdict: verdictResult.verdict,
    strongCount: verdictResult.strongCount,
    fundedCount: verdictResult.fundedCount,
    costCents: 3,
    cacheKey: `pop:flagship:${spec.slug}`,
    completedAt,
    createdAt: completedAt,
  };

  const product: Product = {
    id: spec.productId,
    workspaceId: spec.workspaceId,
    canonicalUrl: spec.canonicalUrl,
    name: spec.productName,
    rawHomepageMd: null,
    inferredIcpJson: spec.icp,
    createdAt: completedAt,
  };

  const matrix = computeBudgetProofMatrix(evidence);

  return {
    dossier,
    scan,
    product,
    workspacePlanTier: "pro",
    isExample: true,
    whiteLabel: false,
    evidence,
    painClusters,
    matrix,
    trackerStats: spec.trackerStats,
  };
}

export function isFlagshipDossierSlug(slug: string): slug is FlagshipDossierSlug {
  return Object.prototype.hasOwnProperty.call(FLAGSHIP_SPECS, slug);
}

export function getFlagshipDossierBySlug(
  slug: string,
  now: Date = new Date()
): DossierViewData | null {
  const normalized = slug.trim().toLowerCase();
  if (!isFlagshipDossierSlug(normalized)) {
    return null;
  }
  return buildDossierFromSpec(FLAGSHIP_SPECS[normalized], now);
}

export function listFlagshipDossierSummaries(now: Date = new Date()): FlagshipDossierSummary[] {
  return FLAGSHIP_DOSSIER_SLUGS.map((slug) => {
    const spec = FLAGSHIP_SPECS[slug];
    const built = buildDossierFromSpec(spec, now);
    const topItem = built.evidence[0];
    return {
      slug,
      category: spec.category,
      productName: spec.productName,
      tagline: spec.tagline,
      verdict: built.scan.verdict ?? "go",
      strongCount: built.scan.strongCount,
      fundedCount: built.scan.fundedCount,
      totalProofs: built.evidence.length,
      topQuote: topItem?.verifiedQuote ?? "",
      topSource: topItem?.source ?? "hacker_news",
      viewsCount: spec.viewsCount,
    };
  });
}

export function getFlagshipDossierRawProofs(
  slug: FlagshipDossierSlug,
  now: Date = new Date()
): Array<{
  id: string;
  source: string;
  canonicalUrl: string;
  excerptClean: string;
  verifiedQuote: string;
  budgetQuote: string | null;
  painScore: number;
  budgetTier: BudgetTier;
  ageDays: number;
  publishedAt: string;
}> {
  const spec = FLAGSHIP_SPECS[slug];
  return spec.proofs.map((p) => ({
    id: p.id,
    source: p.source,
    canonicalUrl: p.canonicalUrl,
    excerptClean: p.excerptClean,
    verifiedQuote: p.verifiedQuote,
    budgetQuote: p.budgetQuote,
    painScore: p.painScore,
    budgetTier: p.budgetTier,
    ageDays: p.daysAgo,
    publishedAt: new Date(now.getTime() - p.daysAgo * 24 * 60 * 60 * 1000).toISOString(),
  }));
}
