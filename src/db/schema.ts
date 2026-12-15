import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const planTierEnum = pgEnum("plan_tier", ["free", "starter", "pro", "agency"]);

export const scanStatusEnum = pgEnum("scan_status", [
  "draft",
  "queued",
  "running",
  "completed",
  "partial",
  "failed",
]);

export const verdictEnum = pgEnum("verdict", [
  "go",
  "go_hobby_risk",
  "maybe",
  "rethink",
  "partial_scan",
]);

export const evidenceSourceEnum = pgEnum("evidence_source", [
  "exa",
  "tavily",
  "brave",
  "hacker_news",
  "github",
  "stack_exchange",
  "product_hunt",
  "marketplace",
]);

export const budgetTierEnum = pgEnum("budget_tier", ["active_spend", "workaround", "none"]);

export const intentTypeEnum = pgEnum("intent_type", [
  "seeking_alternative",
  "venting",
  "comparing",
  "workaround_request",
  "other",
]);

export const outreachModeEnum = pgEnum("outreach_mode", ["public_reply", "direct_note"]);

export const conversationStatusEnum = pgEnum("conversation_status", [
  "new",
  "sent",
  "replied",
  "call_booked",
  "paid",
  "not_a_fit",
]);

export const radarCadenceEnum = pgEnum("radar_cadence", ["weekly", "daily"]);

export interface InferredIcp {
  targetRole: string;
  companySize: string;
  category: string;
  coreValueProp: string;
  painHypotheses: string[];
  outreachTone?: string;
}

export interface SourceHealthEntry {
  source: string;
  status: "ok" | "degraded" | "failed" | "skipped";
  fetchedCount: number;
  latencyMs?: number;
  error?: string;
}

export interface HomepageMismatchItem {
  homepageCopy: string;
  buyerLanguage: string;
  explanation: string;
  evidenceItemIds: string[];
}

export interface HeroRewriteItem {
  headline: string;
  subheadline: string;
  rationale: string;
  evidenceItemIds: string[];
}

export interface ObjectionItem {
  objection: string;
  suggestedResponse: string;
  evidenceItemIds: string[];
}

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id"),
    visitorTokenHash: text("visitor_token_hash").notNull(),
    planTier: planTierEnum("plan_tier").notNull().default("free"),
    creditsRemaining: integer("credits_remaining").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspaces_visitor_token_hash_idx").on(table.visitorTokenHash),
    uniqueIndex("workspaces_owner_user_id_idx").on(table.ownerUserId),
  ]
).enableRLS();

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    canonicalUrl: text("canonical_url").notNull(),
    name: text("name").notNull(),
    rawHomepageMd: text("raw_homepage_md"),
    inferredIcpJson: jsonb("inferred_icp_json").$type<InferredIcp>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("products_workspace_id_idx").on(table.workspaceId),
    index("products_canonical_url_idx").on(table.canonicalUrl),
  ]
).enableRLS();

export const competitors = pgTable(
  "competitors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url"),
    githubRepo: text("github_repo"),
    trackGraveyard: boolean("track_graveyard").notNull().default(true),
  },
  (table) => [index("competitors_product_id_idx").on(table.productId)]
).enableRLS();

export const scans = pgTable(
  "scans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    status: scanStatusEnum("status").notNull().default("draft"),
    attemptId: uuid("attempt_id"),
    sourceHealthJson: jsonb("source_health_json")
      .$type<Record<string, SourceHealthEntry>>()
      .notNull()
      .default({}),
    isPartial: boolean("is_partial").notNull().default(false),
    verdict: verdictEnum("verdict"),
    strongCount: integer("strong_count").notNull().default(0),
    fundedCount: integer("funded_count").notNull().default(0),
    costCents: integer("cost_cents").notNull().default(0),
    cacheKey: text("cache_key"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("scans_product_id_idx").on(table.productId),
    index("scans_cache_key_idx").on(table.cacheKey),
    index("scans_status_idx").on(table.status),
  ]
).enableRLS();

export const problemStatements = pgTable(
  "problem_statements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => scans.id, { onDelete: "cascade" }),
    statement: text("statement").notNull(),
    searchPhrasesJson: jsonb("search_phrases_json").$type<string[]>().notNull().default([]),
    clonedFromId: uuid("cloned_from_id").references((): AnyPgColumn => problemStatements.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("problem_statements_scan_id_idx").on(table.scanId)]
).enableRLS();

