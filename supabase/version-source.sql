-- Where each version's content came from (run once in the Supabase SQL editor).
alter table versions add column if not exists source_type text not null default 'typed'
  check (source_type in ('typed', 'pdf', 'url'));
alter table versions add column if not exists source_ref text;   -- file name or URL
