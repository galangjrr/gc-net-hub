export interface GBillingWeekRow {
  weekLabel: string;
  totalBiaya: number;
  usageMinutes: number;
  pendapatan: number;
}

export interface GBillingMonthRecord {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Jan 2026"
  startDate: string; // DD-MM-YYYY
  endDate: string; // DD-MM-YYYY
  daysInPeriod: number;
  daysInMonth: number;
  isPartialMonth: boolean;
  totalBiaya: number;
  usageMinutes: number;
  usageHours: number;
  pendapatan: number;
  effectiveRate: number;
  leakageRp: number;
  leakagePct: number;
  projectedFullMonthHours: number;
  projectedFullMonthRevenue: number;
  weeks: GBillingWeekRow[];
}

export interface GBillingReportSummary {
  monthCount: number;
  fullMonthCount: number;
  totalRevenue: number;
  totalBiaya: number;
  totalHours: number;
  avgMonthlyHours: number;
  avgMonthlyRevenue: number;
  avgEffectiveRate: number;
  avgLeakagePct: number;
  sepiMonth: GBillingMonthRecord | null;
  ramaiMonth: GBillingMonthRecord | null;
  latestFullMonth: GBillingMonthRecord | null;
}

export interface DayOfWeekStat {
  dayIndex: number; // 0=Sen .. 6=Min
  label: string;
  dayCount: number;
  avgRevenue: number;
  avgHours: number;
  sessions: number;
}

export interface HourOfDayStat {
  hour: number;
  label: string;
  sessions: number;
  revenue: number;
}

export interface DurationMixStat {
  label: string;
  minutes: number;
  sessions: number;
  revenue: number;
  revenueSharePct: number;
  avgRatePerHour: number;
}

export interface DailyInsights {
  totalSessions: number;
  activeDays: number;
  avgDailyRevenue: number;
  avgDailyHours: number;
  avgSessionsPerDay: number;
  avgSpendPerSession: number;
  avgMinutesPerSession: number;
  byDayOfWeek: DayOfWeekStat[];
  byHourOfDay: HourOfDayStat[];
  topDurations: DurationMixStat[];
  peakDay: string;
  quietDay: string;
  peakHourRange: string;
  weekendVsWeekdayPct: number;
}

export interface GBillingReport {
  reportType: "bulanan" | "harian" | "unknown";
  months: GBillingMonthRecord[];
  summary: GBillingReportSummary;
  dailyInsights: DailyInsights | null;
  fallbackTotal: number;
}

export interface PcSpecLike {
  id: string;
  name: string;
  specs?: {
    cpu?: string;
    gpu?: string;
    ram?: string;
    storage?: string;
    monitor?: string;
    keyboard?: string;
    mouse?: string;
    headset?: string;
  };
}

export interface PcAssetOverride {
  towerRp?: number;
  monitorRp?: number;
  peripheralRp?: number;
}

export interface PcAssetEstimate {
  id: string;
  name: string;
  tier: "APU" | "Dedicated GPU";
  towerRp: number;
  monitorRp: number;
  peripheralRp: number;
  totalRp: number;
}

export interface FleetRoiResult {
  pcCount: number;
  totalTowerRp: number;
  totalMonitorRp: number;
  totalPeripheralRp: number;
  totalAssetRp: number;
  monthlyDepreciationRp: number;
  roiMonthsNormal: number | null;
  roiMonthsSepi: number | null;
  units: PcAssetEstimate[];
}

export interface PricingCosts {
  listrik: number;
  internet: number;
  sewa: number;
  gajiOp: number;
  maintenance: number;
  lainnya: number;
}

export interface MarketPriceBenchmarks {
  apuTowerBaseRp: number;
  dedicatedTowerBaseRp: number;
  ram16ExtraRp: number;
  monitorBaseRp: number;
  peripheralSetRp: number;
}

export const DEFAULT_MARKET_BENCHMARKS: MarketPriceBenchmarks = {
  apuTowerBaseRp: 2_750_000,
  dedicatedTowerBaseRp: 5_500_000,
  ram16ExtraRp: 750_000,
  monitorBaseRp: 1_350_000,
  peripheralSetRp: 450_000,
};

export interface UpgradeFundPlan {
  pcUpgradeBudget: number;
  roomRenovBudget: number;
  furnitureBudget: number;
  coolingBudget: number;
  targetMonths: number;
}

export const DEFAULT_UPGRADE_PLAN: UpgradeFundPlan = {
  pcUpgradeBudget: 10_000_000,
  roomRenovBudget: 5_000_000,
  furnitureBudget: 5_000_000,
  coolingBudget: 5_000_000,
  targetMonths: 12,
};

export interface PricingSimulationInput {
  currentHourlyRate: number;
  proposedHourlyRate: number;
  expectedDropPct: number; // 0..80
  leakagePct: number; // 0..30
  costs: PricingCosts;
  targetProfit: number;
  sepiHours: number;
  normalHours: number;
  ramaiHours: number;
  pcCount: number;
  openHoursPerDay: number;
  monthlyDepreciationRp?: number;
  monthlyUpgradeFundRp?: number;
}

export type HealthStatus = "rugi" | "tipis" | "sehat";

export interface ScenarioResult {
  id: "sepi" | "normal" | "ramai";
  label: string;
  sourceNote: string;
  baseHours: number;
  projectedHours: number;
  occupancyPct: number;
  currentRevenue: number;
  currentProfit: number;
  projectedRevenue: number;
  projectedProfit: number;
  profitDelta: number;
  marginPct: number;
  bepRate: number;
  status: HealthStatus;
}

