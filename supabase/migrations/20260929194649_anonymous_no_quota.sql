-- Anonymous sign-ins carry the authenticated role (Supabase auth), so they pass every
-- policy an account passes. Reads are already scoped to auth.uid() and no client role
-- writes; the one gap is consume_quota, callable over RPC. The API refuses anonymous
-- analyses and chat anyway; this refuses the booking itself. Same function as
-- db_naming otherwise; `create or replace` keeps its grants.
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
    return 'ok';
end;
$$;
