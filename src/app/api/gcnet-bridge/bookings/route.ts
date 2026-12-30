/**
 * POST /api/gcnet-bridge/bookings   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 * One admin action from the Hub's Booking tab, see HubBookingAction. Always answers with the fresh booking list,
 * so the Hub never has to guess the result. Repeating a request is safe.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk } from "@/lib/pc-bridge";
import { parseHubBookingAction, type HubBookingAction } from "@/lib/hub-bookings";
import { acceptPayment, closeBooking, hubBookingFeed, pcTaken } from "@/lib/booking-store";
import { generateBookingId } from "@/lib/booking-id";
import { slotTakenMessage } from "@/lib/booking-rules";
import { logActivity } from "@/lib/activity-log";
import { sendBookingInvoice } from "@/lib/invoice";

export const dynamic = "force-dynamic";

/** "active" tanpa started_at = urutan pertama yang belum duduk, jadi masih boleh diurus dari Hub. */
const WAITING = ["pending", "active"];

class Refused extends Error {}

/** Jam yang sudah diambil booking lain bukan gangguan web: admin perlu tahu jamnya. */
function fail(err: { code?: string; message: string; details?: string | null }): never {
  const taken = slotTakenMessage(err);
  throw taken ? new Refused(taken) : new Error(err.message);
}

const GONE = "Booking ini sudah tidak ada atau sudah main.";
const CHANGED = "Booking ini baru saja berubah. Periksa lagi datanya.";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const act = parseHubBookingAction(await req.json().catch(() => null));
  if (!act) return NextResponse.json({ error: "Data yang dikirim tidak valid." }, { status: 400 });

  try {
    await run(act);
    return NextResponse.json({ ok: true, bookings: await hubBookingFeed() });
  } catch (err) {
    if (err instanceof Refused) return NextResponse.json({ error: err.message }, { status: 409 });
    console.error("[gcnet-bridge/bookings]", act.action, err);
    return NextResponse.json({ error: "Web gagal memproses. Coba lagi." }, { status: 500 });
  }
}

