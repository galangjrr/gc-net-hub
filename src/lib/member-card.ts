/** Nama dan gambar kartu member. Batasnya sama dengan card.rs di Hub. */
export const PHOTO_MAX = 90_000;
export const NAME_MAX = 24;

/** Awal base64 tiap jenis gambar yang diterima. SVG tidak, karena bisa membawa skrip. */
const KINDS: [RegExp, string][] = [
  [/^\/9j\//, "image/jpeg"],
  [/^iVBORw0KGgo/, "image/png"],
  [/^UklGR[g-v].{5}XRUJQ/, "image/webp"],
];

/** Data URL disusun ulang dari isinya, jadi yang tersimpan pasti gambar. */
export function cleanPhoto(url: unknown): string | null {
  if (typeof url !== "string" || url.length > PHOTO_MAX) return null;
  const data = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)?.[1];
  if (!data || data.length % 4) return null;
  const kind = KINDS.find(([re]) => re.test(data));
  return kind ? `data:${kind[1]};base64,${data}` : null;
}

/** Alamat foto Google ukuran kecil. Isi metadata akun bisa diubah pemiliknya, jadi host lain ditolak. */
export function googlePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.port || u.username || u.password || !u.hostname.endsWith(".googleusercontent.com")) return null;
  return `https://${u.hostname}${u.pathname.replace(/=[^/]*$/, "")}=s256-c-rj`;
}

export const cleanName = (raw: unknown) =>
  typeof raw === "string" ? [...raw.replace(/\p{Cc}/gu, "").trim()].slice(0, NAME_MAX).join("").trim() : "";
