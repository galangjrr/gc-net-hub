"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  Upload,
  FileText,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Sliders,
  Calculator,
  Trash2,
  Clock,
  CalendarDays,
  BarChart3,
  Cpu,
  Wrench,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import {
  simulatePricing,
  calculateFleetRoi,
  calculateMonthlyUpgradeFund,
  DEFAULT_MARKET_BENCHMARKS,
  DEFAULT_UPGRADE_PLAN,
  type GBillingReport,
  type PricingCosts,
  type HealthStatus,
  type PcSpecLike,
  type PcAssetOverride,
  type MarketPriceBenchmarks,
  type UpgradeFundPlan,
} from "@/lib/pricing-helper";

interface PricingDecisionHelperProps {
  defaultHourlyRate: number;
  defaultPcCount: number;
  pcs: PcSpecLike[];
}

interface PersistedState {
  currentHourlyRate: number;
  proposedHourlyRate: number;
  expectedDropPct: number;
  leakagePct: number;
  costs: PricingCosts;
  targetProfit: number;
  autoTargetBoostPct?: number | null;
  sepiHours: number;
  normalHours: number;
  ramaiHours: number;
  pcCount: number;
  openHoursPerDay: number;
  report: GBillingReport | null;
  reportFileName: string;
  pcPriceOverrides?: Record<string, PcAssetOverride | number>;
  marketBenchmarks?: MarketPriceBenchmarks;
  upgradePlan?: UpgradeFundPlan;
  includeFleetDepreciation?: boolean;
  includeUpgradeFund?: boolean;
  towerLifeMonths?: number;
  monitorLifeMonths?: number;
  peripheralLifeMonths?: number;
}

const STORAGE_KEY = "gcnet_pricing_helper_v1";

const DEFAULT_COSTS: PricingCosts = {
  listrik: 650000,
  internet: 600000,
  sewa: 0,
  gajiOp: 0,
  maintenance: 0,
  lainnya: 0,
};

function formatRpInput(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "";
  return Math.round(val).toLocaleString("id-ID");
}

function parseRpInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

interface RupiahInputProps {
  id?: string;
  value: number;
  onChange: (nextVal: number) => void;
  ariaLabel?: string;
  className?: string;
  placeholder?: string;
}

function RupiahInput({
  id,
  value,
  onChange,
  ariaLabel,
  className,
  placeholder = "0",
}: RupiahInputProps) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={formatRpInput(value)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => onChange(parseRpInput(e.target.value))}
      className={className}
    />
  );
}

