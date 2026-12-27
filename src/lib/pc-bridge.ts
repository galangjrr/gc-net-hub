/**
 * Pure validation helpers for the 2-way bridge between GC Net Booking and gcnet-server.
 * Kept free of Next.js / @/ imports so scripts/test-midtrans.mjs can unit-test them directly.
 */
import crypto from "crypto";

export const PC_COMMAND_ACTIONS = ["unlock", "add_time", "stop", "lock"] as const;
export type PcCommandAction = (typeof PC_COMMAND_ACTIONS)[number];

export const COMMAND_TTL_MS = 5 * 60 * 1000; // 5 menit sebelum perintah pending kedaluwarsa

const PC_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEM_KEY_RE = /^[a-zA-Z0-9:_.-]{3,120}$/;

export interface LocalMemberLedgerEvent {
  idem_key: string;
  supabase_id: string;
  delta_rupiah: number;
  delta_secs: number;
  note: string;
}

export interface MemberSyncBody {
  last_ledger_id: number;
  active_members: Record<string, string>;
  local_events: LocalMemberLedgerEvent[];
}

export interface SeatBookingBody {
  booking_id: string;
  pc_id: string;
}

export interface CreateCommandInput {
  pc_id: string;
  action: PcCommandAction;
  minutes: number;
  price: number;
  note: string;
}

export interface AckCommandInput {
  id: number;
  status: "done" | "failed";
  message: string;
}

export function commandExpiredBeforeIso(nowMs = Date.now()): string {
  return new Date(nowMs - COMMAND_TTL_MS).toISOString();
}

export function parseCreateCommandBody(body: unknown): CreateCommandInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;

  const pc_id = typeof raw.pc_id === "string" ? raw.pc_id.trim().toLowerCase() : "";
  if (!PC_ID_RE.test(pc_id)) return null;

  const action = raw.action;
  if (typeof action !== "string" || !(PC_COMMAND_ACTIONS as readonly string[]).includes(action)) {
    return null;
  }

  let minutes = 0;
  let price = 0;
  if (action === "unlock" || action === "add_time") {
    const m = Number(raw.minutes);
    if (!Number.isFinite(m) || !Number.isInteger(m) || m < 1 || m > 1440) return null;
    minutes = m;

    if (raw.price !== undefined && raw.price !== null && raw.price !== "") {
      const p = Number(raw.price);
      if (!Number.isFinite(p) || !Number.isInteger(p) || p < 0 || p > 5_000_000) return null;
      price = p;
    }
  }

  const rawNote = typeof raw.note === "string" ? raw.note : "";
  const note = rawNote.replace(/[<>]/g, "").trim().slice(0, 80);

  return {
    pc_id,
    action: action as PcCommandAction,
    minutes,
    price,
    note,
  };
}

export function parseAckBody(body: unknown): AckCommandInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;

  const id = Number(raw.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;

  const status = raw.status;
  if (status !== "done" && status !== "failed") return null;

  const rawMsg = typeof raw.message === "string" ? raw.message : "";
  const message = rawMsg.replace(/[<>]/g, "").trim().slice(0, 200);

  return { id, status, message };
}

export function parseMaintenanceChanges(body: unknown): Record<string, boolean> | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { maintenance_changes?: unknown }).maintenance_changes;
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 200) return null;
  const out: Record<string, boolean> = {};
  for (const [rawId, val] of entries) {
    const id = rawId.trim().toLowerCase();
    if (!PC_ID_RE.test(id) || typeof val !== "boolean") return null;
    out[id] = val;
  }
  return out;
}

