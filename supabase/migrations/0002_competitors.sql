-- Add optional competitor names (up to 3) for Competitor-Switch Mode
alter table public.searches
  add column if not exists competitors text[] not null default '{}';
