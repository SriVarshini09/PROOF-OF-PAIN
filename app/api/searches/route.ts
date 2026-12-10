import { NextResponse } from "next/server";
import {
  fetchWebsiteText,
  generateProblemStatementsWithSummary,
  normalizeCompetitors,
  type GeneratedProblemStatement,
} from "@/lib/ai/problems";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import {
  buildFallbackProductSummary,
  MIN_WEBSITE_TEXT_LENGTH,
  parseCreateSearchInput,
} from "@/lib/searches/validation";

const UNREADABLE_WEBSITE_ERROR =
  "We couldn't read that website automatically. Please paste a short 3–5 sentence description instead.";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  const parsed = parseCreateSearchInput(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { productText, productUrl: normalizedUrl } = parsed.data;
  const competitors = normalizeCompetitors(parsed.data.competitors);
  const isUrlOnly = !productText && Boolean(normalizedUrl);

  const websiteText = normalizedUrl
    ? await fetchWebsiteText(normalizedUrl)
    : null;

  if (
    isUrlOnly &&
    (!websiteText || websiteText.trim().length < MIN_WEBSITE_TEXT_LENGTH)
  ) {
    return NextResponse.json(
      { error: UNREADABLE_WEBSITE_ERROR },
      { status: 422 }
    );
  }

  let statements: GeneratedProblemStatement[] = [];
  let productSummary: string | null = null;
  try {
    const generated = await generateProblemStatementsWithSummary({
      productText: productText || null,
      productUrl: normalizedUrl,
      websiteText,
      competitors,
    });
    statements = generated.statements;
    productSummary = generated.productSummary;
  } catch (error) {
    console.error("[api/searches] Failed to generate problem statements:", error);
  }

  const savedProductText = isUrlOnly
    ? productSummary || buildFallbackProductSummary(normalizedUrl!)
    : productText;

  const { data: search, error: insertSearchError } = await supabase
    .from("searches")
    .insert({
      user_id: user.id,
      product_text: savedProductText,
      product_url: normalizedUrl,
      competitors,
      status: "draft",
    })
    .select("id")
    .single();

  if (insertSearchError || !search) {
    console.error(
      "[api/searches] Failed to create draft search:",
      insertSearchError
    );
    return NextResponse.json(
      { error: "Could not save your search. Try again." },
      { status: 500 }
    );
  }

  if (statements.length > 0) {
    const { error: insertStatementsError } = await supabase
      .from("problem_statements")
      .insert(
        statements.map((statement) => ({
          search_id: search.id,
          text: statement.text,
          search_phrases: statement.searchPhrases,
          approved: true,
        }))
      );

    if (insertStatementsError) {
      console.error(
        "[api/searches] Failed to insert problem statements:",
        insertStatementsError
      );
    }
  }

  return NextResponse.json({ searchId: search.id }, { status: 201 });
}