export interface RateLadderRow {
  rate: number;
  effectiveRate: number;
  maxSafeDropPct: number;
  sepiProfit: number;
  normalProfit: number;
  ramaiProfit: number;
  isCurrent: boolean;
  isProposed: boolean;
}

export interface PricingSimulationResult {
  totalFixedCost: number;
  monthlyDepreciationRp: number;
  monthlyUpgradeFundRp: number;
  totalMonthlyNeedRp: number;
  effectiveCurrentRate: number;
  effectiveProposedRate: number;
  rateChangePct: number;
  maxSafeDropPct: number;
  bepRateSepi: number;
  bepRateNormal: number;
  bepRateRamai: number;
  survivalRateNormal: number;
  growthRateNormal: number;
  targetRateNormal: number;
  recommendedRate: number;
  hourlyBreakdown: {
    operationalRp: number;
    depreciationRp: number;
    upgradeFundRp: number;
    ownerProfitRp: number;
  };
  scenarios: ScenarioResult[];
  ladder: RateLadderRow[];
}

const MONTH_NAMES_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function parseIdNumber(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, "");
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseSignedIdNumber(raw: string): number {
  const trimmed = raw.trim();
  const isNeg = trimmed.startsWith("-");
  const num = parseIdNumber(trimmed);
  return isNeg ? -num : num;
}

/**
 * Parses gBillingServer duration formats such as:
 * "2973j 26m", "380j 30m", "-1j 0m", "00:00", "12h 15m", "45m"
 */
export function parseUsageMinutes(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (!s || s === "00:00" || s === "0") return 0;

  const sign = s.startsWith("-") ? -1 : 1;
  const body = sign < 0 ? s.slice(1).trim() : s;

  const jm = body.match(/(\d+)\s*[jh]\s*(\d+)\s*m/);
  if (jm) {
    return sign * (Number.parseInt(jm[1], 10) * 60 + Number.parseInt(jm[2], 10));
  }

  const jOnly = body.match(/(\d+)\s*[jh]/);
  if (jOnly) {
    return sign * (Number.parseInt(jOnly[1], 10) * 60);
  }

  const mOnly = body.match(/(\d+)\s*m/);
  if (mOnly) {
    return sign * Number.parseInt(mOnly[1], 10);
  }

  const colon = body.match(/^(\d+):(\d+)$/);
  if (colon) {
    return sign * (Number.parseInt(colon[1], 10) * 60 + Number.parseInt(colon[2], 10));
  }

  return 0;
}

function parseDdMmYyyy(raw: string): { day: number; month: number; year: number } | null {
  const match = raw.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const day = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const year = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { day, month, year };
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function extractFallbackTotal(rawText: string): number {
  let parsedTotal = 0;
  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes("total") || lower.includes("grand total")) {
      const matches = line.match(/(?:rp\.?|idr)?\s*([\d.,]+)/gi);
      if (matches) {
        for (const token of matches) {
          const num = parseIdNumber(token);
          if (num > parsedTotal) {
            parsedTotal = num;
          }
        }
      }
    }
  }
  return parsedTotal;
}

const DAY_NAMES_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function formatDurationBucketLabel(minutes: number): string {
  if (minutes <= 0) return "Lainnya";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m === 0) return `${h} Jam`;
  if (h > 0) return `${h}j ${m}m`;
  return `${m} Menit`;
}

function buildReportSummary(
  months: GBillingMonthRecord[],
  rawText: string,
  reportType: "bulanan" | "harian" | "unknown",
  dailyInsights: DailyInsights | null = null
): GBillingReport {
  const fullMonths = months.filter((m) => !m.isPartialMonth && m.usageHours > 0);
  const sample = fullMonths.length > 0 ? fullMonths : months.filter((m) => m.usageHours > 0);

  const totalRevenue = months.reduce((acc, m) => acc + m.pendapatan, 0);
  const totalBiaya = months.reduce((acc, m) => acc + m.totalBiaya, 0);
  const totalHours = Math.round(months.reduce((acc, m) => acc + m.usageHours, 0) * 100) / 100;

  let avgMonthlyHours = 0;
  let avgMonthlyRevenue = 0;
  let avgEffectiveRate = 0;
  let avgLeakagePct = 0;
  let sepiMonth: GBillingMonthRecord | null = null;
  let ramaiMonth: GBillingMonthRecord | null = null;
  let latestFullMonth: GBillingMonthRecord | null = null;

  if (sample.length > 0) {
    const sampleHours = sample.reduce((acc, m) => acc + m.usageHours, 0);
    const sampleRevenue = sample.reduce((acc, m) => acc + m.pendapatan, 0);
    const sampleBiaya = sample.reduce((acc, m) => acc + m.totalBiaya, 0);

    avgMonthlyHours = Math.round((sampleHours / sample.length) * 10) / 10;
    avgMonthlyRevenue = Math.round(sampleRevenue / sample.length);
    avgEffectiveRate = sampleHours > 0 ? Math.round(sampleRevenue / sampleHours) : 0;
    avgLeakagePct =
      sampleBiaya > 0
        ? Math.round((Math.max(0, sampleBiaya - sampleRevenue) / sampleBiaya) * 1000) / 10
        : 0;

    sepiMonth = sample.reduce((min, m) => (m.usageHours < min.usageHours ? m : min), sample[0]);
    ramaiMonth = sample.reduce((max, m) => (m.usageHours > max.usageHours ? m : max), sample[0]);
    latestFullMonth = sample[sample.length - 1];
  }

  const fallbackTotal =
    months.length > 0
      ? months[months.length - 1].pendapatan
      : extractFallbackTotal(rawText);

  return {
    reportType,
    months,
    summary: {
      monthCount: months.length,
      fullMonthCount: fullMonths.length,
      totalRevenue,
      totalBiaya,
      totalHours,
      avgMonthlyHours,
      avgMonthlyRevenue,
      avgEffectiveRate,
      avgLeakagePct,
      sepiMonth,
      ramaiMonth,
      latestFullMonth,
    },
    dailyInsights,
    fallbackTotal,
  };
}

