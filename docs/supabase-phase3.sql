-- HisaabGuard Phase 3 Supabase Migration
-- Run once in Supabase -> SQL Editor -> New query.

create table if not exists public.weekly_briefings (
  id uuid primary key,
  workspace_id uuid not null,
  ledger_hash text not null,
  language text not null,
  persona text not null,
  script_text text not null,
  leaks_json jsonb not null,
  velocity_json jsonb not null,
  audio_base64 text not null,
  speaker text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, ledger_hash, language, persona)
);

create index if not exists weekly_briefings_workspace_created_idx
  on public.weekly_briefings (workspace_id, created_at desc);

alter table public.weekly_briefings enable row level security;
grant all on table public.weekly_briefings to service_role;
