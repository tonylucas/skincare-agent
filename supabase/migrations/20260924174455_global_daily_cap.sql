-- A per-account quota does not bound the bill: creating an account is free, so ten
-- throwaway addresses are ten quotas. This adds a ceiling on all accounts together.

-- One row per day for the whole service. No policy at all: nobody reads or writes it
-- through the API, only consume_quota() below does.
create table public.usage_global (
    day           date primary key default current_date,
    analyses      integer not null default 0,
    chat_messages integer not null default 0
);
alter table public.usage_global enable row level security;

-- The return type changes (boolean -> text), which `create or replace` cannot do.
drop function public.consume_quota(text);

-- Returns 'ok', 'user' (this account's daily quota is spent) or 'global' (the service's
-- is). The caller needs the difference: "you have used your analyses" is false when it
-- is everybody's that ran out.
create function public.consume_quota(kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid     uuid := (select auth.uid());
    mine    integer;
    overall integer;
begin
    if uid is null then
        return 'user';
    end if;
    if kind not in ('analyses', 'chat_messages') then
        raise exception 'unknown quota kind: %', kind;
    end if;

    insert into public.usage (user_id, day) values (uid, current_date)
        on conflict (user_id, day) do nothing;
    insert into public.usage_global (day) values (current_date)
        on conflict (day) do nothing;

    -- Per account first. Each update checks and increments in one statement, so two
    -- tabs racing each other cannot both pass the ceiling.
    if kind = 'analyses' then
        update public.usage set analyses = analyses + 1
            where user_id = uid and day = current_date and analyses < 5
            returning analyses into mine;
    else
        update public.usage set chat_messages = chat_messages + 1
            where user_id = uid and day = current_date and chat_messages < 30
            returning chat_messages into mine;
    end if;
    if mine is null then
        return 'user';
    end if;

    if kind = 'analyses' then
        update public.usage_global set analyses = analyses + 1
            where day = current_date and analyses < 100
            returning analyses into overall;
    else
        update public.usage_global set chat_messages = chat_messages + 1
            where day = current_date and chat_messages < 1000
            returning chat_messages into overall;
    end if;
    if overall is null then
        -- Give the account its unit back: the refusal is not its doing. Same transaction,
        -- and the row is still locked by the update above.
        if kind = 'analyses' then
            update public.usage set analyses = analyses - 1
                where user_id = uid and day = current_date;
        else
            update public.usage set chat_messages = chat_messages - 1
                where user_id = uid and day = current_date;
        end if;
        return 'global';
    end if;
    return 'ok';
end;
$$;
revoke execute on function public.consume_quota(text) from public, anon;
grant execute on function public.consume_quota(text) to authenticated;
