import type { Source } from "@/lib/fetchers/types";

export type SearchStatus = "draft" | "running" | "done" | "failed";
export type Verdict = "go" | "maybe" | "rethink";
export type WhoAffected = "person" | "company";
export type TrackerStatus =
  | "new"
  | "sent"
  | "replied"
  | "call_booked"
  | "paid"
  | "not_fit";
export type NotFitReason =
  | "wrong_problem"
  | "wrong_person"
  | "too_old"
  | "other";
export type PurchasePack = "single" | "three";

export interface SearchRow {
  id: string;
  user_id: string;
  product_text: string;
  product_url: string | null;
  competitors?: string[];
  status: SearchStatus;
  verdict: Verdict | null;
  strong_count: number;
  unlocked: boolean;
  weekly_alert_enabled?: boolean;
  last_alert_checked_at?: string | null;
  last_alert_new_count?: number;
  voice_sample?: string | null;
  share_token?: string | null;
  created_at: string;
}

export interface ProblemStatementRow {
  id: string;
  search_id: string;
  text: string;
  search_phrases: string[];
  approved: boolean;
  created_at: string;
}

export interface ResultRow {
  id: string;
  search_id: string;
  problem_statement_id: string | null;
  source: Source;
  url: string;
  author_name: string | null;
  author_profile_url: string | null;
  posted_at: string | null;
  title: string | null;
  quote: string | null;
  is_match: boolean;
  pain_score: number | null;
  who: WhoAffected | null;
  company_name: string | null;
  reason: string | null;
  created_at: string;
}

export interface DraftRow {
  id: string;
  result_id: string;
  message: string;
  created_at: string;
  updated_at: string;
}

export interface TrackerRow {
  result_id: string;
  status: TrackerStatus;
  not_fit_reason: NotFitReason | null;
  note: string | null;
  updated_at: string;
}

export interface CreditRow {
  user_id: string;
  balance: number;
  updated_at: string;
}

export interface PurchaseRow {
  id: string;
  user_id: string;
  stripe_session_id: string;
  pack: PurchasePack;
  credits_added: number;
  created_at: string;
}
