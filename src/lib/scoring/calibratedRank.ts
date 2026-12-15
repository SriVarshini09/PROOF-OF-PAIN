import {
  calculateLeadRank,
  type BudgetTier,
  type IntentType,
  type LeadRankBreakdown,
  type LeadRankInput,
} from "./leadRank";

export type CalibratedConversationStatus =
  "new" | "sent" | "replied" | "call_booked" | "paid" | "not_a_fit";

export interface ConversationOutcomeSample {
  source: string;
  budgetTier: BudgetTier;
  intentType: IntentType;
  status: CalibratedConversationStatus;
}

export interface CalibrationOptions {
  /** Minimum contacted samples required before applying calibration offsets (default 10) */
  minSamples?: number;
  /** Maximum absolute calibration point offset applied on top of baseline Lead Rank (default 10) */
  maxOffset?: number;
  /** Laplace smoothing pseudo-count weight (default 4) */
  laplaceStrength?: number;
}

export interface CalibrationBucket {
  key: string;
  source: string;
  budgetTier: BudgetTier;
  intentType: IntentType;
  sampleSize: number;
  repliedCount: number;
  callBookedCount: number;
  paidCount: number;
  notFitCount: number;
  weightedOutcomeRate: number;
  smoothedRate: number;
  offset: number;
  active: boolean;
}

export interface CalibrationModel {
  totalContactedSamples: number;
  minSamples: number;
  maxOffset: number;
  globalBaselineRate: number;
  isCalibrated: boolean;
  buckets: CalibrationBucket[];
}

export interface CalibratedLeadRankInput extends LeadRankInput {
  source: string;
}

export interface CalibratedLeadRankBreakdown extends LeadRankBreakdown {
  baselineScore: number;
  calibrationOffset: number;
  calibrationApplied: boolean;
  calibrationBucketKey: string;
  calibrationSampleSize: number;
}

export const DEFAULT_CALIBRATION_MIN_SAMPLES = 10;
export const DEFAULT_MAX_CALIBRATION_OFFSET = 10;
export const DEFAULT_LAPLACE_STRENGTH = 4;

// Prior conversion rate (~16.7%) used for global Laplace smoothing
const GLOBAL_PRIOR_ALPHA = 1;
const GLOBAL_PRIOR_BETA = 5;

const OUTCOME_VALUE: Record<CalibratedConversationStatus, number> = {
  new: 0,
  sent: 0,
  not_a_fit: 0,
  replied: 0.45,
  call_booked: 0.75,
  paid: 1.0,
};

const CONTACTED_STATUSES: ReadonlySet<CalibratedConversationStatus> = new Set([
  "sent",
  "replied",
  "call_booked",
  "paid",
  "not_a_fit",
]);

