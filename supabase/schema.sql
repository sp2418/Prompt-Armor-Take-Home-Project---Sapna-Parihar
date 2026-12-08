-- ClearPath Review database schema.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run once on a new project.
--
-- Four tables:
--   submissions  one row per piece of marketing content (its current status lives here)
--   versions     every edit of that content; rows are added, never changed
--   flags        issues found on a version, by the AI or by a reviewer
--   decisions    every submit / approve / request-changes action; rows are added, never changed

create table submissions (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  product         text not null check (product in ('personal_loan', 'credit_card', 'mortgage')),
  channel         text not null check (channel in ('paid_ad', 'email', 'landing_page', 'affiliate')),
  submitted_by    text not null,          -- e.g. "Priya Shah"
  submitter_role  text not null,          -- e.g. "Affiliate Manager"
  partner_name    text,                   -- affiliate partner who wrote it, if any
  status          text not null default 'draft'
                  check (status in ('draft', 'in_review', 'changes_requested', 'approved')),
  current_version int  not null default 1,
  approved_version int,                   -- the exact version that was approved, if any
  published_at    timestamptz,            -- when the marketer marked it live
  published_version int,                  -- which approved version went live
  published_by    text,
  risk_score      int  not null default 0,
  risk_reasons    jsonb not null default '[]',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table versions (
  id              uuid primary key default gen_random_uuid(),
  submission_id   uuid not null references submissions(id) on delete cascade,
  version_number  int  not null,
  content         text not null,
  -- What produced the AI check on this version (for traceability)
  checked_at      timestamptz,
  check_model     text,
  rules_version   text,
  source_type     text not null default 'typed' check (source_type in ('typed', 'pdf', 'url')),
  source_ref      text,                   -- file name or URL the content was imported from
  submitted_at    timestamptz,            -- when this version was sent to compliance
  created_at      timestamptz not null default now(),
  unique (submission_id, version_number)
);

create table flags (
  id              uuid primary key default gen_random_uuid(),
  version_id      uuid not null references versions(id) on delete cascade,
  rule_id         text not null,          -- matches a rule ID in the rules table
  kind            text not null check (kind in ('quote', 'missing')),
  quote           text,                   -- exact text from the content; null for 'missing'
  severity        text not null check (severity in ('hard_blocker', 'human_review', 'low')),
  rule_title      text,                   -- the rule's title and authority when the flag was made
  rule_authority  text,
  explanation     text not null,
  suggested_fix   text,
  source          text not null default 'ai' check (source in ('ai', 'reviewer')),
  marketer_note   text,                   -- why the marketer left this flag open
  review_status   text not null default 'open'
                  check (review_status in ('open', 'confirmed', 'dismissed')),
  review_note     text,
  created_at      timestamptz not null default now()
);

create table decisions (
  id              uuid primary key default gen_random_uuid(),
  submission_id   uuid not null references submissions(id) on delete cascade,
  version_number  int  not null,
  action          text not null check (action in ('submitted', 'approved', 'changes_requested', 'published')),
  actor_name      text not null,
  comment         text,
  created_at      timestamptz not null default now()
);

create index on versions (submission_id);
create index on flags (version_id);
create index on decisions (submission_id);

-- Lock all tables. With RLS on and no policies, only our server (using the secret key) can read or write.
alter table submissions enable row level security;
alter table versions    enable row level security;
alter table flags       enable row level security;
alter table decisions   enable row level security;

-- Compliance rulebook (also in supabase/rulebook.sql)
create table rules (
  id                 text primary key,            -- what flags store as rule_id
  title              text not null,
  authority          text not null,               -- e.g. 'Reg Z § 1026.24(d)', 'ClearPath House Rule'
  product_scope      text[] not null default '{}', -- empty = Global
  channels           text[] not null default '{}', -- empty = every channel
  severity           text not null check (severity in ('hard_blocker', 'human_review', 'low')),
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

