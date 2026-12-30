-- 022_booking_slots.sql
-- Satu PC tidak bisa dibooking dua orang di jam yang sama, walau keduanya menekan tombol di detik yang sama.
-- Dipasang sebagai trigger supaya booking dari web, dari Hub, dan ubahan jadwal kena aturan yang sama.
-- Jalankan SEBELUM deploy web versi ini. Aman dijalankan ulang. Booking lama tidak diubah.
-- Rollback: DROP TRIGGER trg_booking_slot ON public.bookings; DROP FUNCTION public.check_booking_slot(), public.booking_slot_end(timestamptz, text);

BEGIN;

DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'scheduled_at')
     IS DISTINCT FROM 'timestamp with time zone' THEN
    RAISE EXCEPTION 'Kolom bookings.scheduled_at bukan timestamptz. Tidak ada yang diubah.';
  END IF;
END;
$$;

-- Kapan booking terjadwal selesai. Hitungannya harus sama dengan seatMinutes di src/lib/pc-bridge.ts.
CREATE OR REPLACE FUNCTION public.booking_slot_end(p_start timestamptz, p_paket text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT p_start + make_interval(mins => coalesce(
    (SELECT coalesce(
       nullif(greatest(p.duration_minutes, 0), 0)::integer,
       nullif((((extract(epoch FROM (p.fixed_end_time::text)::time - (p_start AT TIME ZONE 'Asia/Jakarta')::time) / 60)::integer % 1440) + 1440) % 1440, 0)
     ) FROM public.pakets p WHERE p.id::text = p_paket),
    60));
$$;

CREATE OR REPLACE FUNCTION public.check_booking_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_end timestamptz;
  o record;
BEGIN
  IF NEW.scheduled_at IS NULL OR NEW.pc_id IS NULL OR NEW.status NOT IN ('pending', 'active') THEN
    RETURN NEW;
  END IF;
  -- Uang online dan DANA yang sudah masuk tidak boleh ditolak di sini; kalau slotnya terlanjur diambil, Hub menandainya.
  -- Uang tunai masih di tangan pemain, jadi dicek dulu.
  IF TG_OP = 'UPDATE'
     AND NEW.pc_id IS NOT DISTINCT FROM OLD.pc_id
     AND NEW.scheduled_at IS NOT DISTINCT FROM OLD.scheduled_at
     AND NEW.paket_id IS NOT DISTINCT FROM OLD.paket_id
     AND NOT (NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' AND NEW.payment_method = 'kasir') THEN
    RETURN NEW;
  END IF;

  -- Antre per PC: yang kedua menunggu di sini sampai yang pertama selesai tersimpan, baru mengecek.
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-slot:' || NEW.pc_id::text, 0));

  v_end := public.booking_slot_end(NEW.scheduled_at, NEW.paket_id::text);
  SELECT b.scheduled_at AS dari, public.booking_slot_end(b.scheduled_at, b.paket_id::text) AS sampai,
         (b.payment_status = 'paid' OR b.proof_at IS NOT NULL) AS pasti
    INTO o
    FROM public.bookings b
   WHERE b.pc_id = NEW.pc_id
     AND b.id <> NEW.id
     AND b.scheduled_at IS NOT NULL
     AND b.status IN ('pending', 'active')
     AND b.skipped_at IS NULL
     AND (
       b.payment_status = 'paid'
       OR b.proof_at IS NOT NULL
       -- Ditahan 5 menit untuk membayar, sama dengan UNPAID_TTL_MS.slot. Bayar di kasir tidak menahan slot.
       OR (b.payment_method IN ('online', 'dana') AND coalesce(b.proof_rejected_at, b.created_at) > now() - interval '5 minutes')
     )
     AND b.scheduled_at < v_end
     AND public.booking_slot_end(b.scheduled_at, b.paket_id::text) > NEW.scheduled_at
   ORDER BY pasti DESC, b.scheduled_at
   LIMIT 1;

  IF FOUND THEN
    -- PT409 dibaca PostgREST sebagai HTTP 409.
    RAISE SQLSTATE 'PT409' USING
      MESSAGE = 'slot_taken',
      DETAIL = json_build_object('from', o.dari, 'to', o.sampai, 'sure', o.pasti)::text;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_booking_slot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_slot_end(timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_slot_end(timestamptz, text) TO service_role;

DROP TRIGGER IF EXISTS trg_booking_slot ON public.bookings;
CREATE TRIGGER trg_booking_slot
  BEFORE INSERT OR UPDATE OF pc_id, scheduled_at, paket_id, payment_status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.check_booking_slot();

-- Coba hitungannya ke semua paket. Kalau ada jam paket yang tidak terbaca, semua di atas ikut batal.
DO $$
BEGIN
  PERFORM public.booking_slot_end(now(), id::text) FROM public.pakets;
END;
$$;

COMMIT;
