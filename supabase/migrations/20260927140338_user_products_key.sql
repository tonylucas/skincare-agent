-- Mes produits points at the product's sheet in the shared research cache
-- (docs/PRODUITS.md): null until the name is recognised, set by the server when a name is
-- entered or an analysis finds the product. A sheet is never deleted today; if one ever
-- is, the link goes, the product stays.
alter table public.user_products
    add column product_key text references public.products (normalized) on delete set null;
create index user_products_product_key_idx on public.user_products (product_key);
