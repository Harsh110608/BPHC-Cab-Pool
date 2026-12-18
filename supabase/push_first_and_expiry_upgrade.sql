-- ============================================================================
-- BPHC Cab Pool: Target+Window Auto-Expiry, Push-First Email Fallback,
-- Chat Web Push Suppression & 3-Hour Unread Chat Email Cooldown
--
-- Note: Already applied to live Supabase project `axwmfvbecwczeabpwigk`
-- via migration `017_expiry_window_push_first_and_chat_cooldown`.
-- Safe & idempotent if re-executed manually in Supabase SQL Editor.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ride_expires_at(
  p_departure_time timestamptz,
  p_flexibility_mins smallint
)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_departure_time + make_interval(mins => coalesce(p_flexibility_mins, 60)::integer);
$$;

-- Table to cap unread chat fallback emails to at most 1 email per 3 hours per (ride_id, recipient_id)
CREATE TABLE IF NOT EXISTS public.chat_email_cooldowns (
  ride_id uuid NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ride_id, recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_email_cooldowns_recipient
  ON public.chat_email_cooldowns (recipient_id);

ALTER TABLE public.chat_email_cooldowns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chat_email_cooldowns FROM public, anon, authenticated;

-- Purge 2 hours AFTER ride expiry (target time + flexibility window + 2h)
CREATE OR REPLACE FUNCTION public.purge_expired_rides()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.rides
  WHERE public.ride_expires_at(departure_time, flexibility_mins) + interval '2 hours' < now();

  DELETE FROM public.ride_request_audit
  WHERE created_at < now() - interval '48 hours';
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_expired_notifications()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.notifications n
  USING public.rides r
  WHERE n.ride_id = r.id
    AND public.ride_expires_at(r.departure_time, r.flexibility_mins) < now();
END;
$$;

-- Push-First Email Notification Triggers (0 emails sent when recipient has Push)
CREATE OR REPLACE FUNCTION public.notify_new_ride_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_poster_email text;
  v_date_str text;
  v_time_str text;
  v_note_block text;
  v_subject text;
  v_body text;
BEGIN
  SELECT r.user_id, r.display_name, r.origin, r.destination, r.departure_time
  INTO v_ride
  FROM public.rides r
  WHERE r.id = new.ride_id;

  IF NOT FOUND THEN
    RETURN new;
  END IF;

  -- Push-first check: skip email if ride poster has active Web Push subscription
  IF EXISTS (
    SELECT 1 FROM public.push_subscriptions ps
    WHERE ps.user_id = v_ride.user_id
  ) THEN
    RETURN new;
  END IF;

  SELECT btrim(value) INTO v_url FROM public.private_email_config WHERE key = 'apps_script_url';
  SELECT btrim(value) INTO v_secret FROM public.private_email_config WHERE key = 'apps_script_secret';

  IF coalesce(v_url, '') = '' OR v_url = 'PASTE_URL_HERE' THEN
    RETURN new;
  END IF;

  SELECT coalesce(nullif(btrim(u.email), ''), nullif(btrim(p.email), ''))
  INTO v_poster_email
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.user_id = u.id
  WHERE u.id = v_ride.user_id;

  IF coalesce(v_poster_email, '') = '' THEN
    SELECT nullif(btrim(p.email), '') INTO v_poster_email
    FROM public.profiles p
    WHERE p.user_id = v_ride.user_id;
  END IF;

  IF coalesce(v_poster_email, '') = '' THEN
    RETURN new;
  END IF;

  v_date_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';
  v_note_block := CASE
    WHEN nullif(btrim(coalesce(new.intro_note, '')), '') IS NOT NULL
      THEN format(E'\nIntro Note: "%s"\n', btrim(new.intro_note))
    ELSE ''
  END;

  v_subject := format(
    '[BPHC Cab Pool] %s wants to join your %s → %s cab',
    new.requester_name,
    v_ride.origin,
    v_ride.destination
  );

  v_body := format(
    E'Hi %s,\n\n%s (%s, %s) requested to join your ride from %s to %s on %s at %s.%s\nOpen BPHC Cab Pool to review and reply:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Turn on Instant Alerts inside the app so you never miss ride updates.',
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

  PERFORM net.http_post(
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

  RETURN new;
EXCEPTION
  WHEN others THEN
    RAISE WARNING 'notify_new_ride_request failed: %', sqlerrm;
    RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_request_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_requester_email text;
  v_date_str text;
  v_time_str text;
  v_subject text;
  v_body text;
BEGIN
  -- Push-first check: skip email if requester has active Web Push subscription
  IF EXISTS (
    SELECT 1 FROM public.push_subscriptions ps
    WHERE ps.user_id = new.requester_id
  ) THEN
    RETURN new;
  END IF;

  SELECT btrim(value) INTO v_url FROM public.private_email_config WHERE key = 'apps_script_url';
  SELECT btrim(value) INTO v_secret FROM public.private_email_config WHERE key = 'apps_script_secret';

  IF coalesce(v_url, '') = '' OR v_url = 'PASTE_URL_HERE' THEN
    RETURN new;
  END IF;

  SELECT r.display_name, r.origin, r.destination, r.departure_time
  INTO v_ride
  FROM public.rides r
  WHERE r.id = new.ride_id;

  SELECT coalesce(nullif(btrim(u.email), ''), nullif(btrim(p.email), ''))
  INTO v_requester_email
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.user_id = u.id
  WHERE u.id = new.requester_id;

  IF coalesce(v_requester_email, '') = '' THEN
    SELECT nullif(btrim(p.email), '') INTO v_requester_email
    FROM public.profiles p
    WHERE p.user_id = new.requester_id;
  END IF;

  IF coalesce(v_requester_email, '') = '' THEN
    RETURN new;
  END IF;

  v_date_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';

  v_subject := format(
    '[BPHC Cab Pool] Accepted! %s accepted your ride request',
    v_ride.display_name
  );

  v_body := format(
    E'Hi %s,\n\nGood news! %s accepted your request for the %s → %s ride on %s at %s.\n\nOpen BPHC Cab Pool to open your private chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Turn on Instant Alerts inside the app for real-time updates.',
    new.requester_name,
    v_ride.display_name,
    v_ride.origin,
    v_ride.destination,
    v_date_str,
    v_time_str
  );

  PERFORM net.http_post(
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

  RETURN new;
EXCEPTION
  WHEN others THEN
    RAISE WARNING 'notify_request_accepted failed: %', sqlerrm;
    RETURN new;
END;
$$;

-- Chat Message Notification: Push ONLY when subscribed, or max 1 email per 3 hours per (ride_id, recipient_id)
CREATE OR REPLACE FUNCTION public.notify_on_ride_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $$
DECLARE
  v_req record;
  v_ride record;
  v_recipient_id uuid;
  v_recipient_name text;
  v_recipient_email text;
  v_sender_name text;
  v_push_url text;
  v_push_secret text;
  v_email_url text;
  v_email_secret text;
  v_last_sent timestamptz;
  v_recently_active boolean;
  v_subject text;
  v_body text;
BEGIN
  SELECT req.id, req.ride_id, req.requester_id, req.requester_name, req.status
  INTO v_req
  FROM public.ride_requests req
  WHERE req.id = new.request_id;

  IF NOT FOUND OR v_req.status <> 'accepted' THEN
    RETURN new;
  END IF;

  SELECT r.id, r.user_id, r.display_name, r.origin, r.destination
  INTO v_ride
  FROM public.rides r
  WHERE r.id = v_req.ride_id;

  IF NOT FOUND THEN
    RETURN new;
  END IF;

  IF new.sender_id = v_ride.user_id THEN
    v_recipient_id := v_req.requester_id;
    v_recipient_name := v_req.requester_name;
    v_sender_name := v_ride.display_name;
  ELSE
    v_recipient_id := v_ride.user_id;
    v_recipient_name := v_ride.display_name;
    v_sender_name := v_req.requester_name;
  END IF;

  -- Branch 1: Recipient HAS active Web Push subscription -> Push ONLY, NEVER email
  IF EXISTS (
    SELECT 1 FROM public.push_subscriptions ps
    WHERE ps.user_id = v_recipient_id
  ) THEN
    SELECT btrim(value) INTO v_push_url
    FROM public.private_email_config
    WHERE key = 'push_function_url';

    SELECT btrim(value) INTO v_push_secret
    FROM public.private_email_config
    WHERE key = 'push_webhook_secret';

    IF coalesce(v_push_url, '') <> '' AND v_push_url <> 'PASTE_PUSH_FUNCTION_URL_HERE' THEN
      PERFORM net.http_post(
        url := v_push_url,
        body := jsonb_build_object(
          'event', 'chat_message',
          'request_id', new.request_id,
          'ride_id', v_ride.id,
          'requester_id', v_req.requester_id,
          'sender_id', new.sender_id,
          'message_preview', left(btrim(new.message), 120)
        ),
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-push-secret', coalesce(v_push_secret, '')
        ),
        timeout_milliseconds := 10000
      );
    END IF;

    RETURN new;
  END IF;

  -- Branch 2: Recipient does NOT have Push -> skip if actively replying (< 2 mins ago)
  SELECT EXISTS (
    SELECT 1
    FROM public.ride_messages m
    WHERE m.request_id = new.request_id
      AND m.sender_id = v_recipient_id
      AND m.id <> new.id
      AND m.created_at > now() - interval '2 minutes'
  ) INTO v_recently_active;

  IF v_recently_active THEN
    RETURN new;
  END IF;

  -- Serialize per-(ride_id, recipient_id) cooldown check to enforce max 1 email / 3 hours
  PERFORM pg_advisory_xact_lock(hashtext('chat-email:' || v_ride.id::text || ':' || v_recipient_id::text));

  SELECT last_sent_at
  INTO v_last_sent
  FROM public.chat_email_cooldowns
  WHERE ride_id = v_ride.id
    AND recipient_id = v_recipient_id;

  IF v_last_sent IS NOT NULL AND v_last_sent > now() - interval '3 hours' THEN
    RETURN new;
  END IF;

  SELECT btrim(value) INTO v_email_url FROM public.private_email_config WHERE key = 'apps_script_url';
  SELECT btrim(value) INTO v_email_secret FROM public.private_email_config WHERE key = 'apps_script_secret';

  IF coalesce(v_email_url, '') = '' OR v_email_url = 'PASTE_URL_HERE' THEN
    RETURN new;
  END IF;

  SELECT coalesce(nullif(btrim(u.email), ''), nullif(btrim(p.email), ''))
  INTO v_recipient_email
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.user_id = u.id
  WHERE u.id = v_recipient_id;

  IF coalesce(v_recipient_email, '') = '' THEN
    SELECT nullif(btrim(p.email), '') INTO v_recipient_email
    FROM public.profiles p
    WHERE p.user_id = v_recipient_id;
  END IF;

  IF coalesce(v_recipient_email, '') = '' THEN
    RETURN new;
  END IF;

  INSERT INTO public.chat_email_cooldowns (ride_id, recipient_id, last_sent_at)
  VALUES (v_ride.id, v_recipient_id, now())
  ON CONFLICT (ride_id, recipient_id)
  DO UPDATE SET last_sent_at = excluded.last_sent_at;

  v_subject := 'New message on your BPHC Cab Pool ride';
  v_body := format(
    E'Hi %s,\n\n%s sent you a new message about the %s → %s cab ride.\n\nOpen your Inbox & Private Chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Turn on Instant Alerts inside BPHC Cab Pool so you get real-time notifications right on your phone or laptop.',
    coalesce(nullif(btrim(v_recipient_name), ''), 'there'),
    coalesce(nullif(btrim(v_sender_name), ''), 'Your co-traveler'),
    v_ride.origin,
    v_ride.destination
  );

  PERFORM net.http_post(
    url := v_email_url,
    body := jsonb_build_object(
      'secret', coalesce(v_email_secret, ''),
      'to', v_recipient_email,
      'subject', v_subject,
      'body', v_body
    ),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 10000
  );

  RETURN new;
EXCEPTION
  WHEN others THEN
    RAISE WARNING 'notify_on_ride_message failed: %', sqlerrm;
    RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_ride_message ON public.ride_messages;
CREATE TRIGGER trg_notify_on_ride_message
  AFTER INSERT ON public.ride_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_ride_message();
