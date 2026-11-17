-- An analysis may end on a refusal rather than an outage (TAC-171, docs/GUARDRAILS.md):
-- the job fails, its credit goes back, and `error` holds the sentence the person reads.
-- The code lets the front show the refusal's own screen instead of "Réessayer".
-- Readable by the account like the rest of the row (analysis_jobs_read), written by the
-- server only: the client roles have no write on this table.
alter table public.analysis_jobs
    add column refusal text check (refusal in ('medical_sign'));

comment on column public.analysis_jobs.refusal is
    'Why a failed analysis was refused, null for an outage: medical_sign = a sign to show a doctor.';
