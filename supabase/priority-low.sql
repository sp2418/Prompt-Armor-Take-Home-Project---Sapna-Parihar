-- Adds a third priority level, "low" (house style / tone), for rules and flags.
-- Existing rows are unchanged; the labels High / Medium / Low priority live in the app.
alter table rules drop constraint if exists rules_severity_check;
alter table rules add constraint rules_severity_check check (severity in ('hard_blocker', 'human_review', 'low'));
alter table flags drop constraint if exists flags_severity_check;
alter table flags add constraint flags_severity_check check (severity in ('hard_blocker', 'human_review', 'low'));
