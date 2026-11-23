-- 10 chat questions a day per account instead of 30: enough for a routine's follow-up,
-- and a third of the bill an account can run up. The service-wide ceiling stays at 1000.
-- Editable from the dashboard too; kept here so the repository says what runs.
update public.quota_limits set per_user = 10 where kind = 'chat_messages';
