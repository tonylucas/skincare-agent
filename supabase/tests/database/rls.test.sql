-- The account boundary, as the database enforces it (docs/STOCKAGE.md): a signed-in
-- account reads its own rows and the shared catalogue, and writes nothing; only the
-- server, with the secret key, writes. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

-- Two accounts, each with one row in every per-account table. Written as postgres,
-- which bypasses RLS.
insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-00000000000a', 'a@example.org'),
    ('00000000-0000-0000-0000-00000000000b', 'b@example.org');
-- C signs in anonymously: no e-mail, same authenticated role.
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-00000000000c', true);

insert into public.products (normalized, name, info) values ('serum', 'Sérum', '{}');
insert into public.product_aliases (normalized, canonical) values ('le serum', 'serum');

insert into public.profiles (user_id, about)
select id, 'profil' from auth.users where email like '_@example.org';
insert into public.routine_versions (user_id, number, adopted_at)
select id, 1, now() from auth.users where email like '_@example.org';
insert into public.routine_items (user_id, version, day, moment, position, name)
select id, 1, 'monday', 'morning', 0, 'Sérum' from auth.users where email like '_@example.org';
insert into public.analyses (user_id, kind, routine_version)
select id, 'symptoms', 1 from auth.users where email like '_@example.org';
-- One chat thread each, in the checkpointer's schema. Its tables are the API's
-- (AsyncPostgresSaver.setup()); a fresh local database has none yet, so a stand-in with
-- the columns used here.
create table if not exists chat.checkpoints (
    thread_id text not null, checkpoint_ns text not null default '',
    checkpoint_id text not null, checkpoint jsonb not null
);
insert into chat.checkpoints (thread_id, checkpoint_id, checkpoint)
select id || ':1', 'test', '{}' from auth.users where email like '_@example.org';
insert into public.analysis_jobs (user_id, kind, routine_version)
select id, 'symptoms', 1 from auth.users where email like '_@example.org';
insert into public.user_products (user_id, name, product_key)
select id, 'Sérum', 'serum' from auth.users where email like '_@example.org';
insert into public.quota_credits (user_id, kind, remaining)
select id, 'analyses', 3 from auth.users where email like '_@example.org';
insert into public.quota_usage (user_id, day, analyses) values
    ('00000000-0000-0000-0000-00000000000a', current_date, 1),
    ('00000000-0000-0000-0000-00000000000b', current_date, 4);

-- The chips are a closed list: an unknown key never reaches the table.
select throws_ok(
    $$update public.profiles set concerns = '{shine,acne}' where about = 'profil'$$,
    '23514', null, 'profiles.concerns only takes known keys'
);
select throws_ok(
    $$update public.profiles set symptoms = repeat('x', 501) where about = 'profil'$$,
    '23514', null, 'profiles.symptoms is capped at 500 characters'
);

-- The birth date (TAC-173): plausible, set once by the server, never by the account.
select throws_ok(
    $$update public.profiles set birth_date = current_date + 1 where about = 'profil'$$,
    '23514', null, 'profiles.birth_date is never in the future'
);
select throws_ok(
    $$update public.profiles set birth_date = '1899-12-31' where about = 'profil'$$,
    '23514', null, 'profiles.birth_date is after 1900'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
select throws_ok(
    $$update public.profiles set birth_date = '2000-01-01'$$,
    '42501', null, 'an account cannot write its birth date'
);
reset role;
set local role service_role;
select lives_ok(
    $$update public.profiles set birth_date = '2000-01-01'
      where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    'the server sets a birth date'
);
select throws_ok(
    $$update public.profiles set birth_date = '1990-01-01'
      where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    '23514', null, 'a second birth date is refused'
);
select throws_ok(
    $$update public.profiles set birth_date = null
      where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    '23514', null, 'and so is clearing it'
);
select lives_ok(
    $$update public.profiles set about = 'autre profil', birth_date = '2000-01-01'
      where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    'the rest of the profile stays writable'
);
reset role;
select lives_ok(
    $$update public.profiles set birth_date = '1990-01-01'
      where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    'support fixes it by hand, as postgres'
);
update public.profiles set about = 'profil';

-- The user ids a role sees in a table or view, whoever they belong to.
create function pg_temp.owners(relation text) returns uuid[]
language plpgsql as $$
declare
    ids uuid[];
begin
    execute format('select array_agg(distinct user_id order by user_id) from public.%I', relation)
        into ids;
    return coalesce(ids, '{}');
end $$;

create function pg_temp.row_count(relation text) returns bigint
language plpgsql as $$
declare
    n bigint;
begin
    execute format('select count(*) from public.%I', relation) into n;
    return n;
end $$;

-- == reads, signed in as A ============================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);

