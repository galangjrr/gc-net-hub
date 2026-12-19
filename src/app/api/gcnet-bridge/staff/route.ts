/**
 * GET /api/gcnet-bridge/staff   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 *
 * Returns staff accounts (with offline-compatible `hub_pass_hash`) so gcnet-server
 * mirrors staff list, roles, active flags, and offline shift passwords.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk } from "@/lib/pc-bridge";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: rows, error } = await supabaseAdmin
    .from("staff")
    .select("id, username, full_name, role, is_active, hub_pass_hash")
    .order("username", { ascending: true })
    .limit(200);

  if (error) {
    console.error("[gcnet-bridge/staff] query failed:", error.message);
    return NextResponse.json({ error: "Gagal mengambil data staff." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    staff: (rows || []).map((r) => ({
      id: r.id,
      username: (r.username || "").trim(),
      full_name: (r.full_name || r.username || "").trim(),
      role: (r.role || "operator").trim(),
      is_active: r.is_active !== false,
      hub_pass_hash: r.hub_pass_hash || "",
    })),
  });
}
