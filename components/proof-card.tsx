import type { ReactNode } from "react";
import type { ResultRow } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { formatShortDate, SOURCE_LABELS } from "@/lib/search-results";

export type ProofCardResult = Pick<
  ResultRow,
  | "id"
  | "source"
  | "url"
  | "author_name"
  | "author_profile_url"
  | "posted_at"
  | "title"
  | "quote"
  | "pain_score"
  | "who"
  | "company_name"
  | "reason"
>;

const SOURCE_BADGE_STYLES: Record<Source, string> = {
  hn: "bg-[#FFEDD5] text-[#9A3412] border-[#EA580C]/40",
  github: "bg-[#DBEAFE] text-[#1E40AF] border-[#2563EB]/40",
  stackexchange: "bg-[#FEF3C7] text-[#92400E] border-[#D97706]/40",
  web: "bg-[#DCFCE7] text-[#166534] border-[#15803D]/40",
};

function getPainBadgeStyle(painScore: number | null): string {
  if (painScore !== null && painScore >= 4) {
    return "bg-[#FFE4E6] text-[#BE123C] border-[#E11D48]/50";
  }
  if (painScore === 3) {
    return "bg-[#FEF3C7] text-[#92400E] border-[#D97706]/50";
  }
  return "bg-[#FAF8F4] text-[#57534E] border-[#161513]/20";
}

export interface ProofCardProps {
  result: ProofCardResult;
  children?: ReactNode;
}

export function ProofCard({ result, children }: ProofCardProps) {
  const formattedDate = formatShortDate(result.posted_at);
  const displayQuote = result.quote?.trim() || result.title?.trim() || "";
  const authorLabel = result.author_name?.trim() || "Unknown author";
  const companyLabel = result.company_name?.trim() || null;

  return (
    <article className="space-y-4 rounded-2xl border-2 border-[#161513]/15 bg-white p-5 shadow-[3px_3px_0px_#161513] transition-colors hover:border-[#161513]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono font-semibold ${SOURCE_BADGE_STYLES[result.source]}`}
          >
            {SOURCE_LABELS[result.source]}
          </span>

          <span className="font-semibold text-[#161513]">
            {result.author_profile_url ? (
              <a
                href={result.author_profile_url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#161513]/30 underline-offset-2 hover:text-[#E84D2B] hover:decoration-[#E84D2B]"
              >
                {authorLabel}
              </a>
            ) : (
              authorLabel
            )}
          </span>

          {companyLabel ? (
            <span className="text-[#57534E]">· {companyLabel}</span>
          ) : null}

          {formattedDate ? (
            <span className="font-mono text-[#78716C]">· {formattedDate}</span>
          ) : null}
        </div>

        {typeof result.pain_score === "number" ? (
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-xs font-bold ${getPainBadgeStyle(result.pain_score)}`}
          >
            Pain {result.pain_score}/5
          </span>
        ) : null}
      </div>

      {displayQuote ? (
        <blockquote className="text-base font-medium leading-relaxed text-[#161513] sm:text-lg">
          &ldquo;{displayQuote}&rdquo;
        </blockquote>
      ) : null}

      {result.reason ? (
        <p className="text-sm text-[#57534E]">{result.reason}</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#161513]/10 pt-2">
        <a
          href={result.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs font-semibold text-[#161513] underline decoration-[#E84D2B] decoration-2 underline-offset-4 hover:text-[#E84D2B]"
        >
          See the original &rarr;
        </a>
      </div>

      {children ? (
        <div className="border-t border-[#161513]/10 pt-4">{children}</div>
      ) : null}
    </article>
  );
}
