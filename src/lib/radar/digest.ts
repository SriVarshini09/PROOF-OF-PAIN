import type { BudgetTier, IntentType } from "@/lib/scoring/leadRank";

export interface RadarEvidenceCandidate {
  id: string;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  publishedAt: Date | string;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
  isCompetitorGraveyard?: boolean;
  competitorName?: string | null;
}

export interface RadarCompetitorAlert {
  id: string;
  alertType: "graveyard" | "pricing_shock";
  competitorName: string | null;
  source: string;
  canonicalUrl: string;
  publishedAt: string;
  verifiedQuote: string;
  budgetQuote: string | null;
  leadRank: number;
}

export interface RadarDigestLead {
  id: string;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  publishedAt: string;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
}

export interface RadarDigest {
  productId: string;
  productName: string;
  cadence: "weekly" | "daily";
  windowDays: number;
  generatedAt: string;
  totalFreshCandidates: number;
  topLeads: RadarDigestLead[];
  competitorAlerts: RadarCompetitorAlert[];
}

export interface BuildRadarDigestInput {
  productId: string;
  productName: string;
  cadence: "weekly" | "daily";
  candidates: readonly RadarEvidenceCandidate[];
  windowDays?: number;
  maxLeads?: number;
  maxAlerts?: number;
  now?: Date;
}

const PRICING_SHOCK_REGEX =
  /\b(price\s*hike|pricing\s*shock|doubled|renewal\s*uplift|quoted\s+us\s+\$|enterprise-only|overage|billing\s*shock|hiked\s+our|tier\s*cliff|deprecated|deprecation|shutting\s*down)\b/i;

