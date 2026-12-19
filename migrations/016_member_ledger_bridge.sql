-- 016_member_ledger_bridge.sql
-- Unified Member + Balance (Fase 2) between GC Net Booking (Supabase) and gcnet-server (local SQLite).

-- 1. Kolom tambahan pada public.members untuk login bilik offline & anti double-spend
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS bilik_pass_hash TEXT,
  ADD COLUMN IF NOT EXISTS active_pc_id TEXT;

-- 2. Ledger mutasi saldo idempoten 2 arah (Web <-> Hub)
CREATE TABLE IF NOT EXISTS public.member_ledger (
  id BIGSERIAL PRIMARY KEY,
  idem_key TEXT NOT NULL UNIQUE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('web', 'hub')),
  delta_rupiah INTEGER NOT NULL,
  delta_secs INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_ledger_member_created
  ON public.member_ledger (member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_member_ledger_web_cursor
  ON public.member_ledger (id ASC)
  WHERE source = 'web';

ALTER TABLE public.member_ledger ENABLE ROW LEVEL SECURITY;
-- Service role only: no public/anon/authenticated policies.