export const evidenceItems = pgTable(
  "evidence_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => scans.id, { onDelete: "cascade" }),
    problemStatementId: uuid("problem_statement_id").references(() => problemStatements.id, {
      onDelete: "set null",
    }),
    source: evidenceSourceEnum("source").notNull(),
    canonicalUrl: text("canonical_url").notNull(),
    authorHandle: text("author_handle"),
    authorPublicLink: text("author_public_link"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    excerptClean: text("excerpt_clean").notNull(),
    verifiedQuote: text("verified_quote").notNull(),
    painScore: integer("pain_score").notNull(),
    budgetTier: budgetTierEnum("budget_tier").notNull().default("none"),
    budgetQuote: text("budget_quote"),
    intentType: intentTypeEnum("intent_type").notNull().default("other"),
    leadRank: integer("lead_rank").notNull().default(0),
    embedding: vector("embedding", { dimensions: 1536 }),
  },
  (table) => [
    index("evidence_items_scan_id_idx").on(table.scanId),
    index("evidence_items_problem_statement_id_idx").on(table.problemStatementId),
    uniqueIndex("evidence_items_scan_canonical_url_idx").on(table.scanId, table.canonicalUrl),
    index("evidence_items_lead_rank_idx").on(table.scanId, table.leadRank),
    index("evidence_items_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops")
    ),
  ]
).enableRLS();

export const painClusters = pgTable(
  "pain_clusters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => scans.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    summary: text("summary").notNull(),
    evidenceIdsJson: jsonb("evidence_ids_json").$type<string[]>().notNull().default([]),
    fundedRatio: real("funded_ratio").notNull().default(0),
  },
  (table) => [index("pain_clusters_scan_id_idx").on(table.scanId)]
).enableRLS();

export const homepageAudits = pgTable(
  "homepage_audits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => scans.id, { onDelete: "cascade" }),
    mismatchesJson: jsonb("mismatches_json").$type<HomepageMismatchItem[]>().notNull().default([]),
    heroRewritesJson: jsonb("hero_rewrites_json").$type<HeroRewriteItem[]>().notNull().default([]),
    objectionsJson: jsonb("objections_json").$type<ObjectionItem[]>().notNull().default([]),
  },
  (table) => [uniqueIndex("homepage_audits_scan_id_idx").on(table.scanId)]
).enableRLS();

export const outreachDrafts = pgTable(
  "outreach_drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    evidenceItemId: uuid("evidence_item_id")
      .notNull()
      .references(() => evidenceItems.id, { onDelete: "cascade" }),
    mode: outreachModeEnum("mode").notNull(),
    tone: text("tone").notNull().default("helpful_direct"),
    threadContextSummary: text("thread_context_summary"),
    body: text("body").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    editedByUser: boolean("edited_by_user").notNull().default(false),
  },
  (table) => [index("outreach_drafts_evidence_item_id_idx").on(table.evidenceItemId)]
).enableRLS();

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    evidenceItemId: uuid("evidence_item_id")
      .notNull()
      .references(() => evidenceItems.id, { onDelete: "cascade" }),
    status: conversationStatusEnum("status").notNull().default("new"),
    notFitReason: text("not_fit_reason"),
    notes: text("notes"),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    followUpDueAt: timestamp("follow_up_due_at", { withTimezone: true }),
  },
  (table) => [
    index("conversations_workspace_id_idx").on(table.workspaceId),
    uniqueIndex("conversations_workspace_evidence_idx").on(table.workspaceId, table.evidenceItemId),
  ]
).enableRLS();

export const dossiers = pgTable(
  "dossiers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => scans.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    includeTrackerStats: boolean("include_tracker_stats").notNull().default(false),
    viewsCount: integer("views_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("dossiers_slug_idx").on(table.slug),
    index("dossiers_scan_id_idx").on(table.scanId),
  ]
).enableRLS();

export const radarSchedules = pgTable(
  "radar_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    cadence: radarCadenceEnum("cadence").notNull().default("weekly"),
    emailEnabled: boolean("email_enabled").notNull().default(true),
    slackWebhookUrl: text("slack_webhook_url"),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  },
  (table) => [
    index("radar_schedules_product_id_idx").on(table.productId),
    index("radar_schedules_next_run_at_idx").on(table.nextRunAt),
  ]
).enableRLS();

export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Competitor = typeof competitors.$inferSelect;
export type Scan = Omit<typeof scans.$inferSelect, "attemptId">;
export type ProblemStatement = typeof problemStatements.$inferSelect;
export type EvidenceItem = typeof evidenceItems.$inferSelect;
export type NewEvidenceItem = typeof evidenceItems.$inferInsert;
export type PainCluster = typeof painClusters.$inferSelect;
export type HomepageAudit = typeof homepageAudits.$inferSelect;
export type OutreachDraft = typeof outreachDrafts.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Dossier = typeof dossiers.$inferSelect;
export type RadarSchedule = typeof radarSchedules.$inferSelect;

export const billingEvents = pgTable(
  "billing_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    paymentId: text("payment_id"),
    subscriptionId: text("subscription_id"),
    planTier: planTierEnum("plan_tier").notNull(),
    creditsToGrant: integer("credits_to_grant").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("billing_provider_event_idx").on(table.provider, table.eventId),
    uniqueIndex("billing_provider_payment_idx").on(table.provider, table.paymentId),
    index("billing_workspace_idx").on(table.workspaceId),
  ]
).enableRLS();
