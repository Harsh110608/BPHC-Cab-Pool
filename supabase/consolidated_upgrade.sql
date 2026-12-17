-- ============================================================================
-- BPHC Cab Pool — Consolidated, Ready-to-Run Supabase SQL Script
-- Architecture: Zero Stored Phone Numbers | Request -> Accept -> 1-on-1 Chat
--               pg_net Email Notifications | Red-Flag Auto-Hide | pg_cron
-- Safe & idempotent: paste and run once in the Supabase SQL Editor.
-- ============================================================================

-- 1. Extensions (pg_cron + pg_net)
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

create extension if not exists pg_net;

-- 2. Remove Legacy Phone / WhatsApp Artifacts
drop function if exists public.request_ride_contact(uuid);
drop function if exists public.reveal_ride_contact(uuid);
drop function if exists public.create_ride_with_contact(
  text, text, text, timestamptz, smallint, smallint, text, text, text
);
drop table if exists public.ride_contacts cascade;
drop table if exists public.contact_reveal_logs cascade;

-- 3. Core Tables
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 50),
  email text not null,
  gender text not null check (gender in ('male', 'female')),
  program_code text not null check (program_code in ('f', 'h', 'p', 'other')),
  admission_year integer not null check (admission_year between 2000 and 2100),
  created_at timestamptz not null default now()
);

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 50),
  origin text not null check (char_length(btrim(origin)) between 2 and 60),
  destination text not null check (
    char_length(btrim(destination)) between 2 and 60
    and origin <> destination
    and lower(btrim(origin)) <> lower(btrim(destination))
  ),
  departure_time timestamptz not null,
  flexibility_mins smallint not null default 60,
  seats_available smallint not null check (seats_available between 1 and 6),
  gender_pref text not null default 'Any' check (gender_pref in ('Any', 'Female Only', 'Male Only')),
  notes text check (notes is null or char_length(notes) <= 200),
  status text not null default 'open' check (status in ('open', 'full')),
  is_hidden boolean not null default false,
  poster_program_code text not null default 'f',
  poster_admission_year integer not null default 2026,
  created_at timestamptz not null default now()
);

alter table public.rides
  add column if not exists is_hidden boolean not null default false,
  add column if not exists poster_program_code text not null default 'f',
  add column if not exists poster_admission_year integer not null default 2026;

alter table public.rides drop constraint if exists rides_poster_program_code_check;
alter table public.rides add constraint rides_poster_program_code_check
  check (poster_program_code in ('f', 'h', 'p', 'other'));

alter table public.rides drop constraint if exists rides_poster_admission_year_check;
alter table public.rides add constraint rides_poster_admission_year_check
  check (poster_admission_year between 2000 and 2100);

alter table public.rides drop constraint if exists rides_flexibility_mins_check;
alter table public.rides add constraint rides_flexibility_mins_check
  check (flexibility_mins in (15, 30, 60, 90, 120));

create table if not exists public.ride_requests (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  requester_name text not null default '',
  requester_year_label text not null default '',
  requester_email text not null default '',
  intro_note text check (intro_note is null or char_length(intro_note) <= 250),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ride_id, requester_id)
);

create table if not exists public.ride_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.ride_requests(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now()
);

create table if not exists public.ride_reports (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  unique (ride_id, reporter_id)
);

-- Locked webhook config table (ZERO policies: accessible only to SECURITY DEFINER triggers)
create table if not exists public.private_email_config (
  key text primary key,
  value text not null
);

