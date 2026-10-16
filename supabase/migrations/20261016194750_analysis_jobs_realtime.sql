-- The waiting screen follows its job through Supabase Realtime instead of a 2 s poll
-- (TAC-179). Postgres Changes reads the publication; each change is checked against the
-- subscriber's RLS (analysis_jobs_read) before it is sent, so an account only ever
-- receives its own jobs. No grant changes: select to authenticated is all it needs.
alter publication supabase_realtime add table public.analysis_jobs;

comment on table public.analysis_jobs is 'One run of an analysis, followed live by the front (Realtime) while it runs.';
