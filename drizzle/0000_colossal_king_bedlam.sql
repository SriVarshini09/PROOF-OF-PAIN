CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TYPE "public"."budget_tier" AS ENUM('active_spend', 'workaround', 'none');--> statement-breakpoint
CREATE TYPE "public"."conversation_status" AS ENUM('new', 'sent', 'replied', 'call_booked', 'paid', 'not_a_fit');--> statement-breakpoint
CREATE TYPE "public"."evidence_source" AS ENUM('exa', 'tavily', 'brave', 'hacker_news', 'github', 'stack_exchange', 'product_hunt', 'marketplace');--> statement-breakpoint
CREATE TYPE "public"."intent_type" AS ENUM('seeking_alternative', 'venting', 'comparing', 'workaround_request', 'other');--> statement-breakpoint
CREATE TYPE "public"."outreach_mode" AS ENUM('public_reply', 'direct_note');--> statement-breakpoint
CREATE TYPE "public"."plan_tier" AS ENUM('free', 'starter', 'pro', 'agency');--> statement-breakpoint
CREATE TYPE "public"."radar_cadence" AS ENUM('weekly', 'daily');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('draft', 'queued', 'running', 'completed', 'partial', 'failed');--> statement-breakpoint
CREATE TYPE "public"."verdict" AS ENUM('go', 'go_hobby_risk', 'maybe', 'rethink', 'partial_scan');--> statement-breakpoint
CREATE TABLE "competitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"github_repo" text,
	"track_graveyard" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"evidence_item_id" uuid NOT NULL,
	"status" "conversation_status" DEFAULT 'new' NOT NULL,
	"not_fit_reason" text,
	"notes" text,
	"last_contacted_at" timestamp with time zone,
	"follow_up_due_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "dossiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"include_tracker_stats" boolean DEFAULT false NOT NULL,
	"views_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"problem_statement_id" uuid,
	"source" "evidence_source" NOT NULL,
	"canonical_url" text NOT NULL,
	"author_handle" text,
	"author_public_link" text,
	"published_at" timestamp with time zone NOT NULL,
	"excerpt_clean" text NOT NULL,
	"verified_quote" text NOT NULL,
	"pain_score" integer NOT NULL,
	"budget_tier" "budget_tier" DEFAULT 'none' NOT NULL,
	"budget_quote" text,
	"intent_type" "intent_type" DEFAULT 'other' NOT NULL,
	"lead_rank" integer DEFAULT 0 NOT NULL,
	"embedding" vector(1536)
);
--> statement-breakpoint
CREATE TABLE "homepage_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"mismatches_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hero_rewrites_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"objections_json" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outreach_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evidence_item_id" uuid NOT NULL,
	"mode" "outreach_mode" NOT NULL,
	"tone" text DEFAULT 'helpful_direct' NOT NULL,
	"thread_context_summary" text,
	"body" text NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"edited_by_user" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pain_clusters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"label" text NOT NULL,
	"summary" text NOT NULL,
	"evidence_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"funded_ratio" real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "problem_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"statement" text NOT NULL,
	"search_phrases_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cloned_from_id" uuid
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"canonical_url" text NOT NULL,
	"name" text NOT NULL,
	"raw_homepage_md" text,
	"inferred_icp_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "radar_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"cadence" "radar_cadence" DEFAULT 'weekly' NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"slack_webhook_url" text,
	"last_run_at" timestamp with time zone,
	"next_run_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"status" "scan_status" DEFAULT 'draft' NOT NULL,
	"source_health_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_partial" boolean DEFAULT false NOT NULL,
	"verdict" "verdict",
	"strong_count" integer DEFAULT 0 NOT NULL,
	"funded_count" integer DEFAULT 0 NOT NULL,
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"cache_key" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid,
	"visitor_token_hash" text NOT NULL,
	"plan_tier" "plan_tier" DEFAULT 'free' NOT NULL,
	"credits_remaining" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_evidence_item_id_evidence_items_id_fk" FOREIGN KEY ("evidence_item_id") REFERENCES "public"."evidence_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers" ADD CONSTRAINT "dossiers_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_items" ADD CONSTRAINT "evidence_items_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_items" ADD CONSTRAINT "evidence_items_problem_statement_id_problem_statements_id_fk" FOREIGN KEY ("problem_statement_id") REFERENCES "public"."problem_statements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "homepage_audits" ADD CONSTRAINT "homepage_audits_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_drafts" ADD CONSTRAINT "outreach_drafts_evidence_item_id_evidence_items_id_fk" FOREIGN KEY ("evidence_item_id") REFERENCES "public"."evidence_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pain_clusters" ADD CONSTRAINT "pain_clusters_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_statements" ADD CONSTRAINT "problem_statements_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_statements" ADD CONSTRAINT "problem_statements_cloned_from_id_problem_statements_id_fk" FOREIGN KEY ("cloned_from_id") REFERENCES "public"."problem_statements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "radar_schedules" ADD CONSTRAINT "radar_schedules_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "competitors_product_id_idx" ON "competitors" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "conversations_workspace_id_idx" ON "conversations" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_workspace_evidence_idx" ON "conversations" USING btree ("workspace_id","evidence_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dossiers_slug_idx" ON "dossiers" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "dossiers_scan_id_idx" ON "dossiers" USING btree ("scan_id");--> statement-breakpoint
CREATE INDEX "evidence_items_scan_id_idx" ON "evidence_items" USING btree ("scan_id");--> statement-breakpoint
CREATE INDEX "evidence_items_problem_statement_id_idx" ON "evidence_items" USING btree ("problem_statement_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evidence_items_scan_canonical_url_idx" ON "evidence_items" USING btree ("scan_id","canonical_url");--> statement-breakpoint
CREATE INDEX "evidence_items_lead_rank_idx" ON "evidence_items" USING btree ("scan_id","lead_rank");--> statement-breakpoint
CREATE INDEX "evidence_items_embedding_hnsw_idx" ON "evidence_items" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "homepage_audits_scan_id_idx" ON "homepage_audits" USING btree ("scan_id");--> statement-breakpoint
CREATE INDEX "outreach_drafts_evidence_item_id_idx" ON "outreach_drafts" USING btree ("evidence_item_id");--> statement-breakpoint
CREATE INDEX "pain_clusters_scan_id_idx" ON "pain_clusters" USING btree ("scan_id");--> statement-breakpoint
CREATE INDEX "problem_statements_scan_id_idx" ON "problem_statements" USING btree ("scan_id");--> statement-breakpoint
CREATE INDEX "products_workspace_id_idx" ON "products" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "products_canonical_url_idx" ON "products" USING btree ("canonical_url");--> statement-breakpoint
CREATE INDEX "radar_schedules_product_id_idx" ON "radar_schedules" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "radar_schedules_next_run_at_idx" ON "radar_schedules" USING btree ("next_run_at");--> statement-breakpoint
CREATE INDEX "scans_product_id_idx" ON "scans" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "scans_cache_key_idx" ON "scans" USING btree ("cache_key");--> statement-breakpoint
CREATE INDEX "scans_status_idx" ON "scans" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_visitor_token_hash_idx" ON "workspaces" USING btree ("visitor_token_hash");--> statement-breakpoint
CREATE INDEX "workspaces_owner_user_id_idx" ON "workspaces" USING btree ("owner_user_id");