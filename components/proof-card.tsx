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
  hn: "bg-orange-50 text-orange-800 border-orange-200",
  github: "bg-gray-100 text-gray-800 border-gray-200",
  stackexchange: "bg-blue-50 text-blue-800 border-blue-200",
  web: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

function getPainBadgeStyle(painScore: number | null): string {
  if (painScore !== null && painScore >= 4) {
    return "bg-red-50 text-red-800 border-red-200";
  }
  if (painScore === 3) {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  return "bg-gray-100 text-gray-700 border-gray-200";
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
    <article className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${SOURCE_BADGE_STYLES[result.source]}`}
          >
            {SOURCE_LABELS[result.source]}
          </span>

          <span className="text-gray-700 font-medium">
            {result.author_profile_url ? (
              <a
                href={result.author_profile_url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-gray-300 underline-offset-2 hover:text-gray-900 hover:decoration-gray-600"
              >
                {authorLabel}
              </a>
            ) : (
              authorLabel
            )}
          </span>

          {companyLabel ? (
            <span className="text-gray-500">· {companyLabel}</span>
          ) : null}

          {formattedDate ? (
            <span className="text-gray-500">· {formattedDate}</span>
          ) : null}
        </div>

        {typeof result.pain_score === "number" ? (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getPainBadgeStyle(result.pain_score)}`}
          >
            Pain {result.pain_score}/5
          </span>
        ) : null}
      </div>

      {displayQuote ? (
        <blockquote className="text-base sm:text-lg leading-relaxed font-medium text-gray-900">
          &ldquo;{displayQuote}&rdquo;
        </blockquote>
      ) : null}

      {result.reason ? (
        <p className="text-sm text-gray-600">{result.reason}</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-gray-100">
        <a
          href={result.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-medium text-gray-900 underline decoration-gray-300 underline-offset-4 hover:decoration-gray-900"
        >
          See the original &rarr;
        </a>
      </div>

      {children ? (
        <div className="border-t border-gray-100 pt-4">{children}</div>
      ) : null}
    </article>
  );
}