select is(
    array(
        select relation
        from unnest(array[
            'profiles', 'routine_versions', 'routine_items', 'analyses',
            'analysis_jobs', 'user_products', 'quota_usage', 'quota_credits',
            'routine_weeks', 'analysis_results'
        ]) relation
        where pg_temp.owners(relation) <> array['00000000-0000-0000-0000-00000000000a'::uuid]
    ),
    '{}'::text[],
    'every per-account table and view shows A only its own rows'
);

select is(
    (select remaining from public.quotas_today where kind = 'analyses'),
    4,
    'quotas_today counts A''s usage, not B''s'
);
select is(
    (select credits from public.quotas_today where kind = 'analyses'),
    3,
    'quotas_today counts A''s credits, not B''s'
);

select isnt_empty('select 1 from public.products', 'the product catalogue is shared');
select isnt_empty('select 1 from public.product_aliases', 'the product aliases are shared');
select isnt_empty('select 1 from public.quota_limits', 'the quota ceilings are readable');
select throws_ok(
    'select 1 from chat.checkpoints', '42501', null, 'the chat history is not readable by an account'
);

-- == anonymous sign-in: the authenticated role, but no quota ==========================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000c", "role": "authenticated", "is_anonymous": true}', true);
select is(
    array(
        select relation
        from unnest(array[
            'profiles', 'routine_versions', 'routine_items', 'analyses',
            'analysis_jobs', 'user_products', 'quota_usage', 'quota_credits',
            'routine_weeks', 'analysis_results'
        ]) relation
        where pg_temp.owners(relation) <> '{}'
    ),
    '{}'::text[],
    'an anonymous session sees no other account''s rows'
);
select is(public.consume_quota('analyses'), 'user', 'an anonymous session books nothing');
reset role;
select is_empty(
    $$select 1 from public.quota_usage where user_id = '00000000-0000-0000-0000-00000000000c'$$,
    'nor opens a usage row'
);

-- == reads, signed out ================================================================
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
    array(
        select c.relname::text
        from pg_class c
        where c.relnamespace = 'public'::regnamespace
          and c.relkind in ('r', 'v')
          and c.relname <> 'quotas_today'  -- the ceilings, no account's data
          and pg_temp.row_count(c.relname) > 0
    ),
    '{}'::text[],
    'a signed-out visitor reads nothing'
);

reset role;

-- == writes: the server only ==========================================================
-- Privileges, not policies: TRUNCATE ignores RLS, and a write grant is one policy away
-- from being open.
select is(
    array(
        select format('%s on %s', r.rolname, c.relname)
        from pg_class c, pg_roles r
        where c.relnamespace = 'public'::regnamespace
          and c.relkind in ('r', 'v')
          and r.rolname in ('anon', 'authenticated')
          and has_table_privilege(r.oid, c.oid, 'insert, update, delete, truncate')
        order by 1
    ),
    '{}'::text[],
    'no client role can write any table or view'
);

-- New functions in public are executable by every role unless revoked: this list is the
-- whole surface a signed-in account can call.
select is(
    array(
        select format('%s.%s', p.pronamespace::regnamespace, p.proname)
        from pg_proc p
        where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
          and has_function_privilege('authenticated', p.oid, 'execute')
        order by 1
    ),
    array['public.consume_quota', 'public.delete_account'],
    'a signed-in account calls consume_quota and delete_account only'
);
select is(
    array(
        select format('%s.%s', p.pronamespace::regnamespace, p.proname)
        from pg_proc p
        where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
          and has_function_privilege('anon', p.oid, 'execute')
    ),
    '{}'::text[],
    'a signed-out visitor calls no function'
);

-- The chat history (TAC-188): server only, read and written as postgres by the API.
select is(
    array(
        select r.rolname::text from pg_roles r
        where r.rolname in ('anon', 'authenticated')
          and (has_schema_privilege(r.oid, 'chat', 'usage')
               or has_schema_privilege(r.oid, 'chat', 'create'))
    ),
    '{}'::text[],
    'no client role uses the chat schema'
);

