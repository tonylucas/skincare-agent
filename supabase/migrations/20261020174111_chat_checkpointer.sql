-- The chat moves to CopilotKit (TAC-188): its history is the LangGraph checkpointer's,
-- in a schema of its own, instead of `chat_messages`. The existing messages are not
-- carried over (decided on 19/10): the table goes, with its policy, index and the
-- `products` column. `quota_usage.chat_messages` stays: it is the chat's quota counter.

drop table public.chat_messages;

-- The checkpointer's tables (checkpoints, checkpoint_blobs, checkpoint_writes,
-- checkpoint_migrations) are created by the API itself (`AsyncPostgresSaver.setup()`, on a
-- connection whose search_path is `chat`): they follow the library's own migrations, not
-- ours. Only the server reads them, as postgres: no client role gets anything, not even
-- usage on the schema. Supabase's default privileges cover `public` only.
create schema if not exists chat;
revoke all on schema chat from public, anon, authenticated;

comment on schema chat is
    'LangGraph checkpoints of the chat, one thread per routine version ("<user_id>:<number>"). Server only.';

-- A thread has no foreign key to its version (the checkpointer owns its tables), so a
-- trigger purges it: a trial abandoned (soft delete) or a version deleted, which the
-- account deletion does through the auth.users cascade.
create or replace function private.purge_chat_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    thread text := old.user_id::text || ':' || old.number;
begin
    if tg_op = 'UPDATE' and (new.deleted_at is null or old.deleted_at is not null) then
        return null;
    end if;
    -- Until the API first started on this database, the tables do not exist yet; plpgsql
    -- plans a statement when it first runs it, so a skipped branch never fails.
    if to_regclass('chat.checkpoint_writes') is not null then
        delete from chat.checkpoint_writes where thread_id = thread;
    end if;
    if to_regclass('chat.checkpoint_blobs') is not null then
        delete from chat.checkpoint_blobs where thread_id = thread;
    end if;
    if to_regclass('chat.checkpoints') is not null then
        delete from chat.checkpoints where thread_id = thread;
    end if;
    return null;
end;
$$;

revoke execute on function private.purge_chat_thread() from public, anon, authenticated;

create trigger purge_chat_thread
    after update of deleted_at or delete on public.routine_versions
    for each row execute function private.purge_chat_thread();

-- A chat run that fails on our side, is refused by the model's provider or is stopped
-- by the person keeps nothing and gives its message back (TAC-172). The unit goes back to
-- today's count: one booked on a credit then gives one more message today, worth the
-- same. At most 3 a day per account, like the analyses: a refusal can be provoked by
-- what the person types, and a stop just before the end of an answer would otherwise
-- make every answer free. The service-wide counter is left as is: the model was paid.
alter table public.quota_usage add column chat_refunds integer not null default 0;

comment on column public.quota_usage.chat_refunds is
    'Chat messages given back today (refund_chat_message), 3 at most.';

create or replace function public.refund_chat_message(p_user_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
    -- One statement: checked and written under the row lock, so two refunds racing
    -- cannot pass the cap.
    with given as (
        update public.quota_usage
            set chat_messages = chat_messages - 1, chat_refunds = chat_refunds + 1
            where user_id = p_user_id and day = current_date
              and chat_messages > 0 and chat_refunds < 3
            returning 1
    )
    select exists(select 1 from given);
$$;

comment on function public.refund_chat_message(uuid) is
    'Give back a chat message booked today; true when given, 3 a day per account at most.';

-- Called by the server with the secret key only, like refund_quota.
revoke execute on function public.refund_chat_message(uuid) from public, anon, authenticated;
grant execute on function public.refund_chat_message(uuid) to service_role;
