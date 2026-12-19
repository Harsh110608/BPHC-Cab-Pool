-- Relax flexibility_mins (15..360 mins = up to 6 hrs) and seats_available (1..15 co-travelers)
-- Idempotent migration script for BPHC Cab Pool.

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'rides'
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) ILIKE '%flexibility_mins%'
        OR pg_get_constraintdef(c.oid) ILIKE '%seats_available%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.rides DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.rides
  ADD CONSTRAINT rides_flexibility_mins_check CHECK (flexibility_mins BETWEEN 15 AND 360),
  ADD CONSTRAINT rides_seats_available_check CHECK (seats_available BETWEEN 1 AND 15);

CREATE OR REPLACE FUNCTION public.create_ride(
  p_display_name text,
  p_origin text,
  p_destination text,
  p_departure_time timestamp with time zone,
  p_flexibility_mins smallint,
  p_seats_available smallint,
  p_gender_pref text,
  p_notes text
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid;
  v_profile record;
  v_active_count integer;
  v_daily_posts integer;
  v_ride_id uuid;
  v_display_name text;
  v_origin text;
  v_destination text;
  v_gender_pref text;
  v_notes text;
  v_flexibility_mins smallint;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL OR NOT public.is_campus_student() THEN
    RAISE EXCEPTION 'Unauthorized: Only @hyderabad.bits-pilani.ac.in students can post rides.'
      USING errcode = '42501';
  END IF;

  SELECT display_name, gender, program_code, admission_year
  INTO v_profile
  FROM public.profiles
  WHERE user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Please complete your student profile before posting a ride.'
      USING errcode = 'P0001';
  END IF;

  IF p_departure_time IS NULL OR p_departure_time <= now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'Departure time must be in the future (IST).'
      USING errcode = '22023';
  END IF;

  IF (p_departure_time AT TIME ZONE 'Asia/Kolkata')::date > ((now() AT TIME ZONE 'Asia/Kolkata')::date + interval '3 months')::date THEN
    RAISE EXCEPTION 'Rides can be posted at most 3 months in advance.'
      USING errcode = '22023';
  END IF;

  v_flexibility_mins := coalesce(p_flexibility_mins, 60);
  IF v_flexibility_mins < 15 OR v_flexibility_mins > 360 THEN
    RAISE EXCEPTION 'Time flexibility must be between 15 minutes and 6 hours.'
      USING errcode = '22023';
  END IF;

  IF p_seats_available IS NULL OR p_seats_available < 1 OR p_seats_available > 15 THEN
    RAISE EXCEPTION 'Co-travelers needed must be between 1 and 15.'
      USING errcode = '22023';
  END IF;

  v_display_name := v_profile.display_name;
  v_origin := btrim(regexp_replace(coalesce(p_origin, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_destination := btrim(regexp_replace(coalesce(p_destination, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_gender_pref := coalesce(nullif(btrim(coalesce(p_gender_pref, '')), ''), 'Any');
  v_notes := nullif(left(btrim(regexp_replace(coalesce(p_notes, ''), '[[:cntrl:]]+', ' ', 'g')), 200), '');

  IF v_profile.gender = 'male' AND v_gender_pref = 'Female Only' THEN
    RAISE EXCEPTION 'Male profiles cannot post Female Only rides.'
      USING errcode = '42501';
  END IF;

  IF v_profile.gender = 'female' AND v_gender_pref = 'Male Only' THEN
    RAISE EXCEPTION 'Female profiles cannot post Male Only rides.'
      USING errcode = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_user_id::text));

  SELECT count(*)
  INTO v_daily_posts
  FROM public.ride_post_audit
  WHERE user_id = v_user_id
    AND created_at > now() - interval '24 hours';

  IF v_daily_posts >= 10 THEN
    RAISE EXCEPTION 'Daily ride posting limit (10/day) reached to prevent spam.'
      USING errcode = 'P0001';
  END IF;

  SELECT count(*)
  INTO v_active_count
  FROM public.rides
  WHERE user_id = v_user_id
    AND status = 'open'
    AND public.ride_expires_at(departure_time, flexibility_mins) > now();

  IF v_active_count >= 3 THEN
    RAISE EXCEPTION 'Maximum 3 active upcoming rides allowed per student. Please mark a ride full or delete one in My Rides.'
      USING errcode = 'P0001';
  END IF;

  INSERT INTO public.ride_post_audit (user_id, created_at)
  VALUES (v_user_id, now());

  INSERT INTO public.rides (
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
  VALUES (
    v_user_id,
    v_display_name,
    v_origin,
    v_destination,
    p_departure_time,
    v_flexibility_mins,
    p_seats_available,
    v_gender_pref,
    v_notes,
    'open',
    false,
    v_profile.program_code,
    v_profile.admission_year
  )
  RETURNING id INTO v_ride_id;

  RETURN v_ride_id;
END;
$function$;
