-- 014: Create or upgrade chat_messages to 1-on-1 private threads per member.
-- Ensures member_id (thread owner) exists and locks RLS to per-member SELECT only.
-- All inserts go through /api/chat/messages using service_role (supabaseAdmin).

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL DEFAULT 'member',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  is_read BOOLEAN NOT NULL DEFAULT false
);

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS member_id TEXT;

UPDATE public.chat_messages
SET member_id = sender_id
WHERE sender_role = 'member' AND member_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at
  ON public.chat_messages (created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_member_id
  ON public.chat_messages (member_id, created_at ASC);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read chat_messages" ON public.chat_messages;
DROP POLICY IF EXISTS "Allow public insert chat_messages" ON public.chat_messages;
DROP POLICY IF EXISTS "Members read own chat thread" ON public.chat_messages;

-- Authenticated members can only read (and receive Realtime events for) their own thread.
CREATE POLICY "Members read own chat thread" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (member_id = auth.uid()::text);

-- Add to supabase_realtime publication only if not already present.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
END $$;
