-- ============================================================================
-- BPHC Cab Pool — Consolidated, Ready-to-Run Supabase SQL Script
-- Includes: Tables, Profiles & Gender Lock, Dynamic August 1st Year Roll-up,
-- RLS Policies, Duplicate Prevention Unique Index, Hardened RPCs, & pg_cron.
-- Safe & idempotent: can be pasted and run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Enable pg_cron extension
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

-- 2. Base Tables (rides, ride_contacts, contact_reveal_logs, profiles)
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
  poster_program_code text not null default 'f',
  poster_admission_year integer not null default 2026,
  created_at timestamptz not null default now()
);

alter table public.rides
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

create table if not exists public.ride_contacts (
  ride_id uuid primary key references public.rides(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  whatsapp_number text not null check (whatsapp_number ~ '^[6-9][0-9]{9}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.contact_reveal_logs (
  id bigint generated always as identity primary key,
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  ride_id uuid not null references public.rides(id) on delete cascade,
  requester_name text not null default '',
  requester_email text not null default '',
  requester_year_label text not null default '',
  created_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contact_reveal_logs' and column_name = 'viewer_id'
  ) then
    alter table public.contact_reveal_logs rename column viewer_id to requester_user_id;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contact_reveal_logs' and column_name = 'revealed_at'
  ) then
    alter table public.contact_reveal_logs rename column revealed_at to created_at;
  end if;
end;
$$;

alter table public.contact_reveal_logs
  add column if not exists requester_name text not null default '',
  add column if not exists requester_email text not null default '',
  add column if not exists requester_year_label text not null default '';

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 50),
  email text not null,
  gender text not null check (gender in ('male', 'female')),
  program_code text not null check (program_code in ('f', 'h', 'p', 'other')),
  admission_year integer not null check (admission_year between 2000 and 2100),
  created_at timestamptz not null default now()
);

-- 3. Indexes & Active Route Duplicate Prevention (23505)
create index if not exists idx_rides_search
  on public.rides (status, origin, destination, departure_time);

create index if not exists idx_rides_open_departure
  on public.rides (departure_time)
  where status = 'open';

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

create index if not exists idx_ride_contacts_user_id
  on public.ride_contacts (user_id);

drop index if exists idx_contact_reveal_logs_viewer_time;
drop index if exists idx_contact_reveal_logs_viewer_ride;

create index if not exists idx_contact_reveal_logs_requester_time
  on public.contact_reveal_logs (requester_user_id, created_at desc);

create index if not exists idx_contact_reveal_logs_requester_ride
  on public.contact_reveal_logs (requester_user_id, ride_id);

create index if not exists idx_contact_reveal_logs_ride_created
  on public.contact_reveal_logs (ride_id, created_at desc);

-- 4. Gender Lock Trigger on public.profiles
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
     or lower(new.email) is distinct from lower(old.email) then
    raise exception 'Profile identity fields cannot be modified.'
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

-- 5. Campus Session Helper & Auth Hook (Strict @hyderabad.bits-pilani.ac.in)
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

-- 7. Zero-Trust Table Privileges & RLS Policies
alter table public.rides enable row level security;
alter table public.ride_contacts enable row level security;
alter table public.contact_reveal_logs enable row level security;
alter table public.profiles enable row level security;

revoke all on table public.rides from anon, public, authenticated;
grant select, update, delete on table public.rides to authenticated;

revoke all on table public.ride_contacts from anon, public, authenticated;

revoke all on table public.contact_reveal_logs from anon, public, authenticated;
grant select on table public.contact_reveal_logs to authenticated;

revoke all on table public.profiles from anon, public, authenticated;
grant select, insert, update on table public.profiles to authenticated;

