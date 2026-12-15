import crypto from "crypto";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase";

export const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
export const OWNER_PASSKEY = process.env.OWNER_PASSKEY;

// Secret key untuk HMAC signing session token admin
// Juga dipakai untuk hash password staf: mengganti nilainya membuat semua password staf lama tidak cocok lagi.
const SESSION_SECRET: string = process.env.ADMIN_SESSION_SECRET || (() => {
  throw new Error("ADMIN_SESSION_SECRET wajib diisi di env.");
})();

export interface AdminSession {
  user: string;
  role: string;
  exp: number; // timestamp expiry
}

/**
 * Membuat token session yang ditandatangani HMAC-SHA256
 * Format: base64(payload).signature
 */
export function createAdminSessionToken(user: string, role: string = "operator", maxAgeSeconds: number = 43200): string {
  const payload: AdminSession = {
    user,
    role,
    exp: Date.now() + maxAgeSeconds * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Memverifikasi validitas dan keaslian token admin session
 */
export function verifyAdminSessionToken(token: string | null | undefined): AdminSession | null {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;

  const [encodedPayload, signature] = token.split(".");
  if (!encodedPayload || !signature) return null;

  // Verifikasi signature HMAC
  const expectedSignature = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return null; // Token telah dimanipulasi
  }

  try {
    const payload: AdminSession = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    // Cek expired
    if (Date.now() > payload.exp) {
      return null; // Sesi kadaluarsa
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Helper untuk memeriksa apakah request HTTP berasal dari Admin / Operator yang sah
 */
export function isAdminRequest(req: Request): boolean {
  const cookieHeader = req.headers.get("cookie") || "";
  
  // Ekstrak cookie admin_session_token
  const match = cookieHeader.match(/admin_session_token=([^;]+)/);
  if (!match) {
    // Backward compatibility darurat: jika masih ada admin_unlocked lama saat transisi
    // tapi ke depan kita utamakan token kriptografis
    return false;
  }

  const token = match[1];
  const session = verifyAdminSessionToken(token);
  return session !== null;
}

/**
 * Helper untuk mengambil info sesi admin dari request
 */
export function getAdminSession(req: Request): AdminSession | null {
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/admin_session_token=([^;]+)/);
  if (!match) return null;
  return verifyAdminSessionToken(match[1]);
}

/**
 * Timing-safe string comparison helper
 */
export function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Hashing password staff dengan scrypt + random salt per akun
 * Format: scrypt$<saltHex>$<derivedHex>
 */
export function hashStaffPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password.trim(), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifikasi password staff (mendukung scrypt baru dan legacy HMAC-SHA256 hex)
 * Mengembalikan { valid, needsRehash } agar legacy hash bisa di-upgrade otomatis saat login.
 */
export function verifyStaffPassword(password: string, storedHash: string | null | undefined): { valid: boolean; needsRehash: boolean } {
  const clean = (password || "").trim();
  if (!clean || !storedHash || typeof storedHash !== "string") {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 3 || !parts[1] || !parts[2]) {
      return { valid: false, needsRehash: false };
    }
    const derived = crypto.scryptSync(clean, parts[1], 64).toString("hex");
    return { valid: safeStringEqual(derived, parts[2]), needsRehash: false };
  }

  // Backward compatibility untuk hash lama HMAC-SHA256 (64 char hex)
  if (/^[0-9a-f]{64}$/i.test(storedHash)) {
    const legacyHash = crypto.createHmac("sha256", SESSION_SECRET).update(clean).digest("hex");
    const valid = safeStringEqual(legacyHash, storedHash.toLowerCase());
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}

/**
 * Memverifikasi kecocokan Master Passkey Owner dengan crypto timingSafeEqual (fail-closed)
 */
export function verifyOwnerPasskey(passkey: string): boolean {
  const master = (process.env.OWNER_PASSKEY || process.env.ADMIN_PASSWORD || "").trim();
  const cleanInput = (passkey || "").trim();
  if (!master || !cleanInput) return false;

  return safeStringEqual(cleanInput, master);
}

/**
 * Membuat token otorisasi passkey owner bertanda tangan HMAC
 */
export function createOwnerPasskeyToken(maxAgeSeconds: number = 3600): string {
  const payload = {
    owner: true,
    exp: Date.now() + maxAgeSeconds * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Memverifikasi keabsahan token passkey owner
 */
export function verifyOwnerPasskeyToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string" || !token.includes(".")) return false;
  const [encodedPayload, signature] = token.split(".");
  if (!encodedPayload || !signature) return false;

  const expectedSignature = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (Date.now() > payload.exp) return false;
    return payload.owner === true;
  } catch {
    return false;
  }
}

/**
 * Memeriksa apakah request memiliki otorisasi level Owner / Super Admin
 */
export function isOwnerAuthorized(req: Request): boolean {
  // Cek apakah sesi admin login sebagai super_admin atau owner
  const session = getAdminSession(req);
  if (session && (session.role === "super_admin" || session.role === "owner")) {
    return true;
  }

  // Cek apakah ada cookie owner_passkey_token
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/owner_passkey_token=([^;]+)/);
  if (match && verifyOwnerPasskeyToken(match[1])) {
    return true;
  }

  // Cek apakah ada header x-owner-passkey
  const passkeyHeader = req.headers.get("x-owner-passkey");
  if (passkeyHeader && verifyOwnerPasskey(passkeyHeader)) {
    return true;
  }

  return false;
}

/**
 * Member signed in with Supabase Auth, from the "Authorization: Bearer <access_token>" header.
 * Member API routes must use this user's id, never an id taken from the query string or body.
 */
export async function getMemberUser(req: Request): Promise<User | null> {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}
