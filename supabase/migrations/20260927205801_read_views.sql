-- What the front and the API read, in the shape the screens and the models use: the
-- tables can change behind these views without either side knowing their columns. Both
-- used to rebuild a week from `routine_items` rows, split an analysis between its columns
-- and `result`, and the front summed quotas from three tables.
--
-- security_invoker: the caller's RLS on the tables applies, so a signed-in user still
-- reads only their rows. The API's secret key bypasses RLS and filters on `user_id`.

-- A version with its whole week: 7 days, each with its morning and evening tags in order,
-- as `RoutineVersion.days`.
-- ponytail: 14 subqueries per version, fine for tens of versions; aggregate once over
-- routine_items if an account ever keeps hundreds.
create view public.routine_weeks with (security_invoker = true) as
select
    v.user_id,
    v.number,
    v.created_at,
    v.adopted_at,
    v.deleted_at,
    (
        select pg_catalog.jsonb_object_agg(d.day, pg_catalog.jsonb_build_object(
            'morning', coalesce((
                select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'name', i.name, 'active', i.active) order by i.position)
                from public.routine_items i
                where i.user_id = v.user_id and i.version = v.number
                  and i.day = d.day and i.moment = 'morning'
            ), '[]'::jsonb),
            'evening', coalesce((
                select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'name', i.name, 'active', i.active) order by i.position)
                from public.routine_items i
                where i.user_id = v.user_id and i.version = v.number
                  and i.day = d.day and i.moment = 'evening'
            ), '[]'::jsonb)
        ))
        from pg_catalog.unnest(array['monday', 'tuesday', 'wednesday', 'thursday',
                                     'friday', 'saturday', 'sunday']) as d(day)
    ) as days
from public.routine_versions v;

comment on view public.routine_weeks is
    'Each routine version with its week assembled (days -> morning/evening -> tags in order).';

-- An analysis in one flat row: `result` stays the storage format, not what readers see.
create view public.analysis_results with (security_invoker = true) as
select
    a.id,
    a.user_id,
    a.kind,
    a.routine_version,
    a.baseline_version,
    a.created_at,
    a.symptoms,
    a.profile,
    a.routine_text,
    a.score,
    a.level,
    a.headline,
    a.summary,
    coalesce(a.result -> 'products', '[]'::jsonb) as products,
    coalesce(a.result -> 'causes', '[]'::jsonb) as causes,
    coalesce(a.result -> 'cause_reviews', '[]'::jsonb) as cause_reviews,
    coalesce(a.result -> 'new_causes', '[]'::jsonb) as new_causes,
    coalesce(a.result -> 'adjustments', '[]'::jsonb) as adjustments
from public.analyses a;

comment on view public.analysis_results is
    'Analyses with the parts of their result document as columns.';

-- The signed-in account's quotas for today, one row per kind: what consume_quota() will
-- allow, computed on the same server day (current_date).
create view public.quotas_today with (security_invoker = true) as
select
    l.kind,
    l.per_user as per_day,
    greatest(0, l.per_user - coalesce(
        case l.kind when 'analyses' then u.analyses else u.chat_messages end, 0
    )) as remaining,
    coalesce((
        select sum(c.remaining)::integer from public.quota_credits c
        where c.user_id = (select auth.uid()) and c.kind = l.kind
    ), 0) as credits
from public.quota_limits l
left join public.quota_usage u
    on u.user_id = (select auth.uid()) and u.day = current_date;

comment on view public.quotas_today is
    'Today''s quota per kind for the signed-in account: daily ceiling, remaining, credits.';

-- Read-only, like the tables behind them.
revoke insert, update, delete, truncate on public.routine_weeks, public.analysis_results,
    public.quotas_today from anon, authenticated;
