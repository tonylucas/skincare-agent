-- An analysis renames a product to the name found online: on the version it ran on and
-- in "Mes produits", in one transaction. It was a select, up to 14 deletes and an update
-- sent one by one from the API: a failure midway left the version half renamed.
--
-- Same rule as `RoutineVersion.rename`: a moment already holding the new name (the same
-- product typed two ways) loses the old one, so a name appears once per moment.

create or replace function public.rename_product(
    p_user_id uuid, p_version integer, p_old text, p_new text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if p_old = p_new then
        return;  -- the clash rule below would delete every tag of the product
    end if;
    delete from public.routine_items o
        where o.user_id = p_user_id and o.version = p_version and o.name = p_old
          and exists (
              select 1 from public.routine_items n
              where n.user_id = o.user_id and n.version = o.version
                and n.day = o.day and n.moment = o.moment and n.name = p_new
          );
    update public.routine_items set name = p_new
        where user_id = p_user_id and version = p_version and name = p_old;
    -- Mes produits shows the name found; a trial still holding the typed one shows it
    -- through the products in use, the list's other source.
    delete from public.user_products where user_id = p_user_id and name = p_old;
    insert into public.user_products (user_id, name) values (p_user_id, p_new)
        on conflict do nothing;
end;
$$;

comment on function public.rename_product(uuid, integer, text, text) is
    'Rename a product on one routine version and in the account''s product list, atomically.';

-- Called by the server with the secret key only, like save_routine_version.
revoke execute on function public.rename_product(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.rename_product(uuid, integer, text, text) to service_role;
