import { NextResponse } from "next/server";
import { z } from "zod";
import { generateMessageDrafts, selectTopStrongForDrafts } from "@/lib/ai/drafts";
import { scoreCandidates } from "@/lib/ai/score";
import { getEnabledFetchers, type Candidate } from "@/lib/fetchers";
import {
  dedupeAndCapCandidates,
  LIVE_CHECK_MAX_DRAFTS,
  selectLiveSearchPhrases,
} from "@/lib/live-check";
import { formatVerdictLine } from "@/lib/search-results";
import { computeVerdict } from "@/lib/verdict";

export const maxDuration = 120;

const bodySchema = z.object({
  productText: z.string().trim().min(5).max(4000),
  statements: z
    .array(
      z.object({
        id: z.string().min(1),
        text: z.string().trim().min(3).max(400),
        searchPhrases: z.array(z.string().trim().min(1).max(120)).min(1).max(8),
      })
    )
    .min(1)
    .max(5),
});

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured on this server." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide at least one problem statement with search phrases." },
      { status: 400 }
    );
  }

  const phrases = selectLiveSearchPhrases(parsed.data.statements);
  if (phrases.length === 0) {
    return NextResponse.json(
      { error: "Add at least one search phrase." },
      { status: 400 }
    );
  }

  const fetchers = getEnabledFetchers();
  const sourcesSearched: string[] = [];

  const fetchedLists = await Promise.all(
    fetchers.map(async (fetcher) => {
      try {
        const items = await fetcher.search(phrases, 365);
        sourcesSearched.push(fetcher.source);
        return items;
      } catch (err) {
        console.warn(`[api/live-check/run] Fetcher ${fetcher.source} failed:`, err);
        return [] as Candidate[];
      }
    })
  );

  const candidates = dedupeAndCapCandidates(fetchedLists.flat());

  if (candidates.length === 0) {
    const verdict = "rethink" as const;
    return NextResponse.json({
      verdict,
      verdictLine: formatVerdictLine(verdict, 0),
      strongCount: 0,
      totalScanned: 0,
      sourcesSearched,
      results: [],
      draftsByResultId: {},
    });
  }

  try {
    const scored = await scoreCandidates({
      problemStatements: parsed.data.statements.map((s) => ({
        id: s.id,
        text: s.text,
      })),
      candidates,
    });

    const matched = scored
      .filter((item) => item.is_match && item.quote.trim().length > 0)
      .sort((a, b) => {
        const painDiff = b.pain_score - a.pain_score;
        if (painDiff !== 0) return painDiff;
        const tA = a.candidate.postedAt ? Date.parse(a.candidate.postedAt) : 0;
        const tB = b.candidate.postedAt ? Date.parse(b.candidate.postedAt) : 0;
        return tB - tA;
      });

    const results = matched.map((item, idx) => ({
      id: `live-${idx + 1}`,
      source: item.candidate.source,
      url: item.candidate.url,
      author_name: item.candidate.authorName,
      author_profile_url: item.candidate.authorProfileUrl,
      posted_at: item.candidate.postedAt,
      title: item.candidate.title,
      quote: item.quote,
      is_match: item.is_match,
      pain_score: item.pain_score,
      who: item.who,
      company_name: item.company_name,
      reason: item.reason,
      problem_statement_id: item.problem_statement_id,
    }));

    const { verdict, strongCount } = computeVerdict(
      results.map((r) => ({
        is_match: r.is_match,
        pain_score: r.pain_score,
        posted_at: r.posted_at,
      }))
    );

    const topStrong = selectTopStrongForDrafts(results).slice(
      0,
      LIVE_CHECK_MAX_DRAFTS
    );

    const draftsByResultId: Record<string, string> = {};
    if (topStrong.length > 0) {
      const generatedDrafts = await generateMessageDrafts({
        productText: parsed.data.productText,
        results: topStrong.map((r) => ({
          id: r.id,
          authorName: r.author_name,
          companyName: r.company_name,
          source: r.source,
          quote: r.quote,
          title: r.title,
          reason: r.reason,
        })),
      });
      for (const d of generatedDrafts) {
        draftsByResultId[d.resultId] = d.message;
      }
    }

    return NextResponse.json({
      verdict,
      verdictLine: formatVerdictLine(verdict, strongCount),
      strongCount,
      totalScanned: candidates.length,
      sourcesSearched,
      results,
      draftsByResultId,
    });
  } catch (err) {
    console.error("[api/live-check/run] Failed:", err);
    return NextResponse.json(
      { error: "Live check failed while scoring results. Try again." },
      { status: 500 }
    );
  }
}