/** Dedicated token check for gcnet-server bridge; falls back to PC_SYNC_TOKEN if GCNET_BRIDGE_TOKEN is unset. */
export function bridgeTokenOk(provided: string | null): boolean {
  const expected = process.env.GCNET_BRIDGE_TOKEN || process.env.PC_SYNC_TOKEN;
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Iterated SHA-256 (`salt$hex`) matching `gcnet_core::hash_password` in Rust bit-for-bit
 * so members can set a bilik password on the web and log in offline on LAN.
 */
export function hashBilikPassword(salt: string, password: string): string {
  const saltBytes = Buffer.from(salt, "utf8");
  const saltTail = saltBytes.subarray(0, Math.min(saltBytes.length, 16));
  let digest: Buffer = crypto
    .createHash("sha256")
    .update(Buffer.concat([saltBytes, Buffer.from(":"), Buffer.from(password, "utf8")]))
    .digest();
  for (let i = 0; i < 4096; i++) {
    digest = crypto.createHash("sha256").update(Buffer.concat([digest, saltTail])).digest();
  }
  return `${salt}$${digest.toString("hex")}`;
}

export function parseMemberSyncBody(body: unknown): MemberSyncBody | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;

  const lastLedgerRaw = raw.last_ledger_id ?? 0;
  const last_ledger_id = Number(lastLedgerRaw);
  if (!Number.isSafeInteger(last_ledger_id) || last_ledger_id < 0) return null;

  const active_members: Record<string, string> = {};
  if (raw.active_members !== undefined && raw.active_members !== null) {
    if (typeof raw.active_members !== "object" || Array.isArray(raw.active_members)) return null;
    const entries = Object.entries(raw.active_members as Record<string, unknown>);
    if (entries.length > 200) return null;
    for (const [uid, pcRaw] of entries) {
      if (!UUID_RE.test(uid) || typeof pcRaw !== "string") return null;
      const pcId = pcRaw.trim().toLowerCase();
      if (!PC_ID_RE.test(pcId)) return null;
      active_members[uid.toLowerCase()] = pcId;
    }
  }

  const local_events: LocalMemberLedgerEvent[] = [];
  if (raw.local_events !== undefined && raw.local_events !== null) {
    if (!Array.isArray(raw.local_events) || raw.local_events.length > 200) return null;
    for (const item of raw.local_events) {
      if (!item || typeof item !== "object") return null;
      const ev = item as Record<string, unknown>;
      const idem_key = typeof ev.idem_key === "string" ? ev.idem_key.trim() : "";
      const supabase_id = typeof ev.supabase_id === "string" ? ev.supabase_id.trim().toLowerCase() : "";
      const delta_rupiah = Number(ev.delta_rupiah);
      const delta_secs = Number(ev.delta_secs ?? 0);
      if (
        !IDEM_KEY_RE.test(idem_key) ||
        !UUID_RE.test(supabase_id) ||
        !Number.isSafeInteger(delta_rupiah) ||
        Math.abs(delta_rupiah) > 5_000_000 ||
        !Number.isSafeInteger(delta_secs) ||
        Math.abs(delta_secs) > 86400 * 30
      ) {
        return null;
      }
      const note = (typeof ev.note === "string" ? ev.note : "").replace(/[<>]/g, "").trim().slice(0, 120);
      local_events.push({ idem_key, supabase_id, delta_rupiah, delta_secs, note });
    }
  }

  return { last_ledger_id, active_members, local_events };
}

const BOOKING_ID_RE = /^[a-zA-Z0-9_-]{4,40}$/;

export function parseSeatBookingBody(body: unknown): SeatBookingBody | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const booking_id = typeof raw.booking_id === "string" ? raw.booking_id.trim() : "";
  const pc_id = typeof raw.pc_id === "string" ? raw.pc_id.trim().toLowerCase() : "";
  if (!BOOKING_ID_RE.test(booking_id) || !PC_ID_RE.test(pc_id)) return null;
  return { booking_id, pc_id };
}

// ── POS / Etalase Inventory Sync ─────────────────────────────

export const INVENTORY_SYNC_CATEGORIES = ["food", "drink", "other"] as const;
export type InventorySyncCategory = (typeof INVENTORY_SYNC_CATEGORIES)[number];
export type InventoryEventKind = "stock" | "upsert" | "delete";

