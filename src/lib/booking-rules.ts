/**
 * Pay-first queue rules, shared by the API and the pages.
 * A booking takes a queue spot only once it is paid (or already seated, status "active"),
 * and the queue runs in order of payment time. Unpaid bookings expire.
 */

export const UNPAID_TTL_MS = {
  online: 15 * 60 * 1000,
  kasir: 30 * 60 * 1000,
  dana: 30 * 60 * 1000,
  /** Scheduled and paid online: the hour is held only this long, so paying later is not possible either. Same as migrations/022. */
  slot: 5 * 60 * 1000,
} as const;

type BookingLike = {
  status?: string;
  payment_status?: string | null;
  payment_method?: string | null;
  created_at: string;
  paid_at?: string | null;
  /** Set and still unpaid: the admin is checking the DANA screenshot. */
  proof_at?: string | null;
  proof_rejected_at?: string | null;
};

export function inQueue(b: BookingLike): boolean {
  return b.payment_status === "paid" || b.status === "active";
}

/** scheduled_at is required here: a query that forgets it would give a scheduled booking the longer limit. */
type Unpaid = BookingLike & { scheduled_at: string | null | undefined };

/** When an unpaid booking stops being payable, or null when it never expires (paid, seated, or proof being checked). */
export function unpaidExpiresAt(b: Unpaid): number | null {
  if (inQueue(b) || b.proof_at) return null;
  const cash = b.payment_method !== "online" && b.payment_method !== "dana";
  const ttl = b.scheduled_at && !cash ? UNPAID_TTL_MS.slot : b.payment_method === "online" ? UNPAID_TTL_MS.online : UNPAID_TTL_MS.kasir;
  // A rejected screenshot restarts the clock, so the player has time to pay or send a better one.
  return new Date(b.proof_rejected_at || b.created_at).getTime() + ttl;
}

export function isExpired(b: Unpaid, now = Date.now()): boolean {
  const at = unpaidExpiresAt(b);
  return at !== null && now >= at;
}

/** Message for a booking refused by the slot trigger (migrations/022), or null when the error is something else. */
export function slotTakenMessage(err: { code?: string; message?: string; details?: string | null } | null): string | null {
  if (err?.code !== "PT409" || err.message !== "slot_taken") return null;
  let d: { from?: string; to?: string; sure?: boolean } = {};
  try { d = JSON.parse(err.details || "{}"); } catch { /* jamnya tidak terbaca, pesannya tetap jelas */ }
  const clock = (iso?: string) => new Date(iso ?? "").toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  const when = d.from && d.to ? ` jam ${clock(d.from)} sampai ${clock(d.to)}` : " di jam itu";
  return d.sure
    ? `PC ini sudah dibooking${when}. Pilih jam atau PC lain.`
    : `PC ini sedang dipesan pemain lain${when}. Pilih jam atau PC lain, atau coba lagi 5 menit lagi.`;
}

/** Queue order: whoever paid first. */
export function queueTime(b: BookingLike): number {
  return new Date(b.paid_at || b.created_at).getTime();
}

// Expired rows are hidden at once but deleted only after this extra grace, so a QRIS payment made in
// the last second and settled a little later still finds its booking instead of taking money for nothing.
export const DELETE_GRACE_MS = 15 * 60 * 1000;

/** Unpaid bookings created before these times are safe to delete. */
export function deletableUnpaidBeforeIso(now = Date.now()): { online: string; kasir: string } {
  return {
    online: new Date(now - UNPAID_TTL_MS.online - DELETE_GRACE_MS).toISOString(),
    kasir: new Date(now - UNPAID_TTL_MS.kasir - DELETE_GRACE_MS).toISOString(),
  };
}

type PcLike = { id: string; name: string; status?: string; expected_empty_time?: string | null };
type PaketLike = { id: string; duration_minutes?: number | null };
type QueuedLike = BookingLike & { pc_id: string; paket_id: string; booking_type?: string | null };

// shortcut: a PC marked occupied without a timer has an unknown end, so it is guessed at 2 hours.
// Good enough to rank PCs; switch to the real session end if OP starts recording one.
const UNKNOWN_SESSION_MIN = 120;
const DEFAULT_PAKET_MIN = 60;

/** Estimated minutes until a new booking on this PC can start, or null when the PC is not bookable. */
export function pcWaitMinutes(pc: PcLike, bookings: QueuedLike[], pakets: PaketLike[], now = Date.now()): number | null {
  if (pc.status === "maintenance") return null;
  const end = pc.expected_empty_time ? new Date(pc.expected_empty_time).getTime() : 0;
  let wait = end > now ? Math.ceil((end - now) / 60000) : pc.status === "occupied" ? UNKNOWN_SESSION_MIN : 0;
  for (const b of bookings) {
    if (b.pc_id !== pc.id || b.status !== "pending" || !inQueue(b) || b.booking_type !== "queue") continue;
    wait += pakets.find((p) => p.id === b.paket_id)?.duration_minutes || DEFAULT_PAKET_MIN;
  }
  return wait;
}

/** Compact duration matching gcbServer.exe: "9m", "44m", "1j 13m", "2j". */
export function formatCompactWait(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}j ${m}m` : `${h}j`;
}

/** Hari ini jam HH:MM WIB sebagai ISO. Server berjalan di UTC, jadi setHours di sini meleset 7 jam. */
export function wibTodayIso(hhmm: string, now = Date.now()): string | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(hhmm);
  if (!m) return null;
  const day = new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${day}T${m[1].padStart(2, "0")}:${m[2]}:00+07:00`).toISOString();
}

/** Player-facing label for a pcWaitMinutes result. */
export function waitLabel(wait: number | null): string {
  if (wait === null) return "Maintenance";
  if (wait <= 0) return "Kosong";
  return `Kosong ±${formatCompactWait(wait)}`;
}

// GBilling watcher freshness. syncedAt null means billing integration is not in use (manual timers),
// so that is never "stale". A present-but-old stamp means the watcher or internet is down.
export const BILLING_STALE_MS = 120_000;

export function billingStale(syncedAt: string | null | undefined, now = Date.now()): boolean {
  if (!syncedAt) return false;
  const t = new Date(syncedAt).getTime();
  return Number.isFinite(t) && now - t > BILLING_STALE_MS;
}

// Sengaja 7 hari: kalau kunci lepas saat Hub mati semalam, ubahan di web hilang begitu Hub nyala lagi.
export const HUB_LOCK_MS = 7 * 24 * 60 * 60 * 1000;

/** Hub sedang memegang harga, stok, dan penjualan. */
export function hubActive(syncedAt: string | null | undefined, now = Date.now()): boolean {
  if (!syncedAt) return false;
  const t = new Date(syncedAt).getTime();
  return Number.isFinite(t) && now - t < HUB_LOCK_MS;
}
