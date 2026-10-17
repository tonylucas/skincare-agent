-- Analysis and chat are reserved to adults (TAC-173, docs/GUARDRAILS.md): the birth date
-- is asked once, at account creation, and never changes afterwards, so a refused person
-- cannot retry with another date. Nullable and additive: the API in production neither
-- reads nor writes it, and existing accounts are asked it at their next analysis.
alter table public.profiles
    add column birth_date date
        constraint profiles_birth_date_plausible
        check (birth_date > date '1900-01-01' and birth_date <= current_date);

comment on column public.profiles.birth_date is
    'Declared once (PUT /account/birth-date), never modified by the person: 18 and over '
    'for analysis and chat. Support fixes a mistake by hand, as postgres.';

-- Written once: the server (service_role) cannot change it once set, only postgres can
-- (support, by hand in SQL). Clearing it counts as a change.
create function private.keep_birth_date()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if current_user <> 'postgres' then
        raise exception 'birth_date is set once' using errcode = '23514';
    end if;
    return new;
end $$;

revoke execute on function private.keep_birth_date() from public, anon, authenticated;

create trigger profiles_keep_birth_date
    before update of birth_date on public.profiles
    for each row
    when (old.birth_date is not null and new.birth_date is distinct from old.birth_date)
    execute function private.keep_birth_date();

-- Same rights as the rest of the table, restated: the account reads its own row (RLS),
-- the server writes.
grant select on public.profiles to authenticated;
grant select, insert, update on public.profiles to service_role;
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
