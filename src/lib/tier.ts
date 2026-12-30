/** Tier member dari total jam main. Harus sama dengan gcnet-core (src/tier.rs) dan client-ui (src/tier.tsx). */
export const TIERS = [["Rookie", 0], ["Bronze", 10], ["Silver", 40], ["Gold", 100], ["Platinum", 250], ["Emerald", 500], ["Master", 900], ["Immortal", 1500]] as const;
export const STAR_HOURS = 500;
const TOP = TIERS.length - 1;

export function tierOf(playSecs: number) {
  const hours = Math.floor(Math.max(0, Number(playSecs) || 0) / 3600);
  const rank = TIERS.filter(([, min]) => hours >= min).length - 1;
  const stars = rank === TOP ? Math.floor((hours - TIERS[TOP][1]) / STAR_HOURS) : 0;
  const from = TIERS[rank][1] + stars * STAR_HOURS;
  const to = rank === TOP ? from + STAR_HOURS : TIERS[rank + 1][1];
  const name = TIERS[rank][0] + (stars ? ` ${stars}` : "");
  return { rank, name, hours, from, to, next: rank === TOP ? `Immortal ${stars + 1}` : TIERS[rank + 1][0] };
}

export const jam = (h: number) => `${h.toLocaleString("id-ID")} jam`;
