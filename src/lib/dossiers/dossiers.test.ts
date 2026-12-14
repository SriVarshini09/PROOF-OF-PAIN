import { describe, expect, it, vi } from "vitest";
import type { Database, Dossier, Product, Scan } from "@/db";
import { computeAnonymizedTrackerStats, generateDossierSlug, loadDossierBySlug } from "./service";
import { generateDossierPdf } from "./pdf";

function createMockDossierDb(options: {
  dossier: Dossier;
  scan: Scan;
  product: Product;
  planTier?: "free" | "starter" | "pro" | "agency";
  conversations?: Array<{ status: string }>;
}) {
  let selectCall = 0;
  const evidenceRows = [
    {
      id: "ev-1",
      source: "hacker_news",
      canonicalUrl: "https://news.ycombinator.com/item?id=12345",
      authorHandle: "buyer_one",
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      verifiedQuote: "Paying $15k/yr and still stuck taking manual screenshots.",
      painScore: 5,
      budgetTier: "active_spend" as const,
      budgetQuote: "Paying $15k/yr",
      intentType: "seeking_alternative" as const,
      leadRank: 92,
    },
  ];

  const responses: unknown[][] = [
    [options.dossier],
    [options.scan],
    [options.product],
    [{ planTier: options.planTier ?? "starter" }],
    evidenceRows,
    [], // pain clusters
    options.conversations ?? [],
  ];

  const mockDb = {
    select: vi.fn(() => {
      const idx = selectCall++;
      const rows = responses[idx] ?? [];
      return {
        from: vi.fn(() => ({
          where: vi.fn(() => {
            const chain = Promise.resolve(rows) as Promise<unknown[]> & {
              limit: ReturnType<typeof vi.fn>;
              orderBy: ReturnType<typeof vi.fn>;
            };
            chain.limit = vi.fn(() => Promise.resolve(rows));
            chain.orderBy = vi.fn(() => Promise.resolve(rows));
            return chain;
          }),
        })),
      };
    }),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi
            .fn()
            .mockResolvedValue([
              { ...options.dossier, viewsCount: options.dossier.viewsCount + 1 },
            ]),
        })),
      })),
    })),
  };

  return mockDb as unknown as Database;
}

const BASE_PRODUCT: Product = {
  id: "prod-1",
  workspaceId: "ws-owner-1",
  canonicalUrl: "https://auditpulse.example.com",
  name: "AuditPulse",
  rawHomepageMd: null,
  inferredIcpJson: null,
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

const BASE_SCAN: Scan = {
  id: "scan-1",
  productId: "prod-1",
  status: "completed",
  sourceHealthJson: {
    hacker_news: { source: "hacker_news", status: "ok", fetchedCount: 12 },
  },
  isPartial: false,
  verdict: "go",
  strongCount: 24,
  fundedCount: 18,
  costCents: 3,
  cacheKey: null,
  completedAt: new Date("2026-12-10T10:00:00Z"),
  createdAt: new Date("2026-12-10T09:59:00Z"),
};

describe("Validation Dossier access control, tracker redaction & PDF export", () => {
  it("generates URL-safe slugs", () => {
    const slug = generateDossierSlug("AuditPulse: SOC 2 Automation!");
    expect(slug).toMatch(/^auditpulse-soc-2-automation-[a-f0-9]{6}$/);
  });

  it("blocks non-owners when isPublic is false and allows workspace owner", async () => {
    const privateDossier: Dossier = {
      id: "dos-1",
      scanId: "scan-1",
      slug: "auditpulse-abc123",
      isPublic: false,
      includeTrackerStats: false,
      viewsCount: 0,
      createdAt: new Date("2026-12-10T10:05:00Z"),
    };

    const nonOwnerDb = createMockDossierDb({
      dossier: privateDossier,
      scan: BASE_SCAN,
      product: BASE_PRODUCT,
    });
    const denied = await loadDossierBySlug(nonOwnerDb, privateDossier.slug, {
      viewerWorkspaceId: "ws-other-user",
    });
    expect(denied.status).toBe("forbidden");

    const ownerDb = createMockDossierDb({
      dossier: privateDossier,
      scan: BASE_SCAN,
      product: BASE_PRODUCT,
    });
    const allowed = await loadDossierBySlug(ownerDb, privateDossier.slug, {
      viewerWorkspaceId: "ws-owner-1",
    });
    expect(allowed.status).toBe("ok");
  });

  it("redacts trackerStats when includeTrackerStats is false and exposes only anonymized counts when true", async () => {
    const hiddenStatsDossier: Dossier = {
      id: "dos-2",
      scanId: "scan-1",
      slug: "auditpulse-pub1",
      isPublic: true,
      includeTrackerStats: false,
      viewsCount: 3,
      createdAt: new Date("2026-12-10T10:05:00Z"),
    };

    const dbHidden = createMockDossierDb({
      dossier: hiddenStatsDossier,
      scan: BASE_SCAN,
      product: BASE_PRODUCT,
      conversations: [{ status: "replied" }, { status: "paid" }],
    });
    const resHidden = await loadDossierBySlug(dbHidden, hiddenStatsDossier.slug);
    expect(resHidden.status).toBe("ok");
    if (resHidden.status === "ok") {
      expect(resHidden.data.trackerStats).toBeNull();
    }

    const visibleStatsDossier: Dossier = {
      ...hiddenStatsDossier,
      slug: "auditpulse-pub2",
      includeTrackerStats: true,
    };
    const dbVisible = createMockDossierDb({
      dossier: visibleStatsDossier,
      scan: BASE_SCAN,
      product: BASE_PRODUCT,
      conversations: [
        { status: "sent" },
        { status: "replied" },
        { status: "call_booked" },
        { status: "paid" },
      ],
    });
    const resVisible = await loadDossierBySlug(dbVisible, visibleStatsDossier.slug);
    expect(resVisible.status).toBe("ok");
    if (resVisible.status === "ok") {
      expect(resVisible.data.trackerStats).toEqual({
        totalTracked: 4,
        sent: 4,
        replied: 3,
        callBooked: 2,
        paid: 1,
        replyRatePct: 75,
        conversionRatePct: 25,
      });

      const pdfBytes = generateDossierPdf(resVisible.data);
      const pdfText = new TextDecoder().decode(pdfBytes);
      expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
      expect(pdfText).toContain("AuditPulse");
      expect(pdfText).toContain("ANONYMIZED OUTREACH CONVERSION STATS");
      expect(pdfText).toContain("%%EOF");
    }
  });

  it("computes anonymized tracker stats accurately for empty input", () => {
    expect(computeAnonymizedTrackerStats([])).toEqual({
      totalTracked: 0,
      sent: 0,
      replied: 0,
      callBooked: 0,
      paid: 0,
      replyRatePct: 0,
      conversionRatePct: 0,
    });
  });
});
