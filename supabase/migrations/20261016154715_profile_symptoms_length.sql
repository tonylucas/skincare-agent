-- The free text added to the chips is capped at 500 characters by the API (MAX_NOTE);
-- the table holds the same ceiling, as `concerns` holds its keys.
alter table public.profiles add constraint profiles_symptoms_length
    check (char_length(symptoms) <= 500);
