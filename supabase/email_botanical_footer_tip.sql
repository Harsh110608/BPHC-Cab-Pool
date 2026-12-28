-- ============================================================================
-- BPHC Cab Pool — Reorder Email Templates (Ride Details First, Botanical Tip Last)
-- Idempotent migration for Supabase Postgres
-- ============================================================================

-- 1. High-Priority Join Request Email (100/day IST total cap)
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
  v_first_name text;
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
  v_first_name := coalesce(nullif(initcap(split_part(v_clean_poster, ' ', 1)), ''), 'there');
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
      THEN format('<p style="margin:0 0 14px;"><strong>Intro Note:</strong> &ldquo;%s&rdquo;</p>', public.escape_html(v_clean_note))
    ELSE ''
  END;

  v_subject := format(
    '[BPHC Cab Pool] %s wants to join your %s → %s cab',
    v_clean_req_name,
    v_clean_origin,
    v_clean_dest
  );

  v_body := format(
    E'Hi %s,\n\n%s (%s, %s) requested to join your ride from %s to %s on %s at %s.%s\nReview Request:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Prefer instant phone alerts over email? Turn on notifications inside the app (and install via Chrome on Android or Safari → Add to Home Screen on iPhone) to get real-time pings on your home screen instead of emails.\n\nNeed help navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_first_name,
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
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p style="margin:0 0 12px;">Hi %s,</p><p style="margin:0 0 14px;"><strong>%s</strong> (%s, %s) requested to join your ride from <strong>%s</strong> to <strong>%s</strong> on %s at %s.</p>%s<p style="margin:0;"><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Review Request</a></p><div style="margin-top:24px;padding:12px 14px;background-color:#f4f7f5;border:1px solid #d7e2dc;border-radius:10px;color:#334155;font-size:13px;line-height:1.5;"><strong>Tip: Prefer instant phone alerts over email?</strong> Turn on notifications inside the app (and install via <strong>Chrome</strong> on Android or <strong>Safari &rarr; Add to Home Screen</strong> on iPhone) to get real-time pings on your home screen instead of emails.</div><p style="margin:12px 0 0;font-size:12px;color:#64748b;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_first_name),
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

-- 2. High-Priority Request Accepted Email (100/day IST total cap)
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
  v_first_name text;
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
  v_first_name := coalesce(nullif(initcap(split_part(v_clean_req_name, ' ', 1)), ''), 'there');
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
    E'Hi %s,\n\nGood news! %s accepted your request for the %s → %s ride on %s at %s.\n\nOpen Private Chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Prefer instant phone alerts over email? Turn on notifications inside the app (and install via Chrome on Android or Safari → Add to Home Screen on iPhone) to get real-time pings on your home screen instead of emails.\n\nNeed help navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_first_name,
    v_clean_poster,
    v_clean_origin,
    v_clean_dest,
    v_date_str,
    v_time_str
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p style="margin:0 0 12px;">Hi %s,</p><p style="margin:0 0 14px;">Good news! <strong>%s</strong> accepted your request for the <strong>%s &rarr; %s</strong> ride on %s at %s.</p><p style="margin:0;"><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Private Chat</a></p><div style="margin-top:24px;padding:12px 14px;background-color:#f4f7f5;border:1px solid #d7e2dc;border-radius:10px;color:#334155;font-size:13px;line-height:1.5;"><strong>Tip: Prefer instant phone alerts over email?</strong> Turn on notifications inside the app (and install via <strong>Chrome</strong> on Android or <strong>Safari &rarr; Add to Home Screen</strong> on iPhone) to get real-time pings on your home screen instead of emails.</div><p style="margin:12px 0 0;font-size:12px;color:#64748b;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_first_name),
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

-- 3. Low-Priority Unread Chat Email (60/day IST reserve + 3-hr cooldown)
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
  v_first_name text;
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

  IF NOT public.try_consume_daily_email_quota(60) THEN
    RAISE WARNING 'Daily low-priority email reserve (60/100) reached; skipping chat email.';
    RETURN new;
  END IF;

  INSERT INTO public.chat_email_cooldowns (ride_id, recipient_id, last_sent_at)
  VALUES (v_ride.id, v_recipient_id, now())
  ON CONFLICT (ride_id, recipient_id)
  DO UPDATE SET last_sent_at = excluded.last_sent_at;

  v_clean_recipient := coalesce(nullif(btrim(regexp_replace(coalesce(v_recipient_name, ''), '[[:cntrl:]]+', ' ', 'g')), ''), 'there');
  v_first_name := coalesce(nullif(initcap(split_part(v_clean_recipient, ' ', 1)), ''), 'there');
  v_clean_sender := coalesce(nullif(btrim(regexp_replace(coalesce(v_sender_name, ''), '[[:cntrl:]]+', ' ', 'g')), ''), 'Your co-traveler');
  v_clean_origin := btrim(regexp_replace(coalesce(v_ride.origin, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_clean_dest := btrim(regexp_replace(coalesce(v_ride.destination, ''), '[[:cntrl:]]+', ' ', 'g'));

  v_subject := 'New message on your BPHC Cab Pool ride';
  v_body := format(
    E'Hi %s,\n\n%s sent you a new message about the %s → %s cab ride.\n\nOpen Private Chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nTip: Prefer instant phone alerts over email? Turn on notifications inside the app (and install via Chrome on Android or Safari → Add to Home Screen on iPhone) to get real-time pings on your home screen instead of emails.\n\nNeed help navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    v_first_name,
    v_clean_sender,
    v_clean_origin,
    v_clean_dest
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p style="margin:0 0 12px;">Hi %s,</p><p style="margin:0 0 14px;"><strong>%s</strong> sent you a new message about the <strong>%s &rarr; %s</strong> cab ride.</p><p style="margin:0;"><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Private Chat</a></p><div style="margin-top:24px;padding:12px 14px;background-color:#f4f7f5;border:1px solid #d7e2dc;border-radius:10px;color:#334155;font-size:13px;line-height:1.5;"><strong>Tip: Prefer instant phone alerts over email?</strong> Turn on notifications inside the app (and install via <strong>Chrome</strong> on Android or <strong>Safari &rarr; Add to Home Screen</strong> on iPhone) to get real-time pings on your home screen instead of emails.</div><p style="margin:12px 0 0;font-size:12px;color:#64748b;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    public.escape_html(v_first_name),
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
