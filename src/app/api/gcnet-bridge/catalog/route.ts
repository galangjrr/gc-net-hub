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

  let paketsMirrored = 0;
  for (const entry of rawPakets.slice(0, 100)) {
    if (!entry || typeof entry !== "object") continue;
    const p = entry as Record<string, unknown>;
    const id = typeof p.id === "string" ? p.id.trim().slice(0, 80) : "";
    const name = typeof p.name === "string" ? p.name.trim().slice(0, 80) : "";
    const price = Math.round(Number(p.price) || 0);
    if (!id || !name || price <= 0) continue;
    const duration_minutes =
      p.duration_minutes === null || p.duration_minutes === undefined
        ? null
        : Math.max(1, Math.round(Number(p.duration_minutes) || 0));
    const fixed_start_time =
      typeof p.fixed_start_time === "string" && p.fixed_start_time.trim() ? p.fixed_start_time.trim() : null;
    const fixed_end_time =
      typeof p.fixed_end_time === "string" && p.fixed_end_time.trim() ? p.fixed_end_time.trim() : null;
    const days = Array.isArray(p.days) ? p.days.map(String).slice(0, 7) : [];

    const { error } = await supabaseAdmin.from("pakets").upsert(
      {
        id,
        name,
        price,
        duration_minutes,
        fixed_start_time,
        fixed_end_time,
        days,
        is_custom: false,
      },
      { onConflict: "id" }
    );
    if (!error) paketsMirrored += 1;
  }

  let pcsMirrored = 0;
  for (const entry of rawPcs.slice(0, 200)) {
    if (!entry || typeof entry !== "object") continue;
    const pc = entry as Record<string, unknown>;
    const id = typeof pc.id === "string" ? pc.id.trim().toLowerCase().slice(0, 64) : "";
    const name = typeof pc.name === "string" ? pc.name.trim().slice(0, 64) : "";
    const order = Math.round(Number(pc.order) || 0);
    if (!id || !name) continue;
    const specs =
      pc.specs && typeof pc.specs === "object" && !Array.isArray(pc.specs) && Object.keys(pc.specs).length > 0
        ? pc.specs
        : null;

    const { data: existing } = await supabaseAdmin.from("pcs").select("id").eq("id", id).maybeSingle();
    if (existing) {
      const patch: Record<string, unknown> = { name, order };
      if (specs) patch.specs = specs;
      const { error } = await supabaseAdmin.from("pcs").update(patch).eq("id", id);
      if (!error) pcsMirrored += 1;
    } else {
      const { error } = await supabaseAdmin.from("pcs").insert({
        id,
        name,
        order,
        specs: specs ?? {},
      });
      if (!error) pcsMirrored += 1;
    }
  }

  return NextResponse.json({ ok: true, pakets_mirrored: paketsMirrored, pcs_mirrored: pcsMirrored });
}
