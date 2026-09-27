-- Client roles write nothing (docs/STOCKAGE.md), but seven tables still carried write
-- grants: TRUNCATE on the product cache and analysis_jobs, every write on the quota
-- tables (created before server_only_writes). RLS without a write policy already refused
-- INSERT, UPDATE and DELETE; TRUNCATE ignores RLS. supabase/tests/database/rls.test.sql
-- now fails on any such grant.
revoke insert, update, delete, truncate on
    public.products, public.product_aliases, public.analysis_jobs,
    public.quota_limits, public.quota_credits, public.quota_usage, public.quota_usage_global
from anon, authenticated;
