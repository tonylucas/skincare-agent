-- The follow-up questions under each chat answer get a quota of their own. They were out
-- of every quota: only the API's 30 requests a minute bounded them, up to ~43,000 model
-- calls a day for one account (security audit TAC-190, point 7). One request per answer
-- in normal use; 20 a day, two per chat message, leaves room for reloads.

alter table public.quota_limits drop constraint quota_limits_kind_check;
alter table public.quota_limits add constraint quota_limits_kind_check
    check (kind in ('analyses', 'chat_messages', 'chat_suggestions'));
insert into public.quota_limits (kind, per_user, global) values ('chat_suggestions', 20, 3000);

alter table public.quota_usage add column chat_suggestions integer not null default 0;
alter table public.quota_usage_global add column chat_suggestions integer not null default 0;

-- Same function as refund_quota, the counter column now named by the kind instead
-- of one branch per kind. `kind` is checked against quota_limits first, whose constraint
-- lists the columns, and quoted by %I. `create or replace` keeps its grants.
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
    execute format(
        'update public.quota_usage set %1$I = %1$I + 1
            where user_id = $1 and day = current_date and %1$I < $2 returning %1$I',
        consume_quota.kind
    ) into taken using uid, lim_user;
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
    execute format(
        'update public.quota_usage_global set %1$I = %1$I + 1
            where day = current_date and %1$I < $1 returning %1$I',
        consume_quota.kind
    ) into taken using lim_global;
    if taken is null then
        -- Give the unit back where it came from: the refusal is not this account's
        -- doing. Same transaction, and the row is still locked by the update above.
        if source = 'credit' then
            update public.quota_credits c set remaining = remaining + 1
                where c.user_id = uid and c.kind = consume_quota.kind;
        else
            execute format(
                'update public.quota_usage set %1$I = %1$I - 1
                    where user_id = $1 and day = current_date',
                consume_quota.kind
            ) using uid;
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

-- The case named only two kinds: the third would have shown the messages' count.
create or replace view public.quotas_today with (security_invoker = true) as
select
    l.kind,
    l.per_user as per_day,
    greatest(0, l.per_user - coalesce(
        case l.kind
            when 'analyses' then u.analyses
            when 'chat_messages' then u.chat_messages
            when 'chat_suggestions' then u.chat_suggestions
        end, 0
    )) as remaining,
    coalesce((
        select sum(c.remaining)::integer from public.quota_credits c
        where c.user_id = (select auth.uid()) and c.kind = l.kind
    ), 0) as credits
from public.quota_limits l
left join public.quota_usage u
    on u.user_id = (select auth.uid()) and u.day = current_date;