export function makeCalibrationBucketKey(
  source: string,
  budgetTier: BudgetTier,
  intentType: IntentType
): string {
  return `${source.trim().toLowerCase()}|${budgetTier}|${intentType}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Pure deterministic Reply-Calibrated Lead Ranking model builder.
 * Aggregates anonymized conversation outcomes (sent -> replied -> call_booked -> paid)
 * by (source, budgetTier, intentType) using Laplace smoothing and a strict minimum
 * sample threshold so cold-start workspaces fall back cleanly to baseline Lead Rank.
 */
export function buildCalibrationModel(
  samples: readonly ConversationOutcomeSample[],
  options: CalibrationOptions = {}
): CalibrationModel {
  const minSamples = Math.max(1, Math.round(options.minSamples ?? DEFAULT_CALIBRATION_MIN_SAMPLES));
  const maxOffset = Math.max(1, Math.round(options.maxOffset ?? DEFAULT_MAX_CALIBRATION_OFFSET));
  const laplaceStrength = Math.max(1, options.laplaceStrength ?? DEFAULT_LAPLACE_STRENGTH);

  const contacted = samples.filter((s) => CONTACTED_STATUSES.has(s.status));
  const totalContactedSamples = contacted.length;

  let totalOutcomeSum = 0;
  for (const sample of contacted) {
    totalOutcomeSum += OUTCOME_VALUE[sample.status];
  }

  const globalBaselineRate =
    (totalOutcomeSum + GLOBAL_PRIOR_ALPHA) /
    (totalContactedSamples + GLOBAL_PRIOR_ALPHA + GLOBAL_PRIOR_BETA);

  const grouped = new Map<
    string,
    {
      source: string;
      budgetTier: BudgetTier;
      intentType: IntentType;
      sampleSize: number;
      repliedCount: number;
      callBookedCount: number;
      paidCount: number;
      notFitCount: number;
      outcomeSum: number;
    }
  >();

  for (const sample of contacted) {
    const source = sample.source.trim().toLowerCase();
    const key = makeCalibrationBucketKey(source, sample.budgetTier, sample.intentType);
    const existing = grouped.get(key);
    const value = OUTCOME_VALUE[sample.status];

    if (existing) {
      existing.sampleSize += 1;
      existing.outcomeSum += value;
      if (sample.status === "replied") existing.repliedCount += 1;
      if (sample.status === "call_booked") existing.callBookedCount += 1;
      if (sample.status === "paid") existing.paidCount += 1;
      if (sample.status === "not_a_fit") existing.notFitCount += 1;
    } else {
      grouped.set(key, {
        source,
        budgetTier: sample.budgetTier,
        intentType: sample.intentType,
        sampleSize: 1,
        repliedCount: sample.status === "replied" ? 1 : 0,
        callBookedCount: sample.status === "call_booked" ? 1 : 0,
        paidCount: sample.status === "paid" ? 1 : 0,
        notFitCount: sample.status === "not_a_fit" ? 1 : 0,
        outcomeSum: value,
      });
    }
  }

  const buckets: CalibrationBucket[] = [];
  let hasActiveBucket = false;

  for (const [key, acc] of grouped.entries()) {
    const weightedOutcomeRate = acc.sampleSize > 0 ? acc.outcomeSum / acc.sampleSize : 0;
    const smoothedRate =
      (acc.outcomeSum + laplaceStrength * globalBaselineRate) / (acc.sampleSize + laplaceStrength);

    const active = totalContactedSamples >= minSamples && acc.sampleSize >= minSamples;
    let offset = 0;

    if (active) {
      hasActiveBucket = true;
      const relativeLift = (smoothedRate - globalBaselineRate) / Math.max(globalBaselineRate, 0.05);
      offset = Math.round(clamp(relativeLift * maxOffset, -maxOffset, maxOffset));
    }

    buckets.push({
      key,
      source: acc.source,
      budgetTier: acc.budgetTier,
      intentType: acc.intentType,
      sampleSize: acc.sampleSize,
      repliedCount: acc.repliedCount,
      callBookedCount: acc.callBookedCount,
      paidCount: acc.paidCount,
      notFitCount: acc.notFitCount,
      weightedOutcomeRate: round4(weightedOutcomeRate),
      smoothedRate: round4(smoothedRate),
      offset,
      active,
    });
  }

  buckets.sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset) || b.sampleSize - a.sampleSize);

  return {
    totalContactedSamples,
    minSamples,
    maxOffset,
    globalBaselineRate: round4(globalBaselineRate),
    isCalibrated: hasActiveBucket,
    buckets,
  };
}

/**
 * Layers bounded reply-calibration offsets (-maxOffset .. +maxOffset) transparently on top of
 * deterministic baseline calculateLeadRank, always clamping final score to 0..100.
 */
export function calculateCalibratedLeadRank(
  input: CalibratedLeadRankInput,
  model?: CalibrationModel | null
): CalibratedLeadRankBreakdown {
  const baseline = calculateLeadRank(input);
  const bucketKey = makeCalibrationBucketKey(input.source, input.budgetTier, input.intentType);

  if (!model || !model.isCalibrated) {
    return {
      ...baseline,
      baselineScore: baseline.score,
      calibrationOffset: 0,
      calibrationApplied: false,
      calibrationBucketKey: bucketKey,
      calibrationSampleSize: 0,
    };
  }

  const bucket = model.buckets.find((b) => b.key === bucketKey);
  if (!bucket || !bucket.active) {
    return {
      ...baseline,
      baselineScore: baseline.score,
      calibrationOffset: 0,
      calibrationApplied: false,
      calibrationBucketKey: bucketKey,
      calibrationSampleSize: bucket?.sampleSize ?? 0,
    };
  }

  const boundedOffset = clamp(bucket.offset, -model.maxOffset, model.maxOffset);
  const calibratedScore = clamp(baseline.score + boundedOffset, 0, 100);

  return {
    ...baseline,
    rawTotal: baseline.rawTotal + boundedOffset,
    score: calibratedScore,
    baselineScore: baseline.score,
    calibrationOffset: boundedOffset,
    calibrationApplied: true,
    calibrationBucketKey: bucketKey,
    calibrationSampleSize: bucket.sampleSize,
  };
}
