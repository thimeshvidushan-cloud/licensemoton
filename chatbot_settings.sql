-- LicenseMotion chatbot visibility control
-- Run once in Supabase Dashboard -> SQL Editor -> New query.
-- Kept in its own table so the chatbot switch cannot alter other site settings.

create table if not exists public.chatbot_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.chatbot_settings enable row level security;

-- Only the existing server-side API should read or change this setting.
revoke all on table public.chatbot_settings from anon, authenticated;
grant all on table public.chatbot_settings to service_role;

insert into public.chatbot_settings (id, enabled)
values (1, true)
on conflict (id) do nothing;
