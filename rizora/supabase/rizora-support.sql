-- RIZORA: support tickets, feedback and content reports live in Supabase.
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- Only the RIZORA API (service role key on Render) can read or write these tables.

create table if not exists public.rizora_support_tickets (
  id text primary key,
  user_id text,
  status text not null default 'open',
  category text,
  subject text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rizora_support_tickets_user_idx on public.rizora_support_tickets (user_id, created_at desc);
create index if not exists rizora_support_tickets_status_idx on public.rizora_support_tickets (status);

create table if not exists public.rizora_reports (
  id text primary key,
  reporter_id text,
  target_type text,
  target_id text,
  status text not null default 'open',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rizora_reports_status_idx on public.rizora_reports (status, created_at desc);

-- Lock down: no direct browser access; RLS on with no policies.
alter table public.rizora_support_tickets enable row level security;
alter table public.rizora_reports enable row level security;
revoke all on public.rizora_support_tickets from anon, authenticated;
revoke all on public.rizora_reports from anon, authenticated;
grant select, insert, update, delete on public.rizora_support_tickets to service_role;
grant select, insert, update, delete on public.rizora_reports to service_role;
