import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, matchPaket, normalizeCatalogPakets, normalizeCatalogPcs } from "@/lib/pc-bridge";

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

/**
 * POST /api/gcnet-bridge/catalog
 * Hub = Source of Truth: cermin paket billing & daftar PC dari gcnet-server ke Supabase.
 */
export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Body catalog tidak valid." }, { status: 400 });
  }
  const rawPakets = Array.isArray((body as { pakets?: unknown }).pakets)
    ? ((body as { pakets: unknown[] }).pakets)
    : [];
  const rawPcs = Array.isArray((body as { pcs?: unknown }).pcs)
    ? ((body as { pcs: unknown[] }).pcs)
    : [];

  const { data: webRows, error: webErr } = await supabaseAdmin
    .from("pakets")
    .select("id, duration_minutes, fixed_start_time, fixed_end_time")
    .eq("is_custom", false);
  if (webErr) {
    return NextResponse.json({ error: "Gagal membaca paket." }, { status: 500 });
  }
  const webPakets = webRows ?? [];

  let paketsMirrored = 0;
  const paketIds: Record<string, string> = {};
  for (const p of normalizeCatalogPakets(rawPakets.slice(0, 100))) {
    // Paket yang sudah ada di web cukup ikut harga dan hari dari Hub; nama di halaman booking tetap.
    const match = matchPaket(p, webPakets);
    const { error } = match
      ? await supabaseAdmin
          .from("pakets")
          .update({
            price: p.price,
            days: p.days,
            duration_minutes: p.duration_minutes,
            fixed_start_time: p.fixed_start_time,
            fixed_end_time: p.fixed_end_time,
          })
          .eq("id", match.id)
      : await supabaseAdmin.from("pakets").insert({ ...p, is_custom: false });
    if (error) {
      console.error("[gcnet-bridge/catalog] paket gagal:", p.id, error.message);
      continue;
    }
    if (!match) webPakets.push(p);
    paketIds[p.id] = match?.id ?? p.id;
    paketsMirrored += 1;
  }

  // Hanya spesifikasi PC yang sudah terdaftar di web. PC baru ditambah lewat /data-pc, supaya PC uji
  // atau nama lama dari impor tidak bisa dibooking publik. Urutan tampil juga milik web.
  let pcsMirrored = 0;
  for (const pc of normalizeCatalogPcs(rawPcs.slice(0, 200))) {
    if (Object.keys(pc.specs).length === 0) continue;
    const { error } = await supabaseAdmin.from("pcs").update({ specs: pc.specs }).eq("id", pc.id);
    if (!error) pcsMirrored += 1;
  }

  return NextResponse.json({ ok: true, pakets_mirrored: paketsMirrored, paket_ids: paketIds, pcs_mirrored: pcsMirrored });
}
