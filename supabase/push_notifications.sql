-- ============================================================================
-- BPHC Cab Pool — Web Push Notifications Setup (Supabase SQL Editor)
-- Safe & idempotent: keeps all existing tables, RLS, and email triggers intact.
-- ============================================================================

create extension if not exists pg_net;

-- 1. Push Subscriptions Table (Zero-Trust User-Isolated Storage)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (char_length(btrim(endpoint)) between 10 and 2048),
  p256dh text not null check (char_length(btrim(p256dh)) between 10 and 512),
  auth text not null check (char_length(btrim(auth)) between 8 and 256),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from anon, public, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

drop policy if exists "Campus students can view their own push subscriptions" on public.push_subscriptions;
create policy "Campus students can view their own push subscriptions"
  on public.push_subscriptions for select to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Campus students can insert their own push subscriptions" on public.push_subscriptions;
create policy "Campus students can insert their own push subscriptions"
  on public.push_subscriptions for insert to authenticated
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Campus students can update their own push subscriptions" on public.push_subscriptions;
create policy "Campus students can update their own push subscriptions"
  on public.push_subscriptions for update to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Campus students can delete their own push subscriptions" on public.push_subscriptions;
create policy "Campus students can delete their own push subscriptions"
  on public.push_subscriptions for delete to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- 2. Push Edge Function Config Placeholders in public.private_email_config
--    (Paste your deployed send-push Edge Function URL & matching PUSH_WEBHOOK_SECRET below
--     or update them directly in Supabase Dashboard -> Table Editor -> private_email_config)
insert into public.private_email_config (key, value) values
  ('push_function_url', 'PASTE_PUSH_FUNCTION_URL_HERE'),
  ('push_webhook_secret', 'PASTE_PUSH_WEBHOOK_SECRET_HERE')
on conflict (key) do nothing;

-- Example update once your send-push Edge Function is deployed:
-- update public.private_email_config
-- set value = 'https://axwmfvbecwczeabpwigk.supabase.co/functions/v1/send-push'
-- where key = 'push_function_url';
--
-- update public.private_email_config
-- set value = 'YOUR_RANDOM_PUSH_WEBHOOK_SECRET'
-- where key = 'push_webhook_secret';

-- 3. pg_net Push Trigger on public.ride_requests (existing email triggers stay untouched)
create or replace function public.notify_push_on_ride_request()
returns trigger
language plpgsql
security definer
set search_path = public, net, extensions, pg_catalog
as $$
declare
  v_event text;
  v_url text;
  v_secret text;
begin
  if tg_op = 'INSERT' then
    v_event := 'request_created';
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'accepted' then
    v_event := 'request_accepted';
  else
    return new;
  end if;

  select btrim(value) into v_url
  from public.private_email_config
  where key = 'push_function_url';

  select btrim(value) into v_secret
  from public.private_email_config
  where key = 'push_webhook_secret';

  if coalesce(v_url, '') = '' or v_url = 'PASTE_PUSH_FUNCTION_URL_HERE' then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'event', v_event,
      'request_id', new.id,
      'ride_id', new.ride_id,
      'requester_id', new.requester_id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', coalesce(v_secret, '')
    ),
    timeout_milliseconds := 10000
  );

  return new;
exception
  when others then
    raise warning 'notify_push_on_ride_request failed: %', sqlerrm;
    return new;
end;
$$;

drop trigger if exists trg_push_on_ride_request on public.ride_requests;
create trigger trg_push_on_ride_request
  after insert or update on public.ride_requests
  for each row
  execute function public.notify_push_on_ride_request();
revoke all on function public.notify_push_on_ride_request() from public, anon, authenticated;
