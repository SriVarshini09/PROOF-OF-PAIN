import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { competitors, getDb, problemStatements, products, scans } from "@/db";
import { attachVisitorCookie, ensureActiveWorkspace } from "@/lib/auth";
import { checkCanRunNewScan, getPlanEntitlements } from "@/lib/billing";
import { BlockedDomainError, assertAllowedSourceUrl } from "@/lib/compliance/domainGuard";
import { SsrfBlockedError, readUrlSafely, validateSafeUrlSyntax } from "@/lib/compliance/urlReader";
import { canonicalizeUrl } from "@/lib/connectors/types";
import {
  computeScanCacheKey,
  createUrlFallbackReader,
  extractIcpAndProblems,
  invalidateScanCache,
  isCacheableCanonicalUrl,
  lookupCachedScan,
} from "@/lib/pipeline";
import { checkScanRateLimit } from "@/lib/services/redis";
import { verifyTurnstileToken } from "@/lib/services/turnstile";
import { createScanRequestSchema } from "@/lib/validation/scanSchemas";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]!.trim();
  }
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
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

  const {
    url,
    description,
    competitors: competitorInputs,
    turnstileToken,
    forceFresh,
  } = parsed.data;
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

  // Validate competitor URLs against SSRF & blocked-domain guardrails before any work
  if (competitorInputs && competitorInputs.length > 0) {
    for (const competitor of competitorInputs) {
      if (!competitor.url) continue;
      try {
        validateSafeUrlSyntax(competitor.url);
        assertAllowedSourceUrl(competitor.url, "request");
      } catch (err) {
        if (err instanceof SsrfBlockedError || err instanceof BlockedDomainError) {
          return NextResponse.json({ error: err.message }, { status: 400 });
        }
        return NextResponse.json({ error: "Invalid competitor URL" }, { status: 400 });
      }
    }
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

  const db = getDb();

  // 4. Resolve or create workspace before checking workspace-scoped cache or credits
  const workspaceCtx = await ensureActiveWorkspace(request, db);
  const workspaceRow = workspaceCtx.workspace;

  // 5. 24-hour canonical URL cache check scoped strictly to the active workspace
  if (url && !forceFresh && isCacheableCanonicalUrl(canonicalProductUrl)) {
    const cacheLookup = await lookupCachedScan(canonicalProductUrl, {
      db,
      workspaceId: workspaceRow.id,
    });
    if (cacheLookup.hit) {
      const response = NextResponse.json(
        {
          scanId: cacheLookup.scanId,
          cached: true,
          cacheSource: cacheLookup.source,
          cacheKey: cacheLookup.cacheKey,
          completedAt: cacheLookup.completedAt.toISOString(),
        },
        { status: 200 }
      );
      if (workspaceCtx.isNewVisitor && workspaceCtx.visitorToken) {
        attachVisitorCookie(response, workspaceCtx.visitorToken);
      }
      return response;
    }
  }

  const allowance = checkCanRunNewScan({
    planTier: workspaceRow.planTier,
    creditsRemaining: workspaceRow.creditsRemaining,
    isAuthenticated: Boolean(workspaceCtx.user),
  });

  if (!allowance.allowed) {
    const response = NextResponse.json(
      {
        error: allowance.reason,
        requiresAuth: allowance.requiresAuth,
        requiresUpgrade: allowance.requiresUpgrade,
      },
      { status: allowance.requiresAuth ? 401 : 402 }
    );
    if (workspaceCtx.isNewVisitor && workspaceCtx.visitorToken) {
      attachVisitorCookie(response, workspaceCtx.visitorToken);
    }
    return response;
  }

  if ((competitorInputs?.length ?? 0) > getPlanEntitlements(workspaceRow.planTier).maxCompetitors) {
    return NextResponse.json(
      { error: "Too many competitors for this plan.", requiresUpgrade: true },
      { status: 402 }
    );
  }

  if (url && forceFresh) {
    await invalidateScanCache(canonicalProductUrl, { workspaceId: workspaceRow.id });
  }

  // 6. Step 1 AI Extraction (Claude Sonnet via Vercel AI SDK)
  const extraction = await extractIcpAndProblems({
    url: url ?? null,
    title: pageTitle,
    homepageMarkdown,
    description: description ?? null,
    competitors: competitorInputs,
  });

  // 7. Persist product, competitors, scan, and problem statements
  const { productRow, savedCompetitors, scanRow, savedProblems } = await db.transaction(
    async (tx) => {
      const [productRow] = await tx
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
        savedCompetitors = await tx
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

      const cacheKey = isCacheableCanonicalUrl(canonicalProductUrl)
        ? computeScanCacheKey(canonicalProductUrl)
        : null;

      const [scanRow] = await tx
        .insert(scans)
        .values({
          productId: productRow!.id,
          status: "draft",
          sourceHealthJson: {},
          isPartial: false,
          strongCount: 0,
          fundedCount: 0,
          costCents: 0,
          cacheKey,
        })
        .returning();

      const savedProblems = await tx
        .insert(problemStatements)
        .values(
          extraction.output.problems.map((problem) => ({
            scanId: scanRow!.id,
            statement: problem.statement,
            searchPhrasesJson: problem.searchPhrases,
          }))
        )
        .returning();

      return { productRow, savedCompetitors, scanRow, savedProblems };
    }
  );
  const response = NextResponse.json(
    {
      scanId: scanRow!.id,
      productId: productRow!.id,
      product: productRow,
      competitors: savedCompetitors,
      scan: scanRow,
      problemStatements: savedProblems,
      cached: false,
    },
    { status: 201 }
  );

  if (workspaceCtx.isNewVisitor && workspaceCtx.visitorToken) {
    attachVisitorCookie(response, workspaceCtx.visitorToken);
  }

  return response;
}
