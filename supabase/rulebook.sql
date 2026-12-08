-- Compliance rulebook (run once in the Supabase SQL editor).
-- The default library lives in src/rules.ts; this table holds what compliance changes in the app:
-- which rules are active, their priority order, and custom rules. The app fills it on first use.

drop table if exists team_rules;   -- replaced by this table (safe if it was never created)

create table rules (
  id                 text primary key,            -- what flags store as rule_id
  title              text not null,
  authority          text not null,               -- e.g. 'Reg Z § 1026.24(d)', 'ClearPath House Rule'
  product_scope      text[] not null default '{}', -- empty = Global
  channels           text[] not null default '{}', -- empty = every channel
  severity           text not null check (severity in ('hard_blocker', 'human_review')),
  priority_rank      int  not null,               -- 1 = highest
  is_active          boolean not null default false,
  description        text not null,
  example_violation  text not null default '',
  why_it_matters     text not null default '',
  detects            text not null check (detects in ('quote', 'missing', 'either')),
  is_custom          boolean not null default false,
  created_by         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz                  -- set when compliance changes the rule
);
alter table rules enable row level security;

-- Flags: two severity levels instead of three, and each flag keeps the rule it cited.
alter table flags drop constraint if exists flags_severity_check;
update flags set severity = case when severity = 'high' then 'hard_blocker' else 'human_review' end
  where severity in ('high', 'medium', 'low');
alter table flags add constraint flags_severity_check check (severity in ('hard_blocker', 'human_review'));
alter table flags add column if not exists rule_title text;
alter table flags add column if not exists rule_authority text;
