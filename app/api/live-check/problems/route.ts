import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchWebsiteText,
  generateProblemStatements,
  normalizeCompetitors,
  normalizeProductUrl,
} from "@/lib/ai/problems";
import { resolveEffectiveProductText } from "@/lib/live-check";

const bodySchema = z.object({
  productText: z.string().trim().max(4000).optional().nullable(),
  productUrl: z.string().trim().max(500).optional().nullable(),
  competitors: z.string().trim().max(300).optional().nullable(),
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
    return NextResponse.json({ error: "Invalid input." }, { status: 400 });
  }

  const rawUrl = parsed.data.productUrl?.trim() ?? "";
  const normalizedUrl = rawUrl ? normalizeProductUrl(rawUrl) : null;
  if (rawUrl && !normalizedUrl) {
    return NextResponse.json(
      { error: "Enter a valid public http or https website URL." },
      { status: 400 }
    );
  }

  const rawText = parsed.data.productText?.trim() ?? "";
  if (!normalizedUrl && rawText.length < 10) {
    return NextResponse.json(
      { error: "Enter a product website URL or describe your product in a sentence or two." },
      { status: 400 }
    );
  }

  const websiteText = normalizedUrl ? await fetchWebsiteText(normalizedUrl) : null;
  const effectiveProductText = resolveEffectiveProductText({
    productText: rawText,
    productUrl: normalizedUrl,
    websiteText,
  });

  const competitors = normalizeCompetitors(parsed.data.competitors);

  try {
    const statements = await generateProblemStatements({
      productText: effectiveProductText,
      productUrl: normalizedUrl,
      websiteText,
      competitors,
    });

    if (statements.length === 0) {
      return NextResponse.json(
        { error: "Could not generate problem statements. Try adding a sentence describing your product." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      productUrl: normalizedUrl,
      effectiveProductText,
      statements: statements.map((s, idx) => ({
        id: `stmt-${idx + 1}`,
        text: s.text,
        searchPhrases: s.searchPhrases,
      })),
    });
  } catch (err) {
    console.error("[api/live-check/problems] Failed:", err);
    return NextResponse.json(
      { error: "Problem generation failed. Try again in a moment." },
      { status: 500 }
    );
  }
}
