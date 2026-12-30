/**
 * POST /api/gcnet-bridge/bookings/seat   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 * Body: { booking_id: "GC7K9M2P4X", pc_id: "pc-momo" }
 *
 * Called by gcnet-server when kasir clicks 1-Click Seat in GC Net Hub.
 * Marks the booking as active + started_at = now (and paid via kasir if still unpaid),
 * and sets PC status/expected_empty_time in Supabase.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseSeatBookingBody, seatMinutes } from "@/lib/pc-bridge";
import { closeBooking } from "@/lib/booking-store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseSeatBookingBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Body seat booking tidak valid." }, { status: 400 });
  }

  const { data: booking, error: fetchErr } = await supabaseAdmin
    .from("bookings")
    .select("id, pc_id, paket_id, player_name, status, payment_status, started_at, pakets(duration_minutes, fixed_start_time, fixed_end_time)")
    .eq("id", parsed.booking_id)
    .maybeSingle();

  if (fetchErr || !booking) {
    return NextResponse.json({ error: "Booking tidak ditemukan." }, { status: 404 });
  }

  if (booking.started_at) {
    return NextResponse.json({ ok: true, seated: false, already_seated: true });
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const pkt = Array.isArray(booking.pakets) ? booking.pakets[0] : booking.pakets;
  const durationMin = seatMinutes(pkt, nowMs);
  const expectedEmptyIso = new Date(nowMs + durationMin * 60_000).toISOString();

  const updateFields: Record<string, unknown> = {
    status: "active",
    pc_id: parsed.pc_id,
    started_at: nowIso,
    expected_empty_time: expectedEmptyIso,
    updated_at: nowIso,
  };
  if (booking.payment_status !== "paid") {
    updateFields.payment_status = "paid";
    updateFields.payment_method = "kasir";
    updateFields.paid_at = nowIso;
  }

  // One active booking per PC. Whoever played here before is done, otherwise the Hub could not have opened it.
  // An "active" booking that never started is still waiting with its money in: back to the queue, never closed.
  const { error: backErr } = await supabaseAdmin.from("bookings").update({ status: "pending" }).eq("pc_id", parsed.pc_id).eq("status", "active").is("started_at", null).neq("id", parsed.booking_id);
  if (backErr) {
    console.error("[gcnet-bridge/bookings/seat] requeue failed:", backErr.message);
    return NextResponse.json({ error: "Gagal update antrean PC." }, { status: 500 });
  }
  const { data: before } = await supabaseAdmin.from("bookings").select("id").eq("pc_id", parsed.pc_id).eq("status", "active").neq("id", parsed.booking_id);
  for (const old of before ?? []) await closeBooking(old.id, "completed");

  const { error: updErr } = await supabaseAdmin
    .from("bookings")
    .update(updateFields)
    .eq("id", parsed.booking_id)
    .is("started_at", null);

  if (updErr) {
    console.error("[gcnet-bridge/bookings/seat] update failed:", parsed.booking_id, updErr.message);
    return NextResponse.json({ error: "Gagal update status booking." }, { status: 500 });
  }

  await supabaseAdmin
    .from("pcs")
    .update({ status: "occupied", expected_empty_time: expectedEmptyIso })
    .eq("id", parsed.pc_id)
    .neq("status", "maintenance");

  return NextResponse.json({ ok: true, seated: true });
}
