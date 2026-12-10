-- Proof of Pain initial schema with Row Level Security on every table

create extension if not exists pgcrypto;

-- 1. searches
create table if not exists public.searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_text text not null,
  product_url text,
  status text not null default 'draft' check (status in ('draft', 'running', 'done', 'failed')),
  verdict text check (verdict in ('go', 'maybe', 'rethink')),
  strong_count integer not null default 0,
  unlocked boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. problem_statements
create table if not exists public.problem_statements (
  id uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.searches(id) on delete cascade,
  text text not null,
  search_phrases text[] not null default '{}',
  approved boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. results
create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.searches(id) on delete cascade,
  problem_statement_id uuid references public.problem_statements(id) on delete set null,
  source text not null check (source in ('hn', 'github', 'stackexchange', 'web')),
  url text not null,
  author_name text,
  author_profile_url text,
  posted_at timestamptz,
  title text,
  quote text,
  is_match boolean not null default false,
  pain_score integer check (pain_score between 1 and 5),
  who text check (who in ('person', 'company')),
  company_name text,
  reason text,
  created_at timestamptz not null default now(),
  unique (search_id, url)
);

-- 4. drafts
create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null unique references public.results(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. tracker
create table if not exists public.tracker (
  result_id uuid primary key references public.results(id) on delete cascade,
  status text not null default 'new' check (status in ('new', 'sent', 'replied', 'call_booked', 'paid', 'not_fit')),
  not_fit_reason text check (not_fit_reason in ('wrong_problem', 'wrong_person', 'too_old', 'other')),
  note text,
  updated_at timestamptz not null default now()
);

-- 6. credits
create table if not exists public.credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

-- 7. purchases
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_session_id text not null unique,
  pack text not null check (pack in ('single', 'three')),
  credits_added integer not null check (credits_added > 0),
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_searches_user_id on public.searches(user_id);
create index if not exists idx_problem_statements_search_id on public.problem_statements(search_id);
create index if not exists idx_results_search_id on public.results(search_id);
create index if not exists idx_tracker_status_updated_at on public.tracker(status, updated_at);

-- Transactional helper: atomically decrement a user's credit balance by 1
create or replace function public.use_credit(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance integer;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'FORBIDDEN';
  end if;

  update public.credits
  set balance = balance - 1,
      updated_at = now()
  where user_id = p_user_id
    and balance >= 1
  returning balance into v_new_balance;

  if not found then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  return v_new_balance;
end;
$$;

-- Transactional helper: idempotently record a Stripe Checkout purchase and add credits
create or replace function public.record_stripe_purchase(
  p_user_id uuid,
  p_stripe_session_id text,
  p_pack text,
  p_credits_added integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted_id uuid;
begin
  insert into public.purchases (user_id, stripe_session_id, pack, credits_added)
  values (p_user_id, p_stripe_session_id, p_pack, p_credits_added)
  on conflict (stripe_session_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    return false;
  end if;

  insert into public.credits (user_id, balance, updated_at)
  values (p_user_id, p_credits_added, now())
  on conflict (user_id) do update
  set balance = public.credits.balance + excluded.balance,
      updated_at = now();

  return true;
end;
$$;

revoke all on function public.use_credit(uuid) from public;
grant execute on function public.use_credit(uuid) to authenticated, service_role;

revoke all on function public.record_stripe_purchase(uuid, text, text, integer) from public;
grant execute on function public.record_stripe_purchase(uuid, text, text, integer) to service_role;

-- Row Level Security enabled on EVERY table
alter table public.searches enable row level security;
alter table public.problem_statements enable row level security;
alter table public.results enable row level security;
alter table public.drafts enable row level security;
alter table public.tracker enable row level security;
alter table public.credits enable row level security;
alter table public.purchases enable row level security;

-- searches policies
create policy "searches_select_own"
  on public.searches for select
  using (user_id = auth.uid());

create policy "searches_insert_own"
  on public.searches for insert
  with check (user_id = auth.uid());

create policy "searches_update_own"
  on public.searches for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "searches_delete_own"
  on public.searches for delete
  using (user_id = auth.uid());

-- problem_statements policies
create policy "problem_statements_select_own"
  on public.problem_statements for select
  using (
    exists (
      select 1 from public.searches s
      where s.id = problem_statements.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "problem_statements_insert_own"
  on public.problem_statements for insert
  with check (
    exists (
      select 1 from public.searches s
      where s.id = problem_statements.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "problem_statements_update_own"
  on public.problem_statements for update
  using (
    exists (
      select 1 from public.searches s
      where s.id = problem_statements.search_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.searches s
      where s.id = problem_statements.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "problem_statements_delete_own"
  on public.problem_statements for delete
  using (
    exists (
      select 1 from public.searches s
      where s.id = problem_statements.search_id
        and s.user_id = auth.uid()
    )
  );

-- results policies
create policy "results_select_own"
  on public.results for select
  using (
    exists (
      select 1 from public.searches s
      where s.id = results.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "results_insert_own"
  on public.results for insert
  with check (
    exists (
      select 1 from public.searches s
      where s.id = results.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "results_update_own"
  on public.results for update
  using (
    exists (
      select 1 from public.searches s
      where s.id = results.search_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.searches s
      where s.id = results.search_id
        and s.user_id = auth.uid()
    )
  );

create policy "results_delete_own"
  on public.results for delete
  using (
    exists (
      select 1 from public.searches s
      where s.id = results.search_id
        and s.user_id = auth.uid()
    )
  );

-- drafts policies
create policy "drafts_select_own"
  on public.drafts for select
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = drafts.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "drafts_insert_own"
  on public.drafts for insert
  with check (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = drafts.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "drafts_update_own"
  on public.drafts for update
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = drafts.result_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = drafts.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "drafts_delete_own"
  on public.drafts for delete
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = drafts.result_id
        and s.user_id = auth.uid()
    )
  );

-- tracker policies
create policy "tracker_select_own"
  on public.tracker for select
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = tracker.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "tracker_insert_own"
  on public.tracker for insert
  with check (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = tracker.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "tracker_update_own"
  on public.tracker for update
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = tracker.result_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = tracker.result_id
        and s.user_id = auth.uid()
    )
  );

create policy "tracker_delete_own"
  on public.tracker for delete
  using (
    exists (
      select 1 from public.results r
      join public.searches s on s.id = r.search_id
      where r.id = tracker.result_id
        and s.user_id = auth.uid()
    )
  );

-- credits policies
create policy "credits_select_own"
  on public.credits for select
  using (user_id = auth.uid());

create policy "credits_insert_own"
  on public.credits for insert
  with check (user_id = auth.uid());

create policy "credits_update_own"
  on public.credits for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "credits_delete_own"
  on public.credits for delete
  using (user_id = auth.uid());

-- purchases policies
create policy "purchases_select_own"
  on public.purchases for select
  using (user_id = auth.uid());

create policy "purchases_insert_own"
  on public.purchases for insert
  with check (user_id = auth.uid());

create policy "purchases_update_own"
  on public.purchases for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "purchases_delete_own"
  on public.purchases for delete
  using (user_id = auth.uid());
