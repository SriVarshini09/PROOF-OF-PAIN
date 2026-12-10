import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchWebsiteText,
  generateProblemStatements,
  normalizeCompetitors,
  normalizeProductUrl,
} from "@/lib/ai/problems";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";

const createSearchSchema = z.object({
  productText: z
    .string()
    .trim()
    .min(10, "Describe your product in at least a sentence or two.")
    .max(4000, "Keep your product description under 4,000 characters."),
  productUrl: z.string().trim().max(500).optional().nullable(),
  competitors: z
    .union([z.array(z.string().max(80)).max(10), z.string().max(300)])
    .optional()
    .nullable(),
});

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

  const parsed = createSearchSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid input.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const rawUrl = parsed.data.productUrl?.trim() ?? "";
  const normalizedUrl = rawUrl ? normalizeProductUrl(rawUrl) : null;
  if (rawUrl && !normalizedUrl) {
    return NextResponse.json(
      { error: "Enter a valid public http or https website URL." },
      { status: 400 }
    );
  }

  const competitors = normalizeCompetitors(parsed.data.competitors);

  const { data: search, error: insertSearchError } = await supabase
    .from("searches")
    .insert({
      user_id: user.id,
      product_text: parsed.data.productText,
      product_url: normalizedUrl,
      competitors,
      status: "draft",
    })
    .select("id")
    .single();

  if (insertSearchError || !search) {
    console.error("[api/searches] Failed to create draft search:", insertSearchError);
    return NextResponse.json(
      { error: "Could not save your search. Try again." },
      { status: 500 }
    );
  }

  const websiteText = normalizedUrl
    ? await fetchWebsiteText(normalizedUrl)
    : null;

  let statements: Array<{ text: string; searchPhrases: string[] }> = [];
  try {
    statements = await generateProblemStatements({
      productText: parsed.data.productText,
      productUrl: normalizedUrl,
      websiteText,
      competitors,
    });
  } catch (error) {
    console.error("[api/searches] Failed to generate problem statements:", error);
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
