-- Security hardening for BPHC Cab Pool:
-- 1. Require verified Google OAuth identity inside is_campus_student() and is_bug_admin()
-- 2. Block new ride_messages INSERTs if the parent ride has been auto-hidden for abuse reports

CREATE OR REPLACE FUNCTION public.is_campus_student()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND NOT coalesce(((SELECT auth.jwt()) ->> 'is_anonymous')::boolean, false)
    AND coalesce(((SELECT auth.jwt()) -> 'app_metadata' ->> 'provider'), '') = 'google'
    AND coalesce((((SELECT auth.jwt()) -> 'user_metadata') ->> 'email_verified')::boolean, false)
    AND lower(coalesce((SELECT auth.jwt()) ->> 'email', '')) LIKE '%@hyderabad.bits-pilani.ac.in'
    AND split_part(lower(coalesce((SELECT auth.jwt()) ->> 'email', '')), '@', 2) = 'hyderabad.bits-pilani.ac.in'
    AND split_part(lower(coalesce((SELECT auth.jwt()) ->> 'email', '')), '@', 1) <> '';
$function$;

CREATE OR REPLACE FUNCTION public.is_bug_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND NOT coalesce(((SELECT auth.jwt()) ->> 'is_anonymous')::boolean, false)
    AND coalesce(((SELECT auth.jwt()) -> 'app_metadata' ->> 'provider'), '') = 'google'
    AND coalesce((((SELECT auth.jwt()) -> 'user_metadata') ->> 'email_verified')::boolean, false)
    AND lower(coalesce((SELECT auth.jwt()) ->> 'email', '')) = 'f20260575@hyderabad.bits-pilani.ac.in';
$function$;

DROP POLICY IF EXISTS "Accepted chat participants can send messages" ON public.ride_messages;
CREATE POLICY "Accepted chat participants can send messages"
  ON public.ride_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_campus_student())
    AND (SELECT auth.uid()) = sender_id
    AND EXISTS (
      SELECT 1
      FROM public.ride_requests req
      JOIN public.rides r ON r.id = req.ride_id
      WHERE req.id = ride_messages.request_id
        AND req.status = 'accepted'
        AND r.is_hidden = false
        AND (public.ride_expires_at(r.departure_time, r.flexibility_mins) + interval '2 hours') > now()
        AND (
          (SELECT auth.uid()) = req.requester_id
          OR (SELECT auth.uid()) = r.user_id
        )
    )
  );
