/**
 * POST /api/pc-sync   header x-sync-token: <PC_SYNC_TOKEN>
 * Body: { pcs: { "pc-bino": 120, "pc-iyoo": 0 } }  (menit sisa per PC, 0 = idle)
 *
 * Temporary feed from scripts/GCWatcher.exe (GBilling log watcher) until gcnet-server
 * replaces GBilling via its own dedicated /api/gcnet-bridge/* endpoints.
 * Skips redundant DB writes when a PC's status & minute estimate haven't meaningfully changed
 * to avoid spamming Supabase Realtime events on the free tier.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { parseSyncBody, pcTimerUpdate, tokenOk } from "@/lib/pc-sync";

const TIMER_DRIFT_MS = 45_000;

export async function POST(req: Request) {
  if (!tokenOk(req.headers.get("x-sync-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const map = parseSyncBody(body);
  if (!map) return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });

  const now = Date.now();
  const pcIds = Object.keys(map);
  const { data: existingRows } = await supabaseAdmin
    .from("pcs")
    .select("id, status, expected_empty_time")
    .in("id", pcIds);

  const existing = new Map(
    (existingRows || []).map((row) => [row.id as string, row as { id: string; status: string; expected_empty_time: string | null }])
  );

  let updated = 0;
  for (const [pcId, minutesLeft] of Object.entries(map)) {
    const cur = existing.get(pcId);
    if (cur?.status === "maintenance") continue;

    const next = pcTimerUpdate(minutesLeft, now);
    if (cur && cur.status === next.status) {
      if (next.expected_empty_time === null && cur.expected_empty_time === null) {
        continue;
      }
      if (next.expected_empty_time && cur.expected_empty_time) {
        const diff = Math.abs(
          new Date(next.expected_empty_time).getTime() - new Date(cur.expected_empty_time).getTime()
        );
        if (diff < TIMER_DRIFT_MS) continue;
      }
    }

    const { error } = await supabaseAdmin
      .from("pcs")
      .update(next)
      .eq("id", pcId)
      .neq("status", "maintenance");
    if (error) {
      console.error("[pc-sync] update failed:", pcId, error.message);
      return NextResponse.json({ error: "Gagal update PC." }, { status: 500 });
    }
    updated++;
  }
  // Freshness stamp: the booking page flags PC times as not-live once this goes stale.
  await supabaseAdmin.from("settings").update({ pc_synced_at: new Date(now).toISOString() }).eq("id", 1);
  return NextResponse.json({ ok: true, updated });
}
