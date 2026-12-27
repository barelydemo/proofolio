-- Phase 2, step 5: Code Agent results (evidence for each claimed skill)
-- Run once in the Supabase SQL editor, after 004_github.sql.

-- =========================================================
-- code_evidence: one row per candidate (latest run)
-- Only the backend writes here (secret key). Candidates can only read their own row.
-- Snippets are stored with secrets masked; .env and key files are never read.
-- =========================================================
create table public.code_evidence (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  status            text not null check (status in ('running', 'done', 'partial', 'failed')),
  results           jsonb not null default '[]'::jsonb, -- [{ skill, status, evidence: [...] }]
  github_login      text not null,
  repos_scanned     jsonb not null default '{}'::jsonb, -- { repos: [...], forks_skipped, ... }
  error             text,                                -- short, user-safe message
  claims_updated_at timestamptz,                         -- which skills list this run used
  started_at        timestamptz not null default now(),
  finished_at       timestamptz
);

alter table public.code_evidence enable row level security;

create policy "code_evidence: read own"
  on public.code_evidence for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.code_evidence from anon, authenticated;
grant select on public.code_evidence to authenticated;
grant all on public.code_evidence to service_role;