-- Anti-spam & anti-email-bombing ledger (ZERO grants/policies: prevents DELETE-to-reset-limit abuse)
create table if not exists public.ride_request_audit (
  id bigint generated always as identity primary key,
  requester_id uuid not null references auth.users(id) on delete cascade,
  ride_id uuid not null references public.rides(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 4. Indexes & Active Route Uniqueness
create index if not exists idx_rides_search
  on public.rides (status, origin, destination, departure_time);

create index if not exists idx_rides_open_departure
  on public.rides (departure_time)
  where status = 'open' and is_hidden = false;

create index if not exists idx_rides_user_departure
  on public.rides (user_id, departure_time desc);

create unique index if not exists idx_rides_unique_active_route_day
  on public.rides (
    user_id,
    lower(btrim(origin)),
    lower(btrim(destination)),
    ((departure_time at time zone 'Asia/Kolkata')::date)
  )
  where status = 'open';

create index if not exists idx_ride_requests_ride_status
  on public.ride_requests (ride_id, status, created_at desc);

create index if not exists idx_ride_requests_requester_time
  on public.ride_requests (requester_id, created_at desc);

create index if not exists idx_ride_messages_request_time
  on public.ride_messages (request_id, created_at asc);

create index if not exists idx_ride_messages_sender_id
  on public.ride_messages (sender_id);

create index if not exists idx_ride_reports_ride_id
  on public.ride_reports (ride_id);

create index if not exists idx_ride_reports_reporter_id
  on public.ride_reports (reporter_id);

create index if not exists idx_ride_request_audit_requester_time
  on public.ride_request_audit (requester_id, created_at desc);

create index if not exists idx_ride_request_audit_requester_ride
  on public.ride_request_audit (requester_id, ride_id);

create index if not exists idx_ride_request_audit_ride_id
  on public.ride_request_audit (ride_id);

-- 5. Campus Verification Helper & Auth Hook (Strict @hyderabad.bits-pilani.ac.in)
create or replace function public.is_campus_student()
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    lower(coalesce(auth.jwt() ->> 'email', '')) like '%@hyderabad.bits-pilani.ac.in'
    and split_part(lower(coalesce(auth.jwt() ->> 'email', '')), '@', 2) = 'hyderabad.bits-pilani.ac.in'
    and split_part(lower(coalesce(auth.jwt() ->> 'email', '')), '@', 1) <> '';
$$;

revoke all on function public.is_campus_student() from public, anon;
grant execute on function public.is_campus_student() to authenticated;

create or replace function public.hook_restrict_campus_email(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_email text;
begin
  v_email := lower(coalesce(event -> 'user' ->> 'email', ''));

  if v_email like '%@hyderabad.bits-pilani.ac.in'
     and split_part(v_email, '@', 2) = 'hyderabad.bits-pilani.ac.in'
     and split_part(v_email, '@', 1) <> '' then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Only @hyderabad.bits-pilani.ac.in Google accounts are allowed.'
    )
  );
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_restrict_campus_email(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_restrict_campus_email(jsonb) from authenticated, anon, public;

-- 6. Dynamic IST Academic Year Helper (Auto-rolls up every August 1st)
create or replace function public.compute_academic_year_rank(
  p_program_code text,
  p_admission_year integer
)
returns smallint
language plpgsql
stable
set search_path = ''
as $$
declare
  v_ist timestamp;
  v_ist_year integer;
  v_ist_month integer;
  v_acad_start integer;
  v_code text;
begin
  v_code := lower(coalesce(p_program_code, 'f'));

  if v_code = 'h' then
    return 6;
  end if;

  if v_code = 'p' then
    return 7;
  end if;

  v_ist := now() at time zone 'Asia/Kolkata';
  v_ist_year := extract(year from v_ist)::integer;
  v_ist_month := extract(month from v_ist)::integer;
  v_acad_start := case when v_ist_month >= 8 then v_ist_year else v_ist_year - 1 end;

  return least(5, greatest(1, v_acad_start - coalesce(p_admission_year, v_acad_start) + 1))::smallint;
end;
$$;

create or replace function public.compute_academic_year_label(
  p_program_code text,
  p_admission_year integer
)
returns text
language sql
stable
set search_path = ''
as $$
  select case public.compute_academic_year_rank(p_program_code, p_admission_year)
    when 1 then '1st Year'
    when 2 then '2nd Year'
    when 3 then '3rd Year'
    when 4 then '4th Year'
    when 5 then '5th Year'
    when 6 then 'PG / M.E.'
    when 7 then 'PhD'
    else 'Student'
  end;
$$;

revoke all on function public.compute_academic_year_rank(text, integer) from public, anon;
grant execute on function public.compute_academic_year_rank(text, integer) to authenticated;

revoke all on function public.compute_academic_year_label(text, integer) from public, anon;
grant execute on function public.compute_academic_year_label(text, integer) to authenticated;

-- 7. Triggers: Identity & Academic Batch Lock, Ride Protection, Anti-Spam Audits, Emails
create or replace function public.enforce_profile_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_jwt_email text;
  v_local text;
  v_match text[];
  v_year integer;
begin
  v_jwt_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  if v_jwt_email = '' then
    raise exception 'Authenticated email required.'
      using errcode = '42501';
  end if;

  -- Bind profile email and BITS batch fields authoritatively from JWT on insert
  new.email := v_jwt_email;
  v_local := split_part(v_jwt_email, '@', 1);
  v_match := regexp_match(substr(v_local, 1, 5), '^([fhp])([0-9]{4})$');

  if v_match is not null then
    v_year := v_match[2]::integer;
    if v_year between 2000 and 2100 then
      new.program_code := v_match[1];
      new.admission_year := v_year;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_before_insert on public.profiles;
create trigger trg_profiles_before_insert
  before insert on public.profiles
  for each row
  execute function public.enforce_profile_insert();
revoke all on function public.enforce_profile_insert() from public, anon, authenticated;

create or replace function public.prevent_profile_identity_tampering()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.gender is distinct from old.gender then
    raise exception 'Gender is locked after profile creation and cannot be changed.'
      using errcode = '42501';
  end if;

  if new.user_id is distinct from old.user_id
     or lower(new.email) is distinct from lower(old.email)
     or new.program_code is distinct from old.program_code
     or new.admission_year is distinct from old.admission_year then
    raise exception 'Profile identity and academic batch fields cannot be modified.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_lock_identity on public.profiles;
create trigger trg_profiles_lock_identity
  before update on public.profiles
  for each row
  execute function public.prevent_profile_identity_tampering();
revoke all on function public.prevent_profile_identity_tampering() from public, anon, authenticated;

create or replace function public.enforce_ride_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_gender text;
  v_active_count integer;
begin
  -- Direct client updates run at trigger depth 1; nested system triggers (report auto-hide) run deeper
  if pg_trigger_depth() = 1 then
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.is_hidden is distinct from old.is_hidden
       or new.created_at is distinct from old.created_at
       or new.poster_program_code is distinct from old.poster_program_code
       or new.poster_admission_year is distinct from old.poster_admission_year then
      raise exception 'Protected ride fields cannot be modified.'
        using errcode = '42501';
    end if;

    select gender into v_profile_gender
    from public.profiles
    where user_id = old.user_id;

    if (v_profile_gender = 'male' and new.gender_pref = 'Female Only')
       or (v_profile_gender = 'female' and new.gender_pref = 'Male Only') then
      raise exception 'Gender preference does not match your profile.'
        using errcode = '42501';
    end if;

    if old.status <> 'open' and new.status = 'open' then
      perform pg_advisory_xact_lock(hashtext(old.user_id::text));
      select count(*)
      into v_active_count
      from public.rides
      where user_id = old.user_id
        and status = 'open'
        and id <> old.id
        and departure_time > now() - interval '2 hours';

      if v_active_count >= 3 then
        raise exception 'Maximum 3 active upcoming rides allowed per student.'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_rides_before_update on public.rides;
create trigger trg_rides_before_update
  before update on public.rides
  for each row
  execute function public.enforce_ride_update_rules();
revoke all on function public.enforce_ride_update_rules() from public, anon, authenticated;

-- Enforce 5 requests/24h anti-spam limit (tamper-proof against withdraw/delete), gender eligibility, and populate verified requester fields
create or replace function public.enforce_ride_request_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_ride record;
  v_daily_count integer;
  v_ride_attempts integer;
begin
  select display_name, email, gender, program_code, admission_year
  into v_profile
  from public.profiles
  where user_id = new.requester_id;

  if not found then
    raise exception 'Please complete your student profile before requesting to join a ride.'
      using errcode = 'P0001';
  end if;

  select user_id, status, is_hidden, departure_time, gender_pref
  into v_ride
  from public.rides
  where id = new.ride_id;

  if not found then
    raise exception 'Ride not found.'
      using errcode = 'P0002';
  end if;

  if v_ride.user_id = new.requester_id then
    raise exception 'You cannot request to join your own ride.'
      using errcode = 'P0001';
  end if;

  if v_ride.status <> 'open' or v_ride.is_hidden or v_ride.departure_time + interval '2 hours' <= now() then
    raise exception 'This ride is no longer accepting requests.'
      using errcode = 'P0001';
  end if;

  if v_ride.gender_pref = 'Female Only' and v_profile.gender <> 'female' then
    raise exception 'This ride is restricted to Female students.'
      using errcode = '42501';
  end if;

  if v_ride.gender_pref = 'Male Only' and v_profile.gender <> 'male' then
    raise exception 'This ride is restricted to Male students.'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(new.requester_id::text));

  select count(*)
  into v_daily_count
  from public.ride_request_audit
  where requester_id = new.requester_id
    and created_at > now() - interval '24 hours';

  if v_daily_count >= 5 then
    raise exception 'Daily ride request limit (5/day) reached to prevent spam. Please try again tomorrow.'
      using errcode = 'P0001';
  end if;

  select count(*)
  into v_ride_attempts
  from public.ride_request_audit
  where requester_id = new.requester_id
    and ride_id = new.ride_id;

  if v_ride_attempts >= 2 then
    raise exception 'You cannot re-request the same ride multiple times.'
      using errcode = 'P0001';
  end if;

  insert into public.ride_request_audit (requester_id, ride_id, created_at)
  values (new.requester_id, new.ride_id, now());

  new.status := 'pending';
  new.requester_name := v_profile.display_name;
  new.requester_email := v_profile.email;
  new.requester_year_label := public.compute_academic_year_label(
    v_profile.program_code,
    v_profile.admission_year
  );
  new.intro_note := nullif(btrim(coalesce(new.intro_note, '')), '');
  new.created_at := now();
  new.updated_at := now();

  return new;
end;
$$;

drop trigger if exists trg_ride_requests_before_insert on public.ride_requests;
create trigger trg_ride_requests_before_insert
  before insert on public.ride_requests
  for each row
  execute function public.enforce_ride_request_rules();
revoke all on function public.enforce_ride_request_rules() from public, anon, authenticated;

create or replace function public.enforce_ride_request_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.ride_id is distinct from old.ride_id
     or new.requester_id is distinct from old.requester_id
     or new.requester_name is distinct from old.requester_name
     or new.requester_email is distinct from old.requester_email
     or new.requester_year_label is distinct from old.requester_year_label
     or new.intro_note is distinct from old.intro_note
     or new.created_at is distinct from old.created_at then
    raise exception 'Only request status can be updated.'
      using errcode = '42501';
  end if;

  if new.status not in ('accepted', 'declined') then
    raise exception 'Status must be accepted or declined.'
      using errcode = '22023';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_ride_requests_before_update on public.ride_requests;
create trigger trg_ride_requests_before_update
  before update on public.ride_requests
  for each row
  execute function public.enforce_ride_request_update();
revoke all on function public.enforce_ride_request_update() from public, anon, authenticated;

-- Protect chat storage & Realtime against flooding
create or replace function public.enforce_ride_message_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chat_count integer;
  v_burst_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.request_id::text));

  select count(*)
  into v_chat_count
  from public.ride_messages
  where request_id = new.request_id;

  if v_chat_count >= 250 then
    raise exception 'Message limit reached for this ride chat.'
      using errcode = 'P0001';
  end if;

  select count(*)
  into v_burst_count
  from public.ride_messages
  where sender_id = new.sender_id
    and created_at > now() - interval '1 minute';

  if v_burst_count >= 20 then
    raise exception 'Sending too fast. Please wait a few seconds before sending more messages.'
      using errcode = 'P0001';
  end if;

  new.message := btrim(new.message);
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_ride_messages_before_insert on public.ride_messages;
create trigger trg_ride_messages_before_insert
  before insert on public.ride_messages
  for each row
  execute function public.enforce_ride_message_rules();
