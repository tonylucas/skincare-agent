-- At most 3 refunds a day per account. A refund gives back the account's unit but not
-- the service-wide one, and some refunded failures can be caused by what the person
-- types (a model refusal, an answer that fails the schema twice): without a cap, one
-- account could loop free analyses and burn the service-wide ceiling for everyone.

alter table public.analysis_jobs add column refunded_at timestamptz;

comment on column public.analysis_jobs.refunded_at is
    'When refund_quota gave this job''s unit back; counts toward the daily refund cap.';

create or replace function public.refund_quota(p_job_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
    job record;
begin
    select j.user_id, j.quota_source, j.created_at::date as day into job
        from public.analysis_jobs j
        where j.id = p_job_id and j.status = 'failed' and j.quota_source is not null
        for update;
    if not found then
        return false;
    end if;
    -- ponytail: read then write, two refunds racing for one account may pass the cap by
    -- one; an account holds one running job, so they do not race in practice.
    if (select count(*) from public.analysis_jobs j
        where j.user_id = job.user_id and j.refunded_at >= current_date) >= 3 then
        return false;
    end if;
    update public.analysis_jobs set quota_source = null, refunded_at = now()
        where id = p_job_id;
    if job.quota_source = 'credit' then
        update public.quota_credits c set remaining = remaining + 1, updated_at = now()
            where c.user_id = job.user_id and c.kind = 'analyses';
    else
        -- The day it was booked: a run failing after midnight leaves today's quota alone.
        update public.quota_usage set analyses = analyses - 1
            where user_id = job.user_id and day = job.day and analyses > 0;
    end if;
    return true;
end;
$$;

comment on function public.refund_quota(uuid) is
    'Give back the analysis unit a failed job booked, to the daily quota or the credits; true once per job, 3 a day per account at most.';

-- Unchanged by `create or replace`, restated: the server's secret key only.
revoke execute on function public.refund_quota(uuid) from public, anon, authenticated;
grant execute on function public.refund_quota(uuid) to service_role;
