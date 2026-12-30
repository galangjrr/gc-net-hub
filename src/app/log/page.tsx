"use client";

import { useState, useEffect, useMemo } from "react";
import { 
  Search, 
  RotateCw, 
  Monitor, 
  ShoppingCart, 
  Sliders, 
  Package, 
  AlertCircle,
  Database,
  Zap,
  UserCheck
} from "lucide-react";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";

interface ActivityLog {
  id: string;
  operator: string;
  role: string;
  target: string;
  action: string;
  details: string;
  timestamp: string;
}

interface ActivityStats {
  todayCount: number;
  totalCount: number;
  topOperator: string;
}

export default function ActivityLogPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [stats, setStats] = useState<ActivityStats>({ todayCount: 0, totalCount: 0, topOperator: "-" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOperator, setSelectedOperator] = useState("all");
  const [filterPeriod, setFilterPeriod] = useState<"all" | "today" | "custom">("today");
  const [customDate, setCustomDate] = useState("");

  const todayIso = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  useEffect(() => {
    setCustomDate(todayIso);
  }, [todayIso]);

  const loadLogs = async (showRefreshSpinner = false) => {
    if (showRefreshSpinner) setIsRefreshing(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", "150");
      if (filterPeriod === "today") {
        params.set("date", todayIso);
      } else if (filterPeriod === "custom" && customDate) {
        params.set("date", customDate);
      }
      if (selectedOperator !== "all") {
        params.set("operator", selectedOperator);
      }

      const res = await fetch(`/api/logs/activity?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal mengambil data log dari server");
      const data = await res.json();
      setLogs(data.activities || []);
      setStats(data.stats || { todayCount: 0, totalCount: 0, topOperator: "-" });
    } catch (err: any) {
      setError(err?.message || "Terjadi kesalahan saat memuat log aktivitas");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadLogs();

    // logs hold revenue and player names, so they are not readable with the public key: poll the staff API instead of realtime
    const interval = setInterval(() => { if (!document.hidden) loadLogs(); }, 60000);
    return () => clearInterval(interval);
  }, [filterPeriod, customDate, selectedOperator]);

  // Ekstrak daftar unik operator dari log yang ada
  const uniqueOperators = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.operator && l.operator !== "Sistem" && l.operator !== "Pelanggan Online") {
        set.add(l.operator);
      }
    });
    return Array.from(set);
  }, [logs]);

  // Client-side search filtering
  const filteredLogs = useMemo(() => {
    if (!searchQuery.trim()) return logs;
    const q = searchQuery.toLowerCase();
    return logs.filter((l) =>
      l.operator.toLowerCase().includes(q) ||
      l.target.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  // Helper tema badge per kategori aksi
  const getActionBadgeStyle = (action: string) => {
    const act = action.toLowerCase();
    if (act.includes("konfirmasi") || act.includes("masuk") || act.includes("simpan")) {
      return "bg-gc-prepay-fill border-gc-prepay/30 text-gc-prepay";
    }
    if (act.includes("batal") || act.includes("hapus") || act.includes("reject")) {
      return "bg-gc-red-soft border-gc-red/30 text-gc-red";
    }
    if (act.includes("checkout") || act.includes("kasir") || act.includes("input booking") || act.includes("f&b")) {
      return "bg-gc-postpay-fill border-gc-postpay/30 text-gc-postpay";
    }
    if (act.includes("ubah") || act.includes("paket") || act.includes("edit")) {
      return "bg-gc-accent/12 border-gc-accent/30 text-gc-accent";
    }
    return "bg-gc-soft border-gc-line text-gc-ink";
  };

  // Helper icon target
  const getTargetIcon = (target: string) => {
    const t = target.toUpperCase();
    if (t.includes("PC")) return <Monitor size={16} className="text-gc-accent shrink-0" />;
    if (t.includes("KASIR")) return <ShoppingCart size={16} className="text-gc-postpay shrink-0" />;
    if (t.includes("PAKET")) return <Sliders size={16} className="text-gc-prepay shrink-0" />;
    if (t.includes("STOK") || t.includes("INV")) return <Package size={16} className="text-gc-accent shrink-0" />;
    return <Database size={16} className="text-gc-muted shrink-0" />;
  };

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink pb-24 pt-16 md:pt-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-6">
          
          {/* HEADER SECTION */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gc-line pb-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="w-11 h-11 rounded-xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent shrink-0">
                  <GcIcon src="/gcnet/icons/nav/nav-log.svg" size={22} />
                </div>
                <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-gc-ink">
                  Log Aktivitas Sistem
                </h1>
                <span className="hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay">
                  <span className="w-2 h-2 rounded-full bg-gc-prepay animate-ping" />
                  Live Sync
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gc-muted font-medium">
                Audit trail penekanan tombol dan riwayat eksekusi oleh operator berdasarkan sesi login.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => loadLogs(true)}
                disabled={isRefreshing}
                aria-label="Segarkan data log aktivitas"
                className="px-4 py-2.5 rounded-lg bg-gc-panel hover:bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink text-xs sm:text-sm font-bold flex items-center gap-2 transition disabled:opacity-50"
              >
                <RotateCw size={15} className={isRefreshing ? "animate-spin text-gc-accent" : "text-gc-muted"} />
                <span>{isRefreshing ? "Memperbarui..." : "Segarkan Data"}</span>
              </button>
            </div>
          </div>

          {/* 3 SOLID METRIC CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Card 1: Aksi Hari Ini */}
            <div className="p-5 rounded-xl bg-gc-panel border border-gc-line hover:border-gc-line-focus transition flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-gc-muted block mb-1.5">
                  Aksi Hari Ini
                </span>
                <div className="text-3xl font-extrabold text-gc-ink font-mono tabular-nums tracking-tight">
                  {stats.todayCount}
                </div>
                <span className="text-xs font-semibold text-gc-muted block mt-1">
                  eksekusi tercatat
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent shrink-0">
                <Zap size={20} />
              </div>
            </div>

            {/* Card 2: Operator Teraktif */}
            <div className="p-5 rounded-xl bg-gc-panel border border-gc-line hover:border-gc-line-focus transition flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="text-xs font-bold uppercase tracking-wider text-gc-muted block mb-1.5">
                  Operator Teraktif
                </span>
                <div className="text-2xl sm:text-3xl font-extrabold text-gc-ink tracking-tight break-words">
                  {stats.topOperator}
                </div>
                <span className="text-xs font-bold text-gc-prepay block mt-1">
                  staf paling produktif
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-gc-prepay-fill border border-gc-prepay/30 flex items-center justify-center text-gc-prepay shrink-0">
                <UserCheck size={20} />
              </div>
            </div>

            {/* Card 3: Total Log Terarsip */}
            <div className="p-5 rounded-xl bg-gc-panel border border-gc-line hover:border-gc-line-focus transition flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-gc-muted block mb-1.5">
                  Total Log Terarsip
                </span>
                <div className="text-3xl font-extrabold text-gc-ink font-mono tabular-nums tracking-tight">
                  {stats.totalCount}
                </div>
                <span className="text-xs font-semibold text-gc-muted block mt-1">
                  entri riwayat sistem
                </span>
              </div>
              <div className="w-11 h-11 rounded-xl bg-gc-postpay-fill border border-gc-postpay/30 flex items-center justify-center text-gc-postpay shrink-0">
                <Database size={20} />
              </div>
            </div>
          </div>

          {/* FILTER & SEARCH CONTROLS */}
          <div className="p-4 rounded-xl bg-gc-panel border border-gc-line flex flex-col md:flex-row md:items-center justify-between gap-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex rounded-lg bg-gc-soft border border-gc-line p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setFilterPeriod("today")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition ${
                    filterPeriod === "today"
                      ? "bg-gc-accent text-gc-on-accent"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel"
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPeriod("all")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition ${
                    filterPeriod === "all"
                      ? "bg-gc-accent text-gc-on-accent"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel"
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPeriod("custom")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition ${
                    filterPeriod === "custom"
                      ? "bg-gc-accent text-gc-on-accent"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel"
                  }`}
                >
                  Pilih Tanggal
                </button>
              </div>

              {filterPeriod === "custom" && (
                <input
                  type="date"
                  value={customDate}
                  aria-label="Pilih tanggal log aktivitas"
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink font-mono tabular-nums font-bold text-xs focus:outline-none focus:border-gc-accent"
                />
              )}

              {/* Operator Dropdown Filter */}
              {uniqueOperators.length > 0 && (
                <select
                  value={selectedOperator}
                  aria-label="Filter berdasarkan operator"
                  onChange={(e) => setSelectedOperator(e.target.value)}
                  className="px-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink focus:outline-none focus:border-gc-accent text-xs font-bold"
                >
                  <option value="all">Semua Operator</option>
                  {uniqueOperators.map((op) => (
                    <option key={op} value={op}>
                      Operator {op}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="relative w-full md:w-80">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
              <input
                type="text"
                placeholder="Cari aksi, operator, target PC..."
                aria-label="Cari aksi, operator, atau target PC"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-lg bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus text-gc-ink font-medium text-xs sm:text-sm placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition"
              />
            </div>
          </div>

          {/* 4 UI STATES */}

          {/* 1. LOADING STATE */}
          {loading && (
            <div className="rounded-xl bg-gc-panel border border-gc-line p-6 space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="animate-pulse flex items-center justify-between gap-4 py-3 border-b border-gc-line last:border-b-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gc-soft" />
                    <div className="space-y-2">
                      <div className="w-36 h-4 bg-gc-soft rounded" />
                      <div className="w-56 h-3 bg-gc-soft rounded" />
                    </div>
                  </div>
                  <div className="w-28 h-7 bg-gc-soft rounded-lg" />
                  <div className="w-24 h-5 bg-gc-soft rounded" />
                </div>
              ))}
            </div>
          )}

          {/* 2. ERROR STATE */}
          {!loading && error && (
            <div role="alert" className="p-10 rounded-xl bg-gc-panel border border-gc-red/30 text-center space-y-3">
              <div className="w-14 h-14 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red flex items-center justify-center mx-auto">
                <AlertCircle size={26} />
              </div>
              <h3 className="font-extrabold text-gc-ink text-lg">Gagal Memuat Log Aktivitas</h3>
              <p className="text-sm text-gc-muted max-w-md mx-auto">{error}</p>
            </div>
          )}

          {/* 3. EMPTY STATE */}
          {!loading && !error && filteredLogs.length === 0 && (
            <div className="p-12 rounded-xl bg-gc-panel border border-gc-line text-center flex flex-col items-center gap-3">
              <img
                src="/gcnet/images/empty/empty-select-pc.png"
                alt="Belum ada aktivitas"
                width={96}
                height={96}
                className="w-24 h-24 object-contain"
              />
              <h3 className="font-extrabold text-gc-ink text-base">Belum Ada Aktivitas Tercatat</h3>
              <p className="text-xs sm:text-sm text-gc-muted font-medium max-w-md mx-auto">
                Tidak ada riwayat aktivitas yang cocok dengan kriteria filter saat ini.
              </p>
            </div>
          )}

          {/* 4. SUCCESS STATE: LOGS TABLE & LIST */}
          {!loading && !error && filteredLogs.length > 0 && (
            <div className="rounded-xl bg-gc-panel border border-gc-line overflow-hidden">
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto custom-card-scrollbar">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-gc-line text-gc-muted uppercase tracking-wider text-[11px] font-bold bg-gc-soft">
                      <th scope="col" className="py-3.5 pl-6 pr-4 w-[16%]">Waktu Eksekusi</th>
                      <th scope="col" className="py-3.5 px-4 w-[18%]">Operator / Staf</th>
                      <th scope="col" className="py-3.5 px-4 w-[18%]">Jenis Aksi</th>
                      <th scope="col" className="py-3.5 px-4 w-[16%]">Target</th>
                      <th scope="col" className="py-3.5 pr-6 pl-4 w-[32%]">Detail Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gc-line">
                    {filteredLogs.map((log) => {
                      const timeObj = new Date(log.timestamp);
                      const timeStr = timeObj.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                      const dateStr = timeObj.toLocaleDateString("id-ID", { day: "numeric", month: "short" });

                      return (
                        <tr key={log.id} className="hover:bg-gc-soft/50 transition-colors">
                          {/* Waktu */}
                          <td className="py-4 pl-6 pr-4 font-mono tabular-nums">
                            <div className="flex flex-col">
                              <span className="font-bold text-gc-ink text-sm">{timeStr} WIB</span>
                              <span className="text-xs text-gc-muted font-semibold mt-0.5">{dateStr}</span>
                            </div>
                          </td>

                          {/* Operator */}
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent text-sm font-extrabold shrink-0">
                                {log.operator.slice(0, 1).toUpperCase()}
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="font-bold text-gc-ink text-sm break-words">{log.operator}</span>
                                <span className="text-[11px] text-gc-muted uppercase tracking-wider font-bold">
                                  {log.role}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Aksi */}
                          <td className="py-4 px-4">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${getActionBadgeStyle(log.action)}`}>
                              {log.action.replace("Kasir", "Admin")}
                            </span>
                          </td>

                          {/* Target */}
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2 font-bold text-sm text-gc-ink">
                              {getTargetIcon(log.target)}
                              <span className="break-words">{log.target}</span>
                            </div>
                          </td>

                          {/* Detail */}
                          <td className="py-4 pr-6 pl-4 text-xs sm:text-sm text-gc-ink/90 font-medium leading-relaxed">
                            {log.details || "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View */}
              <div className="md:hidden divide-y divide-gc-line">
                {filteredLogs.map((log) => {
                  const timeObj = new Date(log.timestamp);
                  const timeStr = timeObj.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
                  const dateStr = timeObj.toLocaleDateString("id-ID", { day: "numeric", month: "short" });

                  return (
                    <div key={log.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent text-xs font-extrabold shrink-0">
                            {log.operator.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="flex flex-col">
                            <span className="font-bold text-gc-ink text-sm">{log.operator}</span>
                            <span className="text-[11px] text-gc-muted uppercase font-bold">{log.role}</span>
                          </div>
                        </div>
                        <span className="text-xs text-gc-muted tabular-nums font-mono font-bold">
                          {dateStr} • {timeStr} WIB
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold border ${getActionBadgeStyle(log.action)}`}>
                          {log.action.replace("Kasir", "Admin")}
                        </span>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gc-ink">
                          {getTargetIcon(log.target)}
                          <span>{log.target}</span>
                        </div>
                      </div>

                      {log.details && (
                        <p className="text-xs text-gc-ink/90 bg-gc-soft/60 p-3 rounded-lg border border-gc-line font-medium leading-relaxed">
                          {log.details}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      </div>
    </PinGuard>
  );
}
