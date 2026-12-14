-- LicenseMotion shared website experience settings
-- Run once in Supabase Dashboard -> SQL Editor -> New query.
-- The website API reads/writes this table server-side with SUPABASE_SECRET_KEY.

create table if not exists public.site_settings (
  id smallint primary key default 1 check (id = 1),
  preloader_enabled boolean not null default true,
  preloader_interval_minutes integer not null default 1440
    check (preloader_interval_minutes between 0 and 525600),
  snow_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

-- Only the existing server-side API should read or change these settings.
revoke all on table public.site_settings from anon, authenticated;
grant all on table public.site_settings to service_role;

insert into public.site_settings (
  id,
  preloader_enabled,
  preloader_interval_minutes,
  snow_enabled
)
values (1, true, 1440, true)
on conflict (id) do nothing;
