-- 020: Kapan GC Net Hub terakhir tersambung. Terpisah dari pc_synced_at, yang juga diisi GCWatcher.
-- Selama Hub aktif, harga, stok, dan kasir hanya diubah dari Hub.
-- Balik ke billing lama? Kosongkan supaya web bisa mengubah lagi:
--   UPDATE public.settings SET hub_synced_at = NULL WHERE id = 1;

ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS hub_synced_at timestamptz;
