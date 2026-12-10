-- Atomically unlock a search using 1 credit in a single transaction (prevents double-spend races)
-- and prevent authenticated PostgREST clients from flipping searches.unlocked directly.

create or replace function public.unlock_search(
  p_user_id uuid,
  p_search_id uuid
)
returns table (
  unlocked boolean,
  balance integer,
  already_unlocked boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unlocked boolean;
  v_balance integer;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'FORBIDDEN';
  end if;

  select s.unlocked
  into v_unlocked
  from public.searches s
  where s.id = p_search_id
    and s.user_id = p_user_id
  for update;

  if not found then
    raise exception 'SEARCH_NOT_FOUND';
  end if;

  if v_unlocked then
    select coalesce(c.balance, 0)
    into v_balance
    from public.credits c
    where c.user_id = p_user_id;

    return query select true, coalesce(v_balance, 0), true;
    return;
  end if;

  update public.credits
  set balance = public.credits.balance - 1,
      updated_at = now()
  where user_id = p_user_id
    and public.credits.balance >= 1
  returning public.credits.balance into v_balance;

  if not found then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  perform set_config('app.allow_unlock_update', 'true', true);

  update public.searches
  set unlocked = true
  where id = p_search_id
    and user_id = p_user_id;

  return query select true, v_balance, false;
end;
$$;

revoke all on function public.unlock_search(uuid, uuid) from public;
grant execute on function public.unlock_search(uuid, uuid) to authenticated, service_role;

create or replace function public.prevent_client_unlock_bypass()
returns trigger
language plpgsql
as $$
begin
  if new.unlocked is distinct from old.unlocked
     and current_setting('role', true) = 'authenticated'
     and coalesce(current_setting('app.allow_unlock_update', true), '') <> 'true' then
    raise exception 'FORBIDDEN_UNLOCK_UPDATE';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_client_unlock_bypass on public.searches;
create trigger trg_prevent_client_unlock_bypass
  before update on public.searches
  for each row
  execute function public.prevent_client_unlock_bypass();
