-- ============================================================================
-- BPHC Cab Pool — J.A.R.V.I.S. 3-Layer Adaptive Hybrid Router (Idempotent)
-- ============================================================================

-- 1. Telemetry & Rolling Log Table (Internal / Service Role Only)
CREATE TABLE IF NOT EXISTS public.jarvis_request_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  usage_date_ist date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  need_score numeric(4,3) NOT NULL CHECK (need_score >= 0 AND need_score <= 1),
  scarcity_tau numeric(4,3) NOT NULL CHECK (scarcity_tau >= 0 AND scarcity_tau <= 1),
  routed_to text NOT NULL CHECK (routed_to IN ('gemini', 'local')),
  reason text NOT NULL
);

CREATE INDEX IF NOT EXISTS jarvis_request_log_date_routed_idx
  ON public.jarvis_request_log (usage_date_ist, routed_to);

CREATE INDEX IF NOT EXISTS jarvis_request_log_created_at_idx
  ON public.jarvis_request_log (created_at DESC);

CREATE INDEX IF NOT EXISTS jarvis_request_log_user_created_idx
  ON public.jarvis_request_log (user_id, created_at DESC);

ALTER TABLE public.jarvis_request_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.jarvis_request_log FROM PUBLIC, anon, authenticated;

-- 2. Atomic Server-Side Adaptive Load-Shedding Decision RPC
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
SET search_path = public, pg_temp
AS $function$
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

  -- Transaction-scoped advisory lock prevents concurrent burst races past RPM/RPD caps
  PERFORM pg_advisory_xact_lock(hashtext('jarvis_router_gate'));

  -- Opportunistic retention cleanup (keep rolling 48-hour log compact)
  DELETE FROM public.jarvis_request_log
  WHERE created_at < now() - interval '48 hours';

  v_today_ist := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_need := least(1.0, greatest(0.0, coalesce(p_need_score, 0.0)));
  v_daily_cap := greatest(1, coalesce(p_daily_global_cap, 480));
  v_rpm_cap := greatest(1, coalesce(p_rpm_cap, 13));
  v_user_cap := greatest(1, coalesce(p_user_daily_cap, 10));

  -- Live rolling stress signals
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

  -- Normalized stress terms [0, 1]
  v_s_quota := least(1.0, power(v_q_used::numeric / v_daily_cap::numeric, 2));
  v_s_load := least(1.0, v_r_60::numeric / 12.0);
  v_s_speed := least(1.0, v_v_user::numeric / 3.0);
  v_s_user := least(1.0, power(v_u_used::numeric / v_user_cap::numeric, 2));

  -- Dynamic scarcity threshold tau
  v_tau := least(
    1.0,
    0.10 + 0.35 * v_s_quota + 0.25 * v_s_load + 0.35 * v_s_speed + 0.15 * v_s_user
  );

  -- Hard circuit breakers + adaptive load shedding (N vs tau)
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
$function$;

REVOKE ALL ON FUNCTION public.evaluate_jarvis_route(uuid, numeric, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_jarvis_route(uuid, numeric, integer, integer, integer)
  TO service_role;
