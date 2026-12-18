-- ============================================================================
-- BPHC Cab Pool — Persistent In-App Notification History & Auto-Expiry Cleanup
-- Safe & idempotent: keeps existing email triggers, push triggers, and RLS intact.
-- Paste and run once in the Supabase SQL Editor.
-- ============================================================================

-- 1. Notifications Table
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ride_id uuid not null references public.rides(id) on delete cascade,
  request_id uuid references public.ride_requests(id) on delete cascade,
  type text not null check (type in ('request_created', 'request_accepted')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 400),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_ride_id
  on public.notifications (ride_id);

create index if not exists idx_notifications_request_id
  on public.notifications (request_id);

-- 2. Strict RLS (Users can only read, mark-read, or delete their own notifications; ZERO client inserts)
alter table public.notifications enable row level security;

revoke all on table public.notifications from anon, public, authenticated;
grant select, update, delete on table public.notifications to authenticated;

drop policy if exists "Campus students can view their own notifications" on public.notifications;
create policy "Campus students can view their own notifications"
  on public.notifications for select to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Campus students can update their own notifications" on public.notifications;
create policy "Campus students can update their own notifications"
  on public.notifications for update to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Campus students can delete their own notifications" on public.notifications;
create policy "Campus students can delete their own notifications"
  on public.notifications for delete to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- Lock immutable columns on notification updates so clients can only toggle is_read
create or replace function public.enforce_notification_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.ride_id is distinct from old.ride_id
     or new.request_id is distinct from old.request_id
     or new.type is distinct from old.type
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.created_at is distinct from old.created_at then
    raise exception 'Only notification read state can be updated.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notifications_before_update on public.notifications;
create trigger trg_notifications_before_update
  before update on public.notifications
  for each row
  execute function public.enforce_notification_update_rules();
revoke all on function public.enforce_notification_update_rules() from public, anon, authenticated;

-- Enable Supabase Realtime on public.notifications
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- 3. Trigger on public.ride_requests to record persistent notifications
create or replace function public.record_notification_on_ride_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ride record;
  v_requester_name text;
begin
  select r.user_id, r.display_name, r.origin, r.destination
  into v_ride
  from public.rides r
  where r.id = new.ride_id;

  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_requester_name := coalesce(nullif(btrim(new.requester_name), ''), 'A BPHC student');

    insert into public.notifications (
      user_id,
      ride_id,
      request_id,
      type,
      title,
      body,
      is_read,
      created_at
    )
    values (
      v_ride.user_id,
      new.ride_id,
      new.id,
      'request_created',
      'New Cab Join Request',
      format(
        '%s requested to join your ride from %s to %s',
        v_requester_name,
        v_ride.origin,
        v_ride.destination
      ),
      false,
      now()
    );
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'accepted' then
    insert into public.notifications (
      user_id,
      ride_id,
      request_id,
      type,
      title,
      body,
      is_read,
      created_at
    )
    values (
      new.requester_id,
      new.ride_id,
      new.id,
      'request_accepted',
      'Ride Request Accepted!',
      format(
        '%s accepted your request for %s → %s',
        v_ride.display_name,
        v_ride.origin,
        v_ride.destination
      ),
      false,
      now()
    );
  end if;

  return new;
exception
  when others then
    raise warning 'record_notification_on_ride_request failed: %', sqlerrm;
    return new;
end;
$$;

drop trigger if exists trg_record_notification_on_ride_request on public.ride_requests;
create trigger trg_record_notification_on_ride_request
  after insert or update on public.ride_requests
  for each row
  execute function public.record_notification_on_ride_request();
revoke all on function public.record_notification_on_ride_request() from public, anon, authenticated;

-- 4. Auto-Expiry Cleanup Function + pg_cron Job
create or replace function public.purge_expired_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  using public.rides r
  where n.ride_id = r.id
    and (
      r.departure_time + greatest(
        interval '2 hours',
        make_interval(mins => coalesce(r.flexibility_mins, 60)::integer)
      )
    ) < now();
end;
$$;

revoke all on function public.purge_expired_notifications() from public, anon, authenticated;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where jobname = 'purge-expired-notifications-hourly'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

select cron.schedule(
  'purge-expired-notifications-hourly',
  '15 * * * *',
  $$select public.purge_expired_notifications();$$
);
