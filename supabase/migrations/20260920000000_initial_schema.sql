-- Multi-user schema. Every table is protected by RLS: partitioning by user is the
-- database's job, never the application's.

-- One JSON blob per user: same shape as the former SQLite store, one row each.
create table public.stores (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    data       jsonb not null,
    updated_at timestamptz not null default now()
);
alter table public.stores enable row level security;
create policy stores_owner on public.stores for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

-- Product research cache, deliberately shared by everyone: one online search per
-- product for the whole user base is the single biggest cost lever.
create table public.products (
    normalized text primary key,
    name       text not null,
    info       jsonb not null,
    created_at timestamptz not null default now()
);
create table public.product_aliases (
    normalized text primary key,
    -- No foreign key: an alias pointing at itself is how a "these are two different
    -- products" verdict is remembered, so it must be storable without a product row.
    canonical  text not null,
    created_at timestamptz not null default now()
);
create index product_aliases_canonical_idx on public.product_aliases (canonical);

alter table public.products enable row level security;
alter table public.product_aliases enable row level security;
-- Readable and fillable by any logged-in user, never updatable or deletable: a bad
-- alias can be dropped by an admin but not rewritten by whoever wrote it.
create policy products_read on public.products for select to authenticated using (true);
create policy products_fill on public.products for insert to authenticated with check (true);
create policy aliases_read on public.product_aliases for select to authenticated using (true);
create policy aliases_fill on public.product_aliases for insert to authenticated with check (true);

-- Daily counters. One row per user and per day, created on first use.
create table public.usage (
    user_id       uuid not null references auth.users (id) on delete cascade,
    day           date not null default current_date,
    analyses      integer not null default 0,
    chat_messages integer not null default 0,
    primary key (user_id, day)
);
alter table public.usage enable row level security;
create policy usage_read on public.usage for select to authenticated
    using ((select auth.uid()) = user_id);
-- No insert/update policy: counters only move through consume_quota() below.

-- Atomic "check and increment". The limits live here rather than in a parameter:
-- a client-supplied ceiling is not a ceiling. Raising them means a migration.
create or replace function public.consume_quota(kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid   uuid := (select auth.uid());
    taken integer;
begin
    if uid is null then
        return false;
    end if;
    insert into public.usage (user_id, day) values (uid, current_date)
        on conflict (user_id, day) do nothing;

    if kind = 'analyses' then
        update public.usage set analyses = analyses + 1
            where user_id = uid and day = current_date and analyses < 5
            returning analyses into taken;
    elsif kind = 'chat_messages' then
        update public.usage set chat_messages = chat_messages + 1
            where user_id = uid and day = current_date and chat_messages < 30
            returning chat_messages into taken;
    else
        raise exception 'unknown quota kind: %', kind;
    end if;
    return taken is not null;
end;
$$;
revoke execute on function public.consume_quota(text) from public, anon;
grant execute on function public.consume_quota(text) to authenticated;

-- GDPR: the user erases themselves, without the service key ever reaching the app.
-- Deleting the auth row cascades to stores and usage.
create or replace function public.delete_account()
returns void
language sql
security definer
set search_path = ''
as $$
    delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
