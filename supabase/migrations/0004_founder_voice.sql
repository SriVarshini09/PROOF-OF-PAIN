-- Add optional founder writing voice sample on searches for draft calibration
alter table public.searches
  add column if not exists voice_sample text;
