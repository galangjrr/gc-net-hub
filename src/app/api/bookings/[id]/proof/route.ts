/**
 * POST /api/bookings/[id]/proof   multipart field "file"
 * The player sends their DANA payment screenshot. It only asks the admin to check: nothing is marked paid here.
 */
import crypto from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isExpired } from "@/lib/booking-rules";
import { isValidBookingId } from "@/lib/booking-id";
import { allowRateLimit, getClientIp } from "@/lib/rate-limit";
import { PROOF_MAX_BYTES, sniffImage } from "@/lib/hub-bookings";
import { dropOldProofs, PROOF_BUCKET } from "@/lib/booking-store";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });
  try {
    if (!process.env.NEXT_PUBLIC_DANA_QR_URL) return refuse("Bayar lewat DANA belum dibuka.", 404);
    const { id } = await params;
    if (!isValidBookingId(id)) return refuse("Kode booking tidak valid.", 400);
    if (!(await allowRateLimit("proof", getClientIp(req), 6, 10 * 60 * 1000))) {
      return refuse("Terlalu sering mengirim. Tunggu 10 menit dulu ya.", 429);
    }
    if (Number(req.headers.get("content-length") ?? 0) > PROOF_MAX_BYTES + 10_000) return refuse("Gambar maksimal 4 MB.", 413);

    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return refuse("Pilih screenshot bukti bayarnya dulu.", 400);
    if (file.size > PROOF_MAX_BYTES) return refuse("Gambar maksimal 4 MB.", 413);
    const bytes = Buffer.from(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) return refuse("Kirim gambar JPG, PNG, atau WebP.", 415);

    const { data: booking } = await supabaseAdmin
      .from("bookings")
      .select("id, status, payment_status, payment_method, created_at, scheduled_at, proof_at, proof_rejected_at")
      .eq("id", id)
      .maybeSingle();
    if (!booking) return refuse("Booking tidak ditemukan.", 404);
    if (booking.payment_status === "paid") return refuse("Booking ini sudah lunas.", 409);
    if (booking.status !== "pending" || isExpired(booking)) return refuse("Waktu bayar booking ini sudah habis.", 410);

    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    const path = `${id}/${crypto.randomUUID()}.${kind.ext}`;
    const { error: upErr } = await supabaseAdmin.storage.from(PROOF_BUCKET).upload(path, bytes, { contentType: kind.mime });
    if (upErr) throw new Error(upErr.message);
    const { error: rowErr } = await supabaseAdmin.from("payment_proofs").insert({ booking_id: id, path, hash });
    if (rowErr) throw new Error(rowErr.message);

    const { data: updated, error } = await supabaseAdmin
      .from("bookings")
      .update({ payment_method: "dana", proof_at: new Date().toISOString(), proof_reason: null })
      .eq("id", id)
      .eq("status", "pending")
      .eq("payment_status", "unpaid")
      .select("id");
    if (error) throw new Error(error.message);
    if (!updated?.length) return refuse("Booking ini baru saja berubah. Muat ulang halamannya.", 409);

    await dropOldProofs();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[proof] upload gagal:", err);
    return refuse("Bukti gagal dikirim. Coba lagi sebentar.", 500);
  }
}
