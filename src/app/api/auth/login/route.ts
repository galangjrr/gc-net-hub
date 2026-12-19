import { NextResponse } from "next/server";
import {
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
  createAdminSessionToken,
  hashStaffPassword,
  verifyStaffPassword,
  safeStringEqual,
} from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { hashHubStaffPassword } from "@/lib/pc-bridge";
import { getClientIp, checkAuthLockout, recordAuthFailure, resetAuthFailures } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rateCheck = await checkAuthLockout("auth-login", ip);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan gagal. Akses dikunci sementara selama ${rateCheck.waitMinutes} menit demi keamanan.` },
        { status: 429 }
      );
    }

    const { username, password, rememberMe } = await req.json();

    const normalizedUser = (username || "").trim().toLowerCase();
    const cleanPass = (password || "").trim();

    if (!normalizedUser || !cleanPass) {
      return NextResponse.json({ error: "Username dan Password wajib diisi" }, { status: 400 });
    }

    let isAuthenticated = false;
    let matchedUser = normalizedUser;
    let matchedRole = 'operator';

    // 1. Primary GC Net Master Owner Credential (fail-closed: wajib ada ADMIN_PASSWORD di env)
    if (ADMIN_PASSWORD && normalizedUser === "gcnet" && safeStringEqual(cleanPass, ADMIN_PASSWORD.trim())) {
      isAuthenticated = true;
      matchedRole = 'super_admin';
    }

    // 2. Match against Environment Variables if custom set in Vercel
    if (!isAuthenticated && ADMIN_USERNAME && ADMIN_PASSWORD) {
      if (normalizedUser === ADMIN_USERNAME.trim().toLowerCase() && safeStringEqual(cleanPass, ADMIN_PASSWORD.trim())) {
        isAuthenticated = true;
        matchedRole = 'admin';
      }
    }

    // 3. Match against Dedicated staff Table
    if (!isAuthenticated) {
      try {
        const { data: staffMember } = await supabaseAdmin
          .from("staff")
          .select("*")
          .eq("username", normalizedUser)
          .eq("is_active", true)
          .maybeSingle();

        if (staffMember) {
          const check = verifyStaffPassword(cleanPass, staffMember.password_hash);
          if (check.valid) {
            isAuthenticated = true;
            matchedUser = staffMember.full_name || staffMember.username;
            matchedRole = staffMember.role || 'operator';

            // Upgrade otomatis legacy HMAC hash ke scrypt & backfill hub_pass_hash untuk offline Hub
            if (staffMember.id && (check.needsRehash || !staffMember.hub_pass_hash)) {
              const patch: Record<string, string> = {};
              if (check.needsRehash) patch.password_hash = hashStaffPassword(cleanPass);
              if (!staffMember.hub_pass_hash) patch.hub_pass_hash = hashHubStaffPassword(staffMember.username, cleanPass);
              await supabaseAdmin.from("staff").update(patch).eq("id", staffMember.id);
            }
          }
        }
      } catch (_) {}
    }

    if (isAuthenticated) {
      await resetAuthFailures("auth-login", ip);
      const maxAge = rememberMe ? 2592000 : 43200; // 30 hari atau 12 jam
      const sessionToken = createAdminSessionToken(matchedUser, matchedRole, maxAge);
      const isProd = process.env.NODE_ENV === "production";

      const response = NextResponse.json({ success: true, user: matchedUser, role: matchedRole });

      // 1. Kriptografis HttpOnly Cookie (Inaccessible via JavaScript / DevTools document.cookie)
      response.cookies.set("admin_session_token", sessionToken, {
        path: "/",
        maxAge: maxAge,
        httpOnly: true,
        secure: isProd,
        sameSite: "lax",
      });

      // 2. UI Indicator Cookie (Hanya untuk indikator visual frontend, bukan validasi otoritas API)
      response.cookies.set("admin_unlocked", "true", {
        path: "/",
        maxAge: maxAge,
        httpOnly: false,
        secure: isProd,
        sameSite: "lax",
      });

      if (rememberMe) {
        response.cookies.set("admin_forever", "true", {
          path: "/",
          maxAge: 2592000,
          httpOnly: false,
          secure: isProd,
          sameSite: "lax",
        });
      }

      return response;
    }

    // Record failed attempt on wrong credentials
    const failure = await recordAuthFailure("auth-login", ip, 5, 15 * 60 * 1000);
    const remainingChances = Math.max(0, 5 - failure.count);

    return NextResponse.json({ 
      error: remainingChances > 0 
        ? `Username atau Password Salah. Sisa kesempatan: ${remainingChances}x.` 
        : "Akun dikunci sementara 15 menit karena 5x gagal." 
    }, { status: 401 });
  } catch (err) {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
