// Crockford-style unambiguous 32-char alphabet (excludes 0, 1, I, O) for 40 bits of entropy (32^8 > 1.09T).
const BOOKING_ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const BOOKING_ID_RANDOM_LEN = 8;

/**
 * Matches both legacy 4-digit IDs (GC1234) for backwards compatibility with existing records
 * and new 8-char cryptographic random IDs (e.g. GC7K9M2P4X).
 */
export const BOOKING_ID_PATTERN = "GC(?:\\d{4}|[2-9A-HJ-NP-Z]{8})";
export const BOOKING_ID_RE = /^GC(?:\d{4}|[2-9A-HJ-NP-Z]{8})$/;
export const BOOKING_ID_MAX_LEN = 10;

export function isValidBookingId(value: unknown): value is string {
  return typeof value === "string" && BOOKING_ID_RE.test(value);
}

export function generateBookingId(): string {
  const bytes = new Uint8Array(BOOKING_ID_RANDOM_LEN);
  globalThis.crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < BOOKING_ID_RANDOM_LEN; i++) {
    suffix += BOOKING_ID_ALPHABET[bytes[i] & 31];
  }
  return `GC${suffix}`;
}
