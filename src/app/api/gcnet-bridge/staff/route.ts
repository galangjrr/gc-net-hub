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
    .select("id, username")
    .limit(500);
  const byUsername = new Map<string, string>();
  for (const r of existingRows || []) {
    if (r.username) byUsername.set(String(r.username).trim().toLowerCase(), String(r.id));
  }

  let mirrored = 0;
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const s = entry as Record<string, unknown>;
    const username = typeof s.username === "string" ? s.username.trim().slice(0, 64) : "";
    if (!username) continue;
    const full_name =
      typeof s.full_name === "string" && s.full_name.trim() ? s.full_name.trim().slice(0, 80) : username;
    const roleRaw = typeof s.role === "string" ? s.role.trim().toLowerCase() : "operator";
    const role = roleRaw === "owner" || roleRaw === "admin" || roleRaw === "manager" ? roleRaw : "operator";
    const is_active = s.is_active !== false;
    const hub_pass_hash = typeof s.hub_pass_hash === "string" ? s.hub_pass_hash.trim().slice(0, 200) : "";

    const existingId = byUsername.get(username.toLowerCase());
    if (existingId) {
      const { error } = await supabaseAdmin
        .from("staff")
        .update({ full_name, role, is_active, hub_pass_hash })
        .eq("id", existingId);
      if (!error) mirrored += 1;
    } else {
      const { error } = await supabaseAdmin.from("staff").insert({
        username,
        full_name,
        role,
        is_active,
        hub_pass_hash,
      });
      if (!error) mirrored += 1;
    }
  }

  return NextResponse.json({ ok: true, mirrored });
}