/**
 * Parses gBillingServer "Laporan Pendapatan Harian" PDF (per-session rows across any date range).
 * Handles wrapped dates ("05-10-\n2025"), wrapped durations ("1j\n20m"), negative refund rows,
 * and duplicate rollover lines across "-- X of Y --" page breaks.
 */
function parseGBillingDailyPdfText(rawText: string): {
  months: GBillingMonthRecord[];
  dailyInsights: DailyInsights | null;
} {
  // Normalize wrapped dates ("05-10-\n2025") and wrapped durations ("1j\n20m")
  const normalized = rawText
    .replace(/(\d{2}-\d{2}-)\s*\r?\n\s*(\d{4})/g, "$1$2")
    .replace(/(-?\d+j)\s*\r?\n\s*(\d+m)/gi, "$1 $2");

  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const sessionRegex =
    /(\d{2}-\d{2}-\d{4})\s+(\d{2}:\d{2}:\d{2})\s+(-?(?:\d+\s*j\s*\d+\s*m|\d+\s*j|\d+\s*m))\s+(-?[\d,]+)\s+(-?[\d,]+)/i;

  interface MonthBucket {
    year: number;
    month: number;
    minDay: number;
    maxDay: number;
    totalBiaya: number;
    pendapatan: number;
    usageMinutes: number;
    sessionCount: number;
  }

  const buckets = new Map<string, MonthBucket>();
  const activeDateKeys = new Set<string>();

  // Weekday accumulators (0=Sen .. 6=Min)
  const dowDates: Set<string>[] = Array.from({ length: 7 }, () => new Set<string>());
  const dowRevenue = new Array<number>(7).fill(0);
  const dowMinutes = new Array<number>(7).fill(0);
  const dowSessions = new Array<number>(7).fill(0);

  // Hour-of-day accumulators (0..23)
  const hourSessions = new Array<number>(24).fill(0);
  const hourRevenue = new Array<number>(24).fill(0);

  // Duration mix accumulators (rounded to nearest 15m for clean grouping, exact for <= 60m)
  const durationMap = new Map<number, { sessions: number; revenue: number; minutes: number }>();

  let totalSessions = 0;
  let totalNetRevenue = 0;
  let totalNetMinutes = 0;
  let lastSessionLine = "";
  let justCrossedPageBreak = false;

  for (const line of lines) {
    if (/^--\s*\d+\s+of\s+\d+\s*--$/i.test(line)) {
      justCrossedPageBreak = true;
      continue;
    }

    const m = line.match(sessionRegex);
    if (!m) continue;

    // gBillingServer repeats the last row of page N as the first row of page N+1
    if (justCrossedPageBreak && line === lastSessionLine) {
      justCrossedPageBreak = false;
      continue;
    }
    justCrossedPageBreak = false;
    lastSessionLine = line;

    const parsedDate = parseDdMmYyyy(m[1]);
    if (!parsedDate) continue;

    const hour = Number.parseInt(m[2].slice(0, 2), 10);
    const minutes = parseUsageMinutes(m[3]);
    const sebenarnya = parseSignedIdNumber(m[4]);
    const pembulatan = parseSignedIdNumber(m[5]);

    const key = `${parsedDate.year}-${String(parsedDate.month).padStart(2, "0")}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        year: parsedDate.year,
        month: parsedDate.month,
        minDay: parsedDate.day,
        maxDay: parsedDate.day,
        totalBiaya: 0,
        pendapatan: 0,
        usageMinutes: 0,
        sessionCount: 0,
      };
      buckets.set(key, b);
    }

    if (parsedDate.day < b.minDay) b.minDay = parsedDate.day;
    if (parsedDate.day > b.maxDay) b.maxDay = parsedDate.day;
    b.totalBiaya += pembulatan;
    b.pendapatan += sebenarnya;
    b.usageMinutes += minutes;
    b.sessionCount += 1;

    // Daily granular tracking
    const dateKey = m[1];
    activeDateKeys.add(dateKey);
    const jsDay = new Date(parsedDate.year, parsedDate.month - 1, parsedDate.day).getDay(); // 0=Sun..6=Sat
    const dowIdx = (jsDay + 6) % 7; // 0=Sen..6=Min

    dowDates[dowIdx].add(dateKey);
    dowRevenue[dowIdx] += sebenarnya;
    dowMinutes[dowIdx] += minutes;
    if (sebenarnya > 0) {
      dowSessions[dowIdx] += 1;
      totalSessions += 1;
    }
    totalNetRevenue += sebenarnya;
    totalNetMinutes += minutes;

    if (hour >= 0 && hour < 24 && sebenarnya > 0) {
      hourSessions[hour] += 1;
      hourRevenue[hour] += sebenarnya;
    }

    if (minutes > 0 && sebenarnya > 0) {
      const bucketMin = minutes >= 360 ? 360 : minutes;
      const existing = durationMap.get(bucketMin) || { sessions: 0, revenue: 0, minutes: 0 };
      existing.sessions += 1;
      existing.revenue += sebenarnya;
      existing.minutes += minutes;
      durationMap.set(bucketMin, existing);
    }
  }

  const sortedKeys = Array.from(buckets.keys()).sort();
  const months: GBillingMonthRecord[] = sortedKeys.map((monthKey) => {
    const b = buckets.get(monthKey)!;
    const daysInMonth = getDaysInMonth(b.year, b.month);
    const daysInPeriod = Math.max(1, b.maxDay - b.minDay + 1);
    const isPartialMonth = daysInPeriod < daysInMonth - 3;

    const usageMinutes = Math.max(0, b.usageMinutes);
    const usageHours = Math.round((usageMinutes / 60) * 100) / 100;
    const pendapatan = Math.max(0, b.pendapatan);
    const totalBiaya = Math.max(pendapatan, b.totalBiaya);
    const effectiveRate = usageHours > 0 ? Math.round(pendapatan / usageHours) : 0;
    const leakageRp = Math.max(0, totalBiaya - pendapatan);
    const leakagePct =
      totalBiaya > 0 ? Math.round((leakageRp / totalBiaya) * 1000) / 10 : 0;

    const scale = daysInPeriod > 0 ? daysInMonth / daysInPeriod : 1;
    const projectedFullMonthHours = isPartialMonth
      ? Math.round(usageHours * scale * 10) / 10
      : usageHours;
    const projectedFullMonthRevenue = isPartialMonth
      ? Math.round(pendapatan * scale)
      : pendapatan;

    const pad = (n: number) => String(n).padStart(2, "0");

    return {
      monthKey,
      label: `${MONTH_NAMES_ID[(b.month - 1) % 12]} ${b.year}`,
      startDate: `${pad(b.minDay)}-${pad(b.month)}-${b.year}`,
      endDate: `${pad(b.maxDay)}-${pad(b.month)}-${b.year}`,
      daysInPeriod,
      daysInMonth,
      isPartialMonth,
      totalBiaya,
      usageMinutes,
      usageHours,
      pendapatan,
      effectiveRate,
      leakageRp,
      leakagePct,
      projectedFullMonthHours,
      projectedFullMonthRevenue,
      weeks: [],
    };
  });

  if (months.length === 0 || activeDateKeys.size === 0) {
    return { months, dailyInsights: null };
  }

  const activeDays = activeDateKeys.size;
  const byDayOfWeek: DayOfWeekStat[] = DAY_NAMES_ID.map((label, idx) => {
    const dc = Math.max(1, dowDates[idx].size);
    return {
      dayIndex: idx,
      label,
      dayCount: dowDates[idx].size,
      avgRevenue: dowDates[idx].size > 0 ? Math.round(dowRevenue[idx] / dc) : 0,
      avgHours: dowDates[idx].size > 0 ? Math.round((dowMinutes[idx] / 60 / dc) * 10) / 10 : 0,
      sessions: dowSessions[idx],
    };
  });

  const activeDow = byDayOfWeek.filter((d) => d.dayCount > 0);
  const peakDayObj = activeDow.reduce((a, b) => (b.avgRevenue > a.avgRevenue ? b : a), activeDow[0]);
  const quietDayObj = activeDow.reduce((a, b) => (b.avgRevenue < a.avgRevenue ? b : a), activeDow[0]);

  const weekdayStats = byDayOfWeek.slice(0, 5).filter((d) => d.dayCount > 0);
  const weekendStats = byDayOfWeek.slice(5, 7).filter((d) => d.dayCount > 0);
  const avgWeekdayRev =
    weekdayStats.length > 0
      ? weekdayStats.reduce((s, d) => s + d.avgRevenue, 0) / weekdayStats.length
      : 0;
  const avgWeekendRev =
    weekendStats.length > 0
      ? weekendStats.reduce((s, d) => s + d.avgRevenue, 0) / weekendStats.length
      : 0;
  const weekendVsWeekdayPct =
    avgWeekdayRev > 0
      ? Math.round(((avgWeekendRev - avgWeekdayRev) / avgWeekdayRev) * 1000) / 10
      : 0;

  const byHourOfDay: HourOfDayStat[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, "0")}:00`,
    sessions: hourSessions[hour],
    revenue: hourRevenue[hour],
  }));

  // Find peak 6-hour window
  let bestWindowStart = 14;
  let bestWindowRev = -1;
  for (let h = 0; h < 24; h++) {
    let sum = 0;
    for (let offset = 0; offset < 6; offset++) {
      sum += hourRevenue[(h + offset) % 24];
    }
    if (sum > bestWindowRev) {
      bestWindowRev = sum;
      bestWindowStart = h;
    }
  }
  const peakEnd = (bestWindowStart + 6) % 24;
  const peakHourRange = `${String(bestWindowStart).padStart(2, "0")}:00 - ${String(peakEnd).padStart(2, "0")}:00`;

  const totalPositiveDurationRev = Array.from(durationMap.values()).reduce(
    (s, d) => s + d.revenue,
    0
  );
  const topDurations: DurationMixStat[] = Array.from(durationMap.entries())
    .map(([bucketMin, stat]) => ({
      label: bucketMin >= 360 ? "6 Jam+" : formatDurationBucketLabel(bucketMin),
      minutes: bucketMin,
      sessions: stat.sessions,
      revenue: stat.revenue,
      revenueSharePct:
        totalPositiveDurationRev > 0
          ? Math.round((stat.revenue / totalPositiveDurationRev) * 1000) / 10
          : 0,
      avgRatePerHour:
        stat.minutes > 0 ? Math.round(stat.revenue / (stat.minutes / 60)) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const dailyInsights: DailyInsights = {
    totalSessions,
    activeDays,
    avgDailyRevenue: Math.round(totalNetRevenue / activeDays),
    avgDailyHours: Math.round((totalNetMinutes / 60 / activeDays) * 10) / 10,
    avgSessionsPerDay: Math.round((totalSessions / activeDays) * 10) / 10,
    avgSpendPerSession: totalSessions > 0 ? Math.round(totalNetRevenue / totalSessions) : 0,
    avgMinutesPerSession: totalSessions > 0 ? Math.round(totalNetMinutes / totalSessions) : 0,
    byDayOfWeek,
    byHourOfDay,
    topDurations,
    peakDay: peakDayObj?.label || "-",
    quietDay: quietDayObj?.label || "-",
    peakHourRange,
    weekendVsWeekdayPct,
  };

  return { months, dailyInsights };
}

/**
 * Parses text extracted from gBillingServer PDFs:
 * - "Laporan Pendapatan Bulanan" (weekly & monthly summary tables)
 * - "Laporan Pendapatan Harian" (per-session logs aggregated automatically by month)
 */
export function parseGBillingPdfText(rawText: string): GBillingReport {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  // 1. Try Monthly ("Laporan Pendapatan Bulanan") format first
  const periods: { startDate: string; endDate: string }[] = [];
  const periodRegex = /Dari:\s*(\d{2}-\d{2}-\d{4})\s+Untuk:\s*(\d{2}-\d{2}-\d{4})/i;
  for (const line of lines) {
    const m = line.match(periodRegex);
    if (m) {
      periods.push({ startDate: m[1], endDate: m[2] });
    }
  }

  interface RawBlock {
    weeks: GBillingWeekRow[];
    totalBiaya: number;
    usageMinutes: number;
    pendapatan: number;
  }

  const blocks: RawBlock[] = [];
  let inTable = false;
  let currentWeeks: GBillingWeekRow[] = [];

  const weekRowRegex = /^(Minggu\s+\d+)\s+([\d.,]+)\s+([^\t]+?)\s+([\d.,]+)$/i;
  const totalRowRegex = /^Total:\s+([\d.,]+)\s+([^\t]+?)\s+([\d.,]+)$/i;

  for (const line of lines) {
    if (/^Minggu\s+Total Biaya/i.test(line)) {
      inTable = true;
      currentWeeks = [];
      continue;
    }

    if (!inTable) continue;

    const tabCols = line.split("\t").map((c) => c.trim()).filter(Boolean);

    if (/^Minggu\s+\d+/i.test(line)) {
      if (tabCols.length >= 4) {
        currentWeeks.push({
          weekLabel: tabCols[0],
          totalBiaya: parseIdNumber(tabCols[1]),
          usageMinutes: parseUsageMinutes(tabCols[2]),
          pendapatan: parseIdNumber(tabCols[3]),
        });
      } else {
        const m = line.match(weekRowRegex);
        if (m) {
          currentWeeks.push({
            weekLabel: m[1],
            totalBiaya: parseIdNumber(m[2]),
            usageMinutes: parseUsageMinutes(m[3]),
            pendapatan: parseIdNumber(m[4]),
          });
        }
      }
      continue;
    }

    if (/^Total:/i.test(line)) {
      let totalBiaya = 0;
      let usageMinutes = 0;
      let pendapatan = 0;

      if (tabCols.length >= 4) {
        totalBiaya = parseIdNumber(tabCols[1]);
        usageMinutes = parseUsageMinutes(tabCols[2]);
        pendapatan = parseIdNumber(tabCols[3]);
      } else {
        const m = line.match(totalRowRegex);
        if (m) {
          totalBiaya = parseIdNumber(m[1]);
          usageMinutes = parseUsageMinutes(m[2]);
          pendapatan = parseIdNumber(m[3]);
        }
      }

      blocks.push({
        weeks: currentWeeks,
        totalBiaya,
        usageMinutes,
        pendapatan,
      });
      inTable = false;
      currentWeeks = [];
    }
  }

  const count = Math.min(periods.length, blocks.length);
  if (count > 0) {
    const months: GBillingMonthRecord[] = [];
    for (let i = 0; i < count; i++) {
      const period = periods[i];
      const block = blocks[i];
      const start = parseDdMmYyyy(period.startDate);
      const end = parseDdMmYyyy(period.endDate);

      const monthNum = start?.month ?? i + 1;
      const yearNum = start?.year ?? new Date().getFullYear();
      const daysInMonth = getDaysInMonth(yearNum, monthNum);

      let daysInPeriod = daysInMonth;
      if (start && end) {
        const startDt = new Date(start.year, start.month - 1, start.day);
        const endDt = new Date(end.year, end.month - 1, end.day);
        const diff = Math.round((endDt.getTime() - startDt.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        if (diff > 0 && diff <= 31) {
          daysInPeriod = diff;
        }
      }

      const isPartialMonth = daysInPeriod < daysInMonth - 2;
      const usageHours = Math.round((block.usageMinutes / 60) * 100) / 100;
      const effectiveRate = usageHours > 0 ? Math.round(block.pendapatan / usageHours) : 0;
      const leakageRp = Math.max(0, block.totalBiaya - block.pendapatan);
      const leakagePct =
        block.totalBiaya > 0
          ? Math.round((leakageRp / block.totalBiaya) * 1000) / 10
          : 0;

      const scale = daysInPeriod > 0 ? daysInMonth / daysInPeriod : 1;
      const projectedFullMonthHours = isPartialMonth
        ? Math.round(usageHours * scale * 10) / 10
        : usageHours;
      const projectedFullMonthRevenue = isPartialMonth
        ? Math.round(block.pendapatan * scale)
        : block.pendapatan;

      const monthKey = `${yearNum}-${String(monthNum).padStart(2, "0")}`;
      const label = `${MONTH_NAMES_ID[(monthNum - 1) % 12]} ${yearNum}`;

      months.push({
        monthKey,
        label,
        startDate: period.startDate,
        endDate: period.endDate,
        daysInPeriod,
        daysInMonth,
        isPartialMonth,
        totalBiaya: block.totalBiaya,
        usageMinutes: block.usageMinutes,
        usageHours,
        pendapatan: block.pendapatan,
        effectiveRate,
        leakageRp,
        leakagePct,
        projectedFullMonthHours,
        projectedFullMonthRevenue,
        weeks: block.weeks,
      });
    }

    return buildReportSummary(months, rawText, "bulanan");
  }

  // 2. Try Daily ("Laporan Pendapatan Harian") per-session format
  const daily = parseGBillingDailyPdfText(rawText);
  if (daily.months.length > 0) {
    return buildReportSummary(daily.months, rawText, "harian", daily.dailyInsights);
  }

  return buildReportSummary([], rawText, "unknown", null);
}

function classifyHealth(profit: number, marginPct: number, targetProfit: number): HealthStatus {
  if (profit < 0) return "rugi";
  if (marginPct < 15 || (targetProfit > 0 && profit < targetProfit * 0.5)) return "tipis";
  return "sehat";
}

function roundUpTo100(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.ceil(val / 100) * 100;
}

function roundUpTo500(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.ceil(val / 500) * 500;
}

export function calculateMonthlyUpgradeFund(plan: UpgradeFundPlan): {
  totalBudgetRp: number;
  monthlyReserveRp: number;
} {
  const totalBudgetRp =
    Math.max(0, plan.pcUpgradeBudget || 0) +
    Math.max(0, plan.roomRenovBudget || 0) +
    Math.max(0, plan.furnitureBudget || 0) +
    Math.max(0, plan.coolingBudget || 0);
  const months = Math.max(1, Math.round(plan.targetMonths || 12));
  return {
    totalBudgetRp,
    monthlyReserveRp: Math.round(totalBudgetRp / months),
  };
}

export function simulatePricing(input: PricingSimulationInput): PricingSimulationResult {
  const currentRate = Math.max(500, input.currentHourlyRate || 4000);
  const proposedRate = Math.max(500, input.proposedHourlyRate || currentRate);
  const dropPct = Math.min(80, Math.max(0, input.expectedDropPct || 0));
  const leakagePct = Math.min(30, Math.max(0, input.leakagePct || 0));
  const leakageFactor = 1 - leakagePct / 100;

  const totalFixedCost =
    Math.max(0, input.costs.listrik || 0) +
    Math.max(0, input.costs.internet || 0) +
    Math.max(0, input.costs.sewa || 0) +
    Math.max(0, input.costs.gajiOp || 0) +
    Math.max(0, input.costs.maintenance || 0) +
    Math.max(0, input.costs.lainnya || 0);

  const effectiveCurrentRate = Math.round(currentRate * leakageFactor);
  const effectiveProposedRate = Math.round(proposedRate * leakageFactor);
  const rateChangePct =
    Math.round(((proposedRate - currentRate) / currentRate) * 1000) / 10;

  // Break-even volume drop: max % hours can drop before revenue falls below current level
  const maxSafeDropPct =
    effectiveProposedRate > 0
      ? Math.round((1 - effectiveCurrentRate / effectiveProposedRate) * 1000) / 10
      : 0;

  const capacityHoursPerMonth =
    Math.max(1, input.pcCount || 1) * Math.max(1, input.openHoursPerDay || 1) * 30;

  const calcBepRate = (hours: number): number => {
    if (hours <= 0 || leakageFactor <= 0) return 0;
    return roundUpTo100(totalFixedCost / (hours * leakageFactor));
  };

  const sepiHours = Math.max(0, input.sepiHours || 0);
  const normalHours = Math.max(0, input.normalHours || 0);
  const ramaiHours = Math.max(0, input.ramaiHours || 0);

  const buildScenario = (
    id: "sepi" | "normal" | "ramai",
    label: string,
    sourceNote: string,
    baseHours: number
  ): ScenarioResult => {
    const projectedHours = Math.round(baseHours * (1 - dropPct / 100) * 10) / 10;
    const occupancyPct =
      Math.round((projectedHours / capacityHoursPerMonth) * 1000) / 10;
    const currentRevenue = Math.round(baseHours * effectiveCurrentRate);
    const currentProfit = currentRevenue - totalFixedCost;
    const projectedRevenue = Math.round(projectedHours * effectiveProposedRate);
    const projectedProfit = projectedRevenue - totalFixedCost;
    const profitDelta = projectedProfit - currentProfit;
    const marginPct =
      projectedRevenue > 0
        ? Math.round((projectedProfit / projectedRevenue) * 1000) / 10
        : 0;

    return {
      id,
      label,
      sourceNote,
      baseHours,
      projectedHours,
      occupancyPct,
      currentRevenue,
      currentProfit,
      projectedRevenue,
      projectedProfit,
      profitDelta,
      marginPct,
      bepRate: calcBepRate(projectedHours),
      status: classifyHealth(projectedProfit, marginPct, input.targetProfit),
    };
  };

  const scenarios: ScenarioResult[] = [
    buildScenario("sepi", "Bulan Sepi", "Batas aman terendah", sepiHours),
    buildScenario("normal", "Bulan Normal", "Rata-rata bulanan", normalHours),
    buildScenario("ramai", "Bulan Ramai", "Puncak okupansi", ramaiHours),
  ];

  const normalProjectedHours = normalHours * (1 - dropPct / 100);
  const monthlyDepreciationRp = Math.max(0, Math.round(input.monthlyDepreciationRp || 0));
  const monthlyUpgradeFundRp = Math.max(0, Math.round(input.monthlyUpgradeFundRp || 0));
  const totalMonthlyNeedRp =
    totalFixedCost +
    monthlyDepreciationRp +
    monthlyUpgradeFundRp +
    Math.max(0, input.targetProfit || 0);

  const calcRateForNeed = (monthlyNeed: number): number => {
    if (normalProjectedHours <= 0 || leakageFactor <= 0) return 0;
    return roundUpTo100(monthlyNeed / (normalProjectedHours * leakageFactor));
  };

  const survivalRateNormal = calcRateForNeed(totalFixedCost + monthlyDepreciationRp);
  const growthRateNormal = calcRateForNeed(
    totalFixedCost + monthlyDepreciationRp + monthlyUpgradeFundRp
  );
  const targetRateNormal = calcRateForNeed(totalMonthlyNeedRp);
  const recommendedRate =
    normalProjectedHours > 0 && leakageFactor > 0
      ? roundUpTo500(totalMonthlyNeedRp / (normalProjectedHours * leakageFactor))
      : 0;

  const operationalPerHour =
    normalProjectedHours > 0 ? Math.round(totalFixedCost / normalProjectedHours) : 0;
  const depreciationPerHour =
    normalProjectedHours > 0 ? Math.round(monthlyDepreciationRp / normalProjectedHours) : 0;
  const upgradePerHour =
    normalProjectedHours > 0 ? Math.round(monthlyUpgradeFundRp / normalProjectedHours) : 0;
  const ownerProfitPerHour =
    effectiveProposedRate - operationalPerHour - depreciationPerHour - upgradePerHour;

  // Build quick comparison ladder
  const candidateRates = Array.from(
    new Set([
      currentRate,
      currentRate + 500,
      currentRate + 1000,
      currentRate + 1500,
      currentRate + 2000,
      proposedRate,
      ...(recommendedRate >= 1000 ? [recommendedRate] : []),
    ])
  )
    .filter((r) => r >= 1000)
    .sort((a, b) => a - b);

  const ladder: RateLadderRow[] = candidateRates.map((rate) => {
    const eff = Math.round(rate * leakageFactor);
    const dropFactor = rate === currentRate ? 1 : 1 - dropPct / 100;
    const safeDrop =
      eff > 0 ? Math.round((1 - effectiveCurrentRate / eff) * 1000) / 10 : 0;

    return {
      rate,
      effectiveRate: eff,
      maxSafeDropPct: safeDrop,
      sepiProfit: Math.round(sepiHours * dropFactor * eff) - totalFixedCost,
      normalProfit: Math.round(normalHours * dropFactor * eff) - totalFixedCost,
      ramaiProfit: Math.round(ramaiHours * dropFactor * eff) - totalFixedCost,
      isCurrent: rate === currentRate,
      isProposed: rate === proposedRate,
    };
  });

  return {
    totalFixedCost,
    monthlyDepreciationRp,
    monthlyUpgradeFundRp,
    totalMonthlyNeedRp,
    effectiveCurrentRate,
    effectiveProposedRate,
    rateChangePct,
    maxSafeDropPct,
    bepRateSepi: calcBepRate(sepiHours * (1 - dropPct / 100)),
    bepRateNormal: calcBepRate(normalProjectedHours),
    bepRateRamai: calcBepRate(ramaiHours * (1 - dropPct / 100)),
    survivalRateNormal,
    growthRateNormal,
    targetRateNormal,
    recommendedRate,
    hourlyBreakdown: {
      operationalRp: operationalPerHour,
      depreciationRp: depreciationPerHour,
      upgradeFundRp: upgradePerHour,
      ownerProfitRp: ownerProfitPerHour,
    },
    scenarios,
    ladder,
  };
}

/**
 * Estimates current Indonesian replacement cost (second-hand market) per PC
 * using live `db.pcs` specs and user-adjustable market price benchmarks.
 */
export function estimatePcAssetValue(
  pc: PcSpecLike,
  benchmarks: MarketPriceBenchmarks = DEFAULT_MARKET_BENCHMARKS
): PcAssetEstimate {
  const s = pc.specs || {};
  const cpu = (s.cpu || "").toLowerCase();
  const gpu = (s.gpu || "").toLowerCase();
  const ram = (s.ram || "").toLowerCase();
  const storage = (s.storage || "").toLowerCase();
  const monitor = (s.monitor || "").toLowerCase();
  const kb = (s.keyboard || "").toLowerCase();
  const mouse = (s.mouse || "").toLowerCase();
  const headset = (s.headset || "").toLowerCase();

  // 1. Tower replacement cost (CPU + Mobo + RAM + Storage + PSU + Case)
  const hasDedicatedGpu =
    /rtx|gtx|rx\s*[4567]\d{2,3}|radeon\s*rx\s*[4567]/i.test(gpu) &&
    !/vega/i.test(gpu);

  let towerRp = Math.max(0, benchmarks.apuTowerBaseRp);
  if (hasDedicatedGpu) {
    towerRp = Math.max(0, benchmarks.dedicatedTowerBaseRp);
    if (/rtx\s*3060/.test(gpu)) towerRp += 1_200_000;
    else if (/rtx\s*2060/.test(gpu)) towerRp += 500_000;
    else if (/rtx\s*3050|gtx\s*1660/.test(gpu)) towerRp += 250_000;
  } else {
    if (/4300g|4600g|5600g/.test(cpu)) towerRp += 350_000;
    else if (/3400g/.test(cpu)) towerRp += 250_000;
    else if (/3200g|2400g/.test(cpu)) towerRp += 100_000;
  }

  // RAM adjustment (16GB vs 8GB DDR4 current market delta)
  const ramDelta = Math.max(0, benchmarks.ram16ExtraRp);
  if (/32\s*gb/i.test(ram)) towerRp += ramDelta * 2;
  else if (/16\s*gb/i.test(ram)) towerRp += ramDelta;

  // Extra storage (1TB HDD / 256GB NVMe)
  if (/st1000|1tb|1000gb|dt01aca100/i.test(storage)) towerRp += 250_000;
  else if (/nvme|256|250/i.test(storage)) towerRp += 150_000;

  // 2. Monitor replacement cost
  let monitorRp = Math.max(0, benchmarks.monitorBaseRp);
  if (/240\s*hz/i.test(monitor)) monitorRp += 600_000;
  else if (/2k|1440|qhd/i.test(monitor)) monitorRp += 500_000;
  else if (/180\s*hz/i.test(monitor)) monitorRp += 300_000;
  else if (/165\s*hz|144\s*hz/i.test(monitor)) monitorRp += 150_000;
  else if (/27\s*inch|32\s*inch|curved/i.test(monitor)) monitorRp += 100_000;

  // 3. Peripherals replacement cost (KB + Mouse + Headset)
  let peripheralRp = Math.max(0, benchmarks.peripheralSetRp);
  if (/mechanical|logitech/i.test(kb)) peripheralRp += 100_000;
  if (/macro|msi|logitech|rexus|fantech/i.test(mouse)) peripheralRp += 50_000;
  if (/headset|hq53|hq 53|7\.1/i.test(headset)) peripheralRp += 50_000;

  return {
    id: pc.id,
    name: pc.name,
    tier: hasDedicatedGpu ? "Dedicated GPU" : "APU",
    towerRp,
    monitorRp,
    peripheralRp,
    totalRp: towerRp + monitorRp + peripheralRp,
  };
}

export function calculateFleetRoi(params: {
  pcs: PcSpecLike[];
  overrides?: Record<string, PcAssetOverride | number>;
  benchmarks?: MarketPriceBenchmarks;
  towerLifeMonths: number; // e.g. 36 (3 tahun utk second)
  monitorLifeMonths: number; // e.g. 48 (4 tahun)
  peripheralLifeMonths: number; // e.g. 18 (1.5 tahun)
  normalProfitPerMonth: number;
  sepiProfitPerMonth: number;
}): FleetRoiResult {
  const units = params.pcs.map((pc) => {
    const est = estimatePcAssetValue(pc, params.benchmarks);
    const ov = params.overrides?.[pc.id];
    if (typeof ov === "number" && ov >= 0 && est.totalRp > 0) {
      const ratio = ov / est.totalRp;
      const towerRp = Math.round(est.towerRp * ratio);
      const monitorRp = Math.round(est.monitorRp * ratio);
      const peripheralRp = Math.round(est.peripheralRp * ratio);
      return {
        ...est,
        towerRp,
        monitorRp,
        peripheralRp,
        totalRp: towerRp + monitorRp + peripheralRp,
      };
    }
    if (ov && typeof ov === "object") {
      const towerRp = typeof ov.towerRp === "number" ? Math.max(0, Math.round(ov.towerRp)) : est.towerRp;
      const monitorRp = typeof ov.monitorRp === "number" ? Math.max(0, Math.round(ov.monitorRp)) : est.monitorRp;
      const peripheralRp =
        typeof ov.peripheralRp === "number" ? Math.max(0, Math.round(ov.peripheralRp)) : est.peripheralRp;
      return {
        ...est,
        towerRp,
        monitorRp,
        peripheralRp,
        totalRp: towerRp + monitorRp + peripheralRp,
      };
    }
    return est;
  });

  const totalTowerRp = units.reduce((s, u) => s + u.towerRp, 0);
  const totalMonitorRp = units.reduce((s, u) => s + u.monitorRp, 0);
  const totalPeripheralRp = units.reduce((s, u) => s + u.peripheralRp, 0);
  const totalAssetRp = totalTowerRp + totalMonitorRp + totalPeripheralRp;

  const tLife = Math.max(6, params.towerLifeMonths || 36);
  const mLife = Math.max(6, params.monitorLifeMonths || 48);
  const pLife = Math.max(6, params.peripheralLifeMonths || 18);

  const monthlyDepreciationRp = Math.round(
    totalTowerRp / tLife + totalMonitorRp / mLife + totalPeripheralRp / pLife
  );

  const roiMonthsNormal =
    params.normalProfitPerMonth > 0 && totalAssetRp > 0
      ? Math.round((totalAssetRp / params.normalProfitPerMonth) * 10) / 10
      : null;

  const roiMonthsSepi =
    params.sepiProfitPerMonth > 0 && totalAssetRp > 0
      ? Math.round((totalAssetRp / params.sepiProfitPerMonth) * 10) / 10
      : null;

  return {
    pcCount: units.length,
    totalTowerRp,
    totalMonitorRp,
    totalPeripheralRp,
    totalAssetRp,
    monthlyDepreciationRp,
    roiMonthsNormal,
    roiMonthsSepi,
    units,
  };
}