revoke all on function public.enforce_ride_message_rules() from public, anon, authenticated;

-- Anti-abuse rate limit on ride reports (max 5/day per user)
create or replace function public.enforce_ride_report_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_daily_reports integer;
begin
  if not exists (select 1 from public.profiles where user_id = new.reporter_id) then
    raise exception 'Complete your student profile before reporting a ride.'
      using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(new.reporter_id::text));

  select count(*)
  into v_daily_reports
  from public.ride_reports
  where reporter_id = new.reporter_id
    and created_at > now() - interval '24 hours';

  if v_daily_reports >= 5 then
    raise exception 'Daily report limit reached.'
      using errcode = 'P0001';
  end if;

  new.reason := nullif(btrim(coalesce(new.reason, '')), '');
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_ride_reports_before_insert on public.ride_reports;
create trigger trg_ride_reports_before_insert
  before insert on public.ride_reports
  for each row
  execute function public.enforce_ride_report_rules();
revoke all on function public.enforce_ride_report_rules() from public, anon, authenticated;

-- Auto-hide rides once 2 unique students report them
create or replace function public.handle_ride_report_threshold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
begin
  select count(distinct reporter_id)
  into v_report_count
  from public.ride_reports
  where ride_id = new.ride_id;

  if v_report_count >= 2 then
    update public.rides
    set is_hidden = true
    where id = new.ride_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_ride_reports_auto_hide on public.ride_reports;
