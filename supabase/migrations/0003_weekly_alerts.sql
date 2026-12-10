-- Add Weekly Pain Alerts tracking columns on searches
alter table public.searches
  add column if not exists weekly_alert_enabled boolean not null default false,
  add column if not exists last_alert_checked_at timestamptz,
  add column if not exists last_alert_new_count integer not null default 0;

create index if not exists idx_searches_weekly_alert_enabled
  on public.searches (weekly_alert_enabled)
  where weekly_alert_enabled = true;
