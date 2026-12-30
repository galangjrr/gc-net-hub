/** Tier member. Harus sama dengan gcnet-core (src/tier.rs) dan client-ui (src/tier.tsx). */
export const TIERS = [["Rookie", 0], ["Bronze", 10], ["Silver", 40], ["Gold", 100], ["Platinum", 250], ["Emerald", 500], ["Master", 900], ["Immortal", 1500]] as const;
export const STAR_HOURS = 500;
const TOP = TIERS.length - 1;

/** `level` dihitung Hub dari jam main dan misi. Tanpa itu, dari jam main saja. */
export function tierOf(playSecs: number, level?: number | null) {
  const hours = Math.floor(Math.max(0, Number(playSecs) || 0) / 3600);
  const byHours = TIERS.filter(([, min]) => hours >= min).length - 1;
  const rank = level == null ? byHours : Math.min(level, TOP);
  const stars = level != null ? level - rank : rank === TOP ? Math.floor((hours - TIERS[TOP][1]) / STAR_HOURS) : 0;
  const from = TIERS[rank][1] + stars * STAR_HOURS;
  const to = rank === TOP ? from + STAR_HOURS : TIERS[rank + 1][1];
  const name = TIERS[rank][0] + (stars ? ` ${stars}` : "");
  return { rank, name, hours, from, to, left: Math.max(0, to - hours), next: rank === TOP ? `Immortal ${stars + 1}` : TIERS[rank + 1][0] };
}

export const jam = (h: number) => `${h.toLocaleString("id-ID")} jam`;