create trigger trg_ride_reports_auto_hide
  after insert on public.ride_reports
  for each row
  execute function public.handle_ride_report_threshold();
revoke all on function public.handle_ride_report_threshold() from public, anon, authenticated;

-- Automatic Email Notifications via pg_net -> Google Apps Script (Zero secrets in frontend)
create or replace function public.notify_new_ride_request()
returns trigger
language plpgsql
security definer
set search_path = public, net, extensions, pg_catalog
as $$
declare
  v_url text;
  v_secret text;
  v_ride record;
  v_poster_email text;
  v_date_str text;
  v_time_str text;
  v_note_block text;
  v_subject text;
  v_body text;
begin
  select btrim(value) into v_url from public.private_email_config where key = 'apps_script_url';
  select btrim(value) into v_secret from public.private_email_config where key = 'apps_script_secret';

  if coalesce(v_url, '') = '' or v_url = 'PASTE_URL_HERE' then
    return new;
  end if;

  select r.user_id, r.display_name, r.origin, r.destination, r.departure_time
  into v_ride
  from public.rides r
  where r.id = new.ride_id;

  select coalesce(nullif(btrim(u.email), ''), nullif(btrim(p.email), ''))
  into v_poster_email
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id = v_ride.user_id;

  if coalesce(v_poster_email, '') = '' then
    select nullif(btrim(p.email), '') into v_poster_email
    from public.profiles p
    where p.user_id = v_ride.user_id;
  end if;

  if coalesce(v_poster_email, '') = '' then
    return new;
  end if;

  v_date_str := to_char(v_ride.departure_time at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time at time zone 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';
  v_note_block := case
    when nullif(btrim(coalesce(new.intro_note, '')), '') is not null
      then format(E'\nIntro Note: "%s"\n', btrim(new.intro_note))
    else ''
  end;

  v_subject := format(
    '[BPHC Cab Pool] %s wants to join your %s → %s cab',
    new.requester_name,
    v_ride.origin,
    v_ride.destination
  );

  v_body := format(
    E'Hi %s,\n\n%s (%s, %s) requested to join your ride from %s to %s on %s at %s.%s\nIf you are interested, open BPHC Cab Pool to accept and share your phone number in the private chat. If not, you can decline the request.',
    v_ride.display_name,
    new.requester_name,
    new.requester_year_label,
    new.requester_email,
    v_ride.origin,
    v_ride.destination,
    v_date_str,
    v_time_str,
    v_note_block
  );

  perform net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'secret', coalesce(v_secret, ''),
      'to', v_poster_email,
      'subject', v_subject,
      'body', v_body
    ),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 10000
  );

  return new;