export interface InventoryItemPayload {
  name: string;
  price: number;
  cost_price: number;
  pack_size: number;
  bundle_qty: number;
  bundle_price: number;
  category: InventorySyncCategory;
  stock: number;
}

export interface InventorySyncEvent {
  idem_key: string;
  item_id: string;
  kind: InventoryEventKind;
  delta_stock: number;
  note: string;
  item: InventoryItemPayload | null;
}

const INVENTORY_ID_RE = /^[a-zA-Z0-9:_.-]{1,100}$/;
const MAX_MONEY = 10_000_000;

function intInRange(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > max) return null;
  return n;
}

function parseInventoryItem(raw: unknown): InventoryItemPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const it = raw as Record<string, unknown>;
  const name = (typeof it.name === "string" ? it.name : "").replace(/[<>]/g, "").trim().slice(0, 80);
  if (!name) return null;
  const price = intInRange(it.price, 0, MAX_MONEY);
  const cost_price = intInRange(it.cost_price ?? 0, 0, MAX_MONEY);
  const pack_size = intInRange(it.pack_size ?? 1, 1, 1000);
  const rawBundleQty = intInRange(it.bundle_qty ?? 0, 0, 1000);
  const rawBundlePrice = intInRange(it.bundle_price ?? 0, 0, MAX_MONEY);
  const stock = intInRange(it.stock ?? 0, 0, 1_000_000);
  if (
    price === null ||
    cost_price === null ||
    pack_size === null ||
    rawBundleQty === null ||
    rawBundlePrice === null ||
    stock === null
  ) {
    return null;
  }
  const category = (INVENTORY_SYNC_CATEGORIES as readonly string[]).includes(String(it.category))
    ? (it.category as InventorySyncCategory)
    : "other";
  const hasBundle = rawBundleQty >= 2 && rawBundlePrice > 0;
  return {
    name,
    price,
    cost_price,
    pack_size,
    bundle_qty: hasBundle ? rawBundleQty : 0,
    bundle_price: hasBundle ? rawBundlePrice : 0,
    category,
    stock,
  };
}

/** Validasi body POST /api/gcnet-bridge/inventory dari gcnet-server. */
export function parseInventorySyncBody(body: unknown): { events: InventorySyncEvent[] } | null {
  if (!body || typeof body !== "object") return null;
  const rawEvents = (body as { events?: unknown }).events;
  if (rawEvents === undefined || rawEvents === null) return { events: [] };
  if (!Array.isArray(rawEvents) || rawEvents.length > 200) return null;

  const events: InventorySyncEvent[] = [];
  for (const entry of rawEvents) {
    if (!entry || typeof entry !== "object") return null;
    const ev = entry as Record<string, unknown>;
    const idem_key = typeof ev.idem_key === "string" ? ev.idem_key.trim() : "";
    const item_id = typeof ev.item_id === "string" ? ev.item_id.trim() : "";
    const kind = ev.kind;
    if (!IDEM_KEY_RE.test(idem_key) || !INVENTORY_ID_RE.test(item_id)) return null;
    if (kind !== "stock" && kind !== "upsert" && kind !== "delete") return null;
    const note = (typeof ev.note === "string" ? ev.note : "").replace(/[<>]/g, "").trim().slice(0, 120);

    if (kind === "stock") {
      const delta = intInRange(ev.delta_stock, -100_000, 100_000);
      if (delta === null || delta === 0) return null;
      events.push({ idem_key, item_id, kind, delta_stock: delta, note, item: null });
      continue;
    }
    if (kind === "upsert") {
      const item = parseInventoryItem(ev.item);
      if (!item) return null;
      events.push({ idem_key, item_id, kind, delta_stock: 0, note, item });
      continue;
    }
    events.push({ idem_key, item_id, kind, delta_stock: 0, note, item: null });
  }
  return { events };
}

// ── Staff & Role Auth Sync ───────────────────────────────────

export interface StaffVerifyBody {
  username: string;
  password: string;
}

const STAFF_USERNAME_RE = /^[a-zA-Z0-9_ .-]{1,32}$/;

