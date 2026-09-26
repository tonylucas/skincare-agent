-- Once a front talks to Supabase directly with a user's JWT, anything that user may
-- write, they may write in any shape and size. Logged-in users now only read; the server
-- writes with the secret key, which bypasses RLS.

-- The product research cache is read by every account: a row written by one user would
-- be trusted by all, so anyone could plant a fake product sheet.
drop policy products_fill on public.products;
drop policy aliases_fill on public.product_aliases;
revoke insert, update, delete on public.products, public.product_aliases from anon, authenticated;

-- The store feeds every prompt: written directly, it would bypass the API's length
-- limits, and one quota unit would buy an unbounded bill. Reading stays owner-only.
drop policy stores_owner on public.stores;
create policy stores_read on public.stores for select to authenticated
  using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.stores from anon, authenticated;
