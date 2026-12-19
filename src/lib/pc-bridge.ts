/**
 * Pure validation helpers for the 2-way bridge between GC Net Booking and gcnet-server.
 * Kept free of Next.js / @/ imports so scripts/test-midtrans.mjs can unit-test them directly.
 */
import crypto from "crypto";

export const PC_COMMAND_ACTIONS = ["unlock", "add_time", "stop", "lock"] as const;
export type PcCommandAction = (typeof PC_COMMAND_ACTIONS)[number];

export const COMMAND_TTL_MS = 5 * 60 * 1000; // 5 menit sebelum perintah pending kedaluwarsa

const PC_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;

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
