/**
 * POST /api/gcnet-bridge/sync   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 * Body: { pcs: { "pc-bino": 120, "pc-iyoo": 0 } }
 *
 * Dedicated 2-way sync endpoint for gcnet-server (Rust billing).
 * Separate from /api/pc-sync (temporary GBilling watcher) so the watcher can be retired cleanly.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { parseSyncBody, pcTimerUpdate } from "@/lib/pc-sync";
import { bridgeTokenOk, commandExpiredBeforeIso, parseMaintenanceChanges } from "@/lib/pc-bridge";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const map = parseSyncBody(body, { allowEmpty: true });
  const maintChanges = parseMaintenanceChanges(body);
  if (!map || !maintChanges) {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const now = Date.now();
  let updated = 0;

  for (const [pcId, isMaint] of Object.entries(maintChanges)) {
    const query = isMaint
      ? supabaseAdmin
          .from("pcs")
          .update({ status: "maintenance", expected_empty_time: null })
          .eq("id", pcId)
      : supabaseAdmin
          .from("pcs")
          .update({ status: "available", expected_empty_time: null })
          .eq("id", pcId)
          .eq("status", "maintenance");
    const { error } = await query;
    if (error) {
      console.error("[gcnet-bridge/sync] maintenance update failed:", pcId, error.message);
      return NextResponse.json({ error: "Gagal update maintenance PC." }, { status: 500 });
    }
    updated++;
  }

  for (const [pcId, minutesLeft] of Object.entries(map)) {
    const { error } = await supabaseAdmin
      .from("pcs")
      .update(pcTimerUpdate(minutesLeft, now))
      .eq("id", pcId)
      .neq("status", "maintenance");
    if (error) {
      console.error("[gcnet-bridge/sync] update failed:", pcId, error.message);
      return NextResponse.json({ error: "Gagal update PC." }, { status: 500 });
    }
    updated++;
  }

  await supabaseAdmin
    .from("settings")
    .update({ pc_synced_at: new Date(now).toISOString() })
    .eq("id", 1);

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

  const [{ data: commands, error: cmdErr }, { data: maintRows }] = await Promise.all([
    supabaseAdmin
      .from("pc_commands")
      .select("id, pc_id, action, minutes, price, note")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(20),
    supabaseAdmin
      .from("pcs")
      .select("id")
      .eq("status", "maintenance"),
  ]);

  const maintenancePcs = (maintRows || []).map((r) => r.id);

  if (cmdErr) {
    console.error("[gcnet-bridge/sync] fetch commands failed:", cmdErr.message);
    return NextResponse.json({ ok: true, updated, commands: [], maintenance_pcs: maintenancePcs });
  }

  return NextResponse.json({
    ok: true,
    updated,
    commands: commands || [],
    maintenance_pcs: maintenancePcs,
  });
}
