import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchMidtransOrderProof, parseOrderId, syncOrderPayment } from "@/lib/midtrans";
import { isExpired } from "@/lib/booking-rules";

export const dynamic = "force-dynamic";

type ParsedProofLog = {
  id: string;
  booking_id: string;
  order_id: string | null;
  channel: string | null;
  amount_text: string | null;
  transaction_id: string | null;
  settled_at: string | null;
  recorded_at: string;
  raw_details: string;
};

function parseProofFromReason(row: { id: string; pc_name: string; start_time: string; reason?: string | null }): ParsedProofLog {
  const raw = row.reason || "";
  const pick = (label: string) => {
    const m = raw.match(new RegExp(`${label}:\\s*([^|\\]]+)`));
    return m ? m[1].trim() : null;
  };
  return {
    id: row.id,
    booking_id: (row.pc_name || "").toUpperCase(),
    order_id: pick("Order"),
    channel: pick("Channel"),
    amount_text: pick("Nominal"),
    transaction_id: pick("TxID"),
    settled_at: pick("Settled"),
    recorded_at: row.start_time,
    raw_details: raw,
  };
}

export async function GET(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [bookingsRes, proofLogsRes] = await Promise.all([
      supabaseAdmin
        .from("bookings")
        .select("id, pc_id, paket_id, player_name, status, created_at, scheduled_at, payment_status, payment_method, paid_at, paid_amount, pcs(name), pakets(name, price)")
        .order("created_at", { ascending: false })
        .limit(80),
      supabaseAdmin
        .from("logs")
        .select("id, pc_name, paket_name, start_time, reason")
        .eq("status", "Aktivitas")
        .eq("paket_name", "Midtrans Settlement")
        .order("start_time", { ascending: false })
        .limit(50),
    ]);

    const proofs = (proofLogsRes.data || []).map(parseProofFromReason);
    const proofByBooking = new Map<string, ParsedProofLog>();
    for (const p of proofs) {
      if (p.booking_id && !proofByBooking.has(p.booking_id)) {
        proofByBooking.set(p.booking_id, p);
      }
    }

    const bookings = (bookingsRes.data || [])
      .filter((b) => !isExpired(b))
      .map((b) => {
        const pc = Array.isArray(b.pcs) ? b.pcs[0] : b.pcs;
        const paket = Array.isArray(b.pakets) ? b.pakets[0] : b.pakets;
        const proof = proofByBooking.get(b.id) || null;
        return {
          id: b.id,
          player_name: b.player_name,
          pc_name: pc?.name || b.pc_id,
          paket_name: paket?.name || b.paket_id,
          paket_price: Number(paket?.price) || 0,
          status: b.status,
          payment_status: b.payment_status,
          payment_method: b.payment_method,
          paid_at: b.paid_at,
          paid_amount: b.paid_amount ? Number(b.paid_amount) : null,
          created_at: b.created_at,
          midtrans_order_id: proof?.order_id || null,
          midtrans_channel: proof?.channel || null,
          midtrans_tx_id: proof?.transaction_id || null,
        };
      });

    let onlineTotal = 0;
    let cashTotal = 0;
    let unpaidTotal = 0;
    let onlineCount = 0;
    let cashCount = 0;
    let unpaidCount = 0;

    for (const b of bookings) {
      if (b.payment_status === "paid" && b.payment_method === "online") {
        onlineTotal += b.paid_amount || b.paket_price;
        onlineCount += 1;
      } else if (b.payment_status === "paid") {
        cashTotal += b.paket_price;
        cashCount += 1;
      } else {
        unpaidTotal += b.paket_price;
        unpaidCount += 1;
      }
    }

    return NextResponse.json(
      {
        isSandbox: process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION !== "true",
        summary: {
          onlineTotal,
          onlineCount,
          cashTotal,
          cashCount,
          unpaidTotal,
          unpaidCount,
        },
        bookings,
        proofs,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[Admin Payments GET] Error:", err);
    return NextResponse.json({ error: "Gagal memuat data pembayaran." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const orderId = typeof body?.order_id === "string" ? body.order_id.trim() : "";

    if (!orderId || orderId.length > 64 || !/^[A-Za-z0-9_-]+$/.test(orderId)) {
      return NextResponse.json({ error: "Format Order ID Midtrans tidak valid." }, { status: 400 });
    }

    const proof = await fetchMidtransOrderProof(orderId);

    // Jika Order ID format GCxxxx-xxxx dan statusnya settlement, sekalian sinkronkan booking lokal
    let syncResult: { paid: boolean; status: string } | null = null;
    if (proof.paid && parseOrderId(orderId)) {
      syncResult = await syncOrderPayment(orderId);
    }

    return NextResponse.json({ proof, sync: syncResult });
  } catch (err) {
    console.error("[Admin Payments POST] Error:", err);
    return NextResponse.json({ error: "Gagal memverifikasi transaksi ke server Midtrans." }, { status: 502 });
  }
}
