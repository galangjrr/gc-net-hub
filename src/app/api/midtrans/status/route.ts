/**
 * POST /api/midtrans/status  { order_id }
 * Called by the booking page after paying (Snap callback or the return from a GoPay/ShopeePay app).
 * Checks the order with Midtrans and marks the booking paid, so payment lands even before the
 * notification arrives, and on localhost where no notification ever arrives.
 */

import { NextResponse } from "next/server";
import { parseOrderId, syncOrderPayment } from "@/lib/midtrans";
import { isTopupId } from "@/lib/topup";
import { getClientIp, allowRateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!(await allowRateLimit("midtrans-status", ip, 30, 60_000))) {
    return NextResponse.json({ error: "Terlalu sering cek status. Tunggu sebentar." }, { status: 429 });
  }
  try {
    const { order_id } = await req.json().catch(() => ({}));
    if (!parseOrderId(order_id) && !isTopupId(order_id)) return NextResponse.json({ error: "Order tidak valid." }, { status: 400 });
    return NextResponse.json(await syncOrderPayment(order_id));
  } catch (err) {
    console.error("[Midtrans Status] Error:", err);
    return NextResponse.json({ error: "Gagal mengecek status pembayaran." }, { status: 502 });
  }
}
