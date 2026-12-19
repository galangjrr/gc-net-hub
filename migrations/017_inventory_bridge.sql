-- 017_inventory_bridge.sql
-- POS / Etalase Inventory Sync (Fase 3) antara GC Net Booking (Supabase) dan gcnet-server (SQLite lokal).

-- 1. Ledger event idempoten dari Hub (stok terjual/restock, tambah/ubah item, hapus item)
CREATE TABLE IF NOT EXISTS public.inventory_ledger (
  id BIGSERIAL PRIMARY KEY,
  idem_key TEXT NOT NULL UNIQUE,
  item_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('web', 'hub')),
  kind TEXT NOT NULL CHECK (kind IN ('stock', 'upsert', 'delete')),
  delta_stock INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_ledger_item_created
  ON public.inventory_ledger (item_id, created_at DESC);

ALTER TABLE public.inventory_ledger ENABLE ROW LEVEL SECURITY;
-- Service role only: tanpa policy anon/authenticated.

-- 2. Mutasi stok atomik (tanpa race read-modify-write antara kasir web dan Hub)
CREATE OR REPLACE FUNCTION public.inventory_apply_delta(p_id TEXT, p_delta INTEGER)
RETURNS INTEGER
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.inventory
     SET stock = GREATEST(0, stock + p_delta)
   WHERE id = p_id
  RETURNING stock;
$$;

REVOKE ALL ON FUNCTION public.inventory_apply_delta(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inventory_apply_delta(TEXT, INTEGER) TO service_role;
