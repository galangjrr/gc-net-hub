"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Clock,
  CheckCircle2,
  RefreshCw,
  X,
  Wrench,
  Users,
  Sparkles,
  ExternalLink,
  UserCheck,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, PC, Booking } from "@/lib/db";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";
import { formatCompactWait, billingStale, inQueue, queueTime } from "@/lib/booking-rules";
import { supabase } from "@/lib/supabase";

type FilterMode = "unbooked" | "all" | "booked";

interface EnrichedPc {
  pc: PC;
  isMaintenance: boolean;
  isOccupied: boolean;
  hasTimer: boolean;
  isExpired: boolean;
  isSoon: boolean;
  remainingMin: number;
  finishClock: string | null;
  queueBookings: Booking[];
  sortBucket: number;
}

function formatClockWib(iso: string): string | null {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d
      .toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      })
      .replace(".", ":");
  } catch {
    return null;
  }
}

export default function CompanionPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [selectedPcId, setSelectedPcId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("unbooked");
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [now, setNow] = useState<number>(() => Date.now());
  const [togglingMaint, setTogglingMaint] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDb(data);
      }
    } catch {
      // keep previous snapshot on transient network hiccup
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
    const poll = setInterval(() => {
      if (!document.hidden) loadData(true);
    }, 10000);
    const clock = setInterval(() => setNow(Date.now()), 15000);

    const channel = supabase
      .channel("companion-realtime-pcs")
      .on("postgres_changes", { event: "*", schema: "public", table: "pcs" }, () => {
        loadData(true);
      })
      .subscribe();

    return () => {
      clearInterval(poll);
      clearInterval(clock);
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const enrichedPcs = useMemo<EnrichedPc[]>(() => {
    const pcs = db?.pcs || [];
    const bookings = db?.bookings || [];

    return pcs
      .map((pc) => {
        const isMaintenance = pc.status === "maintenance";
        const hasTimer = Boolean(pc.expected_empty_time);
        const endMs = pc.expected_empty_time ? new Date(pc.expected_empty_time).getTime() : 0;
        const diff = hasTimer ? endMs - now : 0;
        const isExpired = !isMaintenance && hasTimer && diff <= 0;
        const remainingMin = !isMaintenance && hasTimer && diff > 0 ? Math.ceil(diff / 60000) : 0;
        const isOccupied = !isMaintenance && (pc.status === "occupied" || remainingMin > 0);
        const isSoon = isOccupied && (isExpired || (remainingMin > 0 && remainingMin <= 15));
        const finishClock =
          !isMaintenance && hasTimer && diff > 0 && pc.expected_empty_time
            ? formatClockWib(pc.expected_empty_time)
            : null;

        const queueBookings = bookings
          .filter((b) => b.pc_id === pc.id && inQueue(b))
          .sort((a, b) => {
            if (a.status === "active" && b.status !== "active") return -1;
            if (a.status !== "active" && b.status === "active") return 1;
            return queueTime(a) - queueTime(b);
          });

        // Priority buckets for 1-second floor scanning:
        // 0 = Free & unbooked, 1 = Occupied & unbooked (fastest first),
        // 2 = Free/Occupied & already booked (fastest first), 3 = Maintenance
        let sortBucket = 1;
        if (isMaintenance) sortBucket = 3;
        else if (queueBookings.length > 0) sortBucket = 2;
        else if (!isOccupied) sortBucket = 0;

        return {
          pc,
          isMaintenance,
          isOccupied,
          hasTimer,
          isExpired,
          isSoon,
          remainingMin,
          finishClock,
          queueBookings,
          sortBucket,
        };
      })
      .sort((a, b) => {
        if (a.sortBucket !== b.sortBucket) return a.sortBucket - b.sortBucket;
        if (a.remainingMin !== b.remainingMin) return a.remainingMin - b.remainingMin;
        return a.pc.name.localeCompare(b.pc.name, "id", { numeric: true });
      });
  }, [db, now]);

  const freeCount = enrichedPcs.filter((x) => !x.isMaintenance && !x.isOccupied).length;
  const unbookedCount = enrichedPcs.filter((x) => !x.isMaintenance && x.queueBookings.length === 0).length;
  const bookedCount = enrichedPcs.filter((x) => !x.isMaintenance && x.queueBookings.length > 0).length;
  const isStale = billingStale(db?.settings?.pc_synced_at, now);

  const visiblePcs = useMemo(() => {
    if (filterMode === "unbooked") {
      return enrichedPcs.filter((x) => !x.isMaintenance && x.queueBookings.length === 0);
    }
    if (filterMode === "booked") {
      return enrichedPcs.filter((x) => !x.isMaintenance && x.queueBookings.length > 0);
    }
    return enrichedPcs;
  }, [enrichedPcs, filterMode]);

  const selectedItem = useMemo(
    () => enrichedPcs.find((x) => x.pc.id === selectedPcId) || null,
    [enrichedPcs, selectedPcId]
  );

  const handleToggleMaintenance = async (item: EnrichedPc) => {
    if (togglingMaint) return;
    const nextStatus = item.isMaintenance ? "available" : "maintenance";
    setTogglingMaint(true);
    try {
      const res = await fetch("/api/pcs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.pc.id,
          status: nextStatus,
          ...(nextStatus === "maintenance" ? { expected_empty_time: null } : {}),
        }),
      });
      if (res.ok) {
        setToast(
          nextStatus === "maintenance"
            ? `${item.pc.name} ditandai Maintenance.`
            : `${item.pc.name} kembali aktif.`
        );
        setTimeout(() => setToast(null), 3000);
        await loadData(true);
      }
    } finally {
      setTogglingMaint(false);
    }
  };

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink pb-24 select-none">
        {/* Sticky Top App Bar */}
        <header className="sticky top-0 z-30 bg-gc-panel/95 backdrop-blur-md border-b border-gc-line px-4 py-3">
          <div className="max-w-2xl mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent shrink-0">
                  <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={18} />
                </div>
                <div className="min-w-0">
                  <h1 className="text-sm font-extrabold tracking-tight text-gc-ink flex items-center gap-2">
                    <span>GC HUB MOBILE</span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isStale
                          ? "bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/35"
                          : "bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isStale ? "bg-gc-postpay" : "bg-gc-prepay animate-pulse"
                        }`}
                      />
                      {isStale ? "Sync Off" : "Live"}
                    </span>
                  </h1>
                  <p className="text-[11px] text-gc-muted truncate">
                    Urut otomatis dari PC paling cepat kosong
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadData(false)}
                aria-label="Segarkan status PC"
                className="h-9 px-3 rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0"
              >
                <RefreshCw size={13} className={refreshing ? "animate-spin text-gc-accent" : ""} />
                <span>Refresh</span>
              </button>
            </div>

            {/* 3 Quick Counter Pills */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-gc-prepay-fill border border-gc-prepay/30 rounded-xl px-2.5 py-1.5 text-center">
                <span className="text-[10px] text-gc-prepay uppercase font-bold block">Kosong</span>
                <span className="text-base font-extrabold text-gc-prepay font-mono tabular-nums">
                  {freeCount}
                </span>
              </div>
              <div className="bg-gc-panel border border-gc-line rounded-xl px-2.5 py-1.5 text-center">
                <span className="text-[10px] text-gc-muted uppercase font-bold block">Belum Dibooking</span>
                <span className="text-base font-extrabold text-gc-accent font-mono tabular-nums">
                  {unbookedCount}
                </span>
              </div>
              <div className="bg-gc-postpay-fill border border-gc-postpay/30 rounded-xl px-2.5 py-1.5 text-center">
                <span className="text-[10px] text-gc-postpay uppercase font-bold block">Sudah Dibooking</span>
                <span className="text-base font-extrabold text-gc-postpay font-mono tabular-nums">
                  {bookedCount}
                </span>
              </div>
            </div>

            {/* 1-Thumb Filter Tabs */}
            <div role="tablist" aria-label="Filter status booking PC" className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-gc-soft border border-gc-line">
              {[
                { key: "unbooked" as FilterMode, label: `Belum Booking (${unbookedCount})` },
                { key: "all" as FilterMode, label: `Semua (${enrichedPcs.length})` },
                { key: "booked" as FilterMode, label: `Dibooking (${bookedCount})` },
              ].map((tab) => {
                const active = filterMode === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterMode(tab.key)}
                    className={`h-8 px-2 rounded-lg text-[11px] font-extrabold transition truncate ${
                      active
                        ? "bg-gc-accent text-gc-on-accent shadow-xs"
                        : "text-gc-muted hover:text-gc-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Toast Alert */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="max-w-2xl mx-auto px-4 mt-3"
            >
              <div
                role="status"
                className="bg-gc-prepay-fill border border-gc-prepay/40 text-gc-prepay px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2"
              >
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{toast}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main PC Grid */}
        <main className="max-w-2xl mx-auto px-4 mt-4 space-y-3">
          {!db ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-32 rounded-xl bg-gc-panel border border-gc-line animate-pulse" />
              ))}
            </div>
          ) : visiblePcs.length === 0 ? (
            <div className="bg-gc-panel border border-gc-line rounded-xl p-8 text-center flex flex-col items-center gap-2">
              <Sparkles size={24} className="text-gc-muted opacity-50" />
              <p className="text-sm font-bold text-gc-ink">
                {filterMode === "unbooked"
                  ? "Semua PC aktif sudah punya booking"
                  : filterMode === "booked"
                    ? "Belum ada PC yang dibooking"
                    : "Belum ada data PC"}
              </p>
              <p className="text-xs text-gc-muted">
                {filterMode === "unbooked"
                  ? "Cek tab Semua untuk melihat sisa waktu PC yang bisa masuk ronde berikutnya."
                  : "Unit PC akan muncul otomatis di sini."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {visiblePcs.map((item) => {
                const { pc, isMaintenance, isOccupied, isExpired, isSoon, remainingMin, finishClock, queueBookings } = item;
                const hasBooking = queueBookings.length > 0;
                const firstBooker = queueBookings[0]?.player_name;

                return (
                  <motion.div
                    key={pc.id}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setSelectedPcId(pc.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedPcId(pc.id);
                      }
                    }}
                    className={`relative p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between min-h-[132px] ${
                      isMaintenance
                        ? "bg-gc-soft/60 border-gc-line opacity-65"
                        : !isOccupied
                          ? "bg-gc-prepay-fill border-gc-prepay/50 shadow-xs"
                          : isSoon && !hasBooking
                            ? "bg-gc-panel border-gc-postpay/65 ring-1 ring-gc-postpay/30 shadow-xs"
                            : hasBooking
                              ? "bg-gc-panel border-gc-accent/40"
                              : "bg-gc-panel border-gc-line hover:border-gc-line-focus"
                    }`}
                  >
                    {/* Row 1: PC Name + Big Time Left */}
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-extrabold text-sm text-gc-ink tracking-tight leading-tight">
                        {pc.name}
                      </span>
                      <span
                        className={`font-mono tabular-nums text-sm font-extrabold leading-tight shrink-0 ${
                          isMaintenance
                            ? "text-gc-red text-xs"
                            : !isOccupied
                              ? "text-gc-prepay text-xs"
                              : isExpired
                                ? "text-gc-red animate-pulse text-xs"
                                : isSoon
                                  ? "text-gc-postpay"
                                  : "text-gc-ink"
                        }`}
                      >
                        {isMaintenance
                          ? "OFF"
                          : !isOccupied
                            ? "KOSONG"
                            : isExpired
                              ? "HABIS"
                              : remainingMin > 0
                                ? formatCompactWait(remainingMin)
                                : "AKTIF"}
                      </span>
                    </div>

                    {/* Row 2: Booking Status Pill (1-second glance!) */}
                    <div className="my-2">
                      {isMaintenance ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-red-soft border border-gc-red/30 text-gc-red text-[10px] font-bold">
                          <Wrench size={10} /> Maintenance
                        </span>
                      ) : hasBooking ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-postpay-fill border border-gc-postpay/35 text-gc-postpay text-[10px] font-extrabold">
                            <Users size={10} /> {queueBookings.length} Booking · Ronde {queueBookings.length + 1}
                          </span>
                          <p className="text-[11px] font-bold text-gc-ink truncate">
                            {firstBooker}
                            {queueBookings.length > 1 ? ` +${queueBookings.length - 1}` : ""}
                          </p>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-[10px] font-extrabold">
                          <CheckCircle2 size={10} /> Belum Dibooking
                        </span>
                      )}
                    </div>

                    {/* Row 3: Finish Clock or Hint */}
                    <div className="pt-1.5 border-t border-gc-line/70 flex items-center justify-between text-[10px] text-gc-muted font-semibold">
                      {isMaintenance ? (
                        <span>Tap untuk aktifkan</span>
                      ) : !isOccupied ? (
                        <span className="text-gc-prepay font-bold">Siap langsung main</span>
                      ) : finishClock ? (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock size={10} /> Selesai {finishClock} WIB
                        </span>
                      ) : (
                        <span>Sedang dipakai</span>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </main>

        {/* Bottom Sheet Detail & Quick Actions */}
        <AnimatePresence>
          {selectedItem && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedPcId(null)}
                className="fixed inset-0 bg-gc-ink/45 backdrop-blur-sm z-50"
              />

              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 26, stiffness: 320 }}
                className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-gc-panel border-t border-gc-line rounded-t-3xl p-5 z-50 max-h-[85vh] overflow-y-auto shadow-2xl text-gc-ink space-y-4"
              >
                <div className="w-12 h-1 bg-gc-line-focus rounded-full mx-auto" />

                {/* PC Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent">
                      <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={20} />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-gc-ink">{selectedItem.pc.name}</h3>
                      <p className="text-xs text-gc-muted font-semibold">
                        {selectedItem.isMaintenance
                          ? "Sedang Maintenance"
                          : !selectedItem.isOccupied
                            ? "PC Kosong — siap dipakai sekarang"
                            : selectedItem.remainingMin > 0
                              ? `Sisa ${formatCompactWait(selectedItem.remainingMin)}${selectedItem.finishClock ? ` · selesai ${selectedItem.finishClock} WIB` : ""}`
                              : "Sedang Aktif Main"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedPcId(null)}
                    aria-label="Tutup detail PC"
                    className="p-2 rounded-full bg-gc-soft text-gc-muted hover:text-gc-ink transition"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Queue Bookings on this PC */}
                <div className="rounded-xl bg-gc-soft/60 border border-gc-line p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-gc-muted">
                      Antrean Booking PC Ini
                    </span>
                    <span className="text-xs font-mono font-bold text-gc-ink">
                      {selectedItem.queueBookings.length} orang
                    </span>
                  </div>

                  {selectedItem.queueBookings.length === 0 ? (
                    <div className="py-2 text-xs font-semibold text-gc-prepay flex items-center gap-1.5">
                      <CheckCircle2 size={14} />
                      <span>Belum ada yang booking PC ini. Bisa langsung ditawarin ke tamu.</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedItem.queueBookings.map((b, idx) => {
                        const pkt = db?.pakets?.find((p) => p.id === b.paket_id);
                        return (
                          <div
                            key={b.id}
                            className="p-2.5 rounded-lg bg-gc-panel border border-gc-line flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-gc-accent/12 text-gc-accent text-[10px] font-mono font-extrabold">
                                  Ronde {idx + 1}
                                </span>
                                <span className="text-xs font-extrabold text-gc-ink truncate">
                                  {b.player_name}
                                </span>
                              </div>
                              <p className="text-[11px] text-gc-muted mt-0.5">
                                {pkt?.name || "Paket Billing"} ·{" "}
                                {b.payment_method === "online" ? "Lunas Online" : "Lunas Tunai"}
                              </p>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30 shrink-0">
                              {b.status === "active" ? "Urutan 1" : "Antre"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Operator Actions */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <Link
                    href="/data-booking"
                    onClick={() => setSelectedPcId(null)}
                    className="h-10 px-3 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <UserCheck size={14} />
                    <span>Kelola Antrean</span>
                    <ExternalLink size={12} />
                  </Link>

                  <button
                    type="button"
                    disabled={togglingMaint}
                    onClick={() => handleToggleMaintenance(selectedItem)}
                    className={`h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50 ${
                      selectedItem.isMaintenance
                        ? "bg-gc-prepay-fill border-gc-prepay/40 text-gc-prepay"
                        : "bg-gc-red-soft border-gc-red/35 text-gc-red"
                    }`}
                  >
                    <Wrench size={14} />
                    <span>{selectedItem.isMaintenance ? "Aktifkan PC" : "Set Maintenance"}</span>
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </PinGuard>
  );
}
