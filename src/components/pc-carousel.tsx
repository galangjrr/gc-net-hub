"use client";

import { useState } from "react";
import { ArrowRight, ChevronDown, Cpu, Gamepad2, Monitor, Zap } from "lucide-react";
import type { PC } from "@/lib/db";
import { formatCompactWait } from "@/lib/booking-rules";

interface PCCarouselProps {
  pcs: PC[];
  waits?: Record<string, number | null>;
  stale?: boolean;
  onSelectPc?: (pcId: string) => void;
}

export default function PCCarousel({ pcs, waits = {}, stale = false, onSelectPc }: PCCarouselProps) {
  const [filter, setFilter] = useState<"all" | "free">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!pcs || pcs.length === 0) {
    return (
      <div className="rounded-2xl border border-gc-line bg-gc-panel p-8 text-center flex flex-col items-center gap-2">
        <img
          src="/gcnet/images/empty/empty-no-pc.png"
          alt=""
          width={104}
          height={104}
          className="w-24 h-24 object-contain"
        />
        <p className="text-sm font-bold text-gc-ink">Data unit PC belum tersedia.</p>
      </div>
    );
  }

  const sortedPcs = [...pcs].sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }));

  const isPcFree = (pc: PC) => {
    const w = waits[pc.id];
    if (pc.status === "maintenance" || w === null) return false;
    return w === 0 || (w === undefined && pc.status === "available");
  };

  const freeCount = sortedPcs.filter(isPcFree).length;
  const visiblePcs = filter === "free" ? sortedPcs.filter(isPcFree) : sortedPcs;

  return (
    <div className="px-4 sm:px-6 space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-gc-soft border border-gc-line" role="tablist" aria-label="Filter ketersediaan PC">
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            onClick={() => setFilter("all")}
            className={`h-10 sm:h-8 px-3.5 rounded-lg text-xs font-bold transition ${
              filter === "all"
                ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
            }`}
          >
            Semua {sortedPcs.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "free"}
            onClick={() => setFilter("free")}
            className={`h-10 sm:h-8 px-3.5 rounded-lg text-xs font-bold transition ${
              filter === "free"
                ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
            }`}
          >
            Kosong {freeCount}
          </button>
        </div>

        {stale && (
          <span className="text-xs text-gc-postpay font-bold">
            Estimasi timer billing sedang sinkronisasi ulang
          </span>
        )}
      </div>

      {/* Scannable PC Grid */}
      {visiblePcs.length === 0 ? (
        <div className="rounded-2xl border border-gc-line bg-gc-panel p-8 text-center flex flex-col items-center gap-2">
          <img
            src="/gcnet/images/empty/empty-no-pc.png"
            alt=""
            width={104}
            height={104}
            className="w-24 h-24 object-contain"
          />
          <p className="text-sm font-extrabold text-gc-ink">Semua unit PC sedang dipakai saat ini.</p>
          <p className="text-xs text-gc-muted">Kamu tetap bisa melihat semua unit dan masuk antrean lebih dulu.</p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-2 h-9 px-4 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-hover text-xs font-bold text-gc-ink transition"
          >
            Tampilkan Semua Unit
          </button>
        </div>
      ) : (
        <div className="flex items-start overflow-x-auto snap-x snap-mandatory scroll-px-4 -mx-4 px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible sm:grid sm:items-stretch sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {visiblePcs.map((pc) => {
            const s = pc.specs || {
              cpu: "-",
              gpu: "-",
              monitor: "-",
              ram: "-",
              storage: "-",
              mainboard: "-",
              keyboard: "-",
              mouse: "-",
              headset: "-",
            };
            const wait = waits[pc.id];
            const isMaint = pc.status === "maintenance" || wait === null;
            const isFree = isPcFree(pc);
            const isExpanded = expandedId === pc.id;

            return (
              <article
                key={pc.id}
                className="w-[84%] shrink-0 snap-start sm:w-auto rounded-2xl border border-gc-line bg-gc-panel hover:border-gc-line-focus p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors shadow-2xs"
              >
                <div>
                  {/* Header: PC Name + Live Status */}
                  <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-gc-line">
                    <div className="min-w-0">
                      <h3 className="font-mono text-base font-extrabold text-gc-ink tracking-tight truncate">
                        {pc.name}
                      </h3>
                      <p className="text-xs text-gc-accent font-bold mt-0.5 sm:truncate" title={s.monitor}>
                        {s.monitor || "-"}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-xs font-bold shrink-0 ${
                        isFree
                          ? "border-gc-prepay/35 bg-gc-prepay-fill text-gc-prepay"
                          : isMaint
                            ? "border-gc-red/35 bg-gc-red-soft text-gc-red"
                            : "border-gc-postpay/35 bg-gc-postpay-fill text-gc-postpay"
                      }`}
                    >
                      {isMaint ? "Maintenance" : isFree ? "Kosong" : typeof wait === "number" && wait > 0 ? `${formatCompactWait(wait)} lagi` : "Aktif"}
                    </span>
                  </div>

                  {/* Core Specs */}
                  <dl className="mt-3.5 space-y-2 text-xs">
                    <div className="flex items-start gap-2">
                      <Cpu size={14} className="text-gc-muted mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="sr-only">Processor</dt>
                        <dd className="text-gc-ink font-semibold sm:truncate" title={s.cpu}>{s.cpu || "-"}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Gamepad2 size={14} className="text-gc-muted mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="sr-only">Graphics</dt>
                        <dd className="text-gc-ink font-semibold sm:truncate" title={s.gpu}>{s.gpu || "-"}</dd>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Zap size={14} className="text-gc-muted mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="sr-only">RAM</dt>
                        <dd className="text-gc-muted font-semibold truncate">{s.ram || "-"}</dd>
                      </div>
                    </div>
                  </dl>

                  {/* Progressive Disclosure: Peripheral Details */}
                  {isExpanded && (
                    <dl className="mt-3.5 pt-3.5 border-t border-gc-line space-y-1.5 text-xs">
                      <div className="flex justify-between gap-3">
                        <dt className="text-gc-muted shrink-0">Mainboard</dt>
                        <dd className="text-gc-ink font-semibold text-right truncate">{s.mainboard || "-"}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-gc-muted shrink-0">Keyboard</dt>
                        <dd className="text-gc-ink font-semibold text-right truncate">{s.keyboard || "-"}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-gc-muted shrink-0">Mouse</dt>
                        <dd className="text-gc-ink font-semibold text-right truncate">{s.mouse || "-"}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-gc-muted shrink-0">Headset</dt>
                        <dd className="text-gc-ink font-semibold text-right truncate">{s.headset || "-"}</dd>
                      </div>
                    </dl>
                  )}
                </div>

                {/* Actions */}
                <div className="pt-3 border-t border-gc-line flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : pc.id)}
                    className="h-11 sm:h-9 px-2.5 rounded-lg text-xs font-bold text-gc-muted hover:text-gc-ink hover:bg-gc-soft inline-flex items-center gap-1 transition"
                  >
                    <Monitor size={13} aria-hidden="true" />
                    {isExpanded ? "Tutup" : "Detail"}
                    <ChevronDown size={13} className={`transition-transform ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>

                  {!isMaint && onSelectPc && (
                    <button
                      type="button"
                      onClick={() => onSelectPc(pc.id)}
                      className="h-11 sm:h-9 px-4 sm:px-3.5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm sm:text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-[0.98]"
                    >
                      Booking <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
