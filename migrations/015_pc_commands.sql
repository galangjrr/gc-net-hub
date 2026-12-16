-- 015_pc_commands.sql
-- Command queue for 2-way bridge between GC Net Booking (Vercel/Supabase) and gcnet-server (local Rust billing).

CREATE TABLE IF NOT EXISTS public.pc_commands (
  id BIGSERIAL PRIMARY KEY,
  pc_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('unlock', 'add_time', 'stop', 'lock')),
  minutes INTEGER NOT NULL DEFAULT 0 CHECK (minutes >= 0 AND minutes <= 1440),
  price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0 AND price <= 5000000),
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed', 'expired')),
  result_message TEXT,
  created_by TEXT NOT NULL DEFAULT 'operator',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pc_commands_pending_created
  ON public.pc_commands (created_at ASC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_pc_commands_pc_created
  ON public.pc_commands (pc_id, created_at DESC);

ALTER TABLE public.pc_commands ENABLE ROW LEVEL SECURITY;
-- Service role only: no public/anon/authenticated policies.
