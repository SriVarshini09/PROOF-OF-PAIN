import { z } from "zod";

export const MIN_PRODUCT_TEXT_LENGTH = 10;
export const MAX_PRODUCT_TEXT_LENGTH = 4000;
export const MIN_WEBSITE_TEXT_LENGTH = 40;

export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1"
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(
    host
  );
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }

  if (
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    return true;
  }

  return false;
}

export function normalizeProductUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return null;
    }
    if (isPrivateHostname(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export const createSearchSchema = z
  .object({
    productText: z
      .string()
      .trim()
      .max(
        MAX_PRODUCT_TEXT_LENGTH,
        "Keep your product description under 4,000 characters."
      )
      .optional()
      .nullable(),
    productUrl: z.string().trim().max(500).optional().nullable(),
    competitors: z
      .union([z.array(z.string().max(80)).max(10), z.string().max(300)])
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    const rawText = data.productText?.trim() ?? "";
    const rawUrl = data.productUrl?.trim() ?? "";
    const normalizedUrl = rawUrl ? normalizeProductUrl(rawUrl) : null;

    if (rawUrl && !normalizedUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productUrl"],
        message: "Enter a valid public http or https website URL.",
      });
      return;
    }

    if (!rawText && !normalizedUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productText"],
        message:
          "Paste your product website or describe your product in at least a sentence or two.",
      });
      return;
    }

    if (rawText && rawText.length < MIN_PRODUCT_TEXT_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productText"],
        message: "Describe your product in at least a sentence or two.",
      });
    }
  });

export interface ValidatedCreateSearchInput {
  productText: string;
  productUrl: string | null;
  competitors: string[] | string | null | undefined;
}

export function parseCreateSearchInput(
  body: unknown
):
  | { success: true; data: ValidatedCreateSearchInput }
  | { success: false; error: string } {
  const parsed = createSearchSchema.safeParse(body);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }

  const rawUrl = parsed.data.productUrl?.trim() ?? "";
  const normalizedUrl = rawUrl ? normalizeProductUrl(rawUrl) : null;

  return {
    success: true,
    data: {
      productText: parsed.data.productText?.trim() ?? "",
      productUrl: normalizedUrl,
      competitors: parsed.data.competitors,
    },
  };
}

export function buildFallbackProductSummary(productUrl: string): string {
  try {
    const hostname = new URL(productUrl).hostname;
    return `Product at ${hostname}`;
  } catch {
    return `Product at ${productUrl}`;
  }
}
