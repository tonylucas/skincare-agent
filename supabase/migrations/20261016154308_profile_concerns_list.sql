-- The chips favour what a routine causes (stinging, peeling, tightness) over skin types:
-- that is what an analysis can act on. Pores give way to blackheads, "oily" to shine;
-- spots, wrinkles and dark circles are left to the free text. No account has checked a
-- chip yet, so nothing is migrated.
alter table public.profiles drop constraint profiles_concerns_check;
alter table public.profiles add constraint profiles_concerns_check
    check (concerns <@ array[
        'breakouts', 'blackheads', 'shine', 'redness', 'tightness', 'stinging', 'peeling',
        'dry_patches', 'dull'
    ]::text[]);
