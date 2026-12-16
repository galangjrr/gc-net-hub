import { supabaseAdmin } from "@/lib/supabase";

/**
 * Shared rate limiter backed by PostgreSQL (Supabase) so limits hold across
 * all Vercel serverless instances. Falls back to in-memory Maps automatically
 * if migration 013_rate_limits.sql has not been applied yet or DB is unreachable.
 */

type MemoryHit = { count: number; resetAt: number };
type MemoryLock = { count: number; lockUntil: number };

const memoryHits = new Map<string, MemoryHit>();
const memoryLocks = new Map<string, MemoryLock>();
let warnedFallback = false;

function warnOnce(err: unknown) {
  if (warnedFallback) return;
  warnedFallback = true;
  console.warn("[rate-limit] Falling back to in-memory store:", err instanceof Error ? err.message : err);
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

function hitMemory(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const rec = memoryHits.get(key);
  if (!rec || rec.resetAt <= now) {
    memoryHits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  rec.count += 1;
  return rec.count <= limit;
}

/**
 * Fixed-window hit limiter. Returns true if the request is within the limit.
 */
export async function allowRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  const key = `${scope}:${identifier}`;
  try {
    const { data, error } = await supabaseAdmin.rpc("rate_limit_hit", {
      p_key: key,
      p_limit: limit,
      p_window_ms: windowMs,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row && typeof row.allowed === "boolean") {
      return row.allowed;
    }
    throw new Error("Unexpected rate_limit_hit response");
  } catch (err) {
    warnOnce(err);
    return hitMemory(key, limit, windowMs);
  }
}

/**
 * Checks whether an auth scope (e.g. login, passkey) is currently locked out.
 */
export async function checkAuthLockout(
  scope: string,
  identifier: string
): Promise<{ allowed: boolean; waitMinutes?: number }> {
  const key = `${scope}:${identifier}`;
  const now = Date.now();
  try {
    const { data, error } = await supabaseAdmin
      .from("rate_limits")
      .select("locked_until")
      .eq("key", key)
      .maybeSingle();
    if (error) throw error;
    if (data?.locked_until) {
      const lockUntilMs = new Date(data.locked_until).getTime();
      if (lockUntilMs > now) {
        return { allowed: false, waitMinutes: Math.max(1, Math.ceil((lockUntilMs - now) / 60_000)) };
      }
    }
    return { allowed: true };
  } catch (err) {
    warnOnce(err);
    const rec = memoryLocks.get(key);
    if (!rec) return { allowed: true };
    if (rec.lockUntil > now) {
      return { allowed: false, waitMinutes: Math.max(1, Math.ceil((rec.lockUntil - now) / 60_000)) };
    }
    if (rec.lockUntil > 0 && rec.lockUntil <= now) {
      memoryLocks.delete(key);
    }
    return { allowed: true };
  }
}

/**
 * Records a failed auth attempt and locks the key once maxAttempts is reached.
 * Returns the updated attempt count so callers can display remaining tries.
 */
export async function recordAuthFailure(
  scope: string,
  identifier: string,
  maxAttempts = 5,
  lockMs = 15 * 60 * 1000
): Promise<{ count: number; locked: boolean }> {
  const key = `${scope}:${identifier}`;
  try {
    const { data, error } = await supabaseAdmin.rpc("rate_limit_fail", {
      p_key: key,
      p_max_attempts: maxAttempts,
      p_lock_ms: lockMs,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row && typeof row.current_count === "number") {
      return { count: row.current_count, locked: Boolean(row.locked_until) };
    }
    throw new Error("Unexpected rate_limit_fail response");
  } catch (err) {
    warnOnce(err);
    const now = Date.now();
    const rec = memoryLocks.get(key) || { count: 0, lockUntil: 0 };
    if (rec.lockUntil > 0 && rec.lockUntil <= now) {
      rec.count = 0;
      rec.lockUntil = 0;
    }
    rec.count += 1;
    if (rec.count >= maxAttempts) {
      rec.lockUntil = now + lockMs;
    }
    memoryLocks.set(key, rec);
    return { count: rec.count, locked: rec.lockUntil > now };
  }
}

/**
 * Clears auth failure counters after a successful login / passkey check.
 */
export async function resetAuthFailures(scope: string, identifier: string): Promise<void> {
  const key = `${scope}:${identifier}`;
  memoryLocks.delete(key);
  try {
    await supabaseAdmin.from("rate_limits").delete().eq("key", key);
  } catch (err) {
    warnOnce(err);
  }
}
