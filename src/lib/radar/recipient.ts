import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

export async function resolveRadarOwnerEmail(ownerUserId: string | null): Promise<string | null> {
  if (!ownerUserId) return null;
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = getEnv();
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Radar email requires Supabase admin configuration");
  }
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.admin.getUserById(ownerUserId);
  if (error) throw new Error("Radar owner lookup failed");
  const user = data.user;
  return user?.id === ownerUserId && user.email_confirmed_at ? (user.email ?? null) : null;
}
