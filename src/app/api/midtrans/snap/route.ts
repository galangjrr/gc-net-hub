/**
 * POST /api/midtrans/snap  { booking_id, channel }  channel: qris | gopay
 * Snap token for an unpaid booking, locked to one channel because each is priced for its own fee;
 * the browser opens it with snap.js (window.snap.pay).
 * Used while Midtrans hasn't opened Core API (/api/midtrans/charge) for this merchant.
 * Amount comes from the booking's paket in the DB at GC Net's online price, never the browser,
 * and the order expires together with the booking.
 */

import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { createSnapTransaction, makeOrderId } from "@/lib/midtrans";
import { unpaidExpiresAt } from "@/lib/booking-rules";
import { onlinePrice, PAY_CHANNELS, type PayChannel } from "@/lib/paket";

type CachedSnapPayload = {
  token: string;
  order_id: string;
  amount: number;
  channel: PayChannel;
  expiresAt: number;
};

// Idempotency cache & in-flight lock per booking+channel so retries reuse the same Snap order token
const activeSnaps = new Map<string, CachedSnapPayload>();
const inflightSnaps = new Map<string, Promise<CachedSnapPayload>>();

const snapHits = new Map<string, { count: number; resetAt: number }>();
function allowSnap(ip: string): boolean {
  const now = Date.now();
  const rec = snapHits.get(ip);
  if (!rec || rec.resetAt <= now) {
    snapHits.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  rec.count += 1;
  return rec.count <= 15;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  if (!allowSnap(ip)) {
    return NextResponse.json({ error: "Terlalu banyak permintaan pembayaran. Tunggu sebentar ya." }, { status: 429 });
  }
  try {
    const { booking_id, channel } = await req.json().catch(() => ({}));
    if (typeof booking_id !== "string" || !/^GC\d{4}$/.test(booking_id)) {
      return NextResponse.json({ error: "Kode booking tidak valid." }, { status: 400 });
    }
    if (!Object.hasOwn(PAY_CHANNELS, channel)) {
      return NextResponse.json({ error: "Metode bayar tidak dikenal." }, { status: 400 });
    }
    const payChannel = channel as PayChannel;

    const { data: booking } = await supabaseAdmin
      .from("bookings")
      .select("id, player_name, status, payment_status, payment_method, created_at, customer_email, pakets(id, name, price)")
      .eq("id", booking_id)
      .maybeSingle();
    if (!booking) return NextResponse.json({ error: "Booking tidak ditemukan." }, { status: 404 });
    if (booking.payment_status === "paid") return NextResponse.json({ error: "Booking ini sudah lunas." }, { status: 409 });
    if (booking.status !== "pending") return NextResponse.json({ error: "Booking sudah diproses OP." }, { status: 409 });

    const expiresAt = unpaidExpiresAt(booking);
    const minutesLeft = expiresAt === null ? 0 : Math.floor((expiresAt - Date.now()) / 60000);
    if (minutesLeft < 1) {
      return NextResponse.json({ error: "Waktu bayar booking ini sudah habis. Silakan booking ulang." }, { status: 410 });
    }

    const paket = Array.isArray(booking.pakets) ? booking.pakets[0] : booking.pakets;
    const price = Number(paket?.price);
    if (!paket || !Number.isInteger(price) || price < 1) {
      return NextResponse.json({ error: "Harga paket tidak valid." }, { status: 400 });
    }
    const amount = onlinePrice(price, payChannel);
    const cacheKey = `${booking.id}:${payChannel}:${amount}`;
    const nowMs = Date.now();
    const cached = activeSnaps.get(cacheKey);
    if (cached && cached.expiresAt > nowMs + 15_000) {
      return NextResponse.json(cached);
    }

    let pending = inflightSnaps.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const orderId = makeOrderId(booking.id);
        const snap = await createSnapTransaction({
          orderId,
          amount,
          itemId: paket.id,
          itemName: paket.name,
          customerName: booking.player_name,
          customerEmail: booking.customer_email,
          finishUrl: `${new URL(req.url).origin}/booking/${booking.id}`,
          expiryMinutes: minutesLeft,
          enabledPayment: payChannel === "qris" ? "other_qris" : "gopay",
        });
        const payload: CachedSnapPayload = {
          token: snap.token,
          order_id: orderId,
          amount,
          channel: payChannel,
          expiresAt: expiresAt ?? nowMs + minutesLeft * 60_000,
        };
        activeSnaps.set(cacheKey, payload);
        return payload;
      })().finally(() => {
        inflightSnaps.delete(cacheKey);
      });
      inflightSnaps.set(cacheKey, pending);
    }

    const result = await pending;
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Midtrans Snap] Error:", err);
    return NextResponse.json({ error: "Gagal membuka pembayaran online. Coba lagi atau bayar tunai ke OP." }, { status: 502 });
  }
}
