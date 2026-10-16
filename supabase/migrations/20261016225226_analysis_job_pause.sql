-- An analysis pauses when the product research finds a product ambiguous or not found
-- (TAC-181): the person names it precisely, or removes it, and the same job resumes
-- without a new credit. Leaving the paused screen abandons it.

alter table public.analysis_jobs drop constraint analysis_jobs_status_check;
alter table public.analysis_jobs add constraint analysis_jobs_status_check
    check (status in ('running', 'paused', 'done', 'failed', 'abandoned'));

-- A paused job still holds the account's one analysis: a second start abandons it first
-- (jobs.start), and a resume racing a new start cannot run two.
drop index public.analysis_jobs_one_running_idx;
create unique index analysis_jobs_one_running_idx on public.analysis_jobs (user_id)
    where status in ('running', 'paused');

alter table public.analysis_jobs
    add column started_at timestamptz not null default now(),
    add column pending_products jsonb not null default '[]'::jsonb
        check (jsonb_typeof(pending_products) = 'array');
update public.analysis_jobs set started_at = created_at;

comment on column public.analysis_jobs.status is
    'running, paused, done, failed or abandoned; at most one running or paused job per account.';
comment on column public.analysis_jobs.started_at is
    'The last start or resume: a running job is stale counted from it.';
comment on column public.analysis_jobs.pending_products is
    'While paused: [{name, category}], the products to name precisely (ambigu, introuvable).';

-- Remove a product from one version and from "Mes produits", keeping the version: in a
-- paused analysis it is a name typed by mistake, not a routine change. Same shape as
-- rename_product.
create or replace function public.remove_product(p_user_id uuid, p_version integer, p_name text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    delete from public.routine_items
        where user_id = p_user_id and version = p_version and name = p_name;
    -- A trial still holding it shows it through the products in use, as for a rename.
    delete from public.user_products where user_id = p_user_id and name = p_name;
end;
$$;

comment on function public.remove_product(uuid, integer, text) is
    'Remove a product from one routine version and from the account''s product list, atomically.';

-- Called by the server with the secret key only, like rename_product.
revoke execute on function public.remove_product(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.remove_product(uuid, integer, text) to service_role;
