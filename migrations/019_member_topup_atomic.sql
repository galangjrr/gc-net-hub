-- 019_member_topup_atomic.sql
-- Top-up kasir web: saldo dan member_ledger masuk bersamaan atau tidak sama sekali.
-- Jalankan SEBELUM deploy route /api/admin/members yang memanggil fungsi ini. Butuh 016.

CREATE OR REPLACE FUNCTION public.member_topup_web(
  p_member UUID, p_amount INTEGER, p_max INTEGER, p_idem TEXT, p_note TEXT
)
RETURNS NUMERIC
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_balance NUMERIC;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal top up tidak valid';
  END IF;

  UPDATE public.members
     SET balance = COALESCE(balance, 0) + p_amount, updated_at = NOW()
   WHERE id = p_member AND COALESCE(balance, 0) + p_amount <= p_max
  RETURNING balance INTO v_balance;

  -- NULL = member tidak ada atau plafon terlampaui; tidak ada yang berubah.
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.member_ledger (idem_key, member_id, source, delta_rupiah, note)
  VALUES (p_idem, p_member, 'web', p_amount, p_note);

  RETURN v_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.member_topup_web(UUID, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_topup_web(UUID, INTEGER, INTEGER, TEXT, TEXT) TO service_role;
