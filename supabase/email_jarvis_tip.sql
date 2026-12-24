-- Add J.A.R.V.I.S. AI navigation help note to outgoing email notifications
-- Preserves push-first logic, bold yellow push/PWA alert banner, cooldowns, and HTML escaping.

CREATE OR REPLACE FUNCTION public.notify_new_ride_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $function$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_poster_email text;
  v_date_str text;
  v_time_str text;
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
  v_note_html := CASE
    WHEN nullif(btrim(coalesce(new.intro_note, '')), '') IS NOT NULL
      THEN format('<p><strong>Intro Note:</strong> "%s"</p>', replace(replace(replace(btrim(new.intro_note), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'))
    ELSE ''
  END;

  v_subject := format(
    '[BPHC Cab Pool] %s wants to join your %s → %s cab',
    new.requester_name,
    v_ride.origin,
    v_ride.destination
  );

  v_body := format(
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\n%s (%s, %s) requested to join your ride from %s to %s on %s at %s.%s\nOpen BPHC Cab Pool to review and reply:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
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

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p><strong>%s</strong> (%s, %s) requested to join your ride from <strong>%s</strong> to <strong>%s</strong> on %s at %s.</p>%s<p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open BPHC Cab Pool &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    replace(replace(replace(v_ride.display_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(new.requester_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(new.requester_year_label, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(new.requester_email, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.origin, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.destination, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    v_date_str,
    v_time_str,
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
$function$;

CREATE OR REPLACE FUNCTION public.notify_request_accepted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $function$
DECLARE
  v_url text;
  v_secret text;
  v_ride record;
  v_requester_email text;
  v_date_str text;
  v_time_str text;
  v_subject text;
  v_body text;
  v_html_body text;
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
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\nGood news! %s accepted your request for the %s → %s ride on %s at %s.\n\nOpen BPHC Cab Pool to open your private chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    new.requester_name,
    v_ride.display_name,
    v_ride.origin,
    v_ride.destination,
    v_date_str,
    v_time_str
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p>Good news! <strong>%s</strong> accepted your request for the <strong>%s &rarr; %s</strong> ride on %s at %s.</p><p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Private Chat &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    replace(replace(replace(new.requester_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.display_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.origin, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.destination, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    v_date_str,
    v_time_str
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
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_ride_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
AS $function$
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
    E'Hi %s,\n\n[★ IMPORTANT TIP — PEAK EMAILS HIT DAILY LIMITS ★]\nTIRED OF RECEIVING EMAILS? RATHER RECEIVE DIRECT NOTIFICATIONS ON YOUR HOME SCREEN BY TURNING ON NOTIFICATIONS AND INSTALLING OUR APP VERSION VIA GOOGLE CHROME (or Safari "Add to Home Screen" on iPhone) RIGHT NOW:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n------------------------------------------------------------\n\n%s sent you a new message about the %s → %s cab ride.\n\nOpen your Inbox & Private Chat:\nhttps://harsh110608.github.io/BPHC-Cab-Pool/\n\nNeed help handling or navigating the app? Tap the glowing J.A.R.V.I.S. AI orb in the bottom-right corner anytime for instant step-by-step guidance.',
    coalesce(nullif(btrim(v_recipient_name), ''), 'there'),
    coalesce(nullif(btrim(v_sender_name), ''), 'Your co-traveler'),
    v_ride.origin,
    v_ride.destination
  );

  v_html_body := format(
    '<div style="font-family:Arial,sans-serif;line-height:1.55;color:#1f2937;"><p>Hi %s,</p><div style="margin:12px 0 16px;padding:12px 14px;background-color:#FEF08A;border:2px solid #EAB308;border-radius:8px;color:#111827;"><strong style="font-weight:800;"><mark style="background-color:#FDE047;color:#111827;padding:2px 4px;font-weight:800;">IMPORTANT: Tired of receiving emails? Rather receive direct notifications on your home screen by turning on notifications and installing our app version via Google Chrome</mark></strong> (or Safari &ldquo;Add to Home Screen&rdquo; on iPhone) &mdash; peak-hour emails hit daily limits fast!</div><p><strong>%s</strong> sent you a new message about the <strong>%s &rarr; %s</strong> cab ride.</p><p><a href="https://harsh110608.github.io/BPHC-Cab-Pool/" style="display:inline-block;padding:10px 16px;background:#46604E;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Open Inbox &amp; Enable Alerts</a></p><p style="margin-top:14px;font-size:13px;color:#4b5563;">Need help handling or navigating the app? Tap the glowing <strong>J.A.R.V.I.S. AI</strong> orb in the bottom-right corner anytime for instant step-by-step guidance.</p></div>',
    replace(replace(replace(coalesce(nullif(btrim(v_recipient_name), ''), 'there'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(coalesce(nullif(btrim(v_sender_name), ''), 'Your co-traveler'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.origin, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'),
    replace(replace(replace(v_ride.destination, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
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
$function$;
