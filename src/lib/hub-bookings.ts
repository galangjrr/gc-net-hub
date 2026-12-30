/**
 * Pure helpers for bookings managed from GC Net Hub: request validation, the feed row, and image checks.
 * Kept free of Next.js / @/ imports so scripts/test-midtrans.mjs can unit-test them directly.
 */

export const REJECT_REASONS = [
  "Uang belum masuk di DANA",
  "Jumlahnya kurang",
  "Screenshot sudah pernah dipakai",
  "Screenshot tidak terbaca",
] as const;

/** Vercel menolak body di atas 4,5 MB. */
export const PROOF_MAX_BYTES = 4 * 1024 * 1024;
export const PROOF_KEEP_DAYS = 30;

const BOOKING_ID_RE = /^[a-zA-Z0-9_-]{4,40}$/;
const PC_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const MAX_MONEY = 5_000_000;

export type HubBookingAction =
  | { action: "create"; request_id: string; pc_id: string; player_name: string; paket_id: string; scheduled_at: string | null; paid: boolean }
  | { action: "cash" | "extra_returned"; id: string }
  | { action: "proof_accept"; id: string; amount: number; reference: string }
  | { action: "proof_reject"; id: string; reason: string }
  | { action: "skip"; id: string; on: boolean }
  | { action: "edit"; id: string; pc_id: string; player_name: string; scheduled_at: string | null; updated_at: string }
  | { action: "cancel"; id: string; refund: number };

/** Nomor referensi tanpa spasi dan tanda, huruf besar: "2026 1229-ab" dan "20261229AB" adalah referensi yang sama. */
export function cleanReference(raw: unknown): string | null {
  const ref = typeof raw === "string" ? raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() : "";
  return ref.length >= 6 && ref.length <= 64 ? ref : null;
}

function cleanName(raw: unknown): string | null {
  const name = typeof raw === "string" ? raw.replace(/[<>]/g, "").replace(/\s+/g, " ").trim() : "";
  return name && name.length <= 24 ? name : null;
}

/** undefined = isinya salah, null = tanpa jadwal. */
function cleanSchedule(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw <= 0) return undefined;
  const d = new Date(raw * 1000);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function parseHubBookingAction(body: unknown): HubBookingAction | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const pc_id = typeof raw.pc_id === "string" ? raw.pc_id.trim().toLowerCase() : "";

  if (raw.action === "create") {
    const request_id = typeof raw.request_id === "string" ? raw.request_id : "";
    const paket_id = typeof raw.paket_id === "string" ? raw.paket_id.trim() : "";
    const player_name = cleanName(raw.player_name);
    const scheduled_at = cleanSchedule(raw.scheduled_at);
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(request_id) || !PC_ID_RE.test(pc_id) || !player_name) return null;
    if (!paket_id || paket_id.length > 60 || scheduled_at === undefined || typeof raw.paid !== "boolean") return null;
    return { action: "create", request_id, pc_id, player_name, paket_id, scheduled_at, paid: raw.paid };
  }

  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!BOOKING_ID_RE.test(id)) return null;
  switch (raw.action) {
    case "cash":
    case "extra_returned":
      return { action: raw.action, id };
    case "proof_accept": {
      const reference = cleanReference(raw.reference);
      const amount = Number(raw.amount);
      if (!reference || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_MONEY) return null;
      return { action: "proof_accept", id, amount, reference };
    }
    case "proof_reject": {
      const reason = REJECT_REASONS.find((r) => r === raw.reason);
      return reason ? { action: "proof_reject", id, reason } : null;
    }
    case "skip":
      return typeof raw.on === "boolean" ? { action: "skip", id, on: raw.on } : null;
    case "edit": {
      const player_name = cleanName(raw.player_name);
      const scheduled_at = cleanSchedule(raw.scheduled_at);
      const updated_at = typeof raw.updated_at === "string" ? raw.updated_at : "";
      if (!player_name || !PC_ID_RE.test(pc_id) || scheduled_at === undefined || !updated_at || Number.isNaN(Date.parse(updated_at))) return null;
      return { action: "edit", id, pc_id, player_name, scheduled_at, updated_at };
    }
    case "cancel": {
      const refund = Number(raw.refund);
      return Number.isSafeInteger(refund) && refund >= 0 && refund <= MAX_MONEY ? { action: "cancel", id, refund } : null;
    }
    default:
      return null;
  }
}

const secs = (iso: unknown): number | null => {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
};

export type FeedPaket = { name?: string | null; price?: number | string | null } | null | undefined;

/** Satu baris booking untuk Hub. Uang rupiah, waktu detik epoch. */
export function feedRow(b: Record<string, unknown>, pkt: FeedPaket, minutes: number, proofSame: string) {
  const paid = b.payment_status === "paid";
  return {
    id: String(b.id),
    pc_id: String(b.pc_id ?? "").trim().toLowerCase(),
    player_name: (b.player_name as string) || "Tamu",
    paket_name: pkt?.name || "Paket Booking",
    duration_minutes: minutes,
    price: Math.max(0, Number(pkt?.price) || 0),
    payment_status: paid ? "paid" : b.proof_at ? "checking" : "unpaid",
    payment_method: (b.payment_method as string) || "",
    // "active" yang belum mulai = urutan pertama, pemainnya belum duduk. Bagi Hub itu masih antre.
    status: b.status === "active" && !b.started_at ? "pending" : (b.status as string) || "pending",
    created_at: (b.created_at as string) || "",
    created_ts: secs(b.created_at) ?? 0,
    updated_at: (b.updated_at as string) || "",
    scheduled_at: secs(b.scheduled_at),
    paid_at: secs(b.paid_at),
    paid_amount: b.paid_amount == null ? null : Number(b.paid_amount),
    skipped: Boolean(b.skipped_at),
    proof_at: secs(b.proof_at),
    proof_same: proofSame,
    extra_amount: Number(b.extra_amount) || 0,
    refund_amount: null as number | null,
    member_id: (b.member_id as string) || "",
  };
}

/** Baris dari `booking_closed`: hanya supaya uang dan refundnya tercatat di Hub. */
export function closedRow(c: { id: string; status: string; data: Record<string, unknown>; refund_amount: number | null }) {
  const d = c.data;
  return {
    ...feedRow({ ...d, id: c.id, status: c.status, payment_status: "paid" }, { name: d.paket_name as string, price: d.price as number }, Number(d.duration_minutes) || 0, ""),
    refund_amount: c.refund_amount,
  };
}

/** Jenis gambar dari isi berkasnya. Nama dan content-type dari browser tidak dipercaya. */
export function sniffImage(b: Uint8Array): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (b.length < 16) return null;
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: "png", mime: "image/png" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", mime: "image/webp" };
  return null;
}
