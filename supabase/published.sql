-- Published: which approved version went live, when, and by whom (run once in the Supabase SQL editor).
alter table submissions add column if not exists published_at timestamptz;
alter table submissions add column if not exists published_version int;   -- always an approved version
alter table submissions add column if not exists published_by text;
alter table decisions drop constraint if exists decisions_action_check;
alter table decisions add constraint decisions_action_check
  check (action in ('submitted', 'approved', 'changes_requested', 'published'));