function formatRp(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}Rp ${Math.abs(Math.round(amount)).toLocaleString("id-ID")}`;
}

function formatCompactRp(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toLocaleString("id-ID", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000).toLocaleString("id-ID")} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

function statusBadgeConfig(status: HealthStatus) {
  if (status === "sehat") {
    return {
      label: "Sehat",
      className: "bg-gc-online-fill text-gc-online border-gc-online/35",
      icon: ShieldCheck,
    };
  }
  if (status === "tipis") {
    return {
      label: "Margin Tipis",
      className: "bg-gc-marka/15 text-gc-ink border-gc-marka/50",
      icon: AlertTriangle,
    };
  }
  return {
    label: "Rugi",
    className: "bg-gc-red-soft text-gc-red border-gc-red/35",
    icon: XCircle,
  };
}

export default function PricingDecisionHelper({
  defaultHourlyRate,
  defaultPcCount,
  pcs,
}: PricingDecisionHelperProps) {
  const baseRate = defaultHourlyRate > 0 ? defaultHourlyRate : 4000;
  const basePc = defaultPcCount > 0 ? defaultPcCount : 15;

  const [currentHourlyRate, setCurrentHourlyRate] = useState<number>(baseRate);
  const [proposedHourlyRate, setProposedHourlyRate] = useState<number>(baseRate + 500);
  const [expectedDropPct, setExpectedDropPct] = useState<number>(5);
  const [leakagePct, setLeakagePct] = useState<number>(2);
  const [costs, setCosts] = useState<PricingCosts>(DEFAULT_COSTS);
  const [targetProfit, setTargetProfit] = useState<number>(5000000);
  const [autoTargetBoostPct, setAutoTargetBoostPct] = useState<number | null>(10);
  const [sepiHours, setSepiHours] = useState<number>(1900);
  const [normalHours, setNormalHours] = useState<number>(2700);
  const [ramaiHours, setRamaiHours] = useState<number>(3400);
  const [pcCount, setPcCount] = useState<number>(basePc);
  const [openHoursPerDay, setOpenHoursPerDay] = useState<number>(16);

  const [report, setReport] = useState<GBillingReport | null>(null);
  const [reportFileName, setReportFileName] = useState<string>("");
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string>("");
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [showMonthlyDetail, setShowMonthlyDetail] = useState<boolean>(false);
  const [showFleetDetail, setShowFleetDetail] = useState<boolean>(false);
  const [showMarketBenchmarks, setShowMarketBenchmarks] = useState<boolean>(false);
  const [isEditingFleetPrices, setIsEditingFleetPrices] = useState<boolean>(false);
  const [pcPriceOverrides, setPcPriceOverrides] = useState<Record<string, PcAssetOverride | number>>({});
  const [marketBenchmarks, setMarketBenchmarks] = useState<MarketPriceBenchmarks>(DEFAULT_MARKET_BENCHMARKS);
  const [upgradePlan, setUpgradePlan] = useState<UpgradeFundPlan>(DEFAULT_UPGRADE_PLAN);
  const [includeFleetDepreciation, setIncludeFleetDepreciation] = useState<boolean>(true);
  const [includeUpgradeFund, setIncludeUpgradeFund] = useState<boolean>(true);
  const [towerLifeMonths, setTowerLifeMonths] = useState<number>(36);
  const [monitorLifeMonths, setMonitorLifeMonths] = useState<number>(48);
  const [peripheralLifeMonths, setPeripheralLifeMonths] = useState<number>(18);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate saved state from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<PersistedState>;
        if (typeof saved.currentHourlyRate === "number") setCurrentHourlyRate(saved.currentHourlyRate);
        if (typeof saved.proposedHourlyRate === "number") setProposedHourlyRate(saved.proposedHourlyRate);
        if (typeof saved.expectedDropPct === "number") setExpectedDropPct(saved.expectedDropPct);
        if (typeof saved.leakagePct === "number") setLeakagePct(saved.leakagePct);
        if (saved.costs) {
          const mergedCosts = { ...DEFAULT_COSTS, ...saved.costs };
          if (mergedCosts.listrik === 2500000) {
            mergedCosts.listrik = DEFAULT_COSTS.listrik;
          }
          setCosts(mergedCosts);
        }
        if (typeof saved.targetProfit === "number") setTargetProfit(saved.targetProfit);
        if (saved.autoTargetBoostPct !== undefined) setAutoTargetBoostPct(saved.autoTargetBoostPct);
        if (typeof saved.sepiHours === "number") setSepiHours(saved.sepiHours);
        if (typeof saved.normalHours === "number") setNormalHours(saved.normalHours);
        if (typeof saved.ramaiHours === "number") setRamaiHours(saved.ramaiHours);
        if (typeof saved.pcCount === "number") setPcCount(saved.pcCount);
        if (typeof saved.openHoursPerDay === "number") setOpenHoursPerDay(saved.openHoursPerDay);
        if (saved.report) setReport(saved.report);
        if (typeof saved.reportFileName === "string") setReportFileName(saved.reportFileName);
        if (saved.pcPriceOverrides) setPcPriceOverrides(saved.pcPriceOverrides);
        if (saved.marketBenchmarks) {
          setMarketBenchmarks({ ...DEFAULT_MARKET_BENCHMARKS, ...saved.marketBenchmarks });
        }
        if (saved.upgradePlan) {
          setUpgradePlan({ ...DEFAULT_UPGRADE_PLAN, ...saved.upgradePlan });
        }
        if (typeof saved.includeFleetDepreciation === "boolean") {
          setIncludeFleetDepreciation(saved.includeFleetDepreciation);
        }
        if (typeof saved.includeUpgradeFund === "boolean") {
          setIncludeUpgradeFund(saved.includeUpgradeFund);
        }
        if (typeof saved.towerLifeMonths === "number") setTowerLifeMonths(saved.towerLifeMonths);
        if (typeof saved.monitorLifeMonths === "number") setMonitorLifeMonths(saved.monitorLifeMonths);
        if (typeof saved.peripheralLifeMonths === "number") setPeripheralLifeMonths(saved.peripheralLifeMonths);
      }
    } catch {
      // Ignore malformed storage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist changes to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedState = {
        currentHourlyRate,
        proposedHourlyRate,
        expectedDropPct,
        leakagePct,
        costs,
        targetProfit,
        autoTargetBoostPct,
        sepiHours,
        normalHours,
        ramaiHours,
        pcCount,
        openHoursPerDay,
        report,
        reportFileName,
        pcPriceOverrides,
        marketBenchmarks,
        upgradePlan,
        includeFleetDepreciation,
        includeUpgradeFund,
        towerLifeMonths,
        monitorLifeMonths,
        peripheralLifeMonths,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    hydrated,
    currentHourlyRate,
    proposedHourlyRate,
    expectedDropPct,
    leakagePct,
    costs,
    targetProfit,
    autoTargetBoostPct,
    sepiHours,
    normalHours,
    ramaiHours,
    pcCount,
    openHoursPerDay,
    report,
    reportFileName,
    pcPriceOverrides,
    marketBenchmarks,
    upgradePlan,
    includeFleetDepreciation,
    includeUpgradeFund,
    towerLifeMonths,
    monitorLifeMonths,
    peripheralLifeMonths,
  ]);

  const applyReportBaselines = (parsed: GBillingReport) => {
    const s = parsed.summary;
    if (s.sepiMonth) setSepiHours(Math.round(s.sepiMonth.usageHours));
    if (s.avgMonthlyHours > 0) setNormalHours(Math.round(s.avgMonthlyHours));
    if (s.ramaiMonth) setRamaiHours(Math.round(s.ramaiMonth.usageHours));
    if (s.avgLeakagePct >= 0) setLeakagePct(s.avgLeakagePct);
    if (s.latestFullMonth && s.latestFullMonth.effectiveRate > 0) {
      const roundedRate = Math.round(s.latestFullMonth.effectiveRate / 100) * 100;
      setCurrentHourlyRate(roundedRate);
      setProposedHourlyRate(roundedRate + 500);
    }
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploadError("");
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/pricing/parse-pdf", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Gagal memproses PDF laporan gBillingServer.");
      }

      const parsedReport = data.report as GBillingReport;
      setReport(parsedReport);
      setReportFileName(data.fileName || file.name);
      applyReportBaselines(parsedReport);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat membaca PDF.";
      setUploadError(msg);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const totalFixedCostPreview =
    costs.listrik +
    costs.internet +
    costs.sewa +
    costs.gajiOp +
    costs.maintenance +
    costs.lainnya;

  const baselineNormalProfit = Math.max(
    0,
    Math.round(normalHours * currentHourlyRate * (1 - leakagePct / 100)) - totalFixedCostPreview
  );

  const effectiveTargetProfit =
    autoTargetBoostPct !== null
      ? Math.round((baselineNormalProfit * (1 + autoTargetBoostPct / 100)) / 100000) * 100000
      : targetProfit;

  const fleetBase = useMemo(
    () =>
      calculateFleetRoi({
        pcs,
        overrides: pcPriceOverrides,
        benchmarks: marketBenchmarks,
        towerLifeMonths,
        monitorLifeMonths,
        peripheralLifeMonths,
        normalProfitPerMonth: 0,
        sepiProfitPerMonth: 0,
      }),
    [pcs, pcPriceOverrides, marketBenchmarks, towerLifeMonths, monitorLifeMonths, peripheralLifeMonths]
  );

  const upgradeFund = useMemo(() => calculateMonthlyUpgradeFund(upgradePlan), [upgradePlan]);

  const activeDepreciationRp = includeFleetDepreciation ? fleetBase.monthlyDepreciationRp : 0;
  const activeUpgradeReserveRp = includeUpgradeFund ? upgradeFund.monthlyReserveRp : 0;

  const sim = useMemo(
    () =>
      simulatePricing({
        currentHourlyRate,
        proposedHourlyRate,
        expectedDropPct,
        leakagePct,
        costs,
        targetProfit: effectiveTargetProfit,
        sepiHours,
        normalHours,
        ramaiHours,
        pcCount,
        openHoursPerDay,
        monthlyDepreciationRp: activeDepreciationRp,
        monthlyUpgradeFundRp: activeUpgradeReserveRp,
      }),
    [
      currentHourlyRate,
      proposedHourlyRate,
      expectedDropPct,
      leakagePct,
      costs,
      effectiveTargetProfit,
      sepiHours,
      normalHours,
      ramaiHours,
      pcCount,
      openHoursPerDay,
      activeDepreciationRp,
      activeUpgradeReserveRp,
    ]
  );

  const sepiScenario = sim.scenarios[0];
  const normalScenario = sim.scenarios[1];

  const fleetRoi = useMemo(() => {
    const roiMonthsNormal =
      normalScenario.projectedProfit > 0 && fleetBase.totalAssetRp > 0
        ? Math.round((fleetBase.totalAssetRp / normalScenario.projectedProfit) * 10) / 10
        : null;
    const roiMonthsSepi =
      sepiScenario.projectedProfit > 0 && fleetBase.totalAssetRp > 0
        ? Math.round((fleetBase.totalAssetRp / sepiScenario.projectedProfit) * 10) / 10
        : null;
    return {
      ...fleetBase,
      roiMonthsNormal,
      roiMonthsSepi,
    };
  }, [fleetBase, normalScenario.projectedProfit, sepiScenario.projectedProfit]);

  const avgAssetPerPc =
    fleetRoi.pcCount > 0 ? Math.round(fleetRoi.totalAssetRp / fleetRoi.pcCount) : 0;

  const verdict = useMemo(() => {
    const recRate = Math.max(sim.recommendedRate, sim.bepRateNormal);

    if (sepiScenario.projectedProfit < 0 && normalScenario.projectedProfit < 0) {
      return {
        tone: "danger" as const,
        suggestedRate: recRate > proposedHourlyRate ? recRate : null,
        title: `Kemurahan dan nombok — naikkan harga ke ${formatRp(recRate)}/jam`,
        detail: `Tarif ${formatRp(proposedHourlyRate)}/jam belum menutup biaya operasional bulanan. Minimal butuh ${formatRp(sim.bepRateNormal)}/jam buat impas operasional, dan ${formatRp(recRate)}/jam biar aman plus ganti PC dan upgrade.`,
      };
    }

    if (activeDepreciationRp > 0 && proposedHourlyRate < sim.survivalRateNormal) {
      return {
        tone: "danger" as const,
        suggestedRate: recRate > proposedHourlyRate ? recRate : null,
        title: `Kemurahan dan makan modal PC — naikkan harga ke ${formatRp(recRate)}/jam`,
        detail: `Di meja admin kelihatan untung, tapi belum nutup biaya ganti ${fleetRoi.pcCount} PC yang sekarang rata-rata ${formatCompactRp(avgAssetPerPc)}/unit. Minimal ${formatRp(sim.survivalRateNormal)}/jam buat bertahan, dan ${formatRp(recRate)}/jam buat kejar upgrade plus profit.`,
      };
    }

    if (activeUpgradeReserveRp > 0 && proposedHourlyRate < sim.growthRateNormal) {
      return {
        tone: "warn" as const,
        suggestedRate: recRate > proposedHourlyRate ? recRate : null,
        title: `Masih kemurahan untuk kejar upgrade — naikkan harga ke ${formatRp(recRate)}/jam`,
        detail: `Operasional dan cadangan ganti PC sudah aman, tapi belum cukup menyisihkan ${formatCompactRp(activeUpgradeReserveRp)}/bln buat upgrade PC, ruangan, meja, dan pendingin.`,
      };
    }

    if (recRate > proposedHourlyRate) {
      return {
        tone: "warn" as const,
        suggestedRate: recRate,
        title: `Sedikit kemurahan — naikkan harga ke ${formatRp(recRate)}/jam`,
        detail: `Operasional, cadangan ganti PC, dan dana upgrade sudah ketutup, tapi sisa profit bersih masih di bawah target ${formatCompactRp(effectiveTargetProfit)}/bln.`,
      };
    }

    if (sepiScenario.projectedProfit < 0) {
      const sepiSafeRate = Math.ceil(sim.bepRateSepi / 500) * 500;
      return {
        tone: "warn" as const,
        suggestedRate: sepiSafeRate > proposedHourlyRate ? sepiSafeRate : null,
        title: `Bulan normal aman, tapi bulan sepi masih minus — pertimbangkan ${formatRp(sepiSafeRate)}/jam`,
        detail: `Di bulan sepi butuh minimal ${formatRp(sim.bepRateSepi)}/jam supaya operasional tidak nombok.`,
      };
    }

    if (normalScenario.profitDelta < 0) {
      return {
        tone: "warn" as const,
        suggestedRate: null,
        title: `Asumsi turun jam ${expectedDropPct}% melebihi batas aman ${sim.maxSafeDropPct}%`,
        detail: `Dengan asumsi penurunan ini, profit operasional lebih rendah ${formatCompactRp(Math.abs(normalScenario.profitDelta))} dibanding tarif sekarang.`,
      };
    }

    return {
      tone: "safe" as const,
      suggestedRate: null,
      title: `Tarif ${formatRp(proposedHourlyRate)}/jam sudah sehat buat operasional, ganti PC, dan upgrade`,
      detail: `Operasional, cadangan ganti ${fleetRoi.pcCount} PC, dana upgrade fasilitas, dan target profit semuanya tertutup aman selama penurunan jam main tidak lewat ${Math.max(0, sim.maxSafeDropPct)}%.`,
    };
  }, [
    sepiScenario,
    normalScenario,
    proposedHourlyRate,
    sim,
    expectedDropPct,
    activeDepreciationRp,
    activeUpgradeReserveRp,
    fleetRoi.pcCount,
    avgAssetPerPc,
    effectiveTargetProfit,
  ]);

  const maxMonthRevenue = useMemo(() => {
    if (!report || report.months.length === 0) return 1;
    return Math.max(...report.months.map((m) => m.pendapatan), 1);
  }, [report]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. PDF Data Source Bar */}
      <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-gc-accent/10 border border-gc-accent/25 text-gc-accent shrink-0">
              <FileText size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-gc-ink">
                Data Riil dari Laporan PDF gBillingServer
              </h2>
              <p className="text-xs text-gc-muted mt-0.5">
                Unggah PDF Laporan Pendapatan Bulanan atau Laporan Pendapatan Harian dari gBillingServer supaya angka bulan sepi, normal, ramai, dan gap diskon terisi otomatis.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-60 font-bold text-xs h-10 px-4 rounded-lg flex items-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
            >
              <Upload size={15} />
              <span>{isUploading ? "Membaca PDF..." : report ? "Ganti PDF" : "Unggah PDF gBilling"}</span>
            </button>
            {report && (
              <button
                type="button"
                onClick={() => {
                  setReport(null);
                  setReportFileName("");
                  setShowMonthlyDetail(false);
                }}
                aria-label="Hapus data PDF tersimpan"
                title="Hapus data PDF tersimpan"
                className="h-10 w-10 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-red-soft hover:text-gc-red text-gc-muted flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Drag & drop area when empty */}
        {!report && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileUpload(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
              isDragging
                ? "border-gc-accent bg-gc-accent/10"
                : "border-gc-line bg-gc-soft/60 hover:border-gc-accent/60"
            }`}
          >
            <p className="text-xs sm:text-sm font-bold text-gc-ink">
              Tarik file PDF laporan gBillingServer ke sini, atau klik untuk memilih
            </p>
            <p className="text-[11px] text-gc-muted mt-1">
              Belum punya file PDF sekarang? Tidak masalah, lu tetap bisa langsung simulasi dengan angka manual di bawah.
            </p>
          </div>
        )}

        {/* Upload error feedback */}
        {uploadError && (
          <div
            role="alert"
            className="rounded-lg border border-gc-red/35 bg-gc-red-soft px-3.5 py-2.5 text-xs text-gc-red font-semibold flex items-center gap-2"
          >
            <AlertTriangle size={15} className="shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Parsed PDF summary strip */}
        {report && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gc-soft border border-gc-line px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-bold text-gc-ink">{reportFileName || "Laporan gBillingServer.pdf"}</span>
                <span className="text-gc-muted">
                  {report.summary.monthCount} bulan terbaca ({report.summary.fullMonthCount} bulan penuh)
                </span>
                <span className="font-mono tabular-nums text-gc-accent font-bold">
                  Tarif efektif rata-rata {formatRp(report.summary.avgEffectiveRate)}/jam
                </span>
                <span className="font-mono tabular-nums text-gc-muted">
                  Gap diskon {report.summary.avgLeakagePct}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyReportBaselines(report)}
                  className="text-[11px] font-bold text-gc-accent hover:underline flex items-center gap-1"
                >
                  <RotateCcw size={12} />
                  Pakai Ulang Angka PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowMonthlyDetail((v) => !v)}
                  className="text-[11px] font-bold text-gc-ink bg-gc-panel border border-gc-line hover:border-gc-accent/50 px-2.5 py-1 rounded-md flex items-center gap-1 transition"
                >
                  <span>{showMonthlyDetail ? "Tutup Rincian" : "Rincian Bulanan"}</span>
                  {showMonthlyDetail ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>
            </div>

            {showMonthlyDetail && (
              <div className="overflow-x-auto rounded-lg border border-gc-line">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gc-soft text-gc-muted uppercase text-[10px] tracking-wider border-b border-gc-line">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Bulan</th>
                      <th className="py-2.5 px-3 font-bold text-right">Jam Main</th>
                      <th className="py-2.5 px-3 font-bold text-right">Pendapatan</th>
                      <th className="py-2.5 px-3 font-bold text-right">Tarif Efektif</th>
                      <th className="py-2.5 px-3 font-bold text-right">Gap Diskon</th>
                      <th className="py-2.5 px-3 font-bold hidden sm:table-cell">Tren Omzet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gc-line bg-gc-panel">
                    {report.months.map((m) => {
                      const pctWidth = Math.max(6, Math.round((m.pendapatan / maxMonthRevenue) * 100));
                      const isSepi = report.summary.sepiMonth?.monthKey === m.monthKey;
                      const isRamai = report.summary.ramaiMonth?.monthKey === m.monthKey;
                      return (
                        <tr key={m.monthKey} className="hover:bg-gc-soft/60 transition">
                          <td className="py-2 px-3 font-bold text-gc-ink whitespace-nowrap">
                            <span>{m.label}</span>
                            {m.isPartialMonth && (
                              <span className="ml-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-gc-soft border border-gc-line text-gc-muted">
                                {m.daysInPeriod}/{m.daysInMonth} hr
                              </span>
                            )}
                            {isSepi && (
                              <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-gc-red-soft text-gc-red">
                                Sepi
                              </span>
                            )}
                            {isRamai && (
                              <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-gc-online-fill text-gc-online">
                                Ramai
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-ink">
                            {Math.round(m.usageHours).toLocaleString("id-ID")} jam
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-gc-ink">
                            {formatRp(m.pendapatan)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-accent font-bold">
                            {formatRp(m.effectiveRate)}/j
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-muted">
                            {m.leakagePct}%
                          </td>
                          <td className="py-2 px-3 hidden sm:table-cell w-40">
                            <div className="h-2 w-full rounded-full bg-gc-soft overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gc-accent"
                                style={{ width: `${pctWidth}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Daily Session Insights (when Laporan Pendapatan Harian is uploaded) */}
      {report?.dailyInsights && (
        <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gc-line pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 size={16} className="text-gc-accent" />
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                  Analisis Detail Sesi Harian
                </h3>
                <p className="text-xs text-gc-muted">
                  Dihitung dari {report.dailyInsights.totalSessions.toLocaleString("id-ID")} sesi di {report.dailyInsights.activeDays} hari operasional
                </p>
              </div>
            </div>
            <span className="self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-gc-accent/10 text-gc-accent border border-gc-accent/25">
              Jam Puncak {report.dailyInsights.peakHourRange}
            </span>
          </div>

          {/* 4 Daily KPI Pills */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
              <span className="text-[11px] font-bold text-gc-muted block">Omzet Rata-rata / Hari</span>
              <span className="text-base sm:text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                {formatRp(report.dailyInsights.avgDailyRevenue)}
              </span>
              <span className="text-[11px] text-gc-muted font-mono tabular-nums">
                {report.dailyInsights.avgDailyHours} jam · {report.dailyInsights.avgSessionsPerDay} sesi/hr
              </span>
            </div>

            <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
              <span className="text-[11px] font-bold text-gc-muted block">Belanja Rata-rata / Sesi</span>
              <span className="text-base sm:text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                {formatRp(report.dailyInsights.avgSpendPerSession)}
              </span>
              <span className="text-[11px] text-gc-muted font-mono tabular-nums">
                Durasi rata-rata {Math.floor(report.dailyInsights.avgMinutesPerSession / 60)}j {report.dailyInsights.avgMinutesPerSession % 60}m
              </span>
            </div>

            <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
              <span className="text-[11px] font-bold text-gc-muted block">Hari Teramai vs Tersepi</span>
              <span className="text-base sm:text-lg font-mono font-black text-gc-ink mt-0.5 block">
                {report.dailyInsights.peakDay} vs {report.dailyInsights.quietDay}
              </span>
              <span className="text-[11px] text-gc-muted">
                Weekend {report.dailyInsights.weekendVsWeekdayPct >= 0 ? `+${report.dailyInsights.weekendVsWeekdayPct}%` : `${report.dailyInsights.weekendVsWeekdayPct}%`} vs hari biasa
              </span>
            </div>

            <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
              <span className="text-[11px] font-bold text-gc-muted block">Paket Paling Nyumbang</span>
              <span className="text-base sm:text-lg font-mono font-black text-gc-accent mt-0.5 block">
                {report.dailyInsights.topDurations[0]?.label || "-"}
              </span>
              <span className="text-[11px] text-gc-muted font-mono tabular-nums">
                {report.dailyInsights.topDurations[0]?.revenueSharePct || 0}% total omzet
              </span>
            </div>
          </div>

          {/* 3 Detailed Visual Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {/* A. Day of Week */}
            <div className="rounded-lg bg-gc-soft/60 border border-gc-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gc-ink flex items-center gap-1.5">
                  <CalendarDays size={14} className="text-gc-accent" />
                  Omzet per Hari (Sen - Min)
                </span>
                <span className="text-[10px] font-mono text-gc-muted">Rata-rata/hari</span>
              </div>
              <div className="space-y-2">
                {(() => {
                  const maxDow = Math.max(
                    ...report.dailyInsights.byDayOfWeek.map((d) => d.avgRevenue),
                    1
                  );
                  return report.dailyInsights.byDayOfWeek.map((d) => {
                    const width = Math.max(4, Math.round((d.avgRevenue / maxDow) * 100));
                    const isPeak = d.label === report.dailyInsights?.peakDay;
                    return (
                      <div key={d.label} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={`font-bold ${isPeak ? "text-gc-accent" : "text-gc-ink"}`}>
                            {d.label}
                          </span>
                          <span className="font-mono tabular-nums text-gc-ink">
                            {formatCompactRp(d.avgRevenue)}{" "}
                            <span className="text-gc-muted">({d.avgHours}j)</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-gc-panel border border-gc-line/60 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isPeak ? "bg-gc-accent" : "bg-gc-accent/65"}`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* B. 24-Hour Peak Profile */}
            <div className="rounded-lg bg-gc-soft/60 border border-gc-line p-3.5 flex flex-col justify-between space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gc-ink flex items-center gap-1.5">
                  <Clock size={14} className="text-gc-accent" />
                  Sebaran Jam Ramai (00 - 23)
                </span>
                <span className="text-[10px] font-mono text-gc-muted">Omzet per jam</span>
              </div>

              {(() => {
                const maxHr = Math.max(
                  ...report.dailyInsights.byHourOfDay.map((h) => h.revenue),
                  1
                );
                return (
                  <div className="space-y-1.5">
                    <div className="h-32 flex items-end gap-[3px] pt-2">
                      {report.dailyInsights.byHourOfDay.map((h) => {
                        const pct = Math.max(3, Math.round((h.revenue / maxHr) * 100));
                        const isHot = h.revenue >= maxHr * 0.7;
                        return (
                          <div
                            key={h.hour}
                            title={`${h.label} · ${h.sessions.toLocaleString("id-ID")} sesi · ${formatCompactRp(h.revenue)}`}
                            className="flex-1 h-full flex items-end group"
                          >
                            <div
                              className={`w-full rounded-t-sm transition ${
                                isHot
                                  ? "bg-gc-accent"
                                  : "bg-gc-accent/40 group-hover:bg-gc-accent/70"
                              }`}
                              style={{ height: `${pct}%` }}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-gc-muted">
                      <span>00</span>
                      <span>06</span>
                      <span>12</span>
                      <span>18</span>
                      <span>23</span>
                    </div>
                  </div>
                );
              })()}

              <p className="text-[11px] text-gc-muted leading-relaxed">
                Jam puncak ada di <span className="font-mono font-bold text-gc-ink">{report.dailyInsights.peakHourRange}</span>. Cocok buat jaga tarif normal dan fokus promo di jam sepi pagi.
              </p>
            </div>

            {/* C. Top Duration Mix */}
            <div className="rounded-lg bg-gc-soft/60 border border-gc-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gc-ink">
                  Durasi Paling Nyumbang Omzet
                </span>
                <span className="text-[10px] font-mono text-gc-muted">Share & tarif/j</span>
              </div>
              <div className="space-y-2">
                {report.dailyInsights.topDurations.map((d) => (
                  <div key={d.label} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-gc-ink">
                        {d.label}{" "}
                        <span className="font-normal text-gc-muted">
                          ({d.sessions.toLocaleString("id-ID")}x)
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-gc-ink">
                        <strong className="text-gc-accent">{d.revenueSharePct}%</strong> · {formatRp(d.avgRatePerHour)}/j
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gc-panel border border-gc-line/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gc-accent"
                        style={{ width: `${Math.min(100, Math.max(5, Math.round(d.revenueSharePct * 2.2)))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. Main Decision Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left Controls (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Pricing Levers Card */}
          <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gc-line pb-3">
              <Sliders size={16} className="text-gc-accent" />
              <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                Tuas Simulasi Tarif
              </h3>
            </div>

            {/* Current vs Proposed Rate */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="current-rate"
                  className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted mb-1.5"
                >
                  Tarif Sekarang / Jam
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-gc-muted">
                    Rp
                  </span>
                  <RupiahInput
                    id="current-rate"
                    value={currentHourlyRate}
                    onChange={(v) => setCurrentHourlyRate(v)}
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-gc-soft border border-gc-line text-sm font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka focus:border-gc-accent"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="proposed-rate"
                  className="block text-[11px] font-bold uppercase tracking-wider text-gc-accent mb-1.5"
                >
                  Usulan Tarif Baru / Jam
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-gc-accent">
                    Rp
                  </span>
                  <RupiahInput
                    id="proposed-rate"
                    value={proposedHourlyRate}
                    onChange={(v) => setProposedHourlyRate(v)}
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-gc-panel border-2 border-gc-accent text-sm font-mono font-black tabular-nums text-gc-accent focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              </div>
            </div>

            {/* Quick Rate Delta Chips + Slider */}
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {[0, 500, 1000, 1500, 2000].map((delta) => {
                  const target = currentHourlyRate + delta;
                  const active = proposedHourlyRate === target;
                  return (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => setProposedHourlyRate(target)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold tabular-nums border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
                        active
                          ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                          : "bg-gc-soft text-gc-ink border-gc-line hover:border-gc-accent/50"
                      }`}
                    >
                      {delta === 0 ? "Tetap" : `+${delta.toLocaleString("id-ID")}`}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                aria-label="Geser usulan tarif per jam"
                min={Math.max(1000, currentHourlyRate - 1000)}
                max={currentHourlyRate + 4000}
                step={250}
                value={proposedHourlyRate}
                onChange={(e) => setProposedHourlyRate(Number(e.target.value))}
                className="w-full accent-gc-accent cursor-pointer"
              />
            </div>

            {/* Stress Test: Expected Drop % */}
            <div className="rounded-lg bg-gc-soft border border-gc-line p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="drop-slider" className="font-bold text-gc-ink">
                  Asumsi Jam Main Turun (Stress Test)
                </label>
                <span className="font-mono font-black tabular-nums text-gc-ink">
                  -{expectedDropPct}%
                </span>
              </div>
              <input
                id="drop-slider"
                type="range"
                min={0}
                max={40}
                step={1}
                value={expectedDropPct}
                onChange={(e) => setExpectedDropPct(Number(e.target.value))}
                className="w-full accent-gc-accent cursor-pointer"
              />
              <p className="text-[11px] text-gc-muted leading-relaxed">
                {sim.maxSafeDropPct > 0 ? (
                  <>
                    Batas aman penurunan jam untuk tarif ini adalah{" "}
                    <span className="font-mono font-bold text-gc-ink">{sim.maxSafeDropPct}%</span>. Di bawah angka itu, omzet lu tetap naik meski pelanggan berkurang.
                  </>
                ) : (
                  "Naikkan usulan tarif di atas tarif sekarang untuk melihat ruang aman penurunan jam main."
                )}
              </p>
            </div>

            {/* Leakage + Target Profit */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="leakage-pct"
                  className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted mb-1.5"
                >
                  Gap Diskon / Promo %
                </label>
                <input
                  id="leakage-pct"
                  type="number"
                  step={0.5}
                  min={0}
                  max={30}
                  value={leakagePct}
                  onChange={(e) => setLeakagePct(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded-lg bg-gc-soft border border-gc-line text-sm font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="target-profit"
                    className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                  >
                    Target Profit / Bulan
                  </label>
                  <span className="text-[10px] font-mono text-gc-accent font-bold">
                    {autoTargetBoostPct !== null
                      ? autoTargetBoostPct === 0
                        ? "Auto: Sama"
                        : `Auto: +${autoTargetBoostPct}%`
                      : "Manual"}
                  </span>
                </div>
                <RupiahInput
                  id="target-profit"
                  value={effectiveTargetProfit}
                  onChange={(v) => {
                    setAutoTargetBoostPct(null);
                    setTargetProfit(v);
                  }}
                  className="w-full h-10 px-3 rounded-lg bg-gc-soft border border-gc-line text-sm font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {[
                    { label: "Sekarang", pct: 0 },
                    { label: "+10%", pct: 10 },
                    { label: "+20%", pct: 20 },
                    { label: "+30%", pct: 30 },
                  ].map((opt) => (
                    <button
                      key={opt.pct}
                      type="button"
                      onClick={() => setAutoTargetBoostPct(opt.pct)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition ${
                        autoTargetBoostPct === opt.pct
                          ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                          : "bg-gc-soft text-gc-muted border-gc-line hover:text-gc-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Operational Costs Card */}
          <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between border-b border-gc-line pb-3">
              <div className="flex items-center gap-2">
                <Calculator size={16} className="text-gc-accent" />
                <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                  Biaya Operasional Bulanan
                </h3>
              </div>
              <span className="font-mono font-black text-sm tabular-nums text-gc-ink">
                {formatRp(sim.totalFixedCost)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["listrik", "Listrik"],
                  ["internet", "Internet"],
                  ["gajiOp", "Gaji Operator"],
                  ["sewa", "Sewa Tempat"],
                  ["maintenance", "Maintenance / Aus PC"],
                  ["lainnya", "Biaya Lainnya"],
                ] as [keyof PricingCosts, string][]
              ).map(([key, label]) => (
                <div key={key}>
                  <label
                    htmlFor={`cost-${key}`}
                    className="block text-[11px] font-bold text-gc-muted mb-1"
                  >
                    {label}
                  </label>
                  <RupiahInput
                    id={`cost-${key}`}
                    value={costs[key]}
                    onChange={(v) => setCosts((prev) => ({ ...prev, [key]: v }))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              ))}
            </div>

            {/* Baseline Hours + Capacity */}
            <div className="pt-2 border-t border-gc-line space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">
                Basis Jam Main Bulanan & Kapasitas
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="hours-sepi" className="block text-[11px] text-gc-muted mb-1">
                    Jam Sepi
                  </label>
                  <input
                    id="hours-sepi"
                    type="number"
                    min={0}
                    value={sepiHours}
                    onChange={(e) => setSepiHours(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
                <div>
                  <label htmlFor="hours-normal" className="block text-[11px] text-gc-muted mb-1">
                    Jam Normal
                  </label>
                  <input
                    id="hours-normal"
                    type="number"
                    min={0}
                    value={normalHours}
                    onChange={(e) => setNormalHours(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
                <div>
                  <label htmlFor="hours-ramai" className="block text-[11px] text-gc-muted mb-1">
                    Jam Ramai
                  </label>
                  <input
                    id="hours-ramai"
                    type="number"
                    min={0}
                    value={ramaiHours}
                    onChange={(e) => setRamaiHours(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="pc-count" className="block text-[11px] text-gc-muted mb-1">
                    Jumlah PC Aktif
                  </label>
                  <input
                    id="pc-count"
                    type="number"
                    min={1}
                    value={pcCount}
                    onChange={(e) => setPcCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
                <div>
                  <label htmlFor="open-hours" className="block text-[11px] text-gc-muted mb-1">
                    Jam Buka / Hari
                  </label>
                  <input
                    id="open-hours"
                    type="number"
                    min={1}
                    max={24}
                    value={openHoursPerDay}
                    onChange={(e) => setOpenHoursPerDay(Math.min(24, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Upgrade & Facility Expansion Fund Card */}
          <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex items-start justify-between gap-2 border-b border-gc-line pb-3">
              <div className="flex items-start gap-2">
                <Sparkles size={16} className="text-gc-accent shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                    Dana Upgrade & Fasilitas
                  </h3>
                  <p className="text-[11px] text-gc-muted">
                    Sisihan rutin buat upgrade PC, renovasi ruangan, meja, kursi, dan pendingin AC.
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="font-mono font-black text-sm tabular-nums text-gc-accent block">
                  {formatCompactRp(upgradeFund.monthlyReserveRp)}/bln
                </span>
                <span className="text-[10px] font-mono text-gc-muted">
                  Total {formatCompactRp(upgradeFund.totalBudgetRp)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-gc-soft border border-gc-line px-3 py-2">
              <label
                htmlFor="toggle-upgrade-fund"
                className="text-xs font-bold text-gc-ink cursor-pointer select-none"
              >
                Masukkan ke hitungan tarif ideal
              </label>
              <input
                id="toggle-upgrade-fund"
                type="checkbox"
                checked={includeUpgradeFund}
                onChange={(e) => setIncludeUpgradeFund(e.target.checked)}
                className="h-4 w-4 accent-gc-accent cursor-pointer"
              />
            </div>

            <div className={`space-y-3 ${includeUpgradeFund ? "" : "opacity-55"}`}>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["pcUpgradeBudget", "Upgrade PC / Tambah Unit"],
                    ["roomRenovBudget", "Renovasi Ruangan"],
                    ["furnitureBudget", "Meja & Kursi"],
                    ["coolingBudget", "Pendingin / AC"],
                  ] as [keyof Omit<UpgradeFundPlan, "targetMonths">, string][]
                ).map(([key, label]) => (
                  <div key={key}>
                    <label
                      htmlFor={`upgrade-${key}`}
                      className="block text-[11px] font-bold text-gc-muted mb-1"
                    >
                      {label}
                    </label>
                    <RupiahInput
                      id={`upgrade-${key}`}
                      value={upgradePlan[key]}
                      onChange={(v) => setUpgradePlan((prev) => ({ ...prev, [key]: v }))}
                      className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-bold text-gc-muted">Target tercapai dalam:</span>
                <div className="flex items-center gap-1.5">
                  {[6, 12, 18, 24].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setUpgradePlan((prev) => ({ ...prev, targetMonths: m }))}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold border transition ${
                        upgradePlan.targetMonths === m
                          ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                          : "bg-gc-soft text-gc-muted border-gc-line hover:text-gc-ink"
                      }`}
                    >
                      {m} bln
                    </button>
                  ))}
                  <input
                    aria-label="Target bulan upgrade"
                    type="number"
                    min={1}
                    max={60}
                    value={upgradePlan.targetMonths}
                    onChange={(e) =>
                      setUpgradePlan((prev) => ({
                        ...prev,
                        targetMonths: Math.max(1, Math.min(60, Number(e.target.value) || 12)),
                      }))
                    }
                    className="w-14 h-7 px-2 text-center rounded-md bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Decision Output (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Verdict Banner */}
          <section
            className={`rounded-xl border p-4 sm:p-5 shadow-sm space-y-4 ${
              verdict.tone === "danger"
                ? "bg-gc-red-soft/70 border-gc-red/40"
                : verdict.tone === "warn"
                ? "bg-gc-marka/10 border-gc-marka/50"
                : "bg-gc-panel border-gc-accent/35"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">
                    Kesimpulan Keputusan Harga
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums border ${
                      sim.rateChangePct > 0
                        ? "bg-gc-accent/10 text-gc-accent border-gc-accent/30"
                        : sim.rateChangePct < 0
                        ? "bg-gc-red-soft text-gc-red border-gc-red/30"
                        : "bg-gc-soft text-gc-muted border-gc-line"
                    }`}
                  >
                    {sim.rateChangePct > 0 ? `+${sim.rateChangePct}%` : `${sim.rateChangePct}%`}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-gc-ink leading-snug">
                  {verdict.title}
                </h3>
                <p className="text-xs sm:text-sm text-gc-muted leading-relaxed">{verdict.detail}</p>
              </div>

              {verdict.suggestedRate && (
                <button
                  type="button"
                  onClick={() => setProposedHourlyRate(verdict.suggestedRate!)}
                  className="shrink-0 self-start bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-xs h-10 px-4 rounded-lg inline-flex items-center gap-1.5 shadow-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
                >
                  <ArrowUpRight size={15} />
                  <span>Naikkan ke {formatRp(verdict.suggestedRate)}/jam</span>
                </button>
              )}
            </div>

            {/* 3 Core Threshold KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-lg bg-gc-panel border border-gc-line p-3">
                <span className="text-[11px] font-bold text-gc-muted block">
                  Tarif Minimal Bertahan
                </span>
                <span className="text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                  {formatRp(sim.survivalRateNormal)}
                  <span className="text-[11px] font-normal text-gc-muted">/jam</span>
                </span>
                <span className="text-[11px] text-gc-muted">
                  Operasional + ganti PC sekarang
                </span>
              </div>

              <div className="rounded-lg bg-gc-panel border border-gc-line p-3">
                <span className="text-[11px] font-bold text-gc-muted block">
                  Rekomendasi Tarif Ideal
                </span>
                <span className="text-lg font-mono font-black tabular-nums text-gc-accent mt-0.5 block">
                  {formatRp(sim.recommendedRate)}
                  <span className="text-[11px] font-normal text-gc-muted">/jam</span>
                </span>
                <span className="text-[11px] text-gc-muted">
                  Ops + PC + Upgrade + Profit
                </span>
              </div>

              <div className="rounded-lg bg-gc-panel border border-gc-line p-3">
                <span className="text-[11px] font-bold text-gc-muted block">
                  Batas Aman Turun Jam
                </span>
                <span className="text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                  {sim.maxSafeDropPct > 0 ? `<= ${sim.maxSafeDropPct}%` : "0%"}
                </span>
                <span className="text-[11px] text-gc-muted">
                  Tarif efektif {formatRp(sim.effectiveProposedRate)}/jam
                </span>
              </div>
            </div>

            {/* Per-Hour Cost & Reserve Breakdown */}
            <div className="rounded-lg bg-gc-panel/90 border border-gc-line p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-gc-ink">
                  Ke Mana Larinya {formatRp(sim.effectiveProposedRate)}/jam Efektif di Bulan Normal
                </span>
                <span className="font-mono text-gc-muted">
                  Kebutuhan {formatCompactRp(sim.totalMonthlyNeedRp)}/bln
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-md bg-gc-soft px-2.5 py-1.5 border border-gc-line/70">
                  <span className="text-[10px] font-bold text-gc-muted block">Operasional</span>
                  <span className="font-mono font-bold tabular-nums text-gc-ink">
                    {formatRp(sim.hourlyBreakdown.operationalRp)}
                  </span>
                </div>
                <div className="rounded-md bg-gc-soft px-2.5 py-1.5 border border-gc-line/70">
                  <span className="text-[10px] font-bold text-gc-muted block">Cadangan Ganti PC</span>
                  <span className="font-mono font-bold tabular-nums text-gc-ink">
                    {formatRp(sim.hourlyBreakdown.depreciationRp)}
                  </span>
                </div>
                <div className="rounded-md bg-gc-soft px-2.5 py-1.5 border border-gc-line/70">
                  <span className="text-[10px] font-bold text-gc-muted block">Dana Upgrade</span>
                  <span className="font-mono font-bold tabular-nums text-gc-ink">
                    {formatRp(sim.hourlyBreakdown.upgradeFundRp)}
                  </span>
                </div>
                <div className="rounded-md bg-gc-soft px-2.5 py-1.5 border border-gc-line/70">
                  <span className="text-[10px] font-bold text-gc-muted block">Sisa Profit Owner</span>
                  <span
                    className={`font-mono font-black tabular-nums ${
                      sim.hourlyBreakdown.ownerProfitRp < 0 ? "text-gc-red" : "text-gc-online"
                    }`}
                  >
                    {formatRp(sim.hourlyBreakdown.ownerProfitRp)}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 3 Scenario Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {sim.scenarios.map((sc) => {
              const badge = statusBadgeConfig(sc.status);
              const BadgeIcon = badge.icon;
              const deltaPositive = sc.profitDelta >= 0;
              return (
                <div
                  key={sc.id}
                  className="rounded-xl bg-gc-panel border border-gc-line p-4 shadow-sm flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-gc-ink">{sc.label}</h4>
                      <p className="text-[11px] text-gc-muted font-mono tabular-nums mt-0.5">
                        {Math.round(sc.projectedHours).toLocaleString("id-ID")} jam · okupansi {sc.occupancyPct}%
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}
                    >
                      <BadgeIcon size={11} />
                      {badge.label}
                    </span>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-gc-line">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-gc-muted">Omzet Bersih</span>
                      <span className="font-mono font-bold tabular-nums text-gc-ink">
                        {formatCompactRp(sc.projectedRevenue)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold text-gc-ink">Profit Bersih</span>
                      <span
                        className={`text-base font-mono font-black tabular-nums ${
                          sc.projectedProfit < 0 ? "text-gc-red" : "text-gc-ink"
                        }`}
                      >
                        {formatCompactRp(sc.projectedProfit)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-gc-line text-[11px]">
                    <span className="font-mono tabular-nums text-gc-muted">
                      Margin {sc.marginPct}%
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums ${
                        deltaPositive ? "text-gc-online" : "text-gc-red"
                      }`}
                    >
                      {deltaPositive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {deltaPositive ? "+" : ""}
                      {formatCompactRp(sc.profitDelta)}
                    </span>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Rate Comparison Ladder */}
          <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                  Tangga Perbandingan Tarif
                </h3>
                <p className="text-xs text-gc-muted">
                  Klik salah satu baris untuk langsung uji tarif tersebut dengan asumsi turun jam -{expectedDropPct}%.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-gc-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-gc-soft text-gc-muted uppercase text-[10px] tracking-wider border-b border-gc-line">
                  <tr>
                    <th className="py-2.5 px-3 font-bold">Tarif / Jam</th>
                    <th className="py-2.5 px-3 font-bold text-right">Aman Turun</th>
                    <th className="py-2.5 px-3 font-bold text-right">Profit Sepi</th>
                    <th className="py-2.5 px-3 font-bold text-right">Profit Normal</th>
                    <th className="py-2.5 px-3 font-bold text-right">Profit Ramai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gc-line bg-gc-panel">
                  {sim.ladder.map((row) => (
                    <tr
                      key={row.rate}
                      onClick={() => setProposedHourlyRate(row.rate)}
                      className={`cursor-pointer transition ${
                        row.isProposed
                          ? "bg-gc-accent/10 font-bold"
                          : "hover:bg-gc-soft/70"
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-gc-ink whitespace-nowrap">
                        <span className={row.isProposed ? "text-gc-accent font-black" : "font-bold"}>
                          {formatRp(row.rate)}
                        </span>
                        {row.isCurrent && (
                          <span className="ml-1.5 text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-gc-soft border border-gc-line text-gc-muted">
                            Sekarang
                          </span>
                        )}
                        {row.isProposed && !row.isCurrent && (
                          <span className="ml-1.5 text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-gc-accent text-gc-on-accent">
                            Dipilih
                          </span>
                        )}
                        {row.rate === sim.recommendedRate && !row.isProposed && (
                          <span className="ml-1.5 text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-gc-online-fill text-gc-online border border-gc-online/30">
                            Rekomendasi
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-gc-muted">
                        {row.maxSafeDropPct > 0 ? `${row.maxSafeDropPct}%` : "-"}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.sepiProfit < 0 ? "text-gc-red font-bold" : "text-gc-ink"
                        }`}
                      >
                        {formatCompactRp(row.sepiProfit)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.normalProfit < 0 ? "text-gc-red font-bold" : "text-gc-ink font-bold"
                        }`}
                      >
                        {formatCompactRp(row.normalProfit)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.ramaiProfit < 0 ? "text-gc-red font-bold" : "text-gc-online font-bold"
                        }`}
                      >
                        {formatCompactRp(row.ramaiProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Hardware Asset Valuation, Depreciation & ROI (Auto from db.pcs, MP FB Second Prices) */}
          {fleetRoi.pcCount > 0 && (
            <section className="rounded-xl bg-gc-panel border border-gc-line p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gc-line pb-3">
                <div className="flex items-center gap-2">
                  <Cpu size={16} className="text-gc-accent" />
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-wide text-gc-ink">
                      Biaya Ganti Aset PC Sekarang & ROI
                    </h3>
                    <p className="text-xs text-gc-muted">
                      Dihitung dari estimasi harga ganti pasar sekarang untuk {fleetRoi.pcCount} PC aktif, bukan harga beli lama, agar kas aman saat ada unit rusak.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setShowMarketBenchmarks((v) => !v)}
                    className={`text-[11px] font-bold border px-3 py-1.5 rounded-lg flex items-center gap-1 transition ${
                      showMarketBenchmarks
                        ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                        : "bg-gc-soft text-gc-ink border-gc-line hover:border-gc-accent/50"
                    }`}
                  >
                    <Wrench size={12} />
                    <span>Patokan Harga Pasar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFleetDetail((v) => !v)}
                    className="text-[11px] font-bold text-gc-ink bg-gc-soft border border-gc-line hover:border-gc-accent/50 px-3 py-1.5 rounded-lg flex items-center gap-1 transition"
                  >
                    <span>{showFleetDetail ? "Tutup Rincian Unit" : `Rincian ${fleetRoi.pcCount} Unit`}</span>
                    {showFleetDetail ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>
              </div>

              {/* Editable Market Replacement Benchmarks */}
              {showMarketBenchmarks && (
                <div className="rounded-lg bg-gc-soft border border-gc-line p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-gc-ink">
                        Patokan Harga Pasar Second Saat Ini
                      </p>
                      <p className="text-[11px] text-gc-muted">
                        Ubah sekali di sini kalau harga komponen naik lagi, seluruh {fleetRoi.pcCount} PC otomatis kehitung ulang.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMarketBenchmarks(DEFAULT_MARKET_BENCHMARKS)}
                      className="text-[11px] font-bold text-gc-accent hover:underline flex items-center gap-1"
                    >
                      <RotateCcw size={11} />
                      Reset default
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {(
                      [
                        ["apuTowerBaseRp", "Tower APU 8GB"],
                        ["dedicatedTowerBaseRp", "Tower VGA Ded."],
                        ["ram16ExtraRp", "Selisih RAM 16GB"],
                        ["monitorBaseRp", "Monitor Base"],
                        ["peripheralSetRp", "Set Periferal"],
                      ] as [keyof MarketPriceBenchmarks, string][]
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label
                          htmlFor={`bench-${key}`}
                          className="block text-[10px] font-bold text-gc-muted mb-1"
                        >
                          {label}
                        </label>
                        <RupiahInput
                          id={`bench-${key}`}
                          value={marketBenchmarks[key]}
                          onChange={(v) =>
                            setMarketBenchmarks((prev) => ({ ...prev, [key]: v }))
                          }
                          className="w-full h-8 px-2 rounded-md bg-gc-panel border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3 Asset & ROI KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
                  <span className="text-[11px] font-bold text-gc-muted block">
                    Total Biaya Ganti {fleetRoi.pcCount} PC
                  </span>
                  <span className="text-base sm:text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                    {formatCompactRp(fleetRoi.totalAssetRp)}
                  </span>
                  <span className="text-[11px] text-gc-muted font-mono tabular-nums">
                    Rata-rata {formatCompactRp(avgAssetPerPc)}/PC
                  </span>
                </div>

                <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
                  <span className="text-[11px] font-bold text-gc-muted block">Cadangan Ganti PC / Bulan</span>
                  <span className="text-base sm:text-lg font-mono font-black tabular-nums text-gc-accent mt-0.5 block">
                    {formatRp(fleetRoi.monthlyDepreciationRp)}
                  </span>
                  <label className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-bold text-gc-ink cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeFleetDepreciation}
                      onChange={(e) => setIncludeFleetDepreciation(e.target.checked)}
                      className="h-3.5 w-3.5 accent-gc-accent cursor-pointer"
                    />
                    <span>Hitung ke tarif ideal</span>
                  </label>
                </div>

                <div className="rounded-lg bg-gc-soft border border-gc-line p-3">
                  <span className="text-[11px] font-bold text-gc-muted block">Estimasi Balik Modal Aset</span>
                  <span className="text-base sm:text-lg font-mono font-black tabular-nums text-gc-ink mt-0.5 block">
                    {fleetRoi.roiMonthsNormal !== null
                      ? `${fleetRoi.roiMonthsNormal} bulan`
                      : "Belum profit"}
                  </span>
                  <span className="text-[11px] text-gc-muted font-mono tabular-nums">
                    {fleetRoi.roiMonthsSepi !== null
                      ? `Di bulan sepi: ${fleetRoi.roiMonthsSepi} bulan`
                      : "Sesuaikan tarif di atas"}
                  </span>
                </div>
              </div>

              {/* Lifespan Controls (3 groups) */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label htmlFor="life-tower" className="block text-[11px] text-gc-muted mb-1">
                    Umur Tower (bln)
                  </label>
                  <input
                    id="life-tower"
                    type="number"
                    min={6}
                    max={120}
                    value={towerLifeMonths}
                    onChange={(e) => setTowerLifeMonths(Math.max(6, Number(e.target.value) || 36))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
                <div>
                  <label htmlFor="life-monitor" className="block text-[11px] text-gc-muted mb-1">
                    Umur Monitor (bln)
                  </label>
                  <input
                    id="life-monitor"
                    type="number"
                    min={6}
                    max={120}
                    value={monitorLifeMonths}
                    onChange={(e) => setMonitorLifeMonths(Math.max(6, Number(e.target.value) || 48))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
                <div>
                  <label htmlFor="life-periph" className="block text-[11px] text-gc-muted mb-1">
                    Umur Periferal (bln)
                  </label>
                  <input
                    id="life-periph"
                    type="number"
                    min={6}
                    max={60}
                    value={peripheralLifeMonths}
                    onChange={(e) => setPeripheralLifeMonths(Math.max(6, Number(e.target.value) || 18))}
                    className="w-full h-9 px-2.5 rounded-lg bg-gc-soft border border-gc-line text-xs font-mono font-bold tabular-nums text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                  />
                </div>
              </div>

              {/* Per-Unit Editable Breakdown */}
              {showFleetDetail && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gc-muted">
                    <span>Total Periferal {fleetRoi.pcCount} PC: {formatCompactRp(fleetRoi.totalPeripheralRp)}</span>
                    <div className="flex items-center gap-2">
                      {Object.keys(pcPriceOverrides).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPcPriceOverrides({})}
                          className="font-bold text-gc-muted hover:text-gc-ink flex items-center gap-1 transition"
                        >
                          <RotateCcw size={11} /> Reset estimasi
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsEditingFleetPrices((v) => !v)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition ${
                          isEditingFleetPrices
                            ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                            : "bg-gc-soft text-gc-ink border-gc-line hover:border-gc-accent/50"
                        }`}
                      >
                        {isEditingFleetPrices ? "Selesai Edit" : "Edit Harga"}
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-gc-line">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gc-soft text-gc-muted uppercase text-[10px] tracking-wider border-b border-gc-line">
                        <tr>
                          <th className="py-2 px-3 font-bold">Unit PC</th>
                          <th className="py-2 px-3 font-bold text-right">Tower</th>
                          <th className="py-2 px-3 font-bold text-right">Monitor</th>
                          <th className="py-2 px-3 font-bold text-right">Periferal</th>
                          <th className="py-2 px-3 font-bold text-right">Total Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gc-line bg-gc-panel">
                        {fleetRoi.units.map((u) => {
                          const updateField = (field: keyof PcAssetOverride, raw: string) => {
                            const val = Math.max(0, Number.parseInt(raw.replace(/[^\d]/g, ""), 10) || 0);
                            setPcPriceOverrides((prev) => {
                              const current = prev[u.id];
                              const baseObj: PcAssetOverride =
                                current && typeof current === "object"
                                  ? { ...current }
                                  : {
                                      towerRp: u.towerRp,
                                      monitorRp: u.monitorRp,
                                      peripheralRp: u.peripheralRp,
                                    };
                              return {
                                ...prev,
                                [u.id]: {
                                  ...baseObj,
                                  [field]: val,
                                },
                              };
                            });
                          };
                          return (
                            <tr key={u.id} className="hover:bg-gc-soft/60 transition">
                              <td className="py-2 px-3 font-mono font-bold text-gc-ink whitespace-nowrap">
                                {u.name}
                                <span
                                  className={`ml-1.5 text-[10px] font-sans font-bold px-1.5 py-0.5 rounded ${
                                    u.tier === "Dedicated GPU"
                                      ? "bg-gc-accent/10 text-gc-accent"
                                      : "bg-gc-soft text-gc-muted border border-gc-line"
                                  }`}
                                >
                                  {u.tier}
                                </span>
                              </td>
                              {isEditingFleetPrices ? (
                                <>
                                  <td className="py-1.5 px-2 text-right">
                                    <RupiahInput
                                      ariaLabel={`Harga tower ${u.name}`}
                                      value={u.towerRp}
                                      onChange={(v) => updateField("towerRp", String(v))}
                                      className="w-28 h-7 px-2 text-right rounded-md bg-gc-soft border border-gc-line font-mono font-bold tabular-nums text-xs text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2 text-right">
                                    <RupiahInput
                                      ariaLabel={`Harga monitor ${u.name}`}
                                      value={u.monitorRp}
                                      onChange={(v) => updateField("monitorRp", String(v))}
                                      className="w-28 h-7 px-2 text-right rounded-md bg-gc-soft border border-gc-line font-mono font-bold tabular-nums text-xs text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2 text-right">
                                    <RupiahInput
                                      ariaLabel={`Harga periferal ${u.name}`}
                                      value={u.peripheralRp}
                                      onChange={(v) => updateField("peripheralRp", String(v))}
                                      className="w-28 h-7 px-2 text-right rounded-md bg-gc-soft border border-gc-line font-mono font-bold tabular-nums text-xs text-gc-ink focus:outline-none focus:ring-2 focus:ring-gc-marka"
                                    />
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-muted whitespace-nowrap">
                                    {formatCompactRp(u.towerRp)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-muted whitespace-nowrap">
                                    {formatCompactRp(u.monitorRp)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-gc-muted whitespace-nowrap">
                                    {formatCompactRp(u.peripheralRp)}
                                  </td>
                                </>
                              )}
                              <td className="py-2 px-3 text-right font-mono font-black tabular-nums text-gc-accent whitespace-nowrap">
                                {formatCompactRp(u.totalRp)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