exception
  when others then
    raise warning 'notify_new_ride_request failed: %', sqlerrm;
    return new;
end;
$$;

drop trigger if exists trg_notify_new_ride_request on public.ride_requests;
create trigger trg_notify_new_ride_request
  after insert on public.ride_requests
  for each row
  execute function public.notify_new_ride_request();
revoke all on function public.notify_new_ride_request() from public, anon, authenticated;

create or replace function public.notify_request_accepted()
returns trigger
language plpgsql
security definer
set search_path = public, net, extensions, pg_catalog
as $$
declare
  v_url text;
  v_secret text;
  v_ride record;
  v_requester_email text;
  v_date_str text;
  v_time_str text;
  v_subject text;
  v_body text;
begin
  select btrim(value) into v_url from public.private_email_config where key = 'apps_script_url';
  select btrim(value) into v_secret from public.private_email_config where key = 'apps_script_secret';

  if coalesce(v_url, '') = '' or v_url = 'PASTE_URL_HERE' then
    return new;
  end if;

  select r.display_name, r.origin, r.destination, r.departure_time
  into v_ride
  from public.rides r
  where r.id = new.ride_id;

  select coalesce(nullif(btrim(u.email), ''), nullif(btrim(p.email), ''))
  into v_requester_email
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id = new.requester_id;

  if coalesce(v_requester_email, '') = '' then
    select nullif(btrim(p.email), '') into v_requester_email
    from public.profiles p
    where p.user_id = new.requester_id;
  end if;

  if coalesce(v_requester_email, '') = '' then
    return new;
  end if;

  v_date_str := to_char(v_ride.departure_time at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time at time zone 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';

  v_subject := format(
    '[BPHC Cab Pool] Accepted! %s accepted your ride request',
    v_ride.display_name
  );

  v_body := format(
    E'Hi %s,\n\nGood news! %s accepted your request for the %s → %s ride on %s at %s.\n\nOpen BPHC Cab Pool right now to open your private chat and view their message / phone number.',
    new.requester_name,
    v_ride.display_name,
    v_ride.origin,
    v_ride.destination,
    v_date_str,
    v_time_str
  );

  perform net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'secret', coalesce(v_secret, ''),
      'to', v_requester_email,
      'subject', v_subject,
      'body', v_body
    ),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 10000
  );

  return new;
exception
  when others then
    raise warning 'notify_request_accepted failed: %', sqlerrm;
    return new;
end;
$$;

drop trigger if exists trg_notify_request_accepted on public.ride_requests;
create trigger trg_notify_request_accepted
  after update on public.ride_requests
  for each row
  when (old.status = 'pending' and new.status = 'accepted')
  execute function public.notify_request_accepted();
revoke all on function public.notify_request_accepted() from public, anon, authenticated;

-- 8. Row Level Security & Zero-Trust Grants (Every public table has RLS enabled)
alter table public.profiles enable row level security;
alter table public.rides enable row level security;
alter table public.ride_requests enable row level security;
alter table public.ride_messages enable row level security;
alter table public.ride_reports enable row level security;
alter table public.private_email_config enable row level security;
alter table public.ride_request_audit enable row level security;

revoke all on table public.profiles from anon, public, authenticated;
grant select, insert, update on table public.profiles to authenticated;

revoke all on table public.rides from anon, public, authenticated;
grant select, update, delete on table public.rides to authenticated;

revoke all on table public.ride_requests from anon, public, authenticated;
grant select, insert, update, delete on table public.ride_requests to authenticated;

revoke all on table public.ride_messages from anon, public, authenticated;
grant select, insert on table public.ride_messages to authenticated;

revoke all on table public.ride_reports from anon, public, authenticated;
grant select, insert on table public.ride_reports to authenticated;

