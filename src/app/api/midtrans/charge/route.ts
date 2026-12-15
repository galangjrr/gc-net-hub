/**
 * POST /api/midtrans/charge  { booking_id, method }  method: qris | gopay
 * Core API charge for an unpaid booking, so the booking page draws its own QR / e-wallet UI.
 * Amount comes from the booking's paket in the DB, never the browser, at GC Net's online price (onlinePrice).
 */

import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { chargeCore, makeOrderId, parseQrUrl, type ChargeMethod } from "@/lib/midtrans";
import { unpaidExpiresAt } from "@/lib/booking-rules";
import { onlinePrice } from "@/lib/paket";

// ShopeePay comes back once Midtrans activates it and it has a price in PAY_CHANNELS.
const METHODS: ChargeMethod[] = ["qris", "gopay"];

type CachedChargePayload = {
  order_id: string;
  method: ChargeMethod;
  amount: number;
  qrDownloadUrl: string | null;
  qrImageUrl: string | null;
  deeplinkUrl: string | null;
  expiresAt: number;
};

// Idempotency cache & in-flight lock per booking+method so page refreshes / retries reuse the exact same QR order
const activeCharges = new Map<string, CachedChargePayload>();
const inflightCharges = new Map<string, Promise<CachedChargePayload>>();

const chargeHits = new Map<string, { count: number; resetAt: number }>();
function allowCharge(ip: string): boolean {
  const now = Date.now();
  const rec = chargeHits.get(ip);
  if (!rec || rec.resetAt <= now) {
    chargeHits.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  rec.count += 1;
  return rec.count <= 15;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  if (!allowCharge(ip)) {
    return NextResponse.json({ error: "Terlalu banyak permintaan pembayaran. Tunggu sebentar ya." }, { status: 429 });
  }
  try {
    const { booking_id, method } = await req.json().catch(() => ({}));
    if (typeof booking_id !== "string" || !/^GC\d{4}$/.test(booking_id)) {
      return NextResponse.json({ error: "Kode booking tidak valid." }, { status: 400 });
    }
    if (!METHODS.includes(method)) {
      return NextResponse.json({ error: "Metode bayar tidak dikenal." }, { status: 400 });
    }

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
    const amount = onlinePrice(price, method === "gopay" ? "gopay" : "qris");
    const cacheKey = `${booking.id}:${method}:${amount}`;
    const nowMs = Date.now();
    const cached = activeCharges.get(cacheKey);
    if (cached && cached.expiresAt > nowMs + 15_000) {
      return NextResponse.json(cached);
    }

    let pending = inflightCharges.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const orderId = makeOrderId(booking.id);
        const charged = await chargeCore({
          orderId,
          amount,
          itemId: paket.id,
          itemName: paket.name,
          customerName: booking.player_name,
          customerEmail: booking.customer_email,
          method,
          callbackUrl: `${new URL(req.url).origin}/booking/${booking.id}`,
          expiryMinutes: minutesLeft,
        });
        const qr = charged.qrImageUrl ? parseQrUrl(charged.qrImageUrl) : null;
        const qrDownloadUrl = qr ? `/api/midtrans/qr?kind=${qr.kind}&tx=${qr.tx}&booking=${booking.id}` : null;
        const payload: CachedChargePayload = {
          order_id: orderId,
          method,
          amount,
          qrDownloadUrl,
          qrImageUrl: charged.qrImageUrl,
          deeplinkUrl: charged.deeplinkUrl,
          expiresAt: expiresAt ?? nowMs + minutesLeft * 60_000,
        };
        activeCharges.set(cacheKey, payload);
        return payload;
      })().finally(() => {
        inflightCharges.delete(cacheKey);
      });
      inflightCharges.set(cacheKey, pending);
    }

    const result = await pending;
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Midtrans Charge] Error:", err);
    return NextResponse.json({ error: "Gagal membuka pembayaran online. Coba lagi atau bayar tunai ke OP." }, { status: 502 });
  }
}