async function run(act: HubBookingAction) {
  if (act.action === "create") return create(act);

  const { data: b, error } = await supabaseAdmin
    .from("bookings")
    .select("id, pc_id, player_name, status, payment_status, payment_method, paid_amount, proof_at, extra_amount, updated_at, started_at, pakets(price)")
    .eq("id", act.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!b) {
    // Kiriman ulang pembatalan yang jawabannya tidak sampai ke Hub.
    if (act.action === "cancel") return;
    throw new Refused(GONE);
  }
  if ((b.started_at || !WAITING.includes(b.status)) && act.action !== "extra_returned") throw new Refused(GONE);
  const paket = Array.isArray(b.pakets) ? b.pakets[0] : b.pakets;
  const paid = b.payment_status === "paid";
  const log = (action: string, details = "") =>
    logActivity(null, { actor: "Hub", role: "admin", action, target: b.pc_id ?? "-", details: `Pemain: ${b.player_name} | ${b.id}${details ? ` | ${details}` : ""}` });

  const change = async (fields: Record<string, unknown>, paidNow: boolean) => {
    const { data, error: failed } = await supabaseAdmin
      .from("bookings")
      // Satu PC hanya boleh punya satu "active", jadi yang diubah dari Hub kembali "pending" dan tetap antre.
      .update({ status: "pending", ...fields })
      .eq("id", b.id)
      .in("status", WAITING)
      .is("started_at", null)
      .eq("payment_status", paidNow ? "paid" : "unpaid")
      .select("id");
    if (failed) fail(failed);
    if (!data?.length) throw new Refused(CHANGED);
  };

  switch (act.action) {
    case "cash":
      if (paid) {
        if (b.payment_method === "kasir") return;
        throw new Refused("Booking ini sudah lunas.");
      }
      await change({ payment_status: "paid", payment_method: "kasir", paid_at: new Date().toISOString(), proof_at: null, proof_reason: null }, false);
      await log("Terima Bayar Tunai");
      return sendBookingInvoice(b.id);

    case "proof_accept": {
      if (!paid && !b.proof_at) throw new Refused("Buktinya sudah ditolak atau belum dikirim.");
      if (act.amount < (Number(paket?.price) || 0)) throw new Refused("Jumlahnya kurang dari harga paket.");
      const res = await acceptPayment(b.id, act.reference, act.amount, "dana");
      if (res === "ref_used") {
        const { data: used } = await supabaseAdmin.from("payment_refs").select("booking_id").eq("ref", act.reference).maybeSingle();
        throw new Refused(`Nomor referensi ini sudah dipakai booking ${used?.booking_id ?? "lain"}.`);
      }
      if (res === "missing") throw new Refused(GONE);
      if (res === "same") return;
      await log(res === "paid" ? "Terima Bayar DANA" : "Uang DANA Lebih", `Ref ${act.reference}`);
      if (res === "extra") throw new Refused("Booking ini sudah lunas duluan. Uang DANA-nya dicatat sebagai uang lebih, kembalikan ke pemain.");
      return sendBookingInvoice(b.id);
    }

    case "proof_reject":
      if (paid) throw new Refused("Booking ini sudah lunas.");
      if (!b.proof_at) return;
      await change({ proof_at: null, proof_reason: act.reason, proof_rejected_at: new Date().toISOString() }, false);
      return log("Tolak Bukti DANA", act.reason);

    case "skip":
      if (!paid) throw new Refused("Booking ini belum lunas.");
      await change({ skipped_at: act.on ? new Date().toISOString() : null }, true);
      return log(act.on ? "Lewati Booking" : "Kembalikan ke Antrean");

    case "edit": {
      if (Date.parse(b.updated_at) !== Date.parse(act.updated_at)) throw new Refused(CHANGED);
      if (act.pc_id !== b.pc_id) {
        await pcExists(act.pc_id);
        if (await pcTaken(act.pc_id, b.id)) throw new Refused("PC itu sudah dibooking pemain lain.");
      }
      await change(
        { pc_id: act.pc_id, player_name: act.player_name, scheduled_at: act.scheduled_at, start_time: act.scheduled_at, booking_type: act.scheduled_at ? "slot" : "queue" },
        paid,
      );
      return log("Ubah Data Booking", `PC: ${act.pc_id}`);
    }

    case "cancel": {
      const res = await closeBooking(b.id, "cancelled", act.refund);
      if (res === "extra") throw new Refused("Kembalikan dulu uang lebihnya.");
      return log("Batalkan Booking", paid ? `Refund Rp ${act.refund.toLocaleString("id-ID")}` : "");
    }

    case "extra_returned": {
      if (!b.extra_amount) return;
      const { error: failed } = await supabaseAdmin.from("bookings").update({ extra_amount: 0 }).eq("id", b.id).eq("extra_amount", b.extra_amount);
      if (failed) throw new Error(failed.message);
      return log("Kembalikan Uang Lebih", `Rp ${Number(b.extra_amount).toLocaleString("id-ID")}`);
    }
  }
}

async function pcExists(pcId: string) {
  const { data } = await supabaseAdmin.from("pcs").select("id").eq("id", pcId).maybeSingle();
  if (!data) throw new Refused("PC itu belum ada di web booking.");
}

async function create(act: Extract<HubBookingAction, { action: "create" }>) {
  const { data: done } = await supabaseAdmin.from("bookings").select("id").eq("request_id", act.request_id).maybeSingle();
  if (done) return;
  await pcExists(act.pc_id);
  const { data: paket } = await supabaseAdmin.from("pakets").select("id").eq("id", act.paket_id).maybeSingle();
  if (!paket) throw new Refused("Paket itu belum ada di web booking.");

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("bookings").insert({
    id: generateBookingId(),
    request_id: act.request_id,
    pc_id: act.pc_id,
    paket_id: act.paket_id,
    player_name: act.player_name,
    status: "pending",
    created_at: now,
    payment_method: "kasir",
    payment_status: act.paid ? "paid" : "unpaid",
    paid_at: act.paid ? now : null,
    booking_type: act.scheduled_at ? "slot" : "queue",
    scheduled_at: act.scheduled_at,
    start_time: act.scheduled_at,
  });
  // 23505 = klik dobel yang masuk bersamaan: yang pertama sudah tersimpan.
  if (error && error.code !== "23505") fail(error);
  await logActivity(null, { actor: "Hub", role: "admin", action: "Input Booking Kasir", target: act.pc_id, details: `Pemain: ${act.player_name}` });
}
