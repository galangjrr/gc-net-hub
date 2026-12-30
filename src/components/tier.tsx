/* eslint-disable @next/next/no-img-element */
import "@/app/tier.css";
import { jam, TIERS, tierOf } from "@/lib/tier";

const CAT = "M3 3.2 7.2 6a9 9 0 0 1 5.6 0L17 3.2c.6 2.3.7 4.5.3 6.6.4 5-3 8.2-7.3 8.2S2.3 14.8 2.7 9.8C2.3 7.7 2.4 5.5 3 3.2Z";
const CROWN = "M2 6l4.2 3.2L10 3l3.8 6.2L18 6l-1.6 10.5H3.6Z";
const STAR = "M10 0c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z";
const TOP = TIERS.length - 1;

export interface CardLook { avatar_idx?: number | null; photo?: string | null }

export const faceSrc = ({ avatar_idx, photo }: CardLook) =>
  avatar_idx === 0 && photo ? photo : `/gcnet/images/avatars/avatar-cat-${Math.min(4, Math.max(1, avatar_idx ?? 1))}.png`;

export const TierFace = ({ src, size }: { src: string; size?: number }) => (
  <span className="tier-face" style={size ? { ["--s" as string]: `${size}px` } : undefined}><i /><img src={src} alt="" /></span>
);

type Level = { secs: number; level?: number | null };

export function TierBadge({ secs, level }: Level) {
  const { rank, name } = tierOf(secs, level);
  return <span className="tier-badge"><svg viewBox="0 0 20 20" aria-hidden="true"><path d={rank === TOP ? STAR : rank === TOP - 1 ? CROWN : CAT} /></svg>{name}</span>;
}

/** Foto, nama, dan tier member. */
export function TierIdentity({ src, name, title, secs, level, note }: Level & { src: string; name: string; title?: string; note?: string }) {
  return (
    <div className={`tier tier-${tierOf(secs, level).rank}`}>
      <div className="tier-id tier-fx">
        <span key={src} className="tier-up"><TierFace src={src} size={72} /></span>
        <div>
          <h2 className="tier-name">{name}</h2>
          {title && <p className="tier-title">{title}</p>}
          <TierBadge secs={secs} level={level} />
          {note && <p className="mt-1 text-xs text-[#4e5775] dark:text-[#d7e6ff]/80 truncate">{note}</p>}
        </div>
      </div>
    </div>
  );
}

export function TierProgress({ secs, level }: Level) {
  const t = tierOf(secs, level);
  return (
    <div className={`tier tier-${t.rank} text-sm text-[#222944] dark:text-white`}>
      <div className="tier-row"><b>Total jam main</b><b>{jam(t.hours)}</b></div>
      <div className="tier-bar"><i style={{ width: `${Math.min(100, ((t.hours - t.from) / (t.to - t.from)) * 100)}%` }} /></div>
      <p className="text-xs text-[#565c78] dark:text-[#d7e6ff]/75">{t.left ? `${jam(t.left)} lagi menuju ${t.next}` : `Jam main cukup. Selesaikan misi untuk naik ke ${t.next}`}</p>
    </div>
  );
}

/** Semua tier. `secs` null untuk pengunjung yang belum login. */
export function TierList({ secs, level }: { secs: number | null; level?: number | null }) {
  const rank = secs === null ? -1 : tierOf(secs, level).rank;
  return (
    <ol className="grid grid-cols-2 gap-2">
      {TIERS.map(([name, hours], i) => (
        <li key={name} aria-current={i === rank ? "step" : undefined}
          className={`tier tier-${i} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 p-2.5 rounded-xl border ${i === rank ? "bg-gc-soft border-gc-accent" : "bg-gc-panel border-gc-line"}`}>
          <TierBadge secs={hours * 3600} />
          <span className="text-xs text-gc-muted tabular-nums">{i === rank ? "Tier kamu" : hours ? jam(hours) : "Akun baru"}</span>
        </li>
      ))}
    </ol>
  );
}
