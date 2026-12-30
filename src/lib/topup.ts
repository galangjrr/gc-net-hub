/** Top-up member lewat web. Harga dan durasi selalu dari etalase yang dikirim Hub, tidak pernah dari browser. */

export type ShopOffer = { id: number; label: string; minutes: number; price: number; base: number; days: number; tag: string };
export type MemberShop = { hourly_rate: number; nominal_days: number; offers: ShopOffer[] };
export type TopupItem = { label: string; minutes: number; price: number; days: number };

export const TOPUP_MIN = 5_000;
export const TOPUP_MAX = 500_000;
export const TOPUP_TTL_MIN = 15;

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const TOPUP_ID_RE = /^TU[2-9A-HJ-NP-Z]{12}$/;

export function isTopupId(v: unknown): v is string {
  return typeof v === "string" && TOPUP_ID_RE.test(v);
}

export function makeTopupId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return "TU" + Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
}

const int = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);

/** Etalase dari Hub, atau null bila bentuknya salah. Paket yang tidak wajar dibuang. */
export function normalizeShop(raw: unknown): MemberShop | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const hourly_rate = int(r.hourly_rate, 100, 1_000_000);
  const nominal_days = int(r.nominal_days, 0, 3650);
  if (hourly_rate === null || nominal_days === null || !Array.isArray(r.offers)) return null;
  const offers = r.offers.slice(0, 50).flatMap((o: Record<string, unknown>) => {
    const id = int(o?.id, 1, Number.MAX_SAFE_INTEGER);
    const minutes = int(o?.minutes, 1, 100_000);
    const price = int(o?.price, 1, 10_000_000);
    const days = int(o?.days, 1, 3650);
    const label = typeof o?.label === "string" ? o.label.trim().slice(0, 40) : "";
    if (id === null || minutes === null || price === null || days === null || !label) return [];
    return [{ id, label, minutes, price, days, base: int(o.base, 0, 10_000_000) ?? 0, tag: typeof o.tag === "string" ? o.tag.slice(0, 12) : "" }];
  });
  return { hourly_rate, nominal_days, offers };
}

/** Sama dengan Hub: skor perilaku di bawah batas membayar harga normal. */
export function offersFor(shop: MemberShop, promoHeld: boolean): ShopOffer[] {
  return promoHeld ? shop.offers.map((o) => (o.base > 0 ? { ...o, price: o.base, base: 0 } : o)) : shop.offers;
}

export function nominalMinutes(amount: number, hourlyRate: number): number {
  return Math.floor((amount * 60) / hourlyRate);
}

/** Yang dibeli, dari id paket atau nominal kelipatan Rp1.000. null = permintaan tidak sah. */
export function topupItem(req: { offer_id?: unknown; amount?: unknown }, shop: MemberShop, promoHeld: boolean): TopupItem | null {
  if (req.offer_id !== undefined) {
    const o = offersFor(shop, promoHeld).find((x) => x.id === req.offer_id);
    return o ? { label: o.label, minutes: o.minutes, price: o.price, days: o.days } : null;
  }
  const amount = int(req.amount, TOPUP_MIN, TOPUP_MAX);
  if (amount === null || amount % 1000 !== 0) return null;
  const minutes = nominalMinutes(amount, shop.hourly_rate);
  return minutes > 0 ? { label: `Isi Rp${amount.toLocaleString("id-ID")}`, minutes, price: amount, days: shop.nominal_days } : null;
}

export function minutesLabel(m: number): string {
  const h = Math.floor(m / 60);
  return [h ? `${h} jam` : "", m % 60 ? `${m % 60} menit` : ""].filter(Boolean).join(" ") || "0 menit";
}
