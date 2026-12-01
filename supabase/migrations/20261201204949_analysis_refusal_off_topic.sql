-- A second refusal (docs/GUARDRAILS.md): off_topic, a description that is not about the
-- person's skin or routine. Unlike medical_sign, its credit is not given back: the
-- request is the person's doing (jobs.run). Rights unchanged: the column stays readable by
-- its account through analysis_jobs_read and written by the server only.
alter table public.analysis_jobs
    drop constraint analysis_jobs_refusal_check,
    add constraint analysis_jobs_refusal_check check (refusal in ('medical_sign', 'off_topic'));

comment on column public.analysis_jobs.refusal is
    'Why a failed analysis was refused, null for an outage: medical_sign = a sign to show a doctor, off_topic = not about the skin or the routine.';