-- Zero grants & zero policies on private_email_config and ride_request_audit (locked completely)
revoke all on table public.private_email_config from anon, public, authenticated;
revoke all on table public.ride_request_audit from anon, public, authenticated;

-- Non-recursive RLS helper functions (in unexposed private schema, strictly bound to auth.uid())
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

drop function if exists public.is_ride_owner(uuid);
drop function if exists public.has_requested_ride(uuid);

create or replace function private.is_ride_owner(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rides r
    where r.id = p_ride_id
      and r.user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_ride_owner(uuid) from public, anon;
grant execute on function private.is_ride_owner(uuid) to authenticated;

create or replace function private.has_requested_ride(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ride_requests req
    where req.ride_id = p_ride_id
      and req.requester_id = (select auth.uid())
  );
$$;

revoke all on function private.has_requested_ride(uuid) from public, anon;
grant execute on function private.has_requested_ride(uuid) to authenticated;

-- Profiles RLS
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated
  with check (
    (select public.is_campus_student())
    and (select auth.uid()) = user_id
    and lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- Rides RLS
drop policy if exists "Campus students can view rides" on public.rides;
drop policy if exists "Campus students can view gender-eligible rides" on public.rides;
create policy "Campus students can view gender-eligible rides"
  on public.rides for select to authenticated
  using (
    (select public.is_campus_student())
    and (
      (select auth.uid()) = user_id
      or (
        is_hidden = false
        and departure_time + interval '2 hours' > now()
        and (
          status = 'open'
          or private.has_requested_ride(id)
        )
        and (
          gender_pref = 'Any'
          or (
            gender_pref = 'Female Only'
            and exists (
              select 1 from public.profiles p
              where p.user_id = (select auth.uid()) and p.gender = 'female'
            )
          )
          or (
            gender_pref = 'Male Only'
            and exists (
              select 1 from public.profiles p
              where p.user_id = (select auth.uid()) and p.gender = 'male'
            )
          )
        )
      )
    )
  );

drop policy if exists "Owners can update their rides" on public.rides;
create policy "Owners can update their rides"
  on public.rides for update to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Owners can delete their rides" on public.rides;
create policy "Owners can delete their rides"
  on public.rides for delete to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- Ride Requests RLS
drop policy if exists "Requester or poster can view requests" on public.ride_requests;
create policy "Requester or poster can view requests"
  on public.ride_requests for select to authenticated
  using (
    (select public.is_campus_student())
    and (
      (select auth.uid()) = requester_id
      or private.is_ride_owner(ride_id)
    )
  );

drop policy if exists "Students can request to join eligible rides" on public.ride_requests;
create policy "Students can request to join eligible rides"
  on public.ride_requests for insert to authenticated
  with check (
    (select public.is_campus_student())
    and (select auth.uid()) = requester_id
    and exists (
      select 1 from public.rides r
      where r.id = ride_id
        and r.user_id <> (select auth.uid())
        and r.status = 'open'
        and r.is_hidden = false
        and r.departure_time + interval '2 hours' > now()
        and (
          r.gender_pref = 'Any'
          or (
            r.gender_pref = 'Female Only'
            and exists (
              select 1 from public.profiles p
              where p.user_id = (select auth.uid()) and p.gender = 'female'
            )
          )
          or (
            r.gender_pref = 'Male Only'
            and exists (
              select 1 from public.profiles p
              where p.user_id = (select auth.uid()) and p.gender = 'male'
            )
          )
        )
    )
  );

drop policy if exists "Ride posters can accept or decline requests" on public.ride_requests;
create policy "Ride posters can accept or decline requests"
  on public.ride_requests for update to authenticated
  using (
    (select public.is_campus_student())
    and private.is_ride_owner(ride_id)
  )
  with check (
    (select public.is_campus_student())
    and status in ('accepted', 'declined')
    and private.is_ride_owner(ride_id)
  );

drop policy if exists "Requesters can withdraw pending requests" on public.ride_requests;
create policy "Requesters can withdraw pending requests"
  on public.ride_requests for delete to authenticated
  using (
    (select public.is_campus_student())
    and (select auth.uid()) = requester_id
    and status = 'pending'
  );

-- Ride Messages RLS (ONLY poster and accepted requester when status = 'accepted')
drop policy if exists "Accepted chat participants can read messages" on public.ride_messages;
create policy "Accepted chat participants can read messages"
  on public.ride_messages for select to authenticated
  using (
    (select public.is_campus_student())
    and exists (
      select 1
      from public.ride_requests req
      join public.rides r on r.id = req.ride_id
      where req.id = request_id
        and req.status = 'accepted'
        and (
          (select auth.uid()) = req.requester_id
          or (select auth.uid()) = r.user_id
        )
    )
  );

drop policy if exists "Accepted chat participants can send messages" on public.ride_messages;
create policy "Accepted chat participants can send messages"
  on public.ride_messages for insert to authenticated
  with check (
    (select public.is_campus_student())
    and (select auth.uid()) = sender_id
    and exists (
      select 1
      from public.ride_requests req
      join public.rides r on r.id = req.ride_id
      where req.id = request_id
        and req.status = 'accepted'
        and r.departure_time + interval '2 hours' > now()
        and (
          (select auth.uid()) = req.requester_id
          or (select auth.uid()) = r.user_id
        )
    )
  );

-- Ride Reports RLS
drop policy if exists "Reporters can view their own reports" on public.ride_reports;
create policy "Reporters can view their own reports"
  on public.ride_reports for select to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = reporter_id);

drop policy if exists "Students can report other users rides" on public.ride_reports;
create policy "Students can report other users rides"
  on public.ride_reports for insert to authenticated
  with check (
    (select public.is_campus_student())
    and (select auth.uid()) = reporter_id
    and exists (
      select 1 from public.rides r
      where r.id = ride_id and r.user_id <> (select auth.uid())
    )
  );

-- Enable Supabase Realtime on ride_messages
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ride_messages'
  ) then
    alter publication supabase_realtime add table public.ride_messages;
  end if;
