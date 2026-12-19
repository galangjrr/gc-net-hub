import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseDailyRekapBody } from "@/lib/pc-bridge";

/**
 * POST /api/gcnet-bridge/rekap
 * Upsert 1 baris ringkasan rekap kasir harian (Billing + POS Tunai/QRIS + Refund)
 * per tanggal WIB ke tabel `logs` secara idempoten (`rekap-hub-YYYY-MM-DD`).
 */
export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const r = parseDailyRekapBody(body);
    if (!r) {
      return NextResponse.json({ error: "Payload rekap harian tidak valid" }, { status: 400 });
    }

    const totalNet = Math.max(0, r.billing_cash + r.billing_qris + r.pos_cash + r.pos_qris - r.refunds);
    const fmt = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
    const reason = [
      `Billing Tunai ${fmt(r.billing_cash)}`,
      `Billing QRIS ${fmt(r.billing_qris)}`,
      `POS Tunai ${fmt(r.pos_cash)}`,
      `POS QRIS ${fmt(r.pos_qris)}`,
      `Refund ${fmt(r.refunds)}`,
      `${r.tx_count} transaksi`,
    ].join(" | ");

    const nowIso = new Date().toISOString();
    const id = `rekap-hub-${r.date}`;
    const { error } = await supabaseAdmin.from("logs").upsert(
      {
        id,
        player_name: r.staff,
        pc_name: "KASIR-HUB",
        paket_name: `Rekap Harian Hub (${r.date})`,
        // price=0 + status='Rekap Hub' agar tidak menggandakan hitung baris booking 'Selesai'.
        price: 0,
        total_price: totalNet,
        status: "Rekap Hub",
        date: r.date,
        time: "23:59",
        start_time: nowIso,
        end_time: nowIso,
        reason,
      },
      { onConflict: "id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id, total_net: totalNet });
  } catch (err) {
    console.error("[gcnet-bridge/rekap] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
