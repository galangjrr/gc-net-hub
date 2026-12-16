/**
 * POST /api/pc-sync   header x-sync-token: <PC_SYNC_TOKEN>
 * Body: { pcs: { "pc-bino": 120, "pc-iyoo": 0 }, source?: "gcnet-server" }
 *
 * Fed by scripts/GCWatcher.exe (GBilling) or directly by gcnet-server (Rust).
 * When source === "gcnet-server", also piggybacks pending remote commands from public.pc_commands
 * so the local billing server needs zero port forwarding and only one HTTP round-trip per tick.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { parseSyncBody, pcTimerUpdate, tokenOk } from "@/lib/pc-sync";
import { commandExpiredBeforeIso } from "@/lib/pc-bridge";

export async function POST(req: Request) {
  if (!tokenOk(req.headers.get("x-sync-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const isGcnetServer =
    Boolean(body && typeof body === "object" && (body as { source?: unknown }).source === "gcnet-server");

  const map = parseSyncBody(body, { allowEmpty: isGcnetServer });
  if (!map) return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });

  const now = Date.now();
  let updated = 0;
  for (const [pcId, minutesLeft] of Object.entries(map)) {
    const { error } = await supabaseAdmin
      .from("pcs")
      .update(pcTimerUpdate(minutesLeft, now))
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

  if (!isGcnetServer) {
    return NextResponse.json({ ok: true, updated });
  }

  // Expire stale pending commands (> 5 min) so an offline server never fires old clicks later.
  await supabaseAdmin
    .from("pc_commands")
    .update({
      status: "expired",
      result_message: "Server billing tidak merespons dalam 5 menit.",
      executed_at: new Date(now).toISOString(),
    })
    .eq("status", "pending")
    .lt("created_at", commandExpiredBeforeIso(now));

  const { data: commands, error: cmdErr } = await supabaseAdmin
    .from("pc_commands")
    .select("id, pc_id, action, minutes, price, note")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(20);

  if (cmdErr) {
    console.error("[pc-sync] fetch commands failed:", cmdErr.message);
    return NextResponse.json({ ok: true, updated, commands: [] });
  }

  return NextResponse.json({ ok: true, updated, commands: commands || [] });
}
