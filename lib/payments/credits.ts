import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/db/admin";
import type { PurchasePack } from "@/lib/db/types";

export type CreditPack = PurchasePack;

export interface PackConfig {
  id: CreditPack;
  name: string;
  price: string;
  credits: number;
  priceEnvVar: "STRIPE_PRICE_SINGLE" | "STRIPE_PRICE_THREE";
  description: string;
}

export const PACKS: Record<CreditPack, PackConfig> = {
  single: {
    id: "single",
    name: "Proof Pack",
    price: "$29",
    credits: 1,
    priceEnvVar: "STRIPE_PRICE_SINGLE",
    description: "Unlocks 1 full search with proof cards and outreach drafts.",
  },
  three: {
    id: "three",
    name: "3 Packs",
    price: "$69",
    credits: 3,
    priceEnvVar: "STRIPE_PRICE_THREE",
    description: "Unlocks 3 full searches. Save $18 compared to single packs.",
  },
};

export function isCreditPack(value: unknown): value is CreditPack {
  return value === "single" || value === "three";
}

export class InsufficientCreditsError extends Error {
  constructor(message = "You do not have enough credits to unlock this search.") {
    super(message);
    this.name = "InsufficientCreditsError";
  }
}

export class SearchNotFoundError extends Error {
  constructor(message = "Search not found.") {
    super(message);
    this.name = "SearchNotFoundError";
  }
}

export interface UnlockSearchResult {
  unlocked: boolean;
  balance: number;
  alreadyUnlocked: boolean;
}

export async function unlockSearch(
  userId: string,
  searchId: string,
  supabaseAdmin?: ReturnType<typeof createAdminClient>
): Promise<UnlockSearchResult> {
  const client = supabaseAdmin ?? createAdminClient();
  const { data, error } = await client.rpc("unlock_search", {
    p_user_id: userId,
    p_search_id: searchId,
  });

  if (error) {
    if (error.message.includes("INSUFFICIENT_CREDITS")) {
      throw new InsufficientCreditsError();
    }
    if (error.message.includes("SEARCH_NOT_FOUND")) {
      throw new SearchNotFoundError();
    }
    throw new Error(`Failed to unlock search: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row ||
    typeof row.unlocked !== "boolean" ||
    typeof row.balance !== "number"
  ) {
    throw new Error("Unexpected response from unlock_search RPC");
  }

  return {
    unlocked: row.unlocked,
    balance: row.balance,
    alreadyUnlocked: Boolean(row.already_unlocked),
  };
}

export async function useCredit(
  userId: string,
  supabaseAdmin?: ReturnType<typeof createAdminClient>
): Promise<{ balance: number }> {
  const client = supabaseAdmin ?? createAdminClient();
  const { data, error } = await client.rpc("use_credit", {
    p_user_id: userId,
  });

  if (error) {
    if (error.message.includes("INSUFFICIENT_CREDITS")) {
      throw new InsufficientCreditsError();
    }
    throw new Error(`Failed to use credit: ${error.message}`);
  }

  if (typeof data !== "number") {
    throw new Error("Unexpected response from use_credit RPC");
  }

  return { balance: data };
}

export interface RecordStripePurchaseParams {
  userId: string;
  stripeSessionId: string;
  pack: CreditPack;
  creditsAdded: number;
}

export async function recordStripePurchase(
  params: RecordStripePurchaseParams,
  supabaseAdmin?: ReturnType<typeof createAdminClient>
): Promise<{ applied: boolean }> {
  const client = supabaseAdmin ?? createAdminClient();
  const { data, error } = await client.rpc("record_stripe_purchase", {
    p_user_id: params.userId,
    p_stripe_session_id: params.stripeSessionId,
    p_pack: params.pack,
    p_credits_added: params.creditsAdded,
  });

  if (error) {
    throw new Error(`Failed to record Stripe purchase: ${error.message}`);
  }

  return { applied: Boolean(data) };
}

export async function getCreditBalance(
  userId: string,
  supabase?: SupabaseClient
): Promise<number> {
  const client = supabase ?? createAdminClient();
  const { data, error } = await client
    .from("credits")
    .select("balance")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch credit balance: ${error.message}`);
  }

  if (data && typeof data.balance === "number") {
    return data.balance;
  }

  return 0;
}
