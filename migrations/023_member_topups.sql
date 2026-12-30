-- 023_member_topups.sql
-- Top-up member lewat QRIS di web: paket member atau nominal bebas, diteruskan ke Hub lewat member_ledger.
-- Jalankan SEBELUM deploy web versi ini. Butuh 016. Aman dijalankan ulang. Data lama tidak diubah.

BEGIN;

-- Etalase paket member dan tarif per jam, dikirim Hub tiap sinkron.
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS member_shop JSONB;

-- hub_seen_at: akun ini sudah ada di Hub, jadi top-up pasti punya tujuan. promo_held: skor perilaku menahan harga promo.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS hub_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS promo_held BOOLEAN NOT NULL DEFAULT FALSE;

-- Paket yang dibeli: { label, minutes, price, days }. days 0 = tidak hangus.
ALTER TABLE public.member_ledger ADD COLUMN IF NOT EXISTS pack JSONB;

CREATE TABLE IF NOT EXISTS public.member_topups (
  order_id   TEXT PRIMARY KEY,
  member_id  UUID REFERENCES public.members(id) ON DELETE SET NULL,
  label      TEXT NOT NULL,
  minutes    INTEGER NOT NULL CHECK (minutes > 0),
  price      INTEGER NOT NULL CHECK (price > 0),
  days       INTEGER NOT NULL CHECK (days >= 0),
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  qr_url     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_member_topups_member ON public.member_topups (member_id, created_at DESC);
ALTER TABLE public.member_topups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_topups FROM anon, authenticated;
GRANT ALL ON public.member_topups TO service_role;

-- Tandai lunas dan titipkan paketnya ke Hub, bersamaan atau tidak sama sekali. Aman dipanggil berkali-kali.
CREATE OR REPLACE FUNCTION public.accept_member_topup(p_order TEXT, p_amount INTEGER)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  t public.member_topups;
BEGIN
  SELECT * INTO t FROM public.member_topups WHERE order_id = p_order FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF t.status = 'paid' THEN RETURN 'already'; END IF;
  IF t.price <> p_amount THEN RETURN 'amount_mismatch'; END IF;
  IF t.member_id IS NULL THEN RETURN 'member_missing'; END IF;

  -- Hub membaca ledger berurutan dari id terakhir. Tanpa kunci ini, id kecil yang commit belakangan akan terlewat.
  LOCK TABLE public.member_ledger IN SHARE ROW EXCLUSIVE MODE;
  UPDATE public.member_topups SET status = 'paid', paid_at = NOW() WHERE order_id = p_order;
  INSERT INTO public.member_ledger (idem_key, member_id, source, delta_rupiah, delta_secs, note, pack)
  VALUES ('web:pack:' || t.order_id, t.member_id, 'web', t.price, t.minutes * 60, 'Top-up web ' || t.label,
          jsonb_build_object('label', t.label, 'minutes', t.minutes, 'price', t.price, 'days', t.days));
  RETURN 'paid';
END;
$$;
REVOKE ALL ON FUNCTION public.accept_member_topup(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_member_topup(TEXT, INTEGER) TO service_role;

COMMIT;
