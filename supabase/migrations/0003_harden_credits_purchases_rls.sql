-- Harden RLS on credits and purchases: authenticated users may only read their own rows.
-- All balance changes and purchase logs must go through service_role or security definer RPCs
-- (use_credit, record_stripe_purchase), preventing client-side balance tampering.

drop policy if exists "credits_insert_own" on public.credits;
drop policy if exists "credits_update_own" on public.credits;
drop policy if exists "credits_delete_own" on public.credits;

drop policy if exists "purchases_insert_own" on public.purchases;
drop policy if exists "purchases_update_own" on public.purchases;
drop policy if exists "purchases_delete_own" on public.purchases;
