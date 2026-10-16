-- "Ce que tu observes" becomes checkable chips plus an optional free text (TAC-164).
-- The chips are fixed keys, labelled by the front and the prompt; `symptoms` stays the
-- free text, so analyses, the read view and the existing rows keep working as they are.
-- A check rather than an enum: removing a value from an enum means rebuilding the type.
alter table public.profiles
    add column concerns text[] not null default '{}'
        check (concerns <@ array[
            'oily', 'enlarged_pores', 'tightness', 'redness', 'breakouts', 'dull', 'dry_patches'
        ]::text[]);

comment on column public.profiles.concerns is
    'Checked chips of "Ce que tu observes", as fixed keys (models.Concern).';
comment on column public.profiles.symptoms is
    'Optional free text added to the chips, in the person''s own words.';