end;
$$;

-- 9. Hardened RPCs (Zero Phone Numbers)
create or replace function public.create_ride(
  p_display_name text,
  p_origin text,
  p_destination text,
  p_departure_time timestamptz,
  p_flexibility_mins smallint,
  p_seats_available smallint,
  p_gender_pref text,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile record;
  v_active_count integer;
  v_ride_id uuid;
  v_display_name text;
  v_origin text;
  v_destination text;
  v_gender_pref text;
  v_notes text;
begin
  v_user_id := auth.uid();

  if v_user_id is null or not public.is_campus_student() then
    raise exception 'Unauthorized: Only @hyderabad.bits-pilani.ac.in students can post rides.'
      using errcode = '42501';
  end if;

  select display_name, gender, program_code, admission_year
  into v_profile
  from public.profiles
  where user_id = v_user_id;

  if not found then
    raise exception 'Please complete your student profile before posting a ride.'
      using errcode = 'P0001';
  end if;

  if p_departure_time is null or p_departure_time <= now() - interval '5 minutes' then
    raise exception 'Departure time must be in the future (IST).'
      using errcode = '22023';
  end if;

  v_display_name := coalesce(nullif(btrim(coalesce(p_display_name, '')), ''), v_profile.display_name);
  v_origin := btrim(coalesce(p_origin, ''));
  v_destination := btrim(coalesce(p_destination, ''));
  v_gender_pref := coalesce(nullif(btrim(coalesce(p_gender_pref, '')), ''), 'Any');
  v_notes := nullif(btrim(coalesce(p_notes, '')), '');

  if v_profile.gender = 'male' and v_gender_pref = 'Female Only' then
    raise exception 'Male profiles cannot post Female Only rides.'
      using errcode = '42501';
  end if;

  if v_profile.gender = 'female' and v_gender_pref = 'Male Only' then
    raise exception 'Female profiles cannot post Male Only rides.'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text));

  select count(*)
  into v_active_count
  from public.rides
  where user_id = v_user_id
    and status = 'open'
    and departure_time > now() - interval '2 hours';

  if v_active_count >= 3 then
    raise exception 'Maximum 3 active upcoming rides allowed per student. Please mark a ride full or delete one in My Rides.'
      using errcode = 'P0001';
  end if;

  insert into public.rides (
    user_id,
    display_name,
    origin,
    destination,
    departure_time,
    flexibility_mins,
    seats_available,
    gender_pref,
    notes,
    status,
    is_hidden,
    poster_program_code,
    poster_admission_year
  )
  values (
    v_user_id,
    v_display_name,
    v_origin,
    v_destination,
    p_departure_time,
    coalesce(p_flexibility_mins, 60),
    p_seats_available,
    v_gender_pref,
    v_notes,
    'open',
    false,
    v_profile.program_code,
    v_profile.admission_year
  )
  returning id into v_ride_id;

  return v_ride_id;
end;
$$;

revoke all on function public.create_ride(
  text, text, text, timestamptz, smallint, smallint, text, text
) from public, anon;

grant execute on function public.create_ride(
  text, text, text, timestamptz, smallint, smallint, text, text
) to authenticated;