-- == the two callable functions stay within the caller's account ======================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
select is(public.consume_quota('analyses'), 'ok', 'A books an analysis');
select is(public.consume_quota('chat_suggestions'), 'ok', 'A books a suggestion');
select is(
    (select remaining from public.quotas_today where kind = 'chat_suggestions'),
    (select per_user - 1 from public.quota_limits where kind = 'chat_suggestions'),
    'quotas_today counts the suggestions on their own'
);
reset role;

select is(
    (select array[chat_messages, chat_suggestions] from public.quota_usage
     where user_id = '00000000-0000-0000-0000-00000000000a' and day = current_date),
    array[0, 1],
    'a suggestion is counted in its own column, not as a message'
);

select is(
    (select analyses from public.quota_usage
     where user_id = '00000000-0000-0000-0000-00000000000a' and day = current_date),
    2,
    'consume_quota counts it on A'
);
select is(
    (select analyses from public.quota_usage
     where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date),
    4,
    'consume_quota leaves B''s usage alone'
);

-- Signed out, auth.uid() is null: nothing to book against. Today's total before and after,
-- since the local database also holds the E2E's accounts (make e2e).
create temp table quota_before as
select coalesce(sum(analyses), 0)::int as total from public.quota_usage where day = current_date;
select set_config('request.jwt.claims', '', true);
select is(public.consume_quota('analyses'), 'user', 'no account, no booking');
select is(
    (select sum(analyses)::int from public.quota_usage where day = current_date),
    (select total from quota_before),
    'a call without an account books nothing'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
select lives_ok('select public.delete_account()', 'A deletes their account');
reset role;

select is_empty(
    $$select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$,
    'A is gone'
);
select is_empty(
    $$select 1 from public.routine_items where user_id = '00000000-0000-0000-0000-00000000000a'$$,
    'with their data'
);
select isnt_empty(
    $$select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000b'$$,
    'B is still there'
);
select isnt_empty(
    $$select 1 from public.routine_items where user_id = '00000000-0000-0000-0000-00000000000b'$$,
    'with their data'
);
select isnt_empty('select 1 from public.products', 'the shared catalogue stays');
select is(
    array(select thread_id from chat.checkpoints where thread_id like '00000000-%' order by 1),
    array['00000000-0000-0000-0000-00000000000b:1'],
    'A''s chat thread went with the account, B''s stays'
);

-- The waiting screen follows its job live; RLS filters what each account receives.
select ok(
    exists(select 1 from pg_publication_tables
           where pubname = 'supabase_realtime' and tablename = 'analysis_jobs'),
    'analysis_jobs is published to Realtime'
);

-- == a paused analysis (TAC-181), on B: A is gone ====================================
select throws_ok(
    $$insert into public.analysis_jobs (user_id, kind, routine_version, status)
      values ('00000000-0000-0000-0000-00000000000b', 'symptoms', 1, 'paused')$$,
    '23505', null,
    'a paused job holds the account''s one analysis like a running one'
);
select public.remove_product('00000000-0000-0000-0000-00000000000b', 2, 'Sérum');
select isnt_empty(
    $$select 1 from public.routine_items where user_id = '00000000-0000-0000-0000-00000000000b'$$,
    'remove_product leaves the other versions'
);
select public.remove_product('00000000-0000-0000-0000-00000000000b', 1, 'Sérum');
select is_empty(
    $$select 1 from public.routine_items where user_id = '00000000-0000-0000-0000-00000000000b'$$,
    'and takes the product off its version'
);

-- == a failed analysis gives its unit back where it came from (TAC-172), on B =========
-- B: 4 analyses used today out of 5, 3 credits, one running job.
create function pg_temp.book_as_b() returns text
language plpgsql as $$
declare
    result text;
begin
    set local role authenticated;
    perform set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}', true);
    result := public.consume_quota('analyses');
    reset role;
    return result;
end $$;
create function pg_temp.b_quota() returns int[]
language sql as $$
    select array[
        (select analyses from public.quota_usage
         where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date),
        (select remaining from public.quota_credits
         where user_id = '00000000-0000-0000-0000-00000000000b' and kind = 'analyses')
    ]
