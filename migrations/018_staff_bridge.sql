-- Migrasi: Staff & Role Auth Sync antara GC Net Booking dan GC Net Hub
-- Menambahkan hub_pass_hash (iterated SHA-256 yang kompatibel offline dengan gcnet_core::hash_password)
-- agar staff yang dibuat/login di web bisa verifikasi shift secara offline di LAN Hub.

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS hub_pass_hash TEXT NOT NULL DEFAULT '';
