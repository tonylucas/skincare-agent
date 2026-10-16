-- A trial is never left pending any more: after its evaluation it is adopted or
-- abandoned. The trials still pending are abandoned, softly, like the API does it: they
-- stay in the table, out of every list, and the other versions keep their number.
update public.routine_versions
set deleted_at = pg_catalog.now()
where adopted_at is null and deleted_at is null;

comment on column public.routine_versions.deleted_at is 'When the trial was abandoned; only a trial is. It stays here, out of every list.';