/** Hash password staff untuk offline verification di gcnet-server (format `salt$hex`). */
export function hashHubStaffPassword(username: string, password: string): string {
  const salt = `st${crypto.randomBytes(6).toString("hex")}:${username.trim().toLowerCase()}`;
  return hashBilikPassword(salt, password.trim());
}

/** Validasi body POST /api/gcnet-bridge/staff/verify dari gcnet-server. */
export function parseStaffVerifyBody(body: unknown): StaffVerifyBody | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const username = typeof raw.username === "string" ? raw.username.trim().toLowerCase() : "";
  const password = typeof raw.password === "string" ? raw.password.trim() : "";
  if (!STAFF_USERNAME_RE.test(username) || password.length < 1 || password.length > 128) {
    return null;
  }
  return { username, password };
}

// ── Paket Billing & PC Specs Catalog Sync ────────────────────

export interface CatalogPaketItem {
  id: string;
  name: string;
  price: number;
  duration_minutes: number | null;
  fixed_start_time: string | null;
  fixed_end_time: string | null;
  days: string[];
}

export interface CatalogPcItem {
  id: string;
  name: string;
  order: number;
  specs: Record<string, unknown>;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Normalisasi baris `pakets` Supabase untuk dikirim ke gcnet-server (skip custom). */
export function normalizeCatalogPakets(rows: unknown[]): CatalogPaketItem[] {
  const out: CatalogPaketItem[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    if (r.is_custom) continue;
    const id = typeof r.id === "string" ? r.id.trim() : "";
    const name = typeof r.name === "string" ? r.name.trim() : "";
    const price = Number(r.price);
    if (!id || !name || !Number.isSafeInteger(price) || price <= 0) continue;

    const rawStart = typeof r.fixed_start_time === "string" ? r.fixed_start_time.trim() : "";
    const rawEnd = typeof r.fixed_end_time === "string" ? r.fixed_end_time.trim() : "";
    const hasFixed = HHMM_RE.test(rawStart) && HHMM_RE.test(rawEnd);

    const rawDur = r.duration_minutes === null || r.duration_minutes === undefined ? null : Number(r.duration_minutes);
    const duration_minutes =
      rawDur !== null && Number.isSafeInteger(rawDur) && rawDur > 0 ? rawDur : null;
    if (!hasFixed && duration_minutes === null) continue;

    const days = Array.isArray(r.days)
      ? r.days.filter((d): d is string => typeof d === "string" && d.trim().length > 0).map((d) => d.trim())
      : [];

    out.push({
      id,
      name,
      price,
      duration_minutes,
      fixed_start_time: hasFixed ? rawStart : null,
      fixed_end_time: hasFixed ? rawEnd : null,
      days,
    });
  }
  return out;
}

/** Normalisasi baris `pcs` Supabase untuk metadata & urutan workstation di gcnet-server. */
export function normalizeCatalogPcs(rows: unknown[]): CatalogPcItem[] {
  const out: CatalogPcItem[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim().toLowerCase() : "";
    if (!PC_ID_RE.test(id)) continue;
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim() : id.toUpperCase();
    const orderNum = Number(r.order ?? 0);
    const order = Number.isSafeInteger(orderNum) ? orderNum : 0;
    const specs =
      r.specs && typeof r.specs === "object" && !Array.isArray(r.specs)
        ? (r.specs as Record<string, unknown>)
        : {};
    out.push({ id, name, order, specs });
  }
  return out.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

// ── Member Chat & Unified Daily Rekap Bridge ─────────────────

export type BridgeChatBody =
  | { action: "reply"; member_id: string; message: string; sender_name: string }
  | { action: "read"; member_id: string };

const SAFE_MEMBER_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

/** Validasi body POST /api/gcnet-bridge/chat dari gcnet-server. */
export function parseBridgeChatBody(body: unknown): BridgeChatBody | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const action = raw.action;
  const member_id = typeof raw.member_id === "string" ? raw.member_id.trim() : "";
  if (!SAFE_MEMBER_ID_RE.test(member_id)) return null;

  if (action === "read") {
    return { action: "read", member_id };
  }
  if (action === "reply") {
    const message = (typeof raw.message === "string" ? raw.message : "").trim().slice(0, 1000);
    if (!message) return null;
    const senderRaw = typeof raw.sender_name === "string" ? raw.sender_name.trim() : "";
    const sender_name = (senderRaw || "Admin").replace(/[<>]/g, "").slice(0, 60);
    return { action: "reply", member_id, message, sender_name };
  }
  return null;
}

export interface DailyRekapBody {
  date: string;
  billing_cash: number;
  billing_qris: number;
  pos_cash: number;
  pos_qris: number;
  refunds: number;
  tx_count: number;
  staff: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REKAP_MONEY = 500_000_000;

/** Validasi body POST /api/gcnet-bridge/rekap dari gcnet-server. */
export function parseDailyRekapBody(body: unknown): DailyRekapBody | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!DATE_RE.test(date)) return null;

