-- Quotas become data rather than code: ceilings editable at any time from the dashboard,
-- and credits that can be granted to one account. Neither is writable by any API role,
-- so no client can raise its own ceiling or credit itself.

-- Ceilings. Edit from the dashboard (Table Editor -> quota_limits), effective at once.
create table public.quota_limits (
    kind     text primary key check (kind in ('analyses', 'chat_messages')),
    per_user integer not null check (per_user >= 0),  -- per account and per day
    global   integer not null check (global >= 0)     -- all accounts together, per day
);
insert into public.quota_limits (kind, per_user, global) values
    ('analyses', 5, 100),
    ('chat_messages', 30, 1000);

alter table public.quota_limits enable row level security;
-- Readable, because each person is shown their own limits.
create policy quota_limits_read on public.quota_limits for select to authenticated
    using (true);

-- Credits: extra units for one account, spent once the day's quota is used up, and never
-- reset. For the owner's own testing, or to make up for a bug. Granted with
-- private.grant_credits() below; each person can read their own balance.
create table public.quota_credits (
    user_id    uuid not null references auth.users (id) on delete cascade,
    kind       text not null references public.quota_limits (kind),
    remaining  integer not null default 0 check (remaining >= 0),
    note       text,  -- why it was granted: "bug du 24/09", "compte propriétaire"
    updated_at timestamptz not null default now(),
    primary key (user_id, kind)
);
alter table public.quota_credits enable row level security;
create policy quota_credits_owner on public.quota_credits for select to authenticated
    using ((select auth.uid()) = user_id);

-- Out of the exposed schema, and executable by no API role: run from the SQL editor.
--   select private.grant_credits('someone@example.org', 'analyses', 5, 'bug du 24/09');
create schema if not exists private;
create or replace function private.grant_credits(
    email text, kind text, amount integer, note text default null
)
returns integer
language sql
set search_path = ''
as $$
    insert into public.quota_credits (user_id, kind, remaining, note)
    select u.id, grant_credits.kind, grant_credits.amount, grant_credits.note
        from auth.users u where u.email = grant_credits.email
    on conflict (user_id, kind) do update
        set remaining  = public.quota_credits.remaining + excluded.remaining,
            note       = coalesce(excluded.note, public.quota_credits.note),
            updated_at = now()
    returning remaining;
$$;
revoke all on function private.grant_credits(text, text, integer, text)
    from public, anon, authenticated;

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
    if uid is null then
        return 'user';
    end if;
    -- Qualified throughout: the parameter and the columns share the name `kind`.
    select q.per_user, q.global into lim_user, lim_global
        from public.quota_limits q where q.kind = consume_quota.kind;
    if not found then
        raise exception 'unknown quota kind: %', consume_quota.kind;
    end if;

    insert into public.usage (user_id, day) values (uid, current_date)
        on conflict (user_id, day) do nothing;
    insert into public.usage_global (day) values (current_date)
        on conflict (day) do nothing;

    -- The day's quota first. Each update checks and increments in one statement, so two
    -- tabs racing each other cannot both pass the ceiling.
    if consume_quota.kind = 'analyses' then
        update public.usage set analyses = analyses + 1
            where user_id = uid and day = current_date and analyses < lim_user
            returning analyses into taken;
    else
        update public.usage set chat_messages = chat_messages + 1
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
        update public.usage_global set analyses = analyses + 1
            where day = current_date and analyses < lim_global
            returning analyses into taken;
    else
        update public.usage_global set chat_messages = chat_messages + 1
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
