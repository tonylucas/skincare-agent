-- The account's data leaves the single `stores.data` blob for one table per aggregate
-- (docs/STOCKAGE.md, option A). The blob was read and rewritten whole on every change:
-- two writers lost each other's edits, every screen downloaded the whole account, and
-- nothing could be queried in SQL. There is one account so far, its owner's: nothing is
-- migrated, the old data goes.

drop table public.stores;
-- Their rows point at analyses of the dropped blob, by date.
truncate public.analysis_jobs;

-- Symptoms and profile: the two free texts, rewritten together by PUT /context.
create table public.profiles (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    symptoms   text not null default '',
    profile    text not null default '',
    updated_at timestamptz not null default now()
);

-- A version is keyed by its number within the account, the number every screen shows
-- ("V7"): analyses, chat messages and jobs point at it without an extra lookup.
create table public.routine_versions (
    user_id    uuid not null references auth.users (id) on delete cascade,
    number     integer not null check (number > 0),
    created_at timestamptz not null default now(),
    primary key (user_id, number)
);

-- One row per product tag: queryable, unlike a jsonb week ("which products does this
-- account use", "is the adjusted product gone from the next version").
create table public.routine_items (
    user_id  uuid not null,
    version  integer not null,
    day      text not null check (day in ('monday', 'tuesday', 'wednesday', 'thursday',
                                          'friday', 'saturday', 'sunday')),
    moment   text not null check (moment in ('morning', 'evening')),
    position smallint not null check (position >= 0),
    name     text not null check (length(name) between 1 and 120),
    active   boolean not null default true,
    primary key (user_id, version, day, moment, position),
    foreign key (user_id, version) references public.routine_versions (user_id, number)
        on delete cascade
);

-- Columns for what is filtered, sorted or joined; `result` for what is shown in one
-- piece and never changes afterwards (product sheets, causes, reviews, adjustments). Its
-- shape is the Pydantic Analysis model, validated before every insert; computed labels
-- (`level` here, `when` and `status_label` inside `result`) are written by the server.
create table public.analyses (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid not null references auth.users (id) on delete cascade,
    kind             text not null check (kind in ('symptoms', 'review')),
    routine_version  integer not null,
    -- A review's baseline: the routine the symptoms were observed on.
    baseline_version integer,
    created_at       timestamptz not null default now(),
    symptoms         text not null default '',
    profile          text not null default '',
    routine_text     text not null default '',
    score            smallint not null default 0 check (score between 0 and 10),
    level            text,
    headline         text not null default '',
    summary          text not null default '',
    result           jsonb not null default '{}',
    foreign key (user_id, routine_version) references public.routine_versions (user_id, number)
        on delete cascade,
    -- MATCH SIMPLE: a null baseline (every symptoms analysis) is not checked.
    foreign key (user_id, baseline_version) references public.routine_versions (user_id, number)
        on delete cascade
);
create index analyses_user_created_idx on public.analyses (user_id, created_at desc);
create index analyses_user_version_idx on public.analyses (user_id, routine_version, created_at desc);
create index analyses_user_baseline_idx on public.analyses (user_id, baseline_version);

-- One row per message: a question no longer rewrites the whole account.
create table public.chat_messages (
    id              bigint generated always as identity primary key,
    user_id         uuid not null references auth.users (id) on delete cascade,
    routine_version integer not null,
    role            text not null check (role in ('user', 'assistant')),
    content         text not null,
    created_at      timestamptz not null default now(),
    foreign key (user_id, routine_version) references public.routine_versions (user_id, number)
        on delete cascade
);
create index chat_messages_thread_idx on public.chat_messages (user_id, routine_version, created_at);

-- A job now points at its analysis by key, and at a version that exists.
alter table public.analysis_jobs drop column analysis_created_at;
alter table public.analysis_jobs
    add column analysis_id uuid references public.analyses (id) on delete set null;
create index analysis_jobs_analysis_idx on public.analysis_jobs (analysis_id);
alter table public.analysis_jobs
    add foreign key (user_id, routine_version) references public.routine_versions (user_id, number)
        on delete cascade;

-- Same rule as every account table: logged-in users read their own rows, the server
-- writes with the secret key. A front able to write would bypass the API's length
-- limits, and each analysis sends this text to the model.
alter table public.profiles enable row level security;
alter table public.routine_versions enable row level security;
alter table public.routine_items enable row level security;
alter table public.analyses enable row level security;
alter table public.chat_messages enable row level security;
create policy profiles_read on public.profiles for select to authenticated
    using ((select auth.uid()) = user_id);
create policy routine_versions_read on public.routine_versions for select to authenticated
    using ((select auth.uid()) = user_id);
create policy routine_items_read on public.routine_items for select to authenticated
    using ((select auth.uid()) = user_id);
create policy analyses_read on public.analyses for select to authenticated
    using ((select auth.uid()) = user_id);
create policy chat_messages_read on public.chat_messages for select to authenticated
    using ((select auth.uid()) = user_id);
revoke insert, update, delete, truncate on public.profiles, public.routine_versions,
    public.routine_items, public.analyses, public.chat_messages from anon, authenticated;

-- A version and its items in one transaction: two PostgREST calls could leave a version
-- without items. Numbered here, under a per-account lock, so two saves cannot race for the
-- same number. `p_items` is [{day, moment, position, name, active}, ...].
-- Security invoker, callable by the server's secret key only: the caller passes the user
-- id, so an authenticated caller must never reach it.
create function public.save_routine_version(p_user_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    next_number integer;
begin
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
    select coalesce(max(number), 0) + 1 into next_number
        from public.routine_versions where user_id = p_user_id;
    insert into public.routine_versions (user_id, number) values (p_user_id, next_number);
    insert into public.routine_items (user_id, version, day, moment, position, name, active)
        select p_user_id, next_number, item.day, item.moment, item.position, item.name,
               item.active
        from pg_catalog.jsonb_to_recordset(p_items)
            as item(day text, moment text, position smallint, name text, active boolean);
    return next_number;
end;
$$;
revoke execute on function public.save_routine_version(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_routine_version(uuid, jsonb) to service_role;
