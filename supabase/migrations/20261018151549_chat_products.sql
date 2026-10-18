-- Products the chat proposed in an answer (TAC-186), by the name of their sheet in
-- `products`: the front shows an "Ajouter" button for each. Additive with a default: the
-- API in production neither reads nor writes it, older messages read as proposing none.
-- No grant to add: the table-level select of `authenticated` covers a new column.
alter table public.chat_messages
    add column products text[] not null default '{}';
