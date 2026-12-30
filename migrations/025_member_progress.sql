-- 025_member_progress.sql
-- Misi, gelar, PC favorit, dan Raja PC. Semua angkanya dihitung Hub dan disalin ke sini.
-- Butuh 024. Aman dijalankan ulang. Data lama tidak dihapus. Web tetap jalan sebelum ini dijalankan, hanya bagian misi belum muncul.

BEGIN;

-- title dan show_name NULL = belum pernah diubah di web atau dikirim Hub sebagai kartu, jadi yang dipakai isi progress.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS progress  JSONB,
  ADD COLUMN IF NOT EXISTS title     TEXT CHECK (length(title) <= 40),
  ADD COLUMN IF NOT EXISTS show_name BOOLEAN;

-- Diganti, bukan ditambah: dua versi dengan nama sama membuat panggilan lama membingungkan PostgREST.
DROP FUNCTION IF EXISTS public.save_member_card(UUID, BIGINT, TEXT, INTEGER, TEXT);

-- Simpan kartu. p_ts NULL = diubah di web. p_ts terisi = dari Hub, dan diabaikan kalau web lebih baru.
-- Bagian yang NULL tidak diubah. Hasilnya card_ts yang berlaku, atau NULL kalau member tidak ada.
CREATE OR REPLACE FUNCTION public.save_member_card(
  p_id UUID, p_ts BIGINT, p_name TEXT, p_avatar INTEGER, p_photo TEXT, p_title TEXT DEFAULT NULL, p_show BOOLEAN DEFAULT NULL)
RETURNS BIGINT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  m public.members;
  ts BIGINT;
  pic INTEGER;
BEGIN
  SELECT * INTO m FROM public.members WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_ts IS NOT NULL AND p_ts <= m.card_ts THEN RETURN m.card_ts; END IF;
  ts := COALESCE(p_ts, GREATEST(EXTRACT(EPOCH FROM NOW())::BIGINT, m.card_ts + 1));
  pic := COALESCE(p_avatar, m.avatar_idx);

  IF p_avatar = 0 AND COALESCE(p_photo, '') <> '' THEN
    INSERT INTO public.member_photos (member_id, photo) VALUES (p_id, p_photo)
    ON CONFLICT (member_id) DO UPDATE SET photo = EXCLUDED.photo, updated_at = NOW();
  ELSIF pic <> 0 THEN
    DELETE FROM public.member_photos WHERE member_id = p_id;
  END IF;
  IF pic = 0 AND NOT EXISTS (SELECT 1 FROM public.member_photos WHERE member_id = p_id) THEN pic := 1; END IF;

  UPDATE public.members
  SET full_name = COALESCE(NULLIF(TRIM(p_name), ''), full_name), avatar_idx = pic, card_ts = ts,
      title = COALESCE(p_title, title), show_name = COALESCE(p_show, show_name), updated_at = NOW()
  WHERE id = p_id;
  RETURN ts;
END;
$$;
REVOKE ALL ON FUNCTION public.save_member_card(UUID, BIGINT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_card(UUID, BIGINT, TEXT, INTEGER, TEXT, TEXT, BOOLEAN) TO service_role;

COMMIT;

-- PostgREST membaca ulang kolom dan fungsi baru.
NOTIFY pgrst, 'reload schema';