  const billing_cash = intInRange(raw.billing_cash ?? 0, 0, MAX_REKAP_MONEY);
  const billing_qris = intInRange(raw.billing_qris ?? 0, 0, MAX_REKAP_MONEY);
  const pos_cash = intInRange(raw.pos_cash ?? 0, 0, MAX_REKAP_MONEY);
  const pos_qris = intInRange(raw.pos_qris ?? 0, 0, MAX_REKAP_MONEY);
  const refunds = intInRange(raw.refunds ?? 0, 0, MAX_REKAP_MONEY);
  const tx_count = intInRange(raw.tx_count ?? 0, 0, 100_000);
  if (
    billing_cash === null ||
    billing_qris === null ||
    pos_cash === null ||
    pos_qris === null ||
    refunds === null ||
    tx_count === null
  ) {
    return null;
  }

  const staffRaw = typeof raw.staff === "string" ? raw.staff.trim() : "";
  const staff = (staffRaw || "GC Net Hub").replace(/[<>]/g, "").slice(0, 60);
  return { date, billing_cash, billing_qris, pos_cash, pos_qris, refunds, tx_count, staff };
}

// ── Aturan cocok katalog & durasi duduk ──────────────────────

type PaketTimes = {
  duration_minutes?: number | null;
  fixed_start_time?: string | null;
  fixed_end_time?: string | null;
};

/**
 * Menit main saat booking didudukkan. Paket jam tertentu habis di jam tutupnya, sama seperti di Hub:
 * paket 22:00-04:00 yang mulai 23:00 dapat 5 jam. Di luar jendela dihitung penuh.
 */
export function seatMinutes(p: PaketTimes | null | undefined, nowMs = Date.now()): number {
  if (p?.duration_minutes && p.duration_minutes > 0) return p.duration_minutes;
  const start = p?.fixed_start_time ?? "";
  const end = p?.fixed_end_time ?? "";
  if (!HHMM_RE.test(start) || !HHMM_RE.test(end)) return 60;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const nowMin = Math.floor(nowMs / 60_000 + 7 * 60) % 1440; // WIB
  const window = (toMin(end) - toMin(start) + 1440) % 1440;
  const elapsed = (nowMin - toMin(start) + 1440) % 1440;
  return (elapsed < window ? window - elapsed : window) || 60;
}

/**
 * Paket web yang mewakili paket Hub ini: id sama, atau durasi / jam yang sama persis.
 * Nama di Hub ("Rp.3000") dan di web ("Paket Kilat") memang beda, jadi nama tidak dipakai.
 */
export function matchPaket<T extends PaketTimes & { id: string }>(hub: PaketTimes & { id: string }, web: T[]): T | undefined {
  return (
    web.find((w) => w.id === hub.id) ??
    web.find((w) =>
      hub.fixed_start_time
        ? w.fixed_start_time === hub.fixed_start_time && w.fixed_end_time === hub.fixed_end_time
        : !w.fixed_start_time && w.duration_minutes === hub.duration_minutes
    )
  );
}
