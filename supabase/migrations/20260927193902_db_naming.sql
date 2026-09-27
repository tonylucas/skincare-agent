-- Clearer names, and a comment on every column whose meaning is not obvious from its name.
-- `usage` was too vague and sat apart from `quota_limits` and `quota_credits`; a
-- `profile` column inside `profiles` did not say which of the two was the profile.
-- `analyses.profile` keeps its name: it is the Analysis model's field, stored as is.

alter table public.usage rename to quota_usage;
alter table public.usage_global rename to quota_usage_global;
alter policy usage_read on public.quota_usage rename to quota_usage_read;
alter table public.profiles rename column profile to about;

-- A plpgsql body names its tables as text: renaming them breaks it until it is rewritten.
-- Same function as before, only the two table names change; `create or replace` keeps its
-- grants.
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

    insert into public.quota_usage (user_id, day) values (uid, current_date)
        on conflict (user_id, day) do nothing;
    insert into public.quota_usage_global (day) values (current_date)
        on conflict (day) do nothing;

    -- The day's quota first. Each update checks and increments in one statement, so two
    -- tabs racing each other cannot both pass the ceiling.
    if consume_quota.kind = 'analyses' then
        update public.quota_usage set analyses = analyses + 1
            where user_id = uid and day = current_date and analyses < lim_user
            returning analyses into taken;
    else
        update public.quota_usage set chat_messages = chat_messages + 1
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
        update public.quota_usage_global set analyses = analyses + 1
            where day = current_date and analyses < lim_global
            returning analyses into taken;
    else
        update public.quota_usage_global set chat_messages = chat_messages + 1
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
            update public.quota_usage set analyses = analyses - 1
                where user_id = uid and day = current_date;
        else
            update public.quota_usage set chat_messages = chat_messages - 1
                where user_id = uid and day = current_date;
        end if;
        return 'global';
    end if;
    return 'ok';
end;
$$;

-- profiles ---------------------------------------------------------------------------
comment on table public.profiles is 'The two free texts of an account, rewritten together by PUT /context.';
comment on column public.profiles.symptoms is 'What the person observes on their skin, in their own words.';
comment on column public.profiles.about is 'Free-text context about the person: age, sex, location, skin type...';

-- routine_versions -------------------------------------------------------------------
comment on table public.routine_versions is 'One saved week of the routine, or a trial. Never rewritten: a change is a new version.';
comment on column public.routine_versions.number is 'Version number within the account, the "V7" every screen shows; never reused.';
comment on column public.routine_versions.adopted_at is 'When it became the current routine; null for a trial. The current routine is the latest adopted version.';

-- routine_items ----------------------------------------------------------------------
comment on table public.routine_items is 'One product tag of a version: a product on a day and moment.';
comment on column public.routine_items.version is 'routine_versions.number of the version it belongs to.';
comment on column public.routine_items.day is 'monday .. sunday.';
comment on column public.routine_items.moment is 'morning or evening.';
comment on column public.routine_items.position is 'Order of the step within its day and moment, from 0.';
comment on column public.routine_items.name is 'Product name as the person typed it.';
comment on column public.routine_items.active is 'False when disabled that day: kept in the routine, not used.';

-- analyses ---------------------------------------------------------------------------
comment on table public.analyses is 'One immutable analysis: a snapshot of the routine and texts it was run on, and its result.';
comment on column public.analyses.kind is 'symptoms (causes of what is observed) or review (evaluation of a routine against a baseline).';
comment on column public.analyses.routine_version is 'Version the analysis was run on.';
comment on column public.analyses.baseline_version is 'For a review, the version the symptoms were observed on; null otherwise.';
comment on column public.analyses.symptoms is 'Snapshot of profiles.symptoms at analysis time.';
comment on column public.analyses.profile is 'Snapshot of profiles.about at analysis time.';
comment on column public.analyses.routine_text is 'The routine as the text sent to the model.';
comment on column public.analyses.score is '0 (routine to rethink) to 10 (nothing to change).';
comment on column public.analyses.level is 'Label computed by the server from the score.';
comment on column public.analyses.headline is 'One glanceable sentence summing up the result.';
comment on column public.analyses.summary is 'Short summary of the result.';
comment on column public.analyses.result is 'The full Analysis model (product sheets, causes, reviews, adjustments), validated by Pydantic before insert.';

-- analysis_jobs ----------------------------------------------------------------------
comment on table public.analysis_jobs is 'One run of an analysis, polled by the front while it runs.';
comment on column public.analysis_jobs.kind is 'symptoms or review, as analyses.kind.';
comment on column public.analysis_jobs.status is 'running, done or failed; at most one running job per account.';
comment on column public.analysis_jobs.routine_version is 'Version being analysed.';
comment on column public.analysis_jobs.error is 'Message shown as is to the person when failed: French, never the raw exception.';
comment on column public.analysis_jobs.finished_at is 'When the run ended, done or failed.';
comment on column public.analysis_jobs.analysis_id is 'The analysis produced, once done.';

-- chat_messages ----------------------------------------------------------------------
comment on table public.chat_messages is 'Chat messages; one conversation per routine version.';
comment on column public.chat_messages.routine_version is 'Version the conversation is about.';
comment on column public.chat_messages.role is 'user or assistant.';
comment on column public.chat_messages.content is 'Message text.';

-- user_products ----------------------------------------------------------------------
comment on table public.user_products is 'Products of an account ("Mes produits"), filled from every saved version.';
comment on column public.user_products.name is 'Product name as the person typed it, same as routine_items.name.';
comment on column public.user_products.product_key is 'Its sheet in products, once the name is recognised; null until then.';

-- products ---------------------------------------------------------------------------
comment on table public.products is 'Shared cache of product sheets found online by the agent, one per product (docs/PRODUITS.md).';
comment on column public.products.normalized is 'Lookup key: the found name lowercased, without accents or punctuation, words sorted.';
comment on column public.products.name is 'Proper name returned by the search.';
comment on column public.products.info is 'The product sheet (ProductInfo model).';

-- product_aliases --------------------------------------------------------------------
comment on table public.product_aliases is 'Other names of a product, pointing at its sheet.';
comment on column public.product_aliases.normalized is 'Normalized key of the alias (a name as typed).';
comment on column public.product_aliases.canonical is 'products.normalized it resolves to; equal to normalized to remember "not the same product". No foreign key on purpose.';

-- quotas -----------------------------------------------------------------------------
comment on table public.quota_limits is 'Daily ceilings per kind of paid call.';
comment on column public.quota_limits.kind is 'analyses or chat_messages.';
comment on column public.quota_limits.per_user is 'Per account and per day.';
comment on column public.quota_limits.global is 'All accounts together, per day: what bounds the bill.';

comment on table public.quota_credits is 'Extra units granted to one account, spent once its daily quota is used up.';
comment on column public.quota_credits.kind is 'analyses or chat_messages.';
comment on column public.quota_credits.remaining is 'Units left.';
comment on column public.quota_credits.note is 'Why they were granted.';

comment on table public.quota_usage is 'What each account consumed each day, moved only by consume_quota().';
comment on column public.quota_usage.day is 'Server day (current_date).';
comment on column public.quota_usage.analyses is 'Analyses taken from the daily quota.';
comment on column public.quota_usage.chat_messages is 'Chat messages taken from the daily quota.';

comment on table public.quota_usage_global is 'What all accounts together consumed each day, credits included.';
comment on column public.quota_usage_global.analyses is 'Analyses run that day.';
comment on column public.quota_usage_global.chat_messages is 'Chat messages sent that day.';
