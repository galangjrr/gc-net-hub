-- 021_hub_bookings.sql
-- Antrean booking dikelola dari GC Net Hub: bukti bayar DANA, dilewati, uang lebih, dan pembatalan dengan refund.
-- Jalankan SEBELUM deploy web versi ini. Aman dijalankan ulang.
-- Rollback: DROP FUNCTION accept_booking_payment, close_booking; kolom dan tabel tambahan boleh dibiarkan.

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS request_id text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS proof_at timestamptz;          -- terisi dan belum lunas = bukti sedang dicek
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS proof_reason text;             -- alasan bukti terakhir ditolak
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS proof_rejected_at timestamptz; -- batas bayar dihitung ulang dari sini
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS skipped_at timestamptz;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS extra_amount integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_request_id ON public.bookings (request_id) WHERE request_id IS NOT NULL;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_payment_method_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_payment_method_check CHECK (payment_method IN ('online', 'kasir', 'dana'));

-- Satu nomor referensi pembayaran hanya bisa melunasi satu booking, selamanya.
CREATE TABLE IF NOT EXISTS public.payment_refs (
  ref text PRIMARY KEY,
  booking_id text NOT NULL,
  method text NOT NULL,
  amount integer NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_refs_booking ON public.payment_refs (booking_id);

-- Screenshot bukti bayar, dihapus setelah 30 hari.
CREATE TABLE IF NOT EXISTS public.payment_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id text NOT NULL,
  path text NOT NULL,
  hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_proofs_booking ON public.payment_proofs (booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_proofs_hash ON public.payment_proofs (hash);

-- Booking lunas yang sudah selesai atau batal. Hub membacanya supaya uangnya tetap tercatat.
CREATE TABLE IF NOT EXISTS public.booking_closed (
  id text PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('cancelled', 'completed')),
  data jsonb NOT NULL,
  refund_amount integer,
  closed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_booking_closed_at ON public.booking_closed (closed_at);

ALTER TABLE public.payment_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_closed ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 4194304, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 4194304, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Terima uang untuk satu booking. Hasil: paid, same (sudah pernah diterima), extra (booking sudah lunas, uang ini lebih),
-- ref_used (referensi milik booking lain), missing.
CREATE OR REPLACE FUNCTION public.accept_booking_payment(p_id text, p_ref text, p_amount integer, p_method text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.bookings%ROWTYPE;
  v_owner text;
  v_known boolean;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;

  SELECT EXISTS (SELECT 1 FROM public.payment_refs WHERE booking_id = p_id) INTO v_known;
  INSERT INTO public.payment_refs (ref, booking_id, method, amount) VALUES (p_ref, p_id, p_method, p_amount)
  ON CONFLICT (ref) DO NOTHING;
  IF NOT FOUND THEN
    SELECT booking_id INTO v_owner FROM public.payment_refs WHERE ref = p_ref;
    RETURN CASE WHEN v_owner = p_id THEN 'same' ELSE 'ref_used' END;
  END IF;

  IF b.payment_status = 'paid' THEN
    -- Lunas online sebelum tabel ini ada: referensi pertama yang datang adalah pembayaran aslinya.
    IF p_method = 'online' AND b.payment_method = 'online' AND NOT v_known THEN RETURN 'same'; END IF;
    UPDATE public.bookings SET extra_amount = extra_amount + p_amount WHERE id = p_id;
    RETURN 'extra';
  END IF;

  -- Giliran dihitung dari saat bukti dikirim, supaya pemain tidak kalah urutan karena admin terlambat mengecek.
  UPDATE public.bookings
  SET payment_status = 'paid', payment_method = p_method, paid_at = CASE WHEN p_method = 'dana' THEN coalesce(b.proof_at, now()) ELSE now() END, paid_amount = p_amount, proof_reason = NULL
  WHERE id = p_id;
  RETURN 'paid';
END;
$$;

-- Tutup booking dan simpan catatannya untuk Hub dalam satu langkah. Hasil: ok, missing, extra (uang lebih belum dikembalikan).
CREATE OR REPLACE FUNCTION public.close_booking(p_id text, p_status text, p_refund integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.bookings%ROWTYPE;
  p public.pakets%ROWTYPE;
  v_paid integer;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF b.extra_amount > 0 THEN RETURN 'extra'; END IF;
  IF b.payment_status = 'paid' THEN
    SELECT * INTO p FROM public.pakets WHERE id = b.paket_id;
    v_paid := coalesce(b.paid_amount, p.price, 0);
    INSERT INTO public.booking_closed (id, status, data, refund_amount)
    VALUES (
      b.id, p_status,
      jsonb_build_object(
        'pc_id', b.pc_id, 'player_name', b.player_name, 'payment_method', b.payment_method,
        'paid_at', b.paid_at, 'created_at', b.created_at, 'paid_amount', v_paid,
        'paket_name', p.name, 'price', coalesce(p.price, 0), 'duration_minutes', coalesce(p.duration_minutes, 0)
      ),
      CASE WHEN p_status = 'cancelled' THEN least(greatest(coalesce(p_refund, v_paid), 0), v_paid) END
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
  DELETE FROM public.bookings WHERE id = p_id;
  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.accept_booking_payment(text, text, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_booking(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_booking_payment(text, text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_booking(text, text, integer) TO service_role;
