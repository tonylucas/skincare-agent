-- An analysis takes up to a minute. Held in an HTTP request, it was lost on a refresh:
-- the person came back to nothing, not knowing whether it was still running or had
-- failed. Each run is now a row, read by the front straight from Supabase.
create table public.analysis_jobs (
    id                  uuid primary key default gen_random_uuid(),
    user_id             uuid not null references auth.users (id) on delete cascade,
    kind                text not null check (kind in ('symptoms', 'review')),
    status              text not null default 'running'
                        check (status in ('running', 'done', 'failed')),
    routine_version     integer not null,
    -- Shown as is to the person: French, and never the raw exception.
    error               text,
    -- The analysis itself stays in the store blob; this is how the front finds it there.
    analysis_created_at timestamptz,
    created_at          timestamptz not null default now(),
    finished_at         timestamptz
);

-- The front's only query: this account's latest runs.
create index analysis_jobs_user_created_idx on public.analysis_jobs (user_id, created_at desc);

-- One running analysis per account, enforced here rather than in the API: two tabs, or
-- a double click, would otherwise both pass an application check and spend two credits.
create unique index analysis_jobs_one_running_idx on public.analysis_jobs (user_id)
    where status = 'running';

alter table public.analysis_jobs enable row level security;
create policy analysis_jobs_read on public.analysis_jobs for select to authenticated
    using ((select auth.uid()) = user_id);
-- Written by the server only, with the secret key, like the stores: a user able to flip
-- their own job back to 'running' could block themselves, or fake a finished one.
revoke insert, update, delete on public.analysis_jobs from anon, authenticated;
