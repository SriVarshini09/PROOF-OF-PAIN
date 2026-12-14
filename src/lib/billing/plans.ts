import type { HomepageAudit, Workspace } from "@/db/schema";

export type PlanTier = Workspace["planTier"];

export interface PlanEntitlements {
  /** Max proofs visible on /app/search/[id]; null means unlimited */
  maxVisibleProofs: number | null;
  /** Full Homepage Copy Audit vs. 1-headline preview */
  fullCopyAudit: boolean;
  /** Max hero rewrites & mismatches visible in Copy Audit; null means unlimited */
  maxCopyAuditItems: number | null;
  /** Can publish public shareable Validation Dossiers & PDF exports */
  canShareDossier: boolean;
  /** Can strip Proof of Pain branding from Validation Dossiers */
  whiteLabelDossier: boolean;
  /** Max competitor repos/brands tracked per product */
  maxCompetitors: number;
  /** Weekly Pain Radar + Slack/email alerts */
  weeklyRadar: boolean;
  /** Multi-client workspaces */
  multiClientWorkspaces: boolean;
}

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  tagline: string;
  priceDisplay: string;
  billingCycle: "free" | "one_time" | "monthly";
  priceCents: number;
  creditsGranted: number;
  badge?: string;
  ctaLabel: string;
  features: string[];
  entitlements: PlanEntitlements;
}

export const PLAN_DEFINITIONS: Record<PlanTier, PlanDefinition> = {
  free: {
    tier: "free",
    name: "Free",
    tagline: "Validate one idea with zero friction before signing up.",
    priceDisplay: "$0",
    billingCycle: "free",
    priceCents: 0,
    creditsGranted: 1,
    ctaLabel: "Start Free Check",
    features: [
      "1 Turnstile-protected demand check",
      "Full deterministic Go / Maybe / Rethink verdict",
      "Top 5 verified verbatim proofs visible",
      "1-headline Homepage Copy Audit preview",
      "Budget-Proof 2x2 Matrix summary",
    ],
    entitlements: {
      maxVisibleProofs: 5,
      fullCopyAudit: false,
      maxCopyAuditItems: 1,
      canShareDossier: false,
      whiteLabelDossier: false,
      maxCompetitors: 1,
      weeklyRadar: false,
      multiClientWorkspaces: false,
    },
  },
  starter: {
    tier: "starter",
    name: "Validation Pack",
    tagline: "Everything needed to validate, reposition, and share proof.",
    priceDisplay: "$29",
    billingCycle: "one_time",
    priceCents: 2900,
    creditsGranted: 5,
    badge: "One-time",
    ctaLabel: "Buy Validation Pack",
    features: [
      "5 full demand checks (never expire)",
      "Unlimited verified verbatim proofs & CSV/MD exports",
      "Full Budget-Proof 2x2 Matrix & Pain Theme Clusters",
      "Full Homepage Copy Audit + quote-cited hero rewrites",
      "Shareable Validation Dossier (/dossier/slug + PDF)",
      "Up to 3 competitors per product",
    ],
    entitlements: {
      maxVisibleProofs: null,
      fullCopyAudit: true,
      maxCopyAuditItems: null,
      canShareDossier: true,
      whiteLabelDossier: false,
      maxCompetitors: 3,
      weeklyRadar: false,
      multiClientWorkspaces: false,
    },
  },
  pro: {
    tier: "pro",
    name: "Growth / Radar",
    tagline: "Turn validation into a weekly customer acquisition channel.",
    priceDisplay: "$49",
    billingCycle: "monthly",
    priceCents: 4900,
    creditsGranted: 20,
    badge: "Most Popular",
    ctaLabel: "Start Growth / Radar",
    features: [
      "20 demand checks per month",
      "Weekly Pain Radar automated digest",
      "Competitor & Abandoned GitHub Issue Radar (up to 5 competitors)",
      "Slack & email alerts for high-intent buyer threads",
      "Full Homepage Copy Audit, Two-Mode Drafts & Validation Dossiers",
    ],
    entitlements: {
      maxVisibleProofs: null,
      fullCopyAudit: true,
      maxCopyAuditItems: null,
      canShareDossier: true,
      whiteLabelDossier: false,
      maxCompetitors: 5,
      weeklyRadar: true,
      multiClientWorkspaces: false,
    },
  },
  agency: {
    tier: "agency",
    name: "Studio / Agency",
    tagline: "Run client discovery, positioning audits, and white-label dossiers at scale.",
    priceDisplay: "$149",
    billingCycle: "monthly",
    priceCents: 14900,
    creditsGranted: 100,
    ctaLabel: "Start Studio / Agency",
    features: [
      "100 demand checks per month",
      "Multi-client workspaces & team handoffs",
      "White-label Validation Dossiers & PDF exports",
      "Weekly Pain Radar & Competitor Graveyard (5 competitors/product)",
      "Priority Slack & email buyer-intent alerts",
    ],
    entitlements: {
      maxVisibleProofs: null,
      fullCopyAudit: true,
      maxCopyAuditItems: null,
      canShareDossier: true,
      whiteLabelDossier: true,
      maxCompetitors: 5,
      weeklyRadar: true,
      multiClientWorkspaces: true,
    },
  },
};