create or replace function public.search_rides(
  p_origin text default null,
  p_destination text default null,
  p_min_time timestamptz default null,
  p_max_time timestamptz default null,
  p_gender_pref text default null,
  p_year_filter text default 'all',
  p_sort_mode text default 'same_year',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  user_id uuid,
  display_name text,
  origin text,
  destination text,
  departure_time timestamptz,
  flexibility_mins smallint,
  seats_available smallint,
  gender_pref text,
  notes text,
  status text,
  created_at timestamptz,
  poster_program_code text,
  poster_admission_year integer,
  poster_year_rank smallint,
  poster_year_label text,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_my_rank smallint;
  v_min_effective timestamptz;
begin
  select public.compute_academic_year_rank(p.program_code, p.admission_year)
  into v_my_rank
  from public.profiles p
  where p.user_id = auth.uid();

  v_min_effective := greatest(
    now() - interval '2 hours',
    coalesce(p_min_time, '-infinity'::timestamptz)
  );

  return query
  with filtered as (
    select
      r.id,
      r.user_id,
      r.display_name,
      r.origin,
      r.destination,
      r.departure_time,
      r.flexibility_mins,
      r.seats_available,
      r.gender_pref,
      r.notes,
      r.status,
      r.created_at,
      r.poster_program_code,
      r.poster_admission_year,
      public.compute_academic_year_rank(r.poster_program_code, r.poster_admission_year) as yr_rank,
      public.compute_academic_year_label(r.poster_program_code, r.poster_admission_year) as yr_label
    from public.rides r
    where r.status = 'open'
      and r.is_hidden = false
      and r.departure_time > v_min_effective
      and (p_max_time is null or r.departure_time <= p_max_time)
      and (nullif(btrim(coalesce(p_origin, '')), '') is null or r.origin ilike '%' || replace(replace(replace(btrim(p_origin), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\')
      and (nullif(btrim(coalesce(p_destination, '')), '') is null or r.destination ilike '%' || replace(replace(replace(btrim(p_destination), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\')
      and (coalesce(nullif(btrim(p_gender_pref), ''), 'All') = 'All' or r.gender_pref = p_gender_pref)
  ),
  year_filtered as (
    select *
    from filtered f
    where
      coalesce(nullif(p_year_filter, ''), 'all') = 'all'
      or (p_year_filter = 'my_year' and v_my_rank is not null and f.yr_rank = v_my_rank)
      or (p_year_filter in ('1', '2', '3', '4', '5') and f.yr_rank = p_year_filter::smallint)
      or (p_year_filter = 'pg_phd' and f.yr_rank in (6, 7))
  )
  select
    yf.id,
    yf.user_id,
    yf.display_name,
    yf.origin,
    yf.destination,
    yf.departure_time,
    yf.flexibility_mins,
    yf.seats_available,
    yf.gender_pref,
    yf.notes,
    yf.status,
    yf.created_at,
    yf.poster_program_code,
    yf.poster_admission_year,
    yf.yr_rank as poster_year_rank,
    yf.yr_label as poster_year_label,
    count(*) over () as total_count
  from year_filtered yf
  order by
    case
      when coalesce(p_sort_mode, 'same_year') = 'same_year' and v_my_rank is not null and yf.yr_rank = v_my_rank then 0
      when coalesce(p_sort_mode, 'same_year') = 'same_year' and v_my_rank is not null then 1
      else 0
    end asc,
    case
      when coalesce(p_sort_mode, 'same_year') = 'same_year' and v_my_rank is not null then abs(yf.yr_rank - v_my_rank)
      else 0
    end asc,
    yf.departure_time asc
  limit least(50, greatest(1, coalesce(p_limit, 25)))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.search_rides(
  text, text, timestamptz, timestamptz, text, text, text, integer, integer
) from public, anon;

grant execute on function public.search_rides(
  text, text, timestamptz, timestamptz, text, text, text, integer, integer
) to authenticated;

-- 10. Automated Expiration & pg_cron Cleanup Jobs
create or replace function public.purge_expired_rides()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Cascades to public.ride_requests, public.ride_messages, and public.ride_reports
  delete from public.rides
  where departure_time + interval '2 hours' < now();

  -- Remove anti-spam ledger rows older than 48 hours
  delete from public.ride_request_audit
  where created_at < now() - interval '48 hours';
end;
$$;

revoke all on function public.purge_expired_rides() from public, anon, authenticated;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where jobname in (
      'purge-expired-rides-daily',
      'purge-expired-rides-hourly',
      'purge-cron-history-weekly'
    )
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

select cron.schedule(
  'purge-expired-rides-hourly',
  '0 * * * *',
  $$select public.purge_expired_rides();$$
);

select cron.schedule(
  'purge-cron-history-weekly',
  '0 4 * * 0',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days';$$
);

-- ============================================================================
-- 11. EMAIL WEBHOOK PLACEHOLDERS (Replace values in Supabase Table Editor or SQL)
-- ============================================================================
insert into public.private_email_config (key, value) values
  ('apps_script_url', 'PASTE_URL_HERE'),
  ('apps_script_secret', 'PASTE_SECRET_HERE')
on conflict (key) do nothing;

-- ============================================================================
-- 12. DIAGNOSTIC QUERY (Run in SQL Editor after testing a request to verify pg_net)
-- ============================================================================
-- SELECT status_code, error_msg, left(content, 200) FROM net._http_response ORDER BY created DESC LIMIT 5;
