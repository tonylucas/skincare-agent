-- "Mes produits": every product of the account, kept when it leaves the routine, plus the
-- ones owned but used nowhere (V4 mockups). A product so far only existed inside a
-- version (`routine_items`); this list outlives the versions. Keyed by name, the name the
-- routine shows: an analysis renaming a product renames it here too.

create table public.user_products (
    user_id    uuid not null references auth.users (id) on delete cascade,
    name       text not null check (length(name) between 1 and 120),
    created_at timestamptz not null default now(),
    primary key (user_id, name)
);

-- Everything already used by a version that was not deleted.
insert into public.user_products (user_id, name, created_at)
select i.user_id, i.name, min(v.created_at)
from public.routine_items i
join public.routine_versions v on v.user_id = i.user_id and v.number = i.version
where v.deleted_at is null
group by i.user_id, i.name;

-- Same rule as every account table: read your own rows, the server writes.
alter table public.user_products enable row level security;
create policy user_products_read on public.user_products for select to authenticated
    using ((select auth.uid()) = user_id);
revoke insert, update, delete, truncate on public.user_products from anon, authenticated;

-- A saved version enters its products into the list, in the same transaction.
create or replace function public.save_routine_version(p_user_id uuid, p_items jsonb, p_trial boolean default false)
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
    insert into public.routine_versions (user_id, number, adopted_at)
        values (p_user_id, next_number, case when p_trial then null else pg_catalog.now() end);
    insert into public.routine_items (user_id, version, day, moment, position, name, active)
        select p_user_id, next_number, item.day, item.moment, item.position, item.name,
               item.active
        from pg_catalog.jsonb_to_recordset(p_items)
            as item(day text, moment text, position smallint, name text, active boolean);
    insert into public.user_products (user_id, name)
        select distinct p_user_id, item.name
        from pg_catalog.jsonb_to_recordset(p_items) as item(name text)
        on conflict do nothing;
    return next_number;
end;
$$;
