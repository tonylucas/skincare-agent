-- A trial's comparison with the routine (TAC-169): what it improves, the routine's score
-- before it, and the verdict the server computes from both ("Mieux", "Pas mieux",
-- "Moins bien"). All three live in `result`, like the rest of what an analysis shows;
-- the view exposes them as columns. Older analyses read an empty list and nulls.
-- `create or replace` only appends columns: the view's grants and revokes stay.
create or replace view public.analysis_results with (security_invoker = true) as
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
    coalesce(a.result -> 'adjustments', '[]'::jsonb) as adjustments,
    coalesce(a.result -> 'improvements', '[]'::jsonb) as improvements,
    (a.result ->> 'before_score')::smallint as before_score,
    a.result ->> 'verdict' as verdict
from public.analyses a;
