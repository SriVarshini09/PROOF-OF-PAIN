import { describe, expect, it } from "vitest";
import {
  buildFallbackProductSummary,
  parseCreateSearchInput,
} from "../validation";

describe("parseCreateSearchInput", () => {
  it("accepts URL-only input and auto-prepends https:// for bare domains", () => {
    const result = parseCreateSearchInput({
      productUrl: "myproduct.com",
      productText: "",
    });

    expect(result).toEqual({
      success: true,
      data: {
        productText: "",
        productUrl: "https://myproduct.com/",
        competitors: undefined,
      },
    });
  });

  it("accepts description-only input with at least 10 characters", () => {
    const result = parseCreateSearchInput({
      productText: "Order tracker for small bakeries using WhatsApp.",
      productUrl: null,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.productText).toBe(
        "Order tracker for small bakeries using WhatsApp."
      );
      expect(result.data.productUrl).toBeNull();
    }
  });

  it("rejects when both productUrl and productText are empty", () => {
    const result = parseCreateSearchInput({
      productText: "   ",
      productUrl: "",
    });

    expect(result.success).toBe(false);
  });

  it("rejects invalid or private productUrl", () => {
    expect(
      parseCreateSearchInput({
        productUrl: "http://localhost:3000",
        productText: "",
      }).success
    ).toBe(false);

    expect(
      parseCreateSearchInput({
        productUrl: "not-a-domain",
        productText: "",
      }).success
    ).toBe(false);
  });

  it("rejects too-short productText when provided", () => {
    const result = parseCreateSearchInput({
      productText: "Too short",
      productUrl: null,
    });

    expect(result.success).toBe(false);
  });
});

describe("buildFallbackProductSummary", () => {
  it("returns Product at <hostname>", () => {
    expect(buildFallbackProductSummary("https://myproduct.com/pricing")).toBe(
      "Product at myproduct.com"
    );
  });
});
