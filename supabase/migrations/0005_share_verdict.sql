-- Add opt-in share_token for Shareable Anonymized Verdict Cards
alter table public.searches
  add column if not exists share_token text unique;

create index if not exists idx_searches_share_token
  on public.searches (share_token)
  where share_token is not null;