-- Profiles RLS (users only read/write their own profile; gender locked via trigger)
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (
    (select public.is_campus_student())
    and (select auth.uid()) = user_id
    and lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- Rides RLS (strict gender preference enforcement)
drop policy if exists "Campus students can view rides" on public.rides;
drop policy if exists "Campus students can view gender-eligible rides" on public.rides;
create policy "Campus students can view gender-eligible rides"
  on public.rides
  for select
  to authenticated
  using (
    (select public.is_campus_student())
    and (
      (select auth.uid()) = user_id
      or gender_pref = 'Any'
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
  );

drop policy if exists "Owners can update their rides" on public.rides;
create policy "Owners can update their rides"
  on public.rides
  for update
  to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id)
  with check ((select public.is_campus_student()) and (select auth.uid()) = user_id);

drop policy if exists "Owners can delete their rides" on public.rides;
create policy "Owners can delete their rides"
  on public.rides
  for delete
  to authenticated
  using ((select public.is_campus_student()) and (select auth.uid()) = user_id);

-- Ride Contacts RLS (deny-all; accessed exclusively via SECURITY DEFINER RPCs)
drop policy if exists "No direct access to ride contacts" on public.ride_contacts;
create policy "No direct access to ride contacts"
  on public.ride_contacts
  for all
  to authenticated, anon
  using (false)
  with check (false);

-- Contact Reveal Logs RLS (owners can inspect who reached out on their own rides)
drop policy if exists "No direct access to reveal logs" on public.contact_reveal_logs;
drop policy if exists "Owners can view contact logs for their rides" on public.contact_reveal_logs;
create policy "Owners can view contact logs for their rides"
  on public.contact_reveal_logs
  for select
  to authenticated
  using (
    (select public.is_campus_student())
    and exists (
      select 1
      from public.rides r
      where r.id = ride_id
        and r.user_id = (select auth.uid())
    )
  );

-- 8. Hardened RPCs
create or replace function public.create_ride_with_contact(
  p_display_name text,
  p_origin text,
  p_destination text,
  p_departure_time timestamptz,
  p_flexibility_mins smallint,
  p_seats_available smallint,
  p_gender_pref text,
  p_notes text,
  p_whatsapp_number text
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
  v_whatsapp text;
begin
  v_user_id := auth.uid();

  if v_user_id is null or not public.is_campus_student() then
    raise exception 'Unauthorized: Verified campus session required.'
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
  v_whatsapp := btrim(coalesce(p_whatsapp_number, ''));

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
    v_profile.program_code,
    v_profile.admission_year
  )
  returning id into v_ride_id;

  insert into public.ride_contacts (
    ride_id,
    user_id,
    whatsapp_number
  )
  values (
    v_ride_id,
    v_user_id,
    v_whatsapp
  );

  return v_ride_id;
end;
$$;

revoke all on function public.create_ride_with_contact(
  text, text, text, timestamptz, smallint, smallint, text, text, text
) from public, anon;

grant execute on function public.create_ride_with_contact(
  text, text, text, timestamptz, smallint, smallint, text, text, text
) to authenticated;

drop function if exists public.reveal_ride_contact(uuid);

create or replace function public.request_ride_contact(p_ride_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_requester record;
  v_ride record;
  v_requester_year_label text;
  v_already_contacted boolean;
  v_daily_count integer;
begin
  v_user_id := auth.uid();

  if v_user_id is null or not public.is_campus_student() then
    raise exception 'Unauthorized: Verified campus session required.'
      using errcode = '42501';
  end if;

  if p_ride_id is null then
    raise exception 'Ride ID is required.'
      using errcode = '22023';
  end if;

  select display_name, email, gender, program_code, admission_year
  into v_requester
  from public.profiles
  where user_id = v_user_id;

  if not found then
    raise exception 'Please complete your student profile first.'
      using errcode = 'P0001';
  end if;

  select
    r.user_id,
    r.display_name as poster_name,
    r.origin,
    r.destination,
    r.departure_time,
    r.gender_pref,
    r.status,
    rc.whatsapp_number
  into v_ride
  from public.rides r
  join public.ride_contacts rc on rc.ride_id = r.id
  where r.id = p_ride_id;

  if not found then
    raise exception 'Ride not found.'
      using errcode = 'P0002';
  end if;

  if (v_ride.user_id <> v_user_id and v_ride.status <> 'open')
     or v_ride.departure_time + interval '2 hours' <= now() then
    raise exception 'This ride is already marked full or has expired.'
      using errcode = 'P0001';
  end if;

  if v_ride.gender_pref = 'Female Only' and v_requester.gender <> 'female' then
    raise exception 'This ride is restricted to Female students.'
      using errcode = '42501';
  end if;

  if v_ride.gender_pref = 'Male Only' and v_requester.gender <> 'male' then
    raise exception 'This ride is restricted to Male students.'
      using errcode = '42501';
  end if;

  v_requester_year_label := public.compute_academic_year_label(
    v_requester.program_code,
    v_requester.admission_year
  );

  if v_ride.user_id <> v_user_id then
    perform pg_advisory_xact_lock(hashtext(v_user_id::text));

    select exists (
      select 1
      from public.contact_reveal_logs
      where requester_user_id = v_user_id
        and ride_id = p_ride_id
        and created_at > now() - interval '24 hours'
    )
    into v_already_contacted;

    if not v_already_contacted then
      select count(distinct ride_id)
      into v_daily_count
      from public.contact_reveal_logs
      where requester_user_id = v_user_id
        and created_at > now() - interval '24 hours';

      if v_daily_count >= 5 then
        raise exception 'Daily WhatsApp contact limit (5 rides/day) reached to protect student privacy. Please try again tomorrow.'
          using errcode = 'P0001';
      end if;

      insert into public.contact_reveal_logs (
        ride_id,
        requester_user_id,
        requester_name,
        requester_email,
        requester_year_label
      )
      values (
        p_ride_id,
        v_user_id,
        v_requester.display_name,
        v_requester.email,
        v_requester_year_label
      );
    end if;
  end if;

  return jsonb_build_object(
    'whatsapp_number', v_ride.whatsapp_number,
    'poster_name', v_ride.poster_name,
    'origin', v_ride.origin,
    'destination', v_ride.destination,
    'departure_time', v_ride.departure_time,
    'requester_name', v_requester.display_name,
    'requester_year_label', v_requester_year_label
  );
end;
$$;

revoke all on function public.request_ride_contact(uuid) from public, anon;
grant execute on function public.request_ride_contact(uuid) to authenticated;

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
      and r.departure_time > v_min_effective
      and (p_max_time is null or r.departure_time <= p_max_time)
      and (nullif(btrim(coalesce(p_origin, '')), '') is null or r.origin ilike '%' || btrim(p_origin) || '%')
      and (nullif(btrim(coalesce(p_destination, '')), '') is null or r.destination ilike '%' || btrim(p_destination) || '%')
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

-- 9. Automated Cleanup & pg_cron Jobs
create or replace function public.purge_expired_rides()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rides
  where departure_time + interval '2 hours' < now();

  delete from public.contact_reveal_logs
  where created_at < now() - interval '30 days';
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