$$;
create function pg_temp.b_job() returns uuid
language sql as $$
    select id from public.analysis_jobs
    where user_id = '00000000-0000-0000-0000-00000000000b' and status = 'running'
$$;

select is(pg_temp.book_as_b(), 'ok', 'B books the last analysis of the day');
select is(
    (select quota_source from public.analysis_jobs where id = pg_temp.b_job()),
    'daily',
    'the running job records where its unit came from'
);
create temp table b_jobs as select pg_temp.b_job() as daily_job, null::uuid as credit_job;
grant select on b_jobs to service_role;
set local role service_role;
select is(public.refund_quota((select daily_job from b_jobs)), false, 'a running job is not refunded');
reset role;
update public.analysis_jobs set status = 'failed' where id = (select daily_job from b_jobs);
set local role service_role;
select is(public.refund_quota((select daily_job from b_jobs)), true, 'a failed job is refunded');
select is(public.refund_quota((select daily_job from b_jobs)), false, 'once only');
reset role;
select is(pg_temp.b_quota(), array[4, 3], 'the unit went back to the day''s quota');

update public.quota_usage set analyses = 5
    where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date;
insert into public.analysis_jobs (user_id, kind, routine_version)
    values ('00000000-0000-0000-0000-00000000000b', 'symptoms', 1);
select is(pg_temp.book_as_b(), 'ok', 'past the day''s quota, B spends a credit');
update b_jobs set credit_job = pg_temp.b_job();
update public.analysis_jobs set status = 'failed' where id = (select credit_job from b_jobs);
set local role service_role;
select is(public.refund_quota((select credit_job from b_jobs)), true, 'the credit job is refunded');
reset role;
select is(pg_temp.b_quota(), array[5, 3], 'the unit went back to the credits');

-- Two refunds so far today: a third passes, a fourth is past the daily cap.
insert into public.analysis_jobs (user_id, kind, routine_version, status, quota_source)
    select '00000000-0000-0000-0000-00000000000b', 'symptoms', 1, 'failed', 'credit'
    from generate_series(1, 2);
create temp table capped as select array_agg(id order by id) as ids from public.analysis_jobs
    where user_id = '00000000-0000-0000-0000-00000000000b' and quota_source is not null
    and status = 'failed';
grant select on capped to service_role;
set local role service_role;
select is(public.refund_quota((select ids[1] from capped)), true, 'a third refund the same day');
select is(public.refund_quota((select ids[2] from capped)), false, 'no fourth refund the same day');
reset role;

-- == the chat: a trial's thread goes with it, a message comes back (TAC-188), on B ====
insert into public.routine_versions (user_id, number)
    values ('00000000-0000-0000-0000-00000000000b', 2);
insert into chat.checkpoints (thread_id, checkpoint_id, checkpoint)
    values ('00000000-0000-0000-0000-00000000000b:2', 'test', '{}');
update public.routine_versions set deleted_at = now()
    where user_id = '00000000-0000-0000-0000-00000000000b' and number = 2;
select is(
    array(select thread_id from chat.checkpoints where thread_id like '00000000-%' order by 1),
    array['00000000-0000-0000-0000-00000000000b:1'],
    'an abandoned trial''s chat thread is purged, the routine''s stays'
);

update public.quota_usage set chat_messages = 5
    where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date;
set local role service_role;
select is(
    array[
        public.refund_chat_message('00000000-0000-0000-0000-00000000000b'),
        public.refund_chat_message('00000000-0000-0000-0000-00000000000b'),
        public.refund_chat_message('00000000-0000-0000-0000-00000000000b'),
        public.refund_chat_message('00000000-0000-0000-0000-00000000000b')
    ],
    array[true, true, true, false],
    'three chat messages come back a day, not a fourth'
);
reset role;
select is(
    (select chat_messages from public.quota_usage
     where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date),
    2,
    'each one off today''s count'
);
update public.quota_usage set chat_messages = 0, chat_refunds = 0
    where user_id = '00000000-0000-0000-0000-00000000000b' and day = current_date;
set local role service_role;
select is(
    public.refund_chat_message('00000000-0000-0000-0000-00000000000b'), false,
    'nothing comes back when nothing was booked'
);
reset role;

select * from finish();
rollback;
