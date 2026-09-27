-- Trials apart from the routine (option A of the V3 mockups). A version is either adopted
-- (it became "ma routine actuelle" at `adopted_at`) or a trial, evaluated without touching
-- the routine. The current routine is the latest adopted version, so adopting a trial, or
-- going back to an older routine, is one update. A trial can be deleted, softly: numbers
-- are never reused, analyses and messages keep pointing at it.

alter table public.routine_versions
    add column adopted_at timestamptz,
    add column deleted_at timestamptz,
    -- Only a trial is deleted: an adopted version may be the baseline of later reviews.
    add constraint routine_versions_deleted_trial check (deleted_at is null or adopted_at is null);

-- Every version saved so far was the routine at the time.
update public.routine_versions set adopted_at = created_at;

create index routine_versions_current_idx on public.routine_versions (user_id, adopted_at desc)
    where adopted_at is not null;

-- Same function, plus `p_trial`: a trial is saved without being adopted. The default keeps
-- the two-argument call of the API version deployed before this one working.
drop function public.save_routine_version(uuid, jsonb);
create function public.save_routine_version(p_user_id uuid, p_items jsonb, p_trial boolean default false)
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
    return next_number;
end;
$$;
revoke execute on function public.save_routine_version(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_routine_version(uuid, jsonb, boolean) to service_role;
