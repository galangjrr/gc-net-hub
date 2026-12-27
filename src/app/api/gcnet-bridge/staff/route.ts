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

/**
 * POST /api/gcnet-bridge/staff   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 *
 * Hub = Source of Truth: mirrors Hub's local staff list into Supabase `staff` table.
 */
export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const rawList = body && typeof body === "object" ? (body as { staff?: unknown }).staff : null;
  if (!Array.isArray(rawList) || rawList.length > 200) {
    return NextResponse.json({ error: "Body staff sync tidak valid." }, { status: 400 });
  }

  const { data: existingRows } = await supabaseAdmin
    .from("staff")
    .select("id, username, role")
    .limit(500);
  const byUsername = new Map<string, { id: string; role: string }>();
  for (const r of existingRows || []) {
    if (r.username) byUsername.set(String(r.username).trim().toLowerCase(), { id: String(r.id), role: r.role });
  }

  // Hanya memperbarui akun yang sudah ada. Akun login web baru dibuat di /admin/accounts karena butuh
  // password web, dan akun pemilik tidak pernah diturunkan perannya atau dimatikan dari Hub.
  let mirrored = 0;
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const s = entry as Record<string, unknown>;
    const username = typeof s.username === "string" ? s.username.trim().toLowerCase() : "";
    const existing = byUsername.get(username);
    if (!existing || existing.role === "super_admin" || existing.role === "owner") continue;
    const patch: Record<string, unknown> = { is_active: s.is_active !== false };
    if (typeof s.full_name === "string" && s.full_name.trim()) patch.full_name = s.full_name.trim().slice(0, 80);
    if (s.role === "admin" || s.role === "operator") patch.role = s.role;
    if (typeof s.hub_pass_hash === "string" && s.hub_pass_hash) patch.hub_pass_hash = s.hub_pass_hash.slice(0, 200);
    const { error } = await supabaseAdmin.from("staff").update(patch).eq("id", existing.id);
    if (!error) mirrored += 1;
  }

  return NextResponse.json({ ok: true, mirrored });
}
