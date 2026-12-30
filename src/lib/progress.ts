/** Kemajuan member. Bentuknya sama dengan Progress di gcnet-core (src/proto.rs): dihitung Hub, ditampilkan apa adanya. */
export type Progress = {
  /** 0 = Rookie, 7 = Immortal, di atasnya bintang. */
  level: number;
  quests: { name: string; have: number; goal: number }[];
  /** Berapa misi yang harus selesai untuk naik tier. */
  need: number;
  titles: { id: string; name: string; how: string; have: number; goal: number }[];
  title: string;
  show_name: boolean;
  pcs: {
    name: string; hours: number; rank: string; next: string; goal: number; king: string;
    /** `name` kosong = member ini menyembunyikan namanya. */
    month: { place: number; name: string; minutes: number; me: boolean }[];
  }[];
};

export const TITLE_ID = /^[a-z0-9:]{0,40}$/;

const MAX_JSON = 12_000;
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : "");
const int = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
const rows = <T>(v: unknown, max: number, read: (r: Record<string, unknown>) => T): T[] =>
  Array.isArray(v) ? v.slice(0, max).filter((r) => r && typeof r === "object").map(read) : [];

/** Kiriman Hub disusun ulang, jadi yang tersimpan selalu utuh bentuknya. null = tidak ada atau rusak. */
export function cleanProgress(raw: unknown): Progress | null {
  if (!raw || typeof raw !== "object" || JSON.stringify(raw).length > MAX_JSON) return null;
  const p = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(p.level) || (p.level as number) < 0) return null;
  const step = (r: Record<string, unknown>) => ({ name: text(r.name), have: int(r.have), goal: int(r.goal) || 1 });
  return {
    level: p.level as number,
    need: int(p.need),
    quests: rows(p.quests, 10, step),
    titles: rows(p.titles, 30, (r) => ({ ...step(r), id: text(r.id), how: text(r.how) })),
    title: text(p.title),
    show_name: p.show_name === true,
    pcs: rows(p.pcs, 5, (r) => ({
      name: text(r.name), hours: int(r.hours), rank: text(r.rank), next: text(r.next), goal: int(r.goal), king: text(r.king),
      month: rows(r.month, 5, (m) => ({ place: int(m.place), name: text(m.name), minutes: int(m.minutes), me: m.me === true })),
    })),
  };
}

type Card = { progress?: Progress | null; title?: string | null; show_name?: boolean | null };

/** Pilihan di web yang belum sampai ke Hub didahulukan. Gelar yang belum terbuka tidak dipakai. */
export function chosenTitle({ progress, title }: Card) {
  const id = title ?? progress?.title;
  return progress?.titles.find((t) => t.id === id && t.have >= t.goal) ?? null;
}
export const nameShown = ({ progress, show_name }: Card) => show_name ?? progress?.show_name ?? false;
