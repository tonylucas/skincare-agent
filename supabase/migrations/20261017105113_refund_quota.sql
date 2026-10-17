-- A failure on our side (model outage, restart, orphan job) gives the analysis credit
-- back (TAC-172, docs/GUARDRAILS.md part 4). The unit returns where it came from, the
-- day's quota or the credits, so the job records it when the quota is booked.

alter table public.analysis_jobs
    add column quota_source text check (quota_source in ('daily', 'credit'));

comment on column public.analysis_jobs.quota_source is
    'Where the analysis unit this job booked came from (daily or credit); null when none was booked, or once refunded.';

-- Same function as anonymous_no_quota, plus the booking written on the running job;
-- `create or replace` keeps its grants.
create or replace function public.consume_quota(kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid        uuid := (select auth.uid());
    lim_user   integer;
    lim_global integer;
    taken      integer;
    source     text;
begin
    -- An anonymous sign-in costs nothing to mint: left open, a batch of them could burn
    -- the service-wide ceiling for every real account. The claim is set by Supabase
    -- auth, not by the user (unlike user_metadata).
    if uid is null or coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) then
        return 'user';
    end if;
    -- Qualified throughout: the parameter and the columns share the name `kind`.
    select q.per_user, q.global into lim_user, lim_global
        from public.quota_limits q where q.kind = consume_quota.kind;
    if not found then
        raise exception 'unknown quota kind: %', consume_quota.kind;
    end if;

    insert into public.quota_usage (user_id, day) values (uid, current_date)
        on conflict (user_id, day) do nothing;
    insert into public.quota_usage_global (day) values (current_date)
        on conflict (day) do nothing;

    -- The day's quota first. Each update checks and increments in one statement, so two
    -- tabs racing each other cannot both pass the ceiling.
    if consume_quota.kind = 'analyses' then
        update public.quota_usage set analyses = analyses + 1
            where user_id = uid and day = current_date and analyses < lim_user
            returning analyses into taken;
    else
        update public.quota_usage set chat_messages = chat_messages + 1
            where user_id = uid and day = current_date and chat_messages < lim_user
            returning chat_messages into taken;
    end if;
    source := 'daily';

    -- Then the credits, only once the day's quota is spent: they are meant to last.
    if taken is null then
        update public.quota_credits c set remaining = remaining - 1, updated_at = now()
            where c.user_id = uid and c.kind = consume_quota.kind and c.remaining > 0
            returning remaining into taken;
        source := 'credit';
    end if;
    if taken is null then
        return 'user';
    end if;

    -- The service-wide ceiling applies to credits too: it is what bounds the bill.
    if consume_quota.kind = 'analyses' then
        update public.quota_usage_global set analyses = analyses + 1
            where day = current_date and analyses < lim_global
            returning analyses into taken;
    else
        update public.quota_usage_global set chat_messages = chat_messages + 1
            where day = current_date and chat_messages < lim_global
            returning chat_messages into taken;
    end if;
    if taken is null then
        -- Give the unit back where it came from: the refusal is not this account's
        -- doing. Same transaction, and the row is still locked by the update above.
        if source = 'credit' then
            update public.quota_credits c set remaining = remaining + 1
                where c.user_id = uid and c.kind = consume_quota.kind;
        elsif consume_quota.kind = 'analyses' then
            update public.quota_usage set analyses = analyses - 1
                where user_id = uid and day = current_date;
        else
            update public.quota_usage set chat_messages = chat_messages - 1
                where user_id = uid and day = current_date;
        end if;
        return 'global';
    end if;

    -- An analysis is booked right after its job is opened, and an account holds one
    -- running job at most (analysis_jobs_one_running_idx): that job is the one paid for.
    -- Same transaction as the booking, so a booked unit never lacks its source.
    if consume_quota.kind = 'analyses' then
        update public.analysis_jobs set quota_source = source
            where user_id = uid and status = 'running';
    end if;
    return 'ok';
end;
$$;

-- Give back the analysis unit a failed job booked, where it came from. Once per job:
-- the source is cleared by the same call, under the row lock, so two closes racing (the
-- run's own failure and the stale check, say) refund once. The service-wide counter is
-- left as is: the model may have been paid for, and that counter is what bounds the bill.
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
    update public.analysis_jobs set quota_source = null where id = p_job_id;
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
    'Give back the analysis unit a failed job booked, to the daily quota or the credits; true once per job.';

-- Called by the server with the secret key only, like rename_product.
revoke execute on function public.refund_quota(uuid) from public, anon, authenticated;
grant execute on function public.refund_quota(uuid) to service_role;
