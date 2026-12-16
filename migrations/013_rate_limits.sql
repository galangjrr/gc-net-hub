-- 013: Shared rate-limit store across serverless instances (Vercel).
-- Replaces per-instance in-memory Maps with atomic PostgreSQL counters.
-- Locked down with RLS so only service_role (supabaseAdmin) can access it.

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL,
  locked_until timestamptz
);

CREATE INDEX IF NOT EXISTS rate_limits_reset_at_idx ON public.rate_limits (reset_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomic fixed-window counter for public endpoints (booking, charge, snap, status).
CREATE OR REPLACE FUNCTION public.rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_ms integer
)
RETURNS TABLE(allowed boolean, current_count integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := (p_window_ms || ' milliseconds')::interval;
  v_count integer;
  v_reset timestamptz;
BEGIN
  INSERT INTO public.rate_limits (key, count, reset_at, locked_until)
  VALUES (p_key, 1, v_now + v_window, NULL)
  ON CONFLICT (key) DO UPDATE SET
    count = CASE
      WHEN public.rate_limits.reset_at <= v_now THEN 1
      ELSE public.rate_limits.count + 1
    END,
    reset_at = CASE
      WHEN public.rate_limits.reset_at <= v_now THEN v_now + v_window
      ELSE public.rate_limits.reset_at
    END,
    locked_until = NULL
  RETURNING public.rate_limits.count, public.rate_limits.reset_at
  INTO v_count, v_reset;

  RETURN QUERY SELECT (v_count <= p_limit), v_count, v_reset;
END;
$$;

-- Atomic failure counter with lockout for auth endpoints (login, passkey).
CREATE OR REPLACE FUNCTION public.rate_limit_fail(
  p_key text,
  p_max_attempts integer,
  p_lock_ms integer
)
RETURNS TABLE(current_count integer, locked_until timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_lock interval := (p_lock_ms || ' milliseconds')::interval;
  v_count integer;
  v_locked timestamptz;
BEGIN
  INSERT INTO public.rate_limits (key, count, reset_at, locked_until)
  VALUES (
    p_key,
    1,
    v_now + v_lock,
    CASE WHEN 1 >= p_max_attempts THEN v_now + v_lock ELSE NULL END
  )
  ON CONFLICT (key) DO UPDATE SET
    count = CASE
      WHEN (public.rate_limits.locked_until IS NOT NULL AND public.rate_limits.locked_until <= v_now)
        OR public.rate_limits.reset_at <= v_now
      THEN 1
      ELSE public.rate_limits.count + 1
    END,
    reset_at = v_now + v_lock,
    locked_until = CASE
      WHEN (public.rate_limits.locked_until IS NOT NULL AND public.rate_limits.locked_until <= v_now)
        OR public.rate_limits.reset_at <= v_now
      THEN CASE WHEN 1 >= p_max_attempts THEN v_now + v_lock ELSE NULL END
      WHEN public.rate_limits.count + 1 >= p_max_attempts
      THEN v_now + v_lock
      ELSE public.rate_limits.locked_until
    END
  RETURNING public.rate_limits.count, public.rate_limits.locked_until
  INTO v_count, v_locked;

  RETURN QUERY SELECT v_count, v_locked;
END;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_fail(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_fail(text, integer, integer) TO service_role;
