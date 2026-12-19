-- ============================================================================
-- BPHC Cab Pool: Student Feature Suggestions + Admin-Only Inbox
--
-- Note: Already applied to live Supabase project `axwmfvbecwczeabpwigk`
-- via migration `027_3month_booking_and_feature_suggestions`.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.feature_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 3 AND 1000),
  current_screen text CHECK (current_screen IS NULL OR char_length(current_screen) <= 120),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feature_suggestions_status_created
  ON public.feature_suggestions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feature_suggestions_user_created
  ON public.feature_suggestions (user_id, created_at DESC);

ALTER TABLE public.feature_suggestions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.feature_suggestions FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feature_suggestions TO authenticated;

DROP POLICY IF EXISTS "Students can submit feature suggestions" ON public.feature_suggestions;
CREATE POLICY "Students can submit feature suggestions"
  ON public.feature_suggestions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_campus_student())
    AND (SELECT auth.uid()) IS NOT NULL
    AND (SELECT auth.uid()) = user_id
  );

DROP POLICY IF EXISTS "Only admin can view feature suggestions" ON public.feature_suggestions;
CREATE POLICY "Only admin can view feature suggestions"
  ON public.feature_suggestions
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_bug_admin()));

DROP POLICY IF EXISTS "Only admin can update feature suggestions" ON public.feature_suggestions;
CREATE POLICY "Only admin can update feature suggestions"
  ON public.feature_suggestions
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_bug_admin()))
  WITH CHECK ((SELECT public.is_bug_admin()));

DROP POLICY IF EXISTS "Only admin can delete feature suggestions" ON public.feature_suggestions;
CREATE POLICY "Only admin can delete feature suggestions"
  ON public.feature_suggestions
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_bug_admin()));

CREATE OR REPLACE FUNCTION public.enforce_feature_suggestion_rules()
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
  new.status := 'open';
  new.created_at := now();

  IF new.user_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('suggestion:' || new.user_id::text));

    SELECT count(*)
    INTO v_recent_count
    FROM public.feature_suggestions
    WHERE user_id = new.user_id
      AND created_at > now() - interval '24 hours';

    IF v_recent_count >= 10 THEN
      RAISE EXCEPTION 'Daily suggestion limit reached. Please try again tomorrow.'
        USING errcode = 'P0001';
    END IF;
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_feature_suggestion_rules ON public.feature_suggestions;
CREATE TRIGGER trg_enforce_feature_suggestion_rules
  BEFORE INSERT ON public.feature_suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_feature_suggestion_rules();

REVOKE ALL ON FUNCTION public.enforce_feature_suggestion_rules() FROM public, anon, authenticated;
