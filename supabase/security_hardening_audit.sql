-- ============================================================================
-- BPHC Cab Pool — Full-Stack Red-Team Security Hardening Audit
-- ============================================================================
-- Safe, idempotent migration hardening live Postgres RLS, trigger invariants,
-- search_path hygiene, recipient domain validation, message sanitization,
-- and scheduled cleanup of telemetry logs.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enforce FORCE ROW LEVEL SECURITY + Re-assert Zero-Privilege Locks
-- ----------------------------------------------------------------------------
ALTER TABLE public.bug_reports           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bug_reports           FORCE ROW LEVEL SECURITY;
ALTER TABLE public.chat_email_cooldowns  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_email_cooldowns  FORCE ROW LEVEL SECURITY;
ALTER TABLE public.email_dispatch_audit  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_dispatch_audit  FORCE ROW LEVEL SECURITY;
ALTER TABLE public.feature_suggestions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_suggestions   FORCE ROW LEVEL SECURITY;
ALTER TABLE public.jarvis_request_log    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jarvis_request_log    FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notifications         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.private_email_config  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_email_config  FORCE ROW LEVEL SECURITY;
ALTER TABLE public.profiles              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles              FORCE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions    FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ride_messages         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_messages         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ride_post_audit       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_post_audit       FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ride_reports          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_reports          FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ride_request_audit    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_request_audit    FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ride_requests         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_requests         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.rides                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides                 FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.private_email_config,
  public.jarvis_request_log,
  public.chat_email_cooldowns,
  public.email_dispatch_audit,
  public.ride_post_audit,
  public.ride_request_audit
FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Harden enforce_profile_insert() (Prevent batch spoofing on non-[fhp] emails)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_jwt_email text;
  v_local text;
  v_match text[];
  v_year integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.'
      USING errcode = '42501';
  END IF;

  v_jwt_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  IF v_jwt_email = ''
     OR split_part(v_jwt_email, '@', 2) <> 'hyderabad.bits-pilani.ac.in'
     OR split_part(v_jwt_email, '@', 1) = '' THEN
    RAISE EXCEPTION 'Only @hyderabad.bits-pilani.ac.in accounts are permitted.'
      USING errcode = '42501';
  END IF;

  new.display_name := btrim(regexp_replace(coalesce(new.display_name, ''), '[[:cntrl:]]+', ' ', 'g'));
  IF char_length(new.display_name) < 2 OR char_length(new.display_name) > 50 THEN
    RAISE EXCEPTION 'Display name must be between 2 and 50 characters.'
      USING errcode = '22023';
  END IF;

  new.user_id := v_uid;
  new.email := v_jwt_email;
  new.created_at := now();

  v_local := split_part(v_jwt_email, '@', 1);
  v_match := regexp_match(substr(v_local, 1, 5), '^([fhp])([0-9]{4})$');

  IF v_match IS NOT NULL THEN
    v_year := v_match[2]::integer;
    IF v_year BETWEEN 2000 AND 2100 THEN
      new.program_code := v_match[1];
      new.admission_year := v_year;
    ELSE
      new.program_code := 'other';
      new.admission_year := NULL;
    END IF;
  ELSE
    -- Prevent forged program_code / admission_year on non-standard BITS emails
    new.program_code := 'other';
    new.admission_year := NULL;
  END IF;

  RETURN new;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Harden enforce_ride_message_rules() (Strip control chars, keep newlines)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_ride_message_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_chat_count integer;
  v_burst_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(new.request_id::text));

  SELECT count(*)
  INTO v_chat_count
  FROM public.ride_messages
  WHERE request_id = new.request_id;

  IF v_chat_count >= 250 THEN
    RAISE EXCEPTION 'Message limit reached for this ride chat.'
      USING errcode = 'P0001';
  END IF;

  SELECT count(*)
  INTO v_burst_count
  FROM public.ride_messages
  WHERE sender_id = new.sender_id
    AND created_at > now() - interval '1 minute';

  IF v_burst_count >= 20 THEN
    RAISE EXCEPTION 'Sending too fast. Please wait a few seconds before sending more messages.'
      USING errcode = 'P0001';
  END IF;

  -- Preserve newlines while stripping invisible control characters
  new.message := btrim(regexp_replace(coalesce(new.message, ''), E'[\\x00-\\x09\\x0B-\\x1F\\x7F]+', '', 'g'));
  IF char_length(new.message) < 1 OR char_length(new.message) > 500 THEN
    RAISE EXCEPTION 'Message must be between 1 and 500 characters.'
      USING errcode = '22023';
  END IF;

  new.created_at := now();
  RETURN new;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Harden evaluate_jarvis_route() search_path (Remove pg_temp)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.evaluate_jarvis_route(
  p_user_id uuid,
  p_need_score numeric,
  p_daily_global_cap integer DEFAULT 480,
  p_rpm_cap integer DEFAULT 13,
  p_user_daily_cap integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today_ist date;
  v_need numeric;
  v_daily_cap integer;
  v_rpm_cap integer;
  v_user_cap integer;
  v_q_used integer;
  v_r_60 integer;
  v_v_user integer;
  v_u_used integer;
  v_s_quota numeric;
  v_s_load numeric;
  v_s_speed numeric;
  v_s_user numeric;
  v_tau numeric;
  v_allow boolean;
  v_reason text;
  v_routed_to text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'allow_gemini', false,
      'reason', 'missing_user',
      'tau', 1.0,
      'need_score', 0.0
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('jarvis_router_gate'));

  DELETE FROM public.jarvis_request_log
  WHERE created_at < now() - interval '48 hours';

  v_today_ist := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_need := least(1.0, greatest(0.0, coalesce(p_need_score, 0.0)));
  v_daily_cap := greatest(1, coalesce(p_daily_global_cap, 480));
  v_rpm_cap := greatest(1, coalesce(p_rpm_cap, 13));
  v_user_cap := greatest(1, coalesce(p_user_daily_cap, 10));

  SELECT count(*)
  INTO v_q_used
  FROM public.jarvis_request_log
  WHERE usage_date_ist = v_today_ist
    AND routed_to = 'gemini';

  SELECT count(*)
  INTO v_r_60
  FROM public.jarvis_request_log
  WHERE created_at >= now() - interval '60 seconds'
    AND routed_to = 'gemini';

  SELECT count(*)
  INTO v_v_user
  FROM public.jarvis_request_log
  WHERE user_id = p_user_id
    AND created_at >= now() - interval '60 seconds';

  SELECT count(*)
  INTO v_u_used
  FROM public.jarvis_request_log
  WHERE user_id = p_user_id
    AND usage_date_ist = v_today_ist
    AND routed_to = 'gemini';

  v_s_quota := least(1.0, power(v_q_used::numeric / v_daily_cap::numeric, 2));
  v_s_load := least(1.0, v_r_60::numeric / 12.0);
  v_s_speed := least(1.0, v_v_user::numeric / 3.0);
  v_s_user := least(1.0, power(v_u_used::numeric / v_user_cap::numeric, 2));

  v_tau := least(
    1.0,
    0.10 + 0.35 * v_s_quota + 0.25 * v_s_load + 0.35 * v_s_speed + 0.15 * v_s_user
  );

  IF v_q_used >= v_daily_cap THEN
    v_allow := false;
    v_reason := 'global_daily_cap';
  ELSIF v_r_60 >= v_rpm_cap THEN
    v_allow := false;
    v_reason := 'global_rpm_cap';
  ELSIF v_u_used >= v_user_cap THEN
    v_allow := false;
    v_reason := 'user_daily_cap';
  ELSIF v_need < v_tau THEN
    v_allow := false;
    v_reason := 'load_shed_local';
  ELSE
    v_allow := true;
    v_reason := 'adaptive_pass';
  END IF;

  v_routed_to := CASE WHEN v_allow THEN 'gemini' ELSE 'local' END;

  INSERT INTO public.jarvis_request_log (
    user_id,
    usage_date_ist,
    need_score,
    scarcity_tau,
    routed_to,
    reason
  ) VALUES (
    p_user_id,
    v_today_ist,
    round(v_need, 3),
    round(v_tau, 3),
    v_routed_to,
    v_reason
  );

  RETURN jsonb_build_object(
    'allow_gemini', v_allow,
    'reason', v_reason,
    'tau', round(v_tau, 3),
    'need_score', round(v_need, 3)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_jarvis_route(uuid, numeric, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_jarvis_route(uuid, numeric, integer, integer, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Deterministic Hourly Cleanup of jarvis_request_log in purge_expired_rides()
-- ----------------------------------------------------------------------------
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

  DELETE FROM public.ride_post_audit
  WHERE created_at < now() - interval '48 hours';

  DELETE FROM public.jarvis_request_log
  WHERE created_at < now() - interval '48 hours';

  DELETE FROM public.email_dispatch_audit
  WHERE sent_at < now() - interval '7 days';

  DELETE FROM net._http_response
  WHERE created < now() - interval '7 days';
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_rides() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Harden Email & Push Triggers (Remove pg_temp + Enforce BITS recipient domain)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_admin_bug_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, net, extensions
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

CREATE OR REPLACE FUNCTION public.notify_push_on_ride_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, net, extensions
AS $$
DECLARE
  v_event text;
  v_url text;
  v_secret text;
BEGIN
  IF tg_op = 'INSERT' THEN
    v_event := 'request_created';
  ELSIF tg_op = 'UPDATE' AND old.status IS DISTINCT FROM new.status AND new.status = 'accepted' THEN
    v_event := 'request_accepted';
  ELSE
    RETURN new;
  END IF;

  SELECT btrim(value) INTO v_url
  FROM public.private_email_config
  WHERE key = 'push_function_url';

  SELECT btrim(value) INTO v_secret
  FROM public.private_email_config
  WHERE key = 'push_webhook_secret';

  IF coalesce(v_url, '') = '' OR v_url = 'PASTE_PUSH_FUNCTION_URL_HERE' THEN
    RETURN new;
  END IF;

  PERFORM net.http_post(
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

  RETURN new;
EXCEPTION
  WHEN others THEN
    RAISE WARNING 'notify_push_on_ride_request failed: %', sqlerrm;
    RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_new_ride_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, net, extensions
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

  IF NOT public.try_consume_daily_email_quota(90) THEN
    RAISE WARNING 'Daily email circuit-breaker reached; skipping request email.';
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

CREATE OR REPLACE FUNCTION public.notify_request_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, net, extensions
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

  IF NOT public.try_consume_daily_email_quota(90) THEN
    RAISE WARNING 'Daily email circuit-breaker reached; skipping accepted email.';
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

CREATE OR REPLACE FUNCTION public.notify_on_ride_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, net, extensions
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

  IF NOT public.try_consume_daily_email_quota(90) THEN
    RAISE WARNING 'Daily email circuit-breaker reached; skipping chat email.';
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
