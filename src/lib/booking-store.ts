/** Database side of bookings shared by the Hub bridge, the admin API, and the public proof upload. */
import { supabaseAdmin } from "@/lib/supabase";
import { isExpired } from "@/lib/booking-rules";
import { closedRow, feedRow, PROOF_KEEP_DAYS } from "@/lib/hub-bookings";
import { seatMinutes } from "@/lib/pc-bridge";

export const PROOF_BUCKET = "payment-proofs";

const DAY_MS = 86_400_000;
/** Selama ini booking yang sudah selesai atau batal masih dikirim, untuk Hub yang sempat mati. */
const CLOSED_FEED_MS = 7 * DAY_MS;

const FEED_COLS =
  "id, pc_id, player_name, status, payment_status, payment_method, created_at, updated_at, paid_at, paid_amount, scheduled_at, started_at, skipped_at, extra_amount, proof_at, proof_rejected_at, member_id, pakets(name, price, duration_minutes, fixed_start_time, fixed_end_time)";

/** Everything a v2 Hub needs: waiting bookings, ones already started from the phone, and closed ones with money. */
export async function hubBookingFeed(now = Date.now()) {
  const since = new Date(now - CLOSED_FEED_MS).toISOString();
  const [waiting, started, closed] = await Promise.all([
    supabaseAdmin.from("bookings").select(FEED_COLS).eq("status", "pending").order("created_at", { ascending: true }).limit(200),
    supabaseAdmin.from("bookings").select(FEED_COLS).in("status", ["active", "completed"]).eq("payment_status", "paid").gte("updated_at", since).limit(200),
    supabaseAdmin.from("booking_closed").select("id, status, data, refund_amount").gte("closed_at", since).order("closed_at", { ascending: false }).limit(200),
  ]);
  const failed = waiting.error || started.error || closed.error;
  if (failed) throw new Error(failed.message);

  const rows = [...(waiting.data ?? []).filter((b) => b.pc_id && !isExpired(b, now)), ...(started.data ?? [])];
  const same = await sameProofs(rows.filter((b) => b.proof_at && b.payment_status !== "paid").map((b) => b.id));
  return [
    ...rows.map((b) => {
      const pkt = Array.isArray(b.pakets) ? b.pakets[0] : b.pakets;
      return feedRow(b, pkt, seatMinutes(pkt, now), same.get(b.id) ?? "");
    }),
    ...(closed.data ?? []).map(closedRow),
  ];
}

/** Booking lain yang mengirim gambar yang sama persis. */
async function sameProofs(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data: mine } = await supabaseAdmin.from("payment_proofs").select("booking_id, hash").in("booking_id", ids).order("created_at", { ascending: true });
  const latest = new Map((mine ?? []).map((p) => [p.booking_id, p.hash]));
  if (!latest.size) return out;
  const { data: all } = await supabaseAdmin.from("payment_proofs").select("booking_id, hash").in("hash", [...new Set(latest.values())]);
  for (const [id, hash] of latest) {
    const other = (all ?? []).find((p) => p.hash === hash && p.booking_id !== id);
    if (other) out.set(id, other.booking_id);
  }
  return out;
}

export type AcceptResult = "paid" | "same" | "extra" | "ref_used" | "missing";

/** The only way a referenced payment (Midtrans or DANA) marks a booking paid. Atomic in Postgres. */
export async function acceptPayment(id: string, ref: string, amount: number, method: "online" | "dana"): Promise<AcceptResult> {
  const { data, error } = await supabaseAdmin.rpc("accept_booking_payment", { p_id: id, p_ref: ref, p_amount: amount, p_method: method });
  if (error) throw new Error(error.message);
  return data as AcceptResult;
}

/** Remove a booking while keeping its money on record for the Hub. */
export async function closeBooking(id: string, status: "cancelled" | "completed", refund: number | null = null): Promise<"ok" | "missing" | "extra"> {
  const { data, error } = await supabaseAdmin.rpc("close_booking", { p_id: id, p_status: status, p_refund: refund });
  if (error) throw new Error(error.message);
  return data as "ok" | "missing" | "extra";
}

/** Another player already paid for this PC, or their proof is being checked. */
export async function pcTaken(pcId: string, exceptId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("id")
    .eq("pc_id", pcId)
    .in("status", ["pending", "active"])
    .is("started_at", null)
    .neq("id", exceptId)
    .or("payment_status.eq.paid,proof_at.not.is.null")
    .limit(1);
  if (error) throw new Error(error.message);
  return Boolean(data?.length);
}

/** Screenshots live 30 days. Called on every upload instead of a cron job. */
export async function dropOldProofs(now = Date.now()) {
  const before = new Date(now - PROOF_KEEP_DAYS * DAY_MS).toISOString();
  const { data } = await supabaseAdmin.from("payment_proofs").select("id, path").lt("created_at", before).limit(100);
  if (!data?.length) return;
  const { error } = await supabaseAdmin.storage.from(PROOF_BUCKET).remove(data.map((p) => p.path));
  if (error) return console.error("[proof] hapus screenshot lama gagal:", error.message);
  await supabaseAdmin.from("payment_proofs").delete().in("id", data.map((p) => p.id));
}
