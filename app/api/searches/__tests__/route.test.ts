import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockIsSupabaseConfigured,
  mockCreateServerSupabaseClient,
  mockFetchWebsiteText,
  mockGenerateProblemStatementsWithSummary,
} = vi.hoisted(() => ({
  mockIsSupabaseConfigured: vi.fn(),
  mockCreateServerSupabaseClient: vi.fn(),
  mockFetchWebsiteText: vi.fn(),
  mockGenerateProblemStatementsWithSummary: vi.fn(),
}));

vi.mock("@/lib/db/server", () => ({
  isSupabaseConfigured: mockIsSupabaseConfigured,
  createServerSupabaseClient: mockCreateServerSupabaseClient,
}));

vi.mock("@/lib/ai/problems", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/problems")>();
  return {
    ...actual,
    fetchWebsiteText: mockFetchWebsiteText,
    generateProblemStatementsWithSummary:
      mockGenerateProblemStatementsWithSummary,
  };
});

import { POST } from "../route";

function createMockSupabase() {
  const insertSearch = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({
        data: { id: "search-123" },
        error: null,
      }),
    }),
  });
  const insertStatements = vi.fn().mockResolvedValue({ error: null });

  const supabase = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "user-1" } },
      }),
    },
    from: vi.fn((table: string) => {
      if (table === "searches") {
        return { insert: insertSearch };
      }
      if (table === "problem_statements") {
        return { insert: insertStatements };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  return { supabase, insertSearch, insertStatements };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockIsSupabaseConfigured.mockReturnValue(true);
});

describe("POST /api/searches", () => {
  it("supports URL-only mode, reads website, and saves Claude productSummary into searches.product_text", async () => {
    const { supabase, insertSearch, insertStatements } = createMockSupabase();
    mockCreateServerSupabaseClient.mockResolvedValue(supabase);
    mockFetchWebsiteText.mockResolvedValue(
      "OrderTray helps small bakeries collect and organize custom WhatsApp cake orders in one daily list."
    );
    mockGenerateProblemStatementsWithSummary.mockResolvedValue({
      productSummary:
        "OrderTray is a WhatsApp order tracker for small bakeries that turns messy chat threads into a daily pickup list.",
      statements: [
        {
          text: "Small shops lose orders in buried WhatsApp threads.",
          searchPhrases: ["lost whatsapp orders", "bakery whatsapp orders"],
        },
      ],
    });

    const response = await POST(
      new Request("http://localhost/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productUrl: "ordertray.example.com" }),
      })
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ searchId: "search-123" });
    expect(mockFetchWebsiteText).toHaveBeenCalledWith(
      "https://ordertray.example.com/"
    );
    expect(insertSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        product_text:
          "OrderTray is a WhatsApp order tracker for small bakeries that turns messy chat threads into a daily pickup list.",
        product_url: "https://ordertray.example.com/",
      })
    );
    expect(insertStatements).toHaveBeenCalledTimes(1);
  });

  it("returns 422 when URL-only website text cannot be read or is too short", async () => {
    const { supabase, insertSearch } = createMockSupabase();
    mockCreateServerSupabaseClient.mockResolvedValue(supabase);
    mockFetchWebsiteText.mockResolvedValue("Too short");

    const response = await POST(
      new Request("http://localhost/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productUrl: "https://unreachable.example.com" }),
      })
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error:
        "We couldn't read that website automatically. Please paste a short 3–5 sentence description instead.",
    });
    expect(insertSearch).not.toHaveBeenCalled();
    expect(mockGenerateProblemStatementsWithSummary).not.toHaveBeenCalled();
  });

  it("falls back to Product at <hostname> when URL-only Claude call returns no summary", async () => {
    const { supabase, insertSearch } = createMockSupabase();
    mockCreateServerSupabaseClient.mockResolvedValue(supabase);
    mockFetchWebsiteText.mockResolvedValue(
      "A comprehensive developer tool that monitors Postgres queries and highlights slow locks automatically."
    );
    mockGenerateProblemStatementsWithSummary.mockResolvedValue({
      productSummary: null,
      statements: [],
    });

    const response = await POST(
      new Request("http://localhost/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productUrl: "https://pgwatch.example.com" }),
      })
    );

    expect(response.status).toBe(201);
    expect(insertSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        product_text: "Product at pgwatch.example.com",
        product_url: "https://pgwatch.example.com/",
      })
    );
  });

  it("keeps existing behavior when both productUrl and productText are provided even if website fetch returns null", async () => {
    const { supabase, insertSearch } = createMockSupabase();
    mockCreateServerSupabaseClient.mockResolvedValue(supabase);
    mockFetchWebsiteText.mockResolvedValue(null);
    mockGenerateProblemStatementsWithSummary.mockResolvedValue({
      productSummary: null,
      statements: [
        {
          text: "Small shops lose orders in buried WhatsApp threads.",
          searchPhrases: ["lost whatsapp orders"],
        },
      ],
    });

    const response = await POST(
      new Request("http://localhost/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productUrl: "https://ordertray.example.com",
          productText:
            "We build an order tracker for small bakeries taking orders on WhatsApp.",
        }),
      })
    );

    expect(response.status).toBe(201);
    expect(insertSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        product_text:
          "We build an order tracker for small bakeries taking orders on WhatsApp.",
        product_url: "https://ordertray.example.com/",
      })
    );
  });
});
