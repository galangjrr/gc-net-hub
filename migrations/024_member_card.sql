-- 024_member_card.sql
-- Kartu member: jam main dari Hub, gambar kucing atau foto sendiri, dan nama tampilan yang sama di web dan di PC.
-- Jalankan SEBELUM deploy web versi ini. Butuh 016 dan 023. Aman dijalankan ulang. Data lama tidak dihapus.

BEGIN;

-- card_ts: kapan nama atau gambar terakhir diubah, detik Unix. Yang terbaru antara web dan Hub berlaku.
-- photo_ok: admin mengizinkan foto sendiri, diatur di Hub.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS play_secs  BIGINT   NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS avatar_idx SMALLINT NOT NULL DEFAULT 1 CHECK (avatar_idx BETWEEN 0 AND 4),
  ADD COLUMN IF NOT EXISTS card_ts    BIGINT   NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS photo_ok   BOOLEAN  NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_members_card_ts ON public.members (card_ts DESC);

-- Foto dipisah supaya daftar member tetap ringan. Pemiliknya boleh membaca, hanya server yang boleh menulis.
CREATE TABLE IF NOT EXISTS public.member_photos (
  member_id  UUID PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  photo      TEXT NOT NULL CHECK (photo LIKE 'data:image/%' AND length(photo) <= 90000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.member_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_photos FROM anon, authenticated;
GRANT SELECT ON public.member_photos TO authenticated;
GRANT ALL ON public.member_photos TO service_role;
DROP POLICY IF EXISTS member_photos_own ON public.member_photos;
CREATE POLICY member_photos_own ON public.member_photos FOR SELECT TO authenticated USING (auth.uid() = member_id);

-- Foto akun Google untuk member yang sudah terdaftar.
UPDATE public.members m
SET avatar_url = COALESCE(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture')
FROM auth.users u
WHERE u.id = m.id AND COALESCE(m.avatar_url, '') = ''
  AND COALESCE(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture') LIKE 'https://%.googleusercontent.com/%';

-- Simpan kartu. p_ts NULL = diubah di web. p_ts terisi = dari Hub, dan diabaikan kalau web lebih baru.
-- p_name atau p_avatar NULL = tidak diubah. Hasilnya card_ts yang berlaku, atau NULL kalau member tidak ada.
CREATE OR REPLACE FUNCTION public.save_member_card(p_id UUID, p_ts BIGINT, p_name TEXT, p_avatar INTEGER, p_photo TEXT)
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
  SET full_name = COALESCE(NULLIF(TRIM(p_name), ''), full_name), avatar_idx = pic, card_ts = ts, updated_at = NOW()
  WHERE id = p_id;
  RETURN ts;
END;
$$;
REVOKE ALL ON FUNCTION public.save_member_card(UUID, BIGINT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_card(UUID, BIGINT, TEXT, INTEGER, TEXT) TO service_role;

COMMIT;
