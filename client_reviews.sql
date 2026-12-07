-- LicenseMotion public client comments
-- Run this script once in Supabase Dashboard → SQL Editor → New query.

create table if not exists public.client_reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  message text not null check (char_length(message) between 10 and 600),
  position text,
  company text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'hidden')),
  created_at timestamptz not null default now()
);

-- Add these columns to existing installations as well; safe to run repeatedly.
alter table public.client_reviews add column if not exists position text;
alter table public.client_reviews add column if not exists company text;

create index if not exists client_reviews_status_created_at_idx
  on public.client_reviews (status, created_at desc);

alter table public.client_reviews enable row level security;

-- All reads and writes go through the existing server-side API using
-- SUPABASE_SECRET_KEY. Public/anonymous clients must not access this table directly.
revoke all on table public.client_reviews from anon, authenticated;
grant all on table public.client_reviews to service_role;