const GRAVEYARD_REGEX = /\b(wontfix|won't\s*fix|abandoned|no\s+maintainer\s+response|stale)\b/i;

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function budgetPriority(tier: BudgetTier): number {
  if (tier === "active_spend") return 2;
  if (tier === "workaround") return 1;
  return 0;
}

/**
 * Selects top 3–5 fresh high-budget buyer leads from the delta window (default 7 days)
 * plus Competitor Graveyard & pricing-shock alerts.
 */
export function buildRadarDigest(input: BuildRadarDigestInput): RadarDigest {
  const now = input.now ?? new Date();
  const windowDays = input.windowDays ?? 7;
  const maxLeads = Math.min(5, Math.max(1, input.maxLeads ?? 5));
  const maxAlerts = Math.min(5, Math.max(1, input.maxAlerts ?? 3));
  const cutoffMs = now.getTime() - windowDays * 24 * 60 * 60 * 1000;

  const fresh = input.candidates.filter((item) => {
    const ts = new Date(item.publishedAt).getTime();
    return Number.isFinite(ts) && ts >= cutoffMs && ts <= now.getTime() + 60_000;
  });

  const sortedLeads = [...fresh].sort((a, b) => {
    const scoreDiff = b.leadRank - a.leadRank;
    if (scoreDiff !== 0) return scoreDiff;
    const budgetDiff = budgetPriority(b.budgetTier) - budgetPriority(a.budgetTier);
    if (budgetDiff !== 0) return budgetDiff;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const topLeads: RadarDigestLead[] = sortedLeads.slice(0, maxLeads).map((item) => ({
    id: item.id,
    source: item.source,
    canonicalUrl: item.canonicalUrl,
    authorHandle: item.authorHandle,
    publishedAt: toIsoString(item.publishedAt),
    verifiedQuote: item.verifiedQuote,
    painScore: item.painScore,
    budgetTier: item.budgetTier,
    budgetQuote: item.budgetQuote,
    intentType: item.intentType,
    leadRank: item.leadRank,
  }));

  const alerts: RadarCompetitorAlert[] = [];
  for (const item of sortedLeads) {
    if (alerts.length >= maxAlerts) break;
    const combinedText = `${item.verifiedQuote} ${item.budgetQuote ?? ""}`;
    const isGraveyard = Boolean(item.isCompetitorGraveyard) || GRAVEYARD_REGEX.test(combinedText);
    const isPricingShock = PRICING_SHOCK_REGEX.test(combinedText);

    if (isGraveyard || isPricingShock) {
      alerts.push({
        id: item.id,
        alertType: isGraveyard ? "graveyard" : "pricing_shock",
        competitorName: item.competitorName ?? null,
        source: item.source,
        canonicalUrl: item.canonicalUrl,
        publishedAt: toIsoString(item.publishedAt),
        verifiedQuote: item.verifiedQuote,
        budgetQuote: item.budgetQuote,
        leadRank: item.leadRank,
      });
    }
  }

  return {
    productId: input.productId,
    productName: input.productName,
    cadence: input.cadence,
    windowDays,
    generatedAt: now.toISOString(),
    totalFreshCandidates: fresh.length,
    topLeads,
    competitorAlerts: alerts,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBudgetLabel(tier: BudgetTier): string {
  if (tier === "active_spend") return "Active Spend";
  if (tier === "workaround") return "Costly Workaround";
  return "No Budget Signal";
}

export function renderRadarEmailHtml(
  digest: RadarDigest,
  appUrl = "https://proofofpain.com"
): { subject: string; html: string; text: string } {
  const cadenceLabel = digest.cadence === "daily" ? "Daily" : "Weekly";
  const subject = `[${cadenceLabel} Pain Radar] ${digest.productName}: ${digest.topLeads.length} fresh buyer leads${
    digest.competitorAlerts.length > 0
      ? ` + ${digest.competitorAlerts.length} competitor alert${digest.competitorAlerts.length === 1 ? "" : "s"}`
      : ""
  }`;

  const leadsHtml =
    digest.topLeads.length === 0
      ? `<p style="color:#52525b;font-size:14px;">No new high-intent buyer leads matched in the last ${digest.windowDays} days.</p>`
      : digest.topLeads
          .map(
            (lead, idx) => `
      <div style="border:1px solid #e4e4e7;border-radius:10px;padding:16px;margin-bottom:12px;background:#ffffff;">
        <div style="font-size:12px;color:#52525b;margin-bottom:6px;">
          <strong>#${idx + 1} · Rank ${lead.leadRank}/100</strong> · ${escapeHtml(lead.source)} · ${escapeHtml(formatBudgetLabel(lead.budgetTier))}
        </div>
        <blockquote style="margin:0 0 8px 0;padding-left:12px;border-left:3px solid #18181b;font-size:14px;color:#18181b;">
          &ldquo;${escapeHtml(lead.verifiedQuote)}&rdquo;
        </blockquote>
        ${
          lead.budgetQuote
            ? `<div style="font-size:12px;color:#047857;margin-bottom:8px;"><strong>Budget Proof:</strong> &ldquo;${escapeHtml(lead.budgetQuote)}&rdquo;</div>`
            : ""
        }
        <a href="${escapeHtml(lead.canonicalUrl)}" style="font-size:12px;color:#0f172a;font-weight:600;text-decoration:underline;">View source thread &rarr;</a>
      </div>`
          )
          .join("");

  const alertsHtml =
    digest.competitorAlerts.length === 0
      ? ""
      : `
    <h2 style="font-size:16px;color:#18181b;margin:24px 0 10px 0;">Competitor Switching &amp; Pricing Alerts (${digest.competitorAlerts.length})</h2>
    ${digest.competitorAlerts
      .map(
        (alert) => `
      <div style="border:1px solid #fcd34d;border-radius:10px;padding:14px;margin-bottom:10px;background:#fffbeb;">
        <div style="font-size:12px;font-weight:700;color:#92400e;margin-bottom:4px;">
          ${alert.alertType === "graveyard" ? "ABANDONED ISSUE GRAVEYARD" : "PRICING SHOCK ALERT"}${
            alert.competitorName ? ` · ${escapeHtml(alert.competitorName)}` : ""
          }
        </div>
        <p style="margin:0 0 8px 0;font-size:13px;color:#18181b;">&ldquo;${escapeHtml(alert.verifiedQuote)}&rdquo;</p>
        <a href="${escapeHtml(alert.canonicalUrl)}" style="font-size:12px;color:#92400e;font-weight:600;">Open thread &rarr;</a>
      </div>`
      )
      .join("")}`;

  const cleanAppUrl = appUrl.replace(/\/$/, "");
  const html = `<!doctype html>
<html>
  <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f4f5;padding:24px;margin:0;">
    <div style="max-width:640px;margin:0 auto;background:#fafafa;border:1px solid #e4e4e7;border-radius:14px;padding:28px;">
      <div style="font-size:12px;font-weight:700;color:#059669;text-transform:uppercase;letter-spacing:0.04em;">
        Proof of Pain · ${cadenceLabel} Radar Digest
      </div>
      <h1 style="font-size:22px;color:#09090b;margin:8px 0 6px 0;">${escapeHtml(digest.productName)}</h1>
      <p style="font-size:13px;color:#52525b;margin:0 0 20px 0;">
        ${digest.windowDays}-day delta scan · ${digest.totalFreshCandidates} fresh verified proofs · Public non-social venues only
      </p>
      <h2 style="font-size:16px;color:#18181b;margin:0 0 12px 0;">Top Fresh Buyer Leads (${digest.topLeads.length})</h2>
      ${leadsHtml}
      ${alertsHtml}
      <div style="margin-top:24px;padding-top:16px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;">
        Manage your Radar schedule at <a href="${escapeHtml(cleanAppUrl)}/app/radar" style="color:#18181b;">${escapeHtml(cleanAppUrl)}/app/radar</a>
      </div>
    </div>
  </body>
</html>`;

  const textLines = [
    `Proof of Pain — ${cadenceLabel} Radar Digest: ${digest.productName}`,
    `${digest.windowDays}-day delta: ${digest.totalFreshCandidates} fresh proofs`,
    "",
    ...digest.topLeads.map(
      (lead, i) =>
        `${i + 1}. [Rank ${lead.leadRank} | ${lead.source} | ${formatBudgetLabel(lead.budgetTier)}] "${lead.verifiedQuote}" -> ${lead.canonicalUrl}`
    ),
  ];

  if (digest.competitorAlerts.length > 0) {
    textLines.push("", "Competitor Alerts:");
    for (const alert of digest.competitorAlerts) {
      textLines.push(`- [${alert.alertType}] "${alert.verifiedQuote}" -> ${alert.canonicalUrl}`);
    }
  }

  return { subject, html, text: textLines.join("\n") };
}

export interface SlackBlockKitPayload {
  text: string;
  blocks: Array<Record<string, unknown>>;
}

function slackText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function buildSlackBlockKitPayload(
  digest: RadarDigest,
  appUrl = "https://proofofpain.com"
): SlackBlockKitPayload {
  const cadenceLabel = digest.cadence === "daily" ? "Daily" : "Weekly";
  const fallbackText = `[${cadenceLabel} Pain Radar] ${slackText(digest.productName)}: ${digest.topLeads.length} fresh leads, ${digest.competitorAlerts.length} competitor alerts`;

  const blocks: Array<Record<string, unknown>> = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `${cadenceLabel} Pain Radar · ${digest.productName}`.slice(0, 150),
        emoji: true,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `*${digest.windowDays}-day delta* · ${digest.totalFreshCandidates} fresh verified proofs · Public non-social venues`,
        },
      ],
    },
    { type: "divider" },
  ];

  if (digest.topLeads.length === 0) {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `No new high-intent buyer leads matched in the last ${digest.windowDays} days.`,
      },
    });
  } else {
    for (let i = 0; i < digest.topLeads.length; i += 1) {
      const lead = digest.topLeads[i]!;
      const budgetLine = lead.budgetQuote
        ? `\n_Budget proof:_ "${slackText(lead.budgetQuote)}"`
        : "";
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          verbatim: true,
          text: `*#${i + 1} · Rank ${lead.leadRank}/100* (\`${slackText(lead.source)}\` · ${formatBudgetLabel(lead.budgetTier)})\n>"${slackText(lead.verifiedQuote)}"${budgetLine}\n<${slackText(lead.canonicalUrl)}|Open thread>`,
        },
      });
    }
  }

  if (digest.competitorAlerts.length > 0) {
    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Competitor Graveyard & Pricing-Shock Alerts (${digest.competitorAlerts.length})*`,
      },
    });

    for (const alert of digest.competitorAlerts) {
      const tag = alert.alertType === "graveyard" ? "Abandoned Issue" : "Pricing Shock";
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          verbatim: true,
          text: `*${tag}*${alert.competitorName ? ` (${slackText(alert.competitorName)})` : ""}: "${slackText(alert.verifiedQuote)}" — <${slackText(alert.canonicalUrl)}|View>`,
        },
      });
    }
  }

  const cleanAppUrl = appUrl.replace(/\/$/, "");
  blocks.push({
    type: "context",
    elements: [
      {
        type: "mrkdwn",
        text: `<${cleanAppUrl}/app/radar|Manage Radar Schedules>`,
      },
    ],
  });

  return { text: fallbackText, blocks };
}
