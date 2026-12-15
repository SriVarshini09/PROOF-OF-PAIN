import { z } from "zod";

export const OUTREACH_TONES = [
  "helpful_direct",
  "technical_peer",
  "founder_casual",
  "concise_exec",
] as const;

export type OutreachTone = (typeof OUTREACH_TONES)[number];

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const competitorInputSchema = z.object({
  name: z.string().trim().min(1, "Competitor name is required").max(100),
  url: z.preprocess(emptyToUndefined, z.string().trim().url("Invalid competitor URL").optional()),
  githubRepo: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(200)
      .regex(
        /^(?:https?:\/\/(?:www\.)?github\.com\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/i,
        "GitHub repo must be owner/repo or a github.com URL"
      )
      .optional()
  ),
  trackGraveyard: z.boolean().optional().default(true),
});

export const createScanRequestSchema = z
  .object({
    url: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .url("Enter a valid https:// or http:// URL")
        .refine((val) => /^https?:\/\//i.test(val), "Only http:// and https:// URLs are allowed")
        .optional()
    ),
    description: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(10, "Description must be at least 10 characters").max(4000).optional()
    ),
    competitors: z.array(competitorInputSchema).max(5, "Up to 5 competitors allowed").optional(),
    turnstileToken: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    forceFresh: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.url || data.description), {
    message: "Provide a product URL or a product description",
    path: ["url"],
  });

export type CreateScanRequest = z.infer<typeof createScanRequestSchema>;

export const inferredIcpSchema = z.object({
  targetRole: z.string().trim().min(2).max(140),
  companySize: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(100),
  coreValueProp: z.string().trim().min(5).max(400),
  painHypotheses: z.array(z.string().trim().min(3).max(240)).max(8).default([]),
  outreachTone: z.enum(OUTREACH_TONES).optional(),
});

export const editableProblemSchema = z.object({
  id: z.string().uuid().optional(),
  statement: z.string().trim().min(5, "Problem statement is too short").max(320),
  searchPhrases: z
    .array(z.string().trim().min(2).max(120))
    .min(1, "Add at least one search phrase")
    .max(6, "At most 6 search phrases per problem"),
});

export const updateProblemsRequestSchema = z.object({
  icp: inferredIcpSchema.optional(),
  problems: z
    .array(editableProblemSchema)
    .min(1, "At least 1 problem statement is required")
    .max(5, "At most 5 problem statements allowed"),
  tone: z.enum(OUTREACH_TONES).optional(),
});

export type UpdateProblemsRequest = z.infer<typeof updateProblemsRequestSchema>;

export const uuidParamSchema = z.string().uuid("Invalid scan id");

export const exportFormatSchema = z.enum(["csv", "md"]);

export const OUTREACH_MODES = ["public_reply", "direct_note"] as const;

export const regenerateDraftRequestSchema = z.object({
  tone: z.enum(OUTREACH_TONES).optional(),
  mode: z.enum(OUTREACH_MODES).optional(),
});

export const updateDraftRequestSchema = z.object({
  body: z.string().trim().min(10, "Draft body must be at least 10 characters").max(4000),
  tone: z.enum(OUTREACH_TONES).optional(),
});

export const CONVERSATION_STATUSES = [
  "new",
  "sent",
  "replied",
  "call_booked",
  "paid",
  "not_a_fit",
] as const;

export const createConversationRequestSchema = z.object({
  evidenceItemId: z.string().uuid("Invalid evidence item id"),
  status: z.enum(CONVERSATION_STATUSES).optional().default("new"),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  notFitReason: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
});

export const updateConversationRequestSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  notFitReason: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  lastContactedAt: z.string().datetime().nullable().optional(),
  followUpDueAt: z.string().datetime().nullable().optional(),
});
