-- ============================================================================
-- BPHC Cab Pool: In-App Bug Reports, Strict Admin RLS & Admin-Only Web Push
--
-- Note: Already applied to live Supabase project `axwmfvbecwczeabpwigk`
-- via migration `022_bug_reports_and_admin_push`.
-- Safe & idempotent if re-executed manually in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bug_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 3 AND 1000),
  current_screen text CHECK (current_screen IS NULL OR char_length(current_screen) <= 120),
  device_info text CHECK (device_info IS NULL OR char_length(device_info) <= 200),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bug_reports_status_created
  ON public.bug_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bug_reports_user_created
  ON public.bug_reports (user_id, created_at DESC);

ALTER TABLE public.bug_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.bug_reports FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bug_reports TO authenticated;

CREATE OR REPLACE FUNCTION public.is_bug_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND NOT coalesce(((SELECT auth.jwt()) ->> 'is_anonymous')::boolean, false)
    AND lower(coalesce((SELECT auth.jwt()) ->> 'email', '')) = 'f20260575@hyderabad.bits-pilani.ac.in';
$$;

REVOKE ALL ON FUNCTION public.is_bug_admin() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_bug_admin() TO authenticated;

DROP POLICY IF EXISTS "Students can submit bug reports" ON public.bug_reports;
CREATE POLICY "Students can submit bug reports"
  ON public.bug_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_campus_student())
    AND (SELECT auth.uid()) IS NOT NULL
    AND (SELECT auth.uid()) = user_id
  );

DROP POLICY IF EXISTS "Only bug admin can view bug reports" ON public.bug_reports;
CREATE POLICY "Only bug admin can view bug reports"
  ON public.bug_reports
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_bug_admin()));

DROP POLICY IF EXISTS "Only bug admin can update bug reports" ON public.bug_reports;
CREATE POLICY "Only bug admin can update bug reports"
  ON public.bug_reports
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_bug_admin()))
  WITH CHECK ((SELECT public.is_bug_admin()));

DROP POLICY IF EXISTS "Only bug admin can delete bug reports" ON public.bug_reports;
CREATE POLICY "Only bug admin can delete bug reports"
  ON public.bug_reports
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_bug_admin()));

CREATE OR REPLACE FUNCTION public.enforce_bug_report_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_count integer;
BEGIN
  new.message := btrim(regexp_replace(coalesce(new.message, ''), '[[:cntrl:]]+', ' ', 'g'));
  new.current_screen := nullif(left(btrim(regexp_replace(coalesce(new.current_screen, ''), '[[:cntrl:]]+', ' ', 'g')), 120), '');
  new.device_info := nullif(left(btrim(regexp_replace(coalesce(new.device_info, ''), '[[:cntrl:]]+', ' ', 'g')), 200), '');
  new.status := 'open';
  new.created_at := now();

  IF new.user_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('bug-report:' || new.user_id::text));

    SELECT count(*)
    INTO v_recent_count
    FROM public.bug_reports
    WHERE user_id = new.user_id
      AND created_at > now() - interval '24 hours';

    IF v_recent_count >= 10 THEN
      RAISE EXCEPTION 'Daily bug report limit reached. Please try again later.'
        USING errcode = 'P0001';
    END IF;
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_bug_report_rules ON public.bug_reports;
CREATE TRIGGER trg_enforce_bug_report_rules
  BEFORE INSERT ON public.bug_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_bug_report_rules();

CREATE OR REPLACE FUNCTION public.notify_admin_bug_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'net', 'extensions', 'pg_catalog'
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

  -- Push ONLY to admin subscriptions; NEVER send email (0/100 email quota used)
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

DROP TRIGGER IF EXISTS trg_notify_admin_bug_report ON public.bug_reports;
CREATE TRIGGER trg_notify_admin_bug_report
  AFTER INSERT ON public.bug_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_admin_bug_report();

REVOKE ALL ON FUNCTION public.enforce_bug_report_rules() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_admin_bug_report() FROM public, anon, authenticated;
