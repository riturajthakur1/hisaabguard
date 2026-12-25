-- PapaPay (by HisaabGuard) — Supabase Migration
-- Run once in Supabase -> SQL Editor -> New query.

create table if not exists public.courtroom_sessions (
  id uuid primary key,
  workspace_id uuid not null,
  item_name text not null,
  amount_inr numeric(12,2) not null,
  category text not null,
  persona text not null,
  language text not null,
  trap_context text,
  turns_json jsonb not null default '[]'::jsonb,
  approval_pct integer not null default 50,
  p_impulse numeric(6,4) not null default 0.5,
  verdict text not null default 'active',
  amount_saved_inr numeric(12,2) not null default 0,
  roast_quote text,
  last_audio_base64 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists courtroom_sessions_workspace_created_idx
  on public.courtroom_sessions (workspace_id, created_at desc);

create table if not exists public.xray_audits (
  id uuid primary key,
  workspace_id uuid not null,
  mode text not null,
  file_hash text,
  title text not null,
  sticker_price_inr numeric(12,2) not null,
  hidden_extra_inr numeric(12,2) not null default 0,
  true_total_inr numeric(12,2) not null,
  trap_severity text not null,
  trap_probs_json jsonb not null,
  dark_patterns_json jsonb not null default '[]'::jsonb,
  emi_breakdown_json jsonb,
  complaint_draft text,
  raw_markdown text,
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists xray_audits_workspace_created_idx
  on public.xray_audits (workspace_id, created_at desc);

create unique index if not exists xray_audits_workspace_hash_idx
  on public.xray_audits (workspace_id, file_hash)
  where file_hash is not null;

alter table public.courtroom_sessions enable row level security;
alter table public.xray_audits enable row level security;

grant all on table public.courtroom_sessions to service_role;
grant all on table public.xray_audits to service_role;
