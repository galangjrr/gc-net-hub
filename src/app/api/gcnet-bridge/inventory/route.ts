/**
 * POST /api/gcnet-bridge/inventory   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 *
 * 2-way POS / Etalase Inventory sync between GC Net Booking (Supabase `inventory`) and gcnet-server (`pos_products`).
 * - Applies idempotent Hub events: `stock` (sold / restock delta, atomic via inventory_apply_delta),
 *   `upsert` (item created/edited in Hub; stock only set on first insert), `delete`.
 * - Returns the full etalase catalog with authoritative stock so Hub can mirror web-side edits & sales.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseInventorySyncBody, type InventorySyncEvent } from "@/lib/pc-bridge";

export const dynamic = "force-dynamic";

const itemKey = (name: unknown) => String(name ?? "").trim().toLowerCase();

async function applyEvent(ev: InventorySyncEvent): Promise<boolean> {
  if (ev.kind === "stock") {
    const { error } = await supabaseAdmin.rpc("inventory_apply_delta", {
      p_id: ev.item_id,
      p_delta: ev.delta_stock,
    });
    // Item missing on web (deleted) returns null without error: nothing to apply.
    return !error;
  }

  if (ev.kind === "delete") {
    const { error } = await supabaseAdmin.from("inventory").delete().eq("id", ev.item_id);
    return !error;
  }

  const item = ev.item;
  if (!item) return false;
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("inventory")
    .select("id")
    .eq("id", ev.item_id)
    .maybeSingle();
  if (selErr) return false;

  const fields = {
    name: item.name,
    price: item.price,
    cost_price: item.cost_price,
    pack_size: item.pack_size,
    bundle_qty: item.bundle_qty,
    bundle_price: item.bundle_price,
    category: item.category,
  };
  if (existing) {
    const { error } = await supabaseAdmin.from("inventory").update(fields).eq("id", ev.item_id);
    return !error;
  }
  // Item web bernama sama sudah ada: jangan buat kembarannya. Hub menautkan id-nya dari response ini.
  const { data: names, error: nameErr } = await supabaseAdmin.from("inventory").select("name");
  if (nameErr) return false;
  if ((names || []).some((r) => itemKey(r.name) === itemKey(item.name))) return true;
  const { error } = await supabaseAdmin.from("inventory").insert({ id: ev.item_id, ...fields, stock: item.stock });
  return !error;
}

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseInventorySyncBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Body inventory sync tidak valid." }, { status: 400 });
  }

  const ackedKeys: string[] = [];
  for (const ev of parsed.events) {
    // Ledger row first: the UNIQUE idem_key blocks double-apply on retries and concurrent requests.
    const { data: ledgerRow, error: insErr } = await supabaseAdmin
      .from("inventory_ledger")
      .insert({
        idem_key: ev.idem_key,
        item_id: ev.item_id,
        source: "hub",
        kind: ev.kind,
        delta_stock: ev.delta_stock,
        note: ev.note,
      })
      .select("id")
      .single();

    if (insErr) {
      if (insErr.code === "23505") {
        ackedKeys.push(ev.idem_key);
        continue;
      }
      console.error("[gcnet-bridge/inventory] ledger insert failed:", ev.idem_key, insErr.message);
      continue;
    }

    const ok = await applyEvent(ev);
    if (!ok) {
      // Roll back the ledger marker so Hub retries this event on the next sync.
      await supabaseAdmin.from("inventory_ledger").delete().eq("id", ledgerRow.id);
      console.error("[gcnet-bridge/inventory] apply failed:", ev.idem_key);
      continue;
    }
    ackedKeys.push(ev.idem_key);
  }

  // Hub = Source of Truth: mirror Hub's full active pos_products snapshot into Supabase `inventory`.
  const rawSnapshot =
    body && typeof body === "object" && Array.isArray((body as { snapshot?: unknown }).snapshot)
      ? ((body as { snapshot: unknown[] }).snapshot)
      : [];
  const { data: webItems, error: webErr } = await supabaseAdmin.from("inventory").select("id, name");
  if (webErr) {
    return NextResponse.json({ error: "Gagal membaca etalase." }, { status: 500 });
  }
  const webIds = new Set((webItems || []).map((r) => r.id));
  const webNames = new Set((webItems || []).map((r) => itemKey(r.name)));
  for (const entry of rawSnapshot.slice(0, 500)) {
    if (!entry || typeof entry !== "object") continue;
    const it = entry as Record<string, unknown>;
    const id = typeof it.id === "string" ? it.id.trim().slice(0, 100) : "";
    const name = typeof it.name === "string" ? it.name.trim().slice(0, 80) : "";
    if (!id || !name) continue;
    if (!webIds.has(id) && webNames.has(itemKey(name))) continue; // ditautkan Hub, masuk di sync berikutnya
    const category =
      it.category === "food" || it.category === "drink" || it.category === "other" ? it.category : "other";
    await supabaseAdmin.from("inventory").upsert(
      {
        id,
        name,
        price: Math.max(0, Math.round(Number(it.price) || 0)),
        cost_price: Math.max(0, Math.round(Number(it.cost_price) || 0)),
        pack_size: Math.max(1, Math.round(Number(it.pack_size) || 1)),
        bundle_qty: Math.max(0, Math.round(Number(it.bundle_qty) || 0)),
        bundle_price: Math.max(0, Math.round(Number(it.bundle_price) || 0)),
        category,
        stock: Math.max(0, Math.round(Number(it.stock) || 0)),
      },
      { onConflict: "id" }
    );
  }

  const { data: items, error } = await supabaseAdmin
    .from("inventory")
    .select("id, name, price, cost_price, pack_size, bundle_qty, bundle_price, stock, category")
    .neq("category", "staff_account")
    .order("name", { ascending: true })
    .limit(1000);

  if (error) {
    console.error("[gcnet-bridge/inventory] catalog query failed:", error.message);
    return NextResponse.json({ error: "Gagal mengambil data etalase." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    acked_keys: ackedKeys,
    items: (items || []).map((it) => ({
      id: it.id,
      name: it.name || "",
      price: Math.round(Number(it.price) || 0),
      cost_price: Math.round(Number(it.cost_price) || 0),
      pack_size: Math.max(1, Math.round(Number(it.pack_size) || 1)),
      bundle_qty: Math.round(Number(it.bundle_qty) || 0),
      bundle_price: Math.round(Number(it.bundle_price) || 0),
      stock: Math.max(0, Math.round(Number(it.stock) || 0)),
      category: it.category || "other",
    })),
  });
}
