-- A paused analysis resumes without a new credit (TAC-181), and a rename costs a web
-- search: without a cap, a job could pause and resume forever for free (security audit,
-- point 1, TAC-190). Two resumes with a new name, so three searches at most per job
-- (the start, then two retries). A resume that only removes products searches nothing
-- and does not count. Readable by the account like the rest of the row
-- (analysis_jobs_read), written by the server only: the client roles have no write on
-- this table.
alter table public.analysis_jobs
    add column renames_left smallint not null default 2 check (renames_left >= 0);

comment on column public.analysis_jobs.renames_left is
    'Resumes with a new product name still allowed; at 0 a paused job can only remove them.';
