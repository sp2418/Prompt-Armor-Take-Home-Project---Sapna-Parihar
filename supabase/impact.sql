-- Impact page (run once in the Supabase SQL editor).

-- One row per AI check. Re-checking a draft replaces its flags, so without this log we'd lose
-- the issues the marketer fixed before sending. Only rule ids are kept, never the content.
create table if not exists ai_checks (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references versions(id) on delete cascade,
  rule_ids    text[] not null default '{}',   -- rules the AI flagged on this check
  created_at  timestamptz not null default now()
);
create index if not exists ai_checks_version_idx on ai_checks (version_id);
alter table ai_checks enable row level security;

-- Small team settings, e.g. the "before this tool" numbers the team enters for comparison.
create table if not exists app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table app_settings enable row level security;