export const ORDERED_PLANS: PlanDefinition[] = [
  PLAN_DEFINITIONS.free,
  PLAN_DEFINITIONS.starter,
  PLAN_DEFINITIONS.pro,
  PLAN_DEFINITIONS.agency,
];

export function getPlanDefinition(tier: PlanTier): PlanDefinition {
  return PLAN_DEFINITIONS[tier] ?? PLAN_DEFINITIONS.free;
}

export function getPlanEntitlements(tier: PlanTier): PlanEntitlements {
  return getPlanDefinition(tier).entitlements;
}

export interface ScanAllowanceResult {
  allowed: boolean;
  requiresAuth: boolean;
  requiresUpgrade: boolean;
  reason: string | null;
}

export function checkCanRunNewScan(params: {
  planTier: PlanTier;
  creditsRemaining: number;
  isAuthenticated: boolean;
  isCachedHit?: boolean;
}): ScanAllowanceResult {
  if (params.isCachedHit) {
    return {
      allowed: true,
      requiresAuth: false,
      requiresUpgrade: false,
      reason: null,
    };
  }

  if (params.creditsRemaining > 0) {
    return {
      allowed: true,
      requiresAuth: false,
      requiresUpgrade: false,
      reason: null,
    };
  }

  if (!params.isAuthenticated) {
    return {
      allowed: false,
      requiresAuth: true,
      requiresUpgrade: false,
      reason:
        "You have used your 1 free anonymous demand check. Sign in to claim your workspace and unlock more checks.",
    };
  }

  return {
    allowed: false,
    requiresAuth: false,
    requiresUpgrade: true,
    reason:
      "You have 0 scan credits remaining. Upgrade to Validation Pack or Growth / Radar to run more checks.",
  };
}

export interface GatedScanView<TEvidence> {
  visibleEvidence: TEvidence[];
  totalEvidenceCount: number;
  hiddenEvidenceCount: number;
  isEvidenceGated: boolean;
  gatedHomepageAudit: HomepageAudit | null;
  isCopyAuditPreview: boolean;
  hiddenCopyAuditCount: number;
}

/**
 * Applies Free-tier gating cleanly:
 * - Full verdict & matrix remain visible
 * - Free tier sees top 5 proofs (by leadRank) + 1-headline Copy Audit preview
 */
export function applyPlanGatingToScan<TEvidence>(params: {
  planTier: PlanTier;
  evidence: TEvidence[];
  homepageAudit: HomepageAudit | null;
}): GatedScanView<TEvidence> {
  const entitlements = getPlanEntitlements(params.planTier);
  const totalEvidenceCount = params.evidence.length;

  const visibleEvidence =
    entitlements.maxVisibleProofs !== null
      ? params.evidence.slice(0, entitlements.maxVisibleProofs)
      : params.evidence;

  const hiddenEvidenceCount = Math.max(0, totalEvidenceCount - visibleEvidence.length);

  if (!params.homepageAudit || entitlements.fullCopyAudit) {
    return {
      visibleEvidence,
      totalEvidenceCount,
      hiddenEvidenceCount,
      isEvidenceGated: hiddenEvidenceCount > 0,
      gatedHomepageAudit: params.homepageAudit,
      isCopyAuditPreview: false,
      hiddenCopyAuditCount: 0,
    };
  }

  const maxItems = entitlements.maxCopyAuditItems ?? 1;
  const fullCount =
    params.homepageAudit.heroRewritesJson.length +
    params.homepageAudit.mismatchesJson.length +
    params.homepageAudit.objectionsJson.length;

  const previewAudit: HomepageAudit = {
    ...params.homepageAudit,
    heroRewritesJson: params.homepageAudit.heroRewritesJson.slice(0, maxItems),
    mismatchesJson: params.homepageAudit.mismatchesJson.slice(0, maxItems),
    objectionsJson: params.homepageAudit.objectionsJson.slice(0, 0),
  };

  const previewCount =
    previewAudit.heroRewritesJson.length +
    previewAudit.mismatchesJson.length +
    previewAudit.objectionsJson.length;

  return {
    visibleEvidence,
    totalEvidenceCount,
    hiddenEvidenceCount,
    isEvidenceGated: hiddenEvidenceCount > 0,
    gatedHomepageAudit: previewAudit,
    isCopyAuditPreview: true,
    hiddenCopyAuditCount: Math.max(0, fullCount - previewCount),
  };
}
