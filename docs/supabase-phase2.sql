-- HisaabGuard Phase 2 Supabase Migration
-- Run once in Supabase -> SQL Editor -> New query.

create table if not exists public.budgets (
  id uuid primary key,
  workspace_id uuid not null,
  category text not null,
  monthly_limit_inr numeric(12,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, category)
);

create index if not exists budgets_workspace_idx
  on public.budgets (workspace_id);

create table if not exists public.savings_goals (
  id uuid primary key,
  workspace_id uuid not null,
  name text not null,
  target_inr numeric(12,2) not null,
  saved_inr numeric(12,2) not null default 0,
  target_date date,
  created_at timestamptz not null default now()
);

create index if not exists savings_goals_workspace_idx
  on public.savings_goals (workspace_id);

create table if not exists public.impulse_checks (
  id uuid primary key,
  workspace_id uuid not null,
  item_name text not null,
  amount_inr numeric(12,2) not null,
  category text not null,
  reason text,
  p_impulse numeric(6,4) not null,
  budget_risk_score numeric(6,4) not null,
  budget_risk_probs_json jsonb not null,
  recommended_action text not null,
  action_probs_json jsonb not null,
  action_confidence numeric(6,4) not null,
  goal_delay_days integer not null default 0,
  latency_ms integer not null default 0,
  user_decision text not null default 'pending',
  amount_saved_inr numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists impulse_checks_workspace_created_idx
  on public.impulse_checks (workspace_id, created_at desc);

create table if not exists public.receipt_scans (
  id uuid primary key,
  workspace_id uuid not null,
  file_hash text not null,
  filename text not null,
  mime_type text not null,
  merchant text not null,
  receipt_date text,
  category text not null,
  items_json jsonb not null,
  hidden_fees_json jsonb not null,
  hidden_fees_total_inr numeric(12,2) not null default 0,
  total_inr numeric(12,2) not null,
  raw_markdown text,
  created_at timestamptz not null default now(),
  unique (workspace_id, file_hash)
);

create index if not exists receipt_scans_workspace_created_idx
  on public.receipt_scans (workspace_id, created_at desc);

alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.impulse_checks enable row level security;
alter table public.receipt_scans enable row level security;

grant all on table public.budgets to service_role;
grant all on table public.savings_goals to service_role;
grant all on table public.impulse_checks to service_role;
grant all on table public.receipt_scans to service_role;
