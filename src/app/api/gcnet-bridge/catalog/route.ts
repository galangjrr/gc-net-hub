import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, normalizeCatalogPakets, normalizeCatalogPcs } from "@/lib/pc-bridge";

/**
 * GET /api/gcnet-bridge/catalog
 * Menarik katalog paket billing (non-custom) dan metadata/urutan/spesifikasi PC
 * dari Supabase ke gcnet-server.
 */
export async function GET(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [paketsRes, pcsRes] = await Promise.all([
      supabaseAdmin
        .from("pakets")
        .select("id, name, price, duration_minutes, fixed_start_time, fixed_end_time, days, is_custom")
        .eq("is_custom", false)
        .order("price", { ascending: true })
        .order("name", { ascending: true }),
      supabaseAdmin
        .from("pcs")
        .select('id, name, "order", specs')
        .order("order", { ascending: true })
        .order("id", { ascending: true }),
    ]);

    if (paketsRes.error) {
      return NextResponse.json({ error: paketsRes.error.message }, { status: 500 });
    }
    if (pcsRes.error) {
      return NextResponse.json({ error: pcsRes.error.message }, { status: 500 });
    }

    return NextResponse.json({
      pakets: normalizeCatalogPakets(paketsRes.data ?? []),
      pcs: normalizeCatalogPcs(pcsRes.data ?? []),
    });
  } catch (err) {
    console.error("[gcnet-bridge/catalog] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
