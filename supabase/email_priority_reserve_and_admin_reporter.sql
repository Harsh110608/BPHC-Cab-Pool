-- ============================================================================
-- BPHC Cab Pool — 60/100 IST Email Priority Reserve + Admin Reporter Visibility
-- Idempotent migration for Supabase Postgres
-- ============================================================================

-- 1. Two-Tier IST Daily Email Quota (60 low-priority unread_chat / 100 total)
ALTER TABLE IF EXISTS public.email_dispatch_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.email_dispatch_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_dispatch_audit FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.try_consume_daily_email_quota(max_per_day integer DEFAULT 100)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today_start timestamptz;
  v_count integer;
  v_limit integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('global-daily-email-quota'));

  v_today_start := pg_catalog.date_trunc('day', pg_catalog.now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';

  SELECT pg_catalog.count(*)
  INTO v_count
  FROM public.email_dispatch_audit
  WHERE sent_at >= v_today_start;

  v_limit := COALESCE(max_per_day, 100);
  IF v_count >= v_limit THEN
    RETURN false;
  END IF;

  INSERT INTO public.email_dispatch_audit (sent_at) VALUES (pg_catalog.now());
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.try_consume_daily_email_quota(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_consume_daily_email_quota(integer) TO service_role;

-- Update low-priority chat fallback email trigger (< 60/day IST)
CREATE OR REPLACE FUNCTION public.notify_on_ride_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions, pg_temp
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
  v_clean_recipient text;
  v_clean_sender text;
  v_clean_origin text;
  v_clean_dest text;
  v_subject text;
  v_body text;
  v_html_body text;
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
          'message_preview', left(btrim(regexp_replace(coalesce(new.message, ''), '[[:cntrl:]]+', ' ', 'g')), 120)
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

  v_recipient_email := lower(btrim(coalesce(v_recipient_email, '')));
  IF v_recipient_email = ''
     OR split_part(v_recipient_email, '@', 2) <> 'hyderabad.bits-pilani.ac.in'
     OR split_part(v_recipient_email, '@', 1) = '' THEN
    RETURN new;
  END IF;

  -- Low-priority email reserve: pause unread-chat emails once 60/day (IST) are used,
  -- reserving the remaining 40/day strictly for high-priority ride requests & acceptances.
  IF NOT public.try_consume_daily_email_quota(60) THEN
    RAISE WARNING 'Daily low-priority email reserve (60/100) reached; skipping chat email.';
    RETURN new;
  END IF;

  INSERT INTO public.chat_email_cooldowns (ride_id, recipient_id, last_sent_at)
  VALUES (v_ride.id, v_recipient_id, now())
  ON CONFLICT (ride_id, recipient_id)
  DO UPDATE SET last_sent_at = excluded.last_sent_at;

  v_clean_recipient := coalesce(nullif(btrim(regexp_replace(coalesce(v_recipient_name, ''), '[[:cntrl:]]+', ' ', 'g')), ''), 'there');
  v_clean_sender := coalesce(nullif(btrim(regexp_replace(coalesce(v_sender_name, ''), '[[:cntrl:]]+', ' ', 'g')), ''), 'Your co-traveler');
  v_clean_origin := btrim(regexp_replace(coalesce(v_ride.origin, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_dest := btrim(regexp_replace(coalesce(v_ride.destination, ''), '[[:cntrl:]]+', ' ', 'g'));

  v_subject := 'New message on your BPHC Cab Pool ride';
  v_body := format(
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\n%s sent you a new message about the %s → %s cab ride.\n\nOpen your Inbox & Private Chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_clean_recipient,
    v_clean_sender,
    v_clean_origin,
    v_clean_dest
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p><strong>%s</strong> sent you a new message about the <strong>%s &rarr; %s</strong> cab ride.</p><p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Inbox &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_clean_recipient),
    public.escape_html(v_clean_sender),
    public.escape_html(v_clean_origin),
    public.escape_html(v_clean_dest)
  );

  PERFORM net.http_post(
    url := v_email_url,
    body := jsonb_build_object(
      'secret', coalesce(v_email_secret, ''),
      'to', v_recipient_email,
      'subject', v_subject,
      'body', v_body,
      'htmlBody', v_html_body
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

-- Update high-priority join request email trigger (allowed up to full 100/day IST)
CREATE OR REPLACE FUNCTION public.notify_new_ride_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions, pg_temp
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_poster_email text;
  v_date_str text;
  v_time_str text;
  v_clean_poster text;
  v_clean_req_name text;
  v_clean_req_year text;
  v_clean_req_email text;
  v_clean_origin text;
  v_clean_dest text;
  v_clean_note text;
  v_note_block text;
  v_note_html text;
  v_subject text;
  v_body text;
  v_html_body text;
BEGIN
  SELECT r.user_id, r.display_name, r.origin, r.destination, r.departure_time
  INTO v_ride
  FROM public.rides r
  WHERE r.id = new.ride_id;

  IF NOT FOUND THEN
    RETURN new;
  END IF;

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

  v_poster_email := lower(btrim(coalesce(v_poster_email, '')));
  IF v_poster_email = ''
     OR split_part(v_poster_email, '@', 2) <> 'hyderabad.bits-pilani.ac.in'
     OR split_part(v_poster_email, '@', 1) = '' THEN
    RETURN new;
  END IF;

  IF NOT public.try_consume_daily_email_quota(100) THEN
    RAISE WARNING 'Daily email cap (100/day) reached; skipping request email.';
    RETURN new;
  END IF;

  v_clean_poster := btrim(regexp_replace(coalesce(v_ride.display_name, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_req_name := btrim(regexp_replace(coalesce(new.requester_name, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_req_year := btrim(regexp_replace(coalesce(new.requester_year_label, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_req_email := btrim(regexp_replace(coalesce(new.requester_email, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_origin := btrim(regexp_replace(coalesce(v_ride.origin, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_dest := btrim(regexp_replace(coalesce(v_ride.destination, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_note := nullif(btrim(regexp_replace(coalesce(new.intro_note, ''), '[[:cntrl:]]+', ' ', 'g')), '');

  v_date_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';
  v_note_block := CASE
    WHEN v_clean_note IS NOT NULL
      THEN format(E'\nIntro Note: "%s"\n', v_clean_note)
    ELSE ''
  END;
  v_note_html := CASE
    WHEN v_clean_note IS NOT NULL
      THEN format('<p><strong>Intro Note:</strong> &ldquo;%s&rdquo;</p>', public.escape_html(v_clean_note))
    ELSE ''
  END;

  v_subject := format(
    '[BPHC Cab Pool] %s wants to join your %s → %s cab',
    v_clean_req_name,
    v_clean_origin,
    v_clean_dest
  );

  v_body := format(
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\n%s (%s, %s) requested to join your ride from %s to %s on %s at %s.%s\nOpen BPHC Cab Pool to review and reply:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_clean_poster,
    v_clean_req_name,
    v_clean_req_year,
    v_clean_req_email,
    v_clean_origin,
    v_clean_dest,
    v_date_str,
    v_time_str,
    v_note_block
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p><strong>%s</strong> (%s, %s) requested to join your ride from <strong>%s</strong> to <strong>%s</strong> on %s at %s.</p>%s<p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open BPHC Cab Pool &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_clean_poster),
    public.escape_html(v_clean_req_name),
    public.escape_html(v_clean_req_year),
    public.escape_html(v_clean_req_email),
    public.escape_html(v_clean_origin),
    public.escape_html(v_clean_dest),
    public.escape_html(v_date_str),
    public.escape_html(v_time_str),
    v_note_html
  );

  PERFORM net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'secret', coalesce(v_secret, ''),
      'to', v_poster_email,
      'subject', v_subject,
      'body', v_body,
      'htmlBody', v_html_body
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

-- Update high-priority request accepted email trigger (allowed up to full 100/day IST)
CREATE OR REPLACE FUNCTION public.notify_request_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions, pg_temp
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_requester_email text;
  v_date_str text;
  v_time_str text;
  v_clean_req_name text;
  v_clean_poster text;
  v_clean_origin text;
  v_clean_dest text;
  v_subject text;
  v_body text;
  v_html_body text;
BEGIN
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

  IF NOT FOUND THEN
    RETURN new;
  END IF;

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

  v_requester_email := lower(btrim(coalesce(v_requester_email, '')));
  IF v_requester_email = ''
     OR split_part(v_requester_email, '@', 2) <> 'hyderabad.bits-pilani.ac.in'
     OR split_part(v_requester_email, '@', 1) = '' THEN
    RETURN new;
  END IF;

  IF NOT public.try_consume_daily_email_quota(100) THEN
    RAISE WARNING 'Daily email cap (100/day) reached; skipping accepted email.';
    RETURN new;
  END IF;

  v_clean_req_name := btrim(regexp_replace(coalesce(new.requester_name, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_poster := btrim(regexp_replace(coalesce(v_ride.display_name, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_origin := btrim(regexp_replace(coalesce(v_ride.origin, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_dest := btrim(regexp_replace(coalesce(v_ride.destination, ''), '[[:cntrl:]]+', ' ', 'g'));

  v_date_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'Dy, DD Mon YYYY');
  v_time_str := to_char(v_ride.departure_time AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM') || ' IST';

  v_subject := format(
    '[BPHC Cab Pool] Accepted! %s accepted your ride request',
    v_clean_poster
  );

  v_body := format(
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\nGood news! %s accepted your request for the %s → %s ride on %s at %s.\n\nOpen BPHC Cab Pool to open your private chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_clean_req_name,
    v_clean_poster,
    v_clean_origin,
    v_clean_dest,
    v_date_str,
    v_time_str
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p>Good news! <strong>%s</strong> accepted your request for the <strong>%s &rarr; %s</strong> ride on %s at %s.</p><p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Private Chat &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_clean_req_name),
    public.escape_html(v_clean_poster),
    public.escape_html(v_clean_origin),
    public.escape_html(v_clean_dest),
    public.escape_html(v_date_str),
    public.escape_html(v_time_str)
  );

  PERFORM net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'secret', coalesce(v_secret, ''),
      'to', v_requester_email,
      'subject', v_subject,
      'body', v_body,
      'htmlBody', v_html_body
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

-- ============================================================================
-- 2. Verified Reporter Name & Email on bug_reports & feature_suggestions
-- ============================================================================

ALTER TABLE public.bug_reports
  ADD COLUMN IF NOT EXISTS reporter_name text,
  ADD COLUMN IF NOT EXISTS reporter_email text;

ALTER TABLE public.feature_suggestions
  ADD COLUMN IF NOT EXISTS reporter_name text,
  ADD COLUMN IF NOT EXISTS reporter_email text;

-- Backfill existing rows from verified auth.users & public.profiles
UPDATE public.bug_reports b
SET
  reporter_name = COALESCE(
    NULLIF(btrim(p.display_name), ''),
    NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    b.reporter_name
  ),
  reporter_email = COALESCE(
    NULLIF(lower(btrim(u.email)), ''),
    NULLIF(lower(btrim(p.email)), ''),
    b.reporter_email
  )
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
WHERE b.user_id = u.id
  AND (b.reporter_name IS NULL OR b.reporter_email IS NULL);

UPDATE public.feature_suggestions s
SET
  reporter_name = COALESCE(
    NULLIF(btrim(p.display_name), ''),
    NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    s.reporter_name
  ),
  reporter_email = COALESCE(
    NULLIF(lower(btrim(u.email)), ''),
    NULLIF(lower(btrim(p.email)), ''),
    s.reporter_email
  )
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
WHERE s.user_id = u.id
  AND (s.reporter_name IS NULL OR s.reporter_email IS NULL);

-- Tamper-proof BEFORE INSERT auto-population for bug_reports
CREATE OR REPLACE FUNCTION public.enforce_bug_report_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recent_count integer;
  v_actor_id uuid;
  v_profile_name text;
  v_meta_name text;
  v_auth_email text;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NOT NULL THEN
    new.user_id := v_actor_id;
  ELSE
    v_actor_id := new.user_id;
  END IF;

  new.message := btrim(regexp_replace(coalesce(new.message, ''), '[[:cntrl:]]+', ' ', 'g'));
  new.current_screen := nullif(left(btrim(regexp_replace(coalesce(new.current_screen, ''), '[[:cntrl:]]+', ' ', 'g')), 120), '');
  new.device_info := nullif(left(btrim(regexp_replace(coalesce(new.device_info, ''), '[[:cntrl:]]+', ' ', 'g')), 200), '');
  new.status := 'open';
  new.created_at := pg_catalog.now();

  new.reporter_name := NULL;
  new.reporter_email := NULL;

  IF v_actor_id IS NOT NULL THEN
    SELECT
      nullif(btrim(p.display_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      coalesce(nullif(lower(btrim(u.email)), ''), nullif(lower(btrim(p.email)), ''))
    INTO v_profile_name, v_meta_name, v_auth_email
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.user_id = u.id
    WHERE u.id = v_actor_id;

    new.reporter_name := nullif(
      left(btrim(regexp_replace(coalesce(v_profile_name, v_meta_name, ''), '[[:cntrl:]]+', ' ', 'g')), 120),
      ''
    );
    new.reporter_email := nullif(
      left(btrim(regexp_replace(coalesce(v_auth_email, ''), '[[:cntrl:]]+', '', 'g')), 254),
      ''
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('bug-report:' || v_actor_id::text));

    SELECT pg_catalog.count(*)
    INTO v_recent_count
    FROM public.bug_reports
    WHERE user_id = v_actor_id
      AND created_at > pg_catalog.now() - interval '24 hours';

    IF v_recent_count >= 5 THEN
      RAISE EXCEPTION 'Daily bug report limit reached. Please try again later.'
        USING errcode = 'P0001';
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- Tamper-proof BEFORE INSERT auto-population for feature_suggestions
CREATE OR REPLACE FUNCTION public.enforce_feature_suggestion_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recent_count integer;
  v_actor_id uuid;
  v_profile_name text;
  v_meta_name text;
  v_auth_email text;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NOT NULL THEN
    new.user_id := v_actor_id;
  ELSE
    v_actor_id := new.user_id;
  END IF;

  new.message := btrim(regexp_replace(coalesce(new.message, ''), '[[:cntrl:]]+', ' ', 'g'));
  new.current_screen := nullif(left(btrim(regexp_replace(coalesce(new.current_screen, ''), '[[:cntrl:]]+', ' ', 'g')), 120), '');
  new.status := 'open';
  new.created_at := pg_catalog.now();

  new.reporter_name := NULL;
  new.reporter_email := NULL;

  IF v_actor_id IS NOT NULL THEN
    SELECT
      nullif(btrim(p.display_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      coalesce(nullif(lower(btrim(u.email)), ''), nullif(lower(btrim(p.email)), ''))
    INTO v_profile_name, v_meta_name, v_auth_email
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.user_id = u.id
    WHERE u.id = v_actor_id;

    new.reporter_name := nullif(
      left(btrim(regexp_replace(coalesce(v_profile_name, v_meta_name, ''), '[[:cntrl:]]+', ' ', 'g')), 120),
      ''
    );
    new.reporter_email := nullif(
      left(btrim(regexp_replace(coalesce(v_auth_email, ''), '[[:cntrl:]]+', '', 'g')), 254),
      ''
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('suggestion:' || v_actor_id::text));

    SELECT pg_catalog.count(*)
    INTO v_recent_count
    FROM public.feature_suggestions
    WHERE user_id = v_actor_id
      AND created_at > pg_catalog.now() - interval '24 hours';

    IF v_recent_count >= 5 THEN
      RAISE EXCEPTION 'Daily suggestion limit reached. Please try again tomorrow.'
        USING errcode = 'P0001';
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- Include verified reporter info in admin bug report push alert payload
CREATE OR REPLACE FUNCTION public.notify_admin_bug_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, extensions, pg_temp
AS $$
DECLARE
  v_push_url text;
  v_push_secret text;
  v_admin_user_id uuid;
BEGIN
  SELECT id INTO v_admin_user_id
  FROM auth.users
  WHERE lower(email) = 'f20260575@hyderabad.bits-pilani.ac.in'
  LIMIT 1;

  IF v_admin_user_id IS NULL THEN
    RETURN new;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.push_subscriptions ps
    WHERE ps.user_id = v_admin_user_id
  ) THEN
    RETURN new;
  END IF;

  SELECT btrim(value) INTO v_push_url
  FROM public.private_email_config
  WHERE key = 'push_function_url';

  SELECT btrim(value) INTO v_push_secret
  FROM public.private_email_config
  WHERE key = 'push_webhook_secret';

  IF coalesce(v_push_url, '') = '' OR v_push_url = 'PASTE_PUSH_FUNCTION_URL_HERE' THEN
    RETURN new;
  END IF;

  PERFORM net.http_post(
    url := v_push_url,
    body := jsonb_build_object(
      'event', 'bug_report',
      'bug_id', new.id,
      'admin_user_id', v_admin_user_id,
      'reporter_name', coalesce(nullif(btrim(new.reporter_name), ''), ''),
      'reporter_email', coalesce(nullif(btrim(new.reporter_email), ''), ''),
      'message_preview', left(btrim(new.message), 100),
      'device_info', coalesce(nullif(btrim(new.device_info), ''), '')
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', coalesce(v_push_secret, '')
    ),
    timeout_milliseconds := 10000
  );

  RETURN new;
EXCEPTION
  WHEN others THEN
    RAISE WARNING 'notify_admin_bug_report failed: %', sqlerrm;
    RETURN new;
END;
$$;

-- Tighten bug_reports SELECT policy strictly to verified admin (non-admin students cannot SELECT)
ALTER TABLE public.bug_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bug_reports FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students can view own bug reports and admin views all" ON public.bug_reports;
DROP POLICY IF EXISTS "Only bug admin can view bug reports" ON public.bug_reports;
CREATE POLICY "Only bug admin can view bug reports"
  ON public.bug_reports
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_bug_admin()));

ALTER TABLE public.feature_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_suggestions FORCE ROW LEVEL SECURITY;
