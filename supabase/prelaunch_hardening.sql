-- ============================================================================
-- BPHC Cab Pool — Final Pre-Launch Security Hardening (2h Chat Expiry Read RLS)
-- ============================================================================
-- Ensures expired 1-on-1 ride chats past the 2-hour grace window are blocked
-- from SELECT immediately at the database layer, even before the hourly pg_cron
-- purge deletes the parent ride row.
-- ============================================================================

DROP POLICY IF EXISTS "Accepted chat participants can read messages" ON public.ride_messages;

CREATE POLICY "Accepted chat participants can read messages"
ON public.ride_messages
FOR SELECT
TO authenticated
USING (
  (SELECT public.is_campus_student())
  AND EXISTS (
    SELECT 1
    FROM public.ride_requests req
    JOIN public.rides r ON r.id = req.ride_id
    WHERE req.id = ride_messages.request_id
      AND req.status = 'accepted'
      AND (public.ride_expires_at(r.departure_time, r.flexibility_mins) + interval '2 hours') > now()
      AND (
        (SELECT auth.uid()) = req.requester_id
        OR (SELECT auth.uid()) = r.user_id
      )
  )
);
