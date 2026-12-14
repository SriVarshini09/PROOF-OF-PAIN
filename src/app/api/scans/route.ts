import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { competitors, getDb, problemStatements, products, scans, workspaces } from "@/db";
import { BlockedDomainError } from "@/lib/compliance/domainGuard";
import { SsrfBlockedError, readUrlSafely } from "@/lib/compliance/urlReader";
import { canonicalizeUrl } from "@/lib/connectors/types";
import { createUrlFallbackReader, extractIcpAndProblems } from "@/lib/pipeline";
import { checkScanRateLimit } from "@/lib/services/redis";
import { verifyTurnstileToken } from "@/lib/services/turnstile";
import { createScanRequestSchema } from "@/lib/validation/scanSchemas";

const VISITOR_COOKIE_NAME = "pop_visitor_id";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]!.trim();
  }
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
}

function hashVisitorToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = createScanRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { url, description, competitors: competitorInputs, turnstileToken } = parsed.data;
  const clientIp = getClientIp(request);

  // 1. Cloudflare Turnstile bot defense
  const turnstile = await verifyTurnstileToken(turnstileToken, clientIp);
  if (!turnstile.success) {
    return NextResponse.json(
      {
        error: "Bot verification failed. Complete the Turnstile challenge and try again.",
        errorCodes: turnstile.errorCodes,
      },
      { status: 403 }
    );
  }

  // 2. Upstash Redis rate limiting
  const rateLimit = await checkScanRateLimit(`ip:${clientIp}`);
  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please wait before starting another scan.",
        reset: rateLimit.reset,
      },
      {
        status: 429,
        headers: {
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
          "X-RateLimit-Reset": String(rateLimit.reset),
        },
      }
    );
  }

  // 3. SSRF-safe URL reading with <300 char Firecrawl/Jina fallback
  let homepageMarkdown: string | null = null;
  let pageTitle: string | null = null;
  let canonicalProductUrl = url
    ? canonicalizeUrl(url)
    : `https://description.proofofpain.local/${crypto.randomUUID()}`;

  if (url) {
    try {
      const readResult = await readUrlSafely(url, {
        fallbackReader: createUrlFallbackReader(),
      });
      homepageMarkdown = readResult.markdown;
      pageTitle = readResult.title;
      canonicalProductUrl = canonicalizeUrl(readResult.finalUrl);
    } catch (err) {
      if (err instanceof SsrfBlockedError || err instanceof BlockedDomainError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      if (!description) {
        const message = err instanceof Error ? err.message : "Unable to read product URL";
        return NextResponse.json(
          {
            error: `Could not read URL (${message}). Try adding a short product description instead.`,
          },
          { status: 422 }
        );
      }
    }
  }

  // 4. Step 1 AI Extraction (Claude Sonnet via Vercel AI SDK)
  const extraction = await extractIcpAndProblems({
    url: url ?? null,
    title: pageTitle,
    homepageMarkdown,
    description: description ?? null,
    competitors: competitorInputs,
  });

  // 5. Persist workspace, product, competitors, scan, and problem statements
  const existingVisitorToken = request.cookies.get(VISITOR_COOKIE_NAME)?.value;
  const visitorToken = existingVisitorToken ?? crypto.randomUUID();
  const visitorHash = hashVisitorToken(visitorToken);

  const db = getDb();

  let [workspaceRow] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.visitorTokenHash, visitorHash))
    .limit(1);

  if (!workspaceRow) {
    const inserted = await db
      .insert(workspaces)
      .values({
        visitorTokenHash: visitorHash,
        planTier: "free",
        creditsRemaining: 1,
      })
      .returning();
    workspaceRow = inserted[0]!;
  }

  const [productRow] = await db
    .insert(products)
    .values({
      workspaceId: workspaceRow.id,
      canonicalUrl: canonicalProductUrl,
      name: extraction.output.productName,
      rawHomepageMd: homepageMarkdown ?? description ?? null,
      inferredIcpJson: {
        ...extraction.output.icp,
        outreachTone: "helpful_direct",
      },
    })
    .returning();

  let savedCompetitors: Array<typeof competitors.$inferSelect> = [];
  if (competitorInputs && competitorInputs.length > 0) {
    savedCompetitors = await db
      .insert(competitors)
      .values(
        competitorInputs.map((c) => ({
          productId: productRow!.id,
          name: c.name,
          url: c.url ? canonicalizeUrl(c.url) : null,
          githubRepo: c.githubRepo ?? null,
          trackGraveyard: c.trackGraveyard ?? true,
        }))
      )
      .returning();
  }

  const [scanRow] = await db
    .insert(scans)
    .values({
      productId: productRow!.id,
      status: "draft",
      sourceHealthJson: {},
      isPartial: false,
      strongCount: 0,
      fundedCount: 0,
      costCents: 0,
    })
    .returning();

  const savedProblems = await db
    .insert(problemStatements)
    .values(
      extraction.output.problems.map((problem) => ({
        scanId: scanRow!.id,
        statement: problem.statement,
        searchPhrasesJson: problem.searchPhrases,
      }))
    )
    .returning();

  const response = NextResponse.json(
    {
      scanId: scanRow!.id,
      productId: productRow!.id,
      product: productRow,
      competitors: savedCompetitors,
      scan: scanRow,
      problemStatements: savedProblems,
    },
    { status: 201 }
  );

  if (!existingVisitorToken) {
    response.cookies.set(VISITOR_COOKIE_NAME, visitorToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  return response;
}
