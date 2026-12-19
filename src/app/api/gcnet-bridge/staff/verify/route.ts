/**
 * POST /api/gcnet-bridge/staff/verify   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 *
 * Online fallback password verification for gcnet-server when a cloud staff account
 * does not yet have a cached offline `hub_pass_hash` (e.g. legacy HMAC/scrypt account
 * that hasn't logged in on web since migration 018). On success, backfills `hub_pass_hash`
 * in Supabase and returns it so Hub can verify future shifts offline.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ADMIN_PASSWORD, ADMIN_USERNAME, hashStaffPassword, safeStringEqual, verifyStaffPassword } from "@/lib/auth";
import { bridgeTokenOk, hashHubStaffPassword, parseStaffVerifyBody } from "@/lib/pc-bridge";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseStaffVerifyBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Username dan password wajib diisi." }, { status: 400 });
  }

  const { username, password } = parsed;

  const { data: staffMember } = await supabaseAdmin
    .from("staff")
    .select("id, username, full_name, role, is_active, password_hash, hub_pass_hash")
    .eq("username", username)
    .maybeSingle();

  if (staffMember) {
    if (staffMember.is_active === false) {
      return NextResponse.json({ ok: false, error: "Akun staff nonaktif." }, { status: 403 });
    }
    const check = verifyStaffPassword(password, staffMember.password_hash);
    // Master gcnet juga boleh cocok dengan ADMIN_PASSWORD env (konsisten dengan /api/auth/login).
    const masterEnvOk =
      username === "gcnet" && !!ADMIN_PASSWORD && safeStringEqual(password, ADMIN_PASSWORD.trim());

    if (check.valid || masterEnvOk) {
      const hubHash = staffMember.hub_pass_hash || hashHubStaffPassword(staffMember.username, password);
      const patch: Record<string, string> = {};
      if (check.needsRehash) patch.password_hash = hashStaffPassword(password);
      if (!staffMember.hub_pass_hash) patch.hub_pass_hash = hubHash;
      if (Object.keys(patch).length > 0) {
        await supabaseAdmin.from("staff").update(patch).eq("id", staffMember.id);
      }
      return NextResponse.json({
        ok: true,
        id: staffMember.id,
        username: staffMember.username,
        full_name: staffMember.full_name || staffMember.username,
        role: staffMember.role || "operator",
        hub_pass_hash: hubHash,
      });
    }
    return NextResponse.json({ ok: false, error: "Password salah." }, { status: 401 });
  }

  // Fallback env-only admin jika belum ada baris di tabel staff.
  if (ADMIN_PASSWORD && username === "gcnet" && safeStringEqual(password, ADMIN_PASSWORD.trim())) {
    return NextResponse.json({
      ok: true,
      id: "acc-owner-gcnet",
      username: "gcnet",
      full_name: "GC Net Super Admin",
      role: "super_admin",
      hub_pass_hash: hashHubStaffPassword("gcnet", password),
    });
  }
  if (
    ADMIN_USERNAME &&
    ADMIN_PASSWORD &&
    username === ADMIN_USERNAME.trim().toLowerCase() &&
    safeStringEqual(password, ADMIN_PASSWORD.trim())
  ) {
    return NextResponse.json({
      ok: true,
      id: `env-${username}`,
      username,
      full_name: username,
      role: "admin",
      hub_pass_hash: hashHubStaffPassword(username, password),
    });
  }

  return NextResponse.json({ ok: false, error: "Username atau password salah." }, { status: 401 });
}
