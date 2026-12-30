import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logActivity } from "@/lib/activity-log";
import { isValidBookingId } from "@/lib/booking-id";

/**
 * POST /api/bookings/[id]/cancel
 * Lets a player cancel their own UNPAID pending booking so they can rebook immediately
 * without waiting for TTL expiry or hitting booking rate limits.
 * Guarded strictly: only pending + unpaid bookings can be cancelled here.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!isValidBookingId(id)) {
      return NextResponse.json({ error: "Kode booking tidak valid." }, { status: 400 });
    }

    const { data: booking } = await supabaseAdmin
      .from("bookings")
      .select("id, pc_id, paket_id, player_name, status, payment_status, proof_at")
      .eq("id", id)
      .maybeSingle();

    if (!booking) {
      return NextResponse.json({ error: "Booking tidak ditemukan atau sudah dibatalkan." }, { status: 404 });
    }

    if (booking.payment_status === "paid" || booking.status === "active") {
      return NextResponse.json(
        { error: "Booking yang sudah lunas atau sedang main tidak bisa dibatalkan mandiri." },
        { status: 409 },
      );
    }

    if (booking.proof_at) {
      return NextResponse.json({ error: "Bukti bayarmu sedang dicek admin. Hubungi admin untuk membatalkan." }, { status: 409 });
    }

    const { data: deleted, error: delErr } = await supabaseAdmin
      .from("bookings")
      .delete()
      .eq("id", id)
      .eq("payment_status", "unpaid")
      .eq("status", "pending")
      .is("proof_at", null)
      .select("id");

    if (delErr) {
      console.error("Cancel booking error:", delErr);
      return NextResponse.json({ error: "Gagal membatalkan booking." }, { status: 500 });
    }
    if (!deleted?.length) {
      return NextResponse.json({ error: "Booking sudah berubah status dan tidak bisa dibatalkan." }, { status: 409 });
    }

    // Clean up orphan custom paket if unused
    if (booking.paket_id) {
      const { data: pkt } = await supabaseAdmin
        .from("pakets")
        .select("is_custom")
        .eq("id", booking.paket_id)
        .maybeSingle();
      if (pkt?.is_custom) {
        const { data: refs } = await supabaseAdmin
          .from("bookings")
          .select("id")
          .eq("paket_id", booking.paket_id)
          .limit(1);
        if (!refs || refs.length === 0) {
          await supabaseAdmin.from("pakets").delete().eq("id", booking.paket_id);
        }
      }
    }

    await logActivity(null, {
      action: "Batalkan Booking Mandiri",
      target: booking.pc_id,
      details: `Pemain ${booking.player_name} membatalkan booking ${booking.id} sebelum bayar`,
      actor: booking.player_name || "Pelanggan",
      role: "publik",
    });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("Cancel booking catch error:", err);
    return NextResponse.json({ error: "Gagal membatalkan booking." }, { status: 500 });
  }
}
