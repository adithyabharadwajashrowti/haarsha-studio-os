-- 0014: each new chat message wakes the chat-push Edge Function (phone notifications through Firebase).
-- The shared password lives in Supabase's encrypted vault ('chat_push_secret') and in the function's secret CHAT_PUSH_SECRET.
-- The call is sent in the background (pg_net): a failed call never stops a message being saved; the queue keeps it.
create extension if not exists pg_net with schema extensions;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'chat_push_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'chat_push_secret', 'Shared with the chat-push Edge Function (CHAT_PUSH_SECRET)');
  end if;
end $$;

create or replace function public.chat_push_wake() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'chat_push_secret';
  if s is not null then
    perform net.http_post(
      url := 'https://ryfivuxwpicyznyfgjka.supabase.co/functions/v1/chat-push',
      headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', s),
      body := '{}'::jsonb, timeout_milliseconds := 10000);
  end if;
  return null;
exception when others then
  return null;   -- never block the message; the queue row stays for the next call
end $$;
revoke execute on function public.chat_push_wake() from public, anon, authenticated;
drop trigger if exists chat_push_wake on public.chat_push_queue;
create trigger chat_push_wake after insert on public.chat_push_queue for each statement execute function public.chat_push_wake();

-- UNDO: drop trigger if exists chat_push_wake on public.chat_push_queue; drop function if exists public.chat_push_wake();
--       delete from vault.secrets where name = 'chat_push_secret';

-- 0014b (applied with it): the chat-push function checks the password against the vault, so it is never copied anywhere.
create or replace function public.chat_push_secret_ok(p text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select length(p) = 64 and decrypted_secret = p from vault.decrypted_secrets where name = 'chat_push_secret'), false);
$$;
revoke execute on function public.chat_push_secret_ok(text) from public, anon, authenticated;
grant execute on function public.chat_push_secret_ok(text) to service_role;
-- UNDO 0014b: drop function if exists public.chat_push_secret_ok(text);
