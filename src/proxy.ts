import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyAdminSessionToken } from "@/lib/auth";

/**
 * Next.js 16 Server-Side Proxy Guard untuk seluruh halaman operasional OP/Admin.
 * Memverifikasi cookie HttpOnly `admin_session_token` sebelum halaman dirender,
 * sehingga tamu tanpa sesi valid langsung diarahkan ke `/login`.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get("admin_session_token")?.value;
  const session = verifyAdminSessionToken(token);

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    const res = NextResponse.redirect(loginUrl);
    // Bersihkan cookie indikator UI jika sesi server sudah tidak valid
    res.cookies.delete("admin_unlocked");
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/kasir/:path*",
    "/data-booking/:path*",
    "/data-pc/:path*",
    "/rekap/:path*",
    "/stok-kasir/:path*",
    "/paket-billing/:path*",
    "/log/:path*",
    "/companion/:path*",
  ],
};
