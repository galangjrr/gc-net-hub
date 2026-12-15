"use client";

import { motion } from "motion/react";
import GcIcon from "@/components/gc-icon";

/* ── Mock Data — 10 PC with mixed status ── */
const MOCK_PCS = Array.from({ length: 10 }, (_, i) => {
  const occupied = [0, 2, 5, 7, 9].includes(i);
  return {
    id: i + 1,
    name: `PC ${String(i + 1).padStart(2, "0")}`,
    status: occupied ? "occupied" : "available",
    player: occupied ? ["Raffi", "Budi", "Sari", "Dian", "Eka"][Math.floor(i / 2)] : null,
    paket: occupied ? ["Sultan 5 Jam", "Begadang 10 Jam", "Personal 3 Jam", "Sultan 5 Jam", "Begadang 10 Jam"][Math.floor(i / 2)] : null,
    time_left: occupied ? `${(i % 3) + 1}:${String((i * 15) % 60).padStart(2, "0")}:00` : null,
    started_at: occupied ? `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:30` : null,
  };
});

const EASE = [0.16, 1, 0.3, 1] as const;

export default function StatusPage() {
  const availableCount = MOCK_PCS.filter((p) => p.status === "available").length;
  const occupiedCount = MOCK_PCS.filter((p) => p.status === "occupied").length;

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Header */}
        <header className="flex items-center gap-3.5 pb-6 mb-8 border-b border-gc-line">
          <div className="w-11 h-11 rounded-xl bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
            <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={22} />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gc-ink">
              Status Lengkap
            </h1>
            <p className="text-sm text-gc-muted font-medium mt-0.5">
              Data realtime semua PC di warnet.
            </p>
          </div>
        </header>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
          <div className="bg-gc-panel border border-gc-line rounded-xl p-4">
            <div className="text-xs text-gc-muted font-bold uppercase tracking-wider mb-2">Total PC</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums tracking-tight text-gc-ink">
              {MOCK_PCS.length}
            </div>
          </div>
          <div className="bg-gc-panel border border-gc-line rounded-xl p-4">
            <div className="text-xs text-gc-muted font-bold uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-gc-prepay" />
              <span>Tersedia</span>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums tracking-tight text-gc-prepay">
              {availableCount}
            </div>
          </div>
          <div className="bg-gc-panel border border-gc-line rounded-xl p-4">
            <div className="text-xs text-gc-muted font-bold uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-gc-postpay" />
              <span>Dipakai</span>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums tracking-tight text-gc-postpay">
              {occupiedCount}
            </div>
          </div>
        </div>

        {/* Table / Empty State */}
        {MOCK_PCS.length === 0 ? (
          <div className="rounded-xl bg-gc-panel border border-gc-line p-10 text-center flex flex-col items-center">
            <img
              src="/gcnet/images/empty/empty-no-pc.png"
              alt="Tidak ada data PC"
              width={112}
              height={112}
              className="w-28 h-28 object-contain mb-3"
            />
            <p className="text-sm font-bold text-gc-ink">Belum ada unit PC yang terdaftar.</p>
            <p className="text-xs text-gc-muted mt-1">Status perangkat akan tampil otomatis saat tersedia.</p>
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE }}
            className="bg-gc-panel border border-gc-line rounded-xl overflow-hidden"
          >
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gc-line bg-gc-soft/60 text-xs text-gc-muted font-bold uppercase tracking-wider">
                    <th className="px-5 py-3.5">PC</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Player</th>
                    <th className="px-5 py-3.5">Paket</th>
                    <th className="px-5 py-3.5">Mulai</th>
                    <th className="px-5 py-3.5">Sisa Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {MOCK_PCS.map((pc, i) => (
                    <motion.tr
                      key={pc.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className="border-b border-gc-line last:border-b-0 hover:bg-gc-hover/50 transition-colors"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <GcIcon
                            src="/gcnet/icons/nav/nav-komputer.svg"
                            size={16}
                            className={pc.status === "available" ? "text-gc-prepay" : "text-gc-accent"}
                          />
                          <span className="font-mono font-bold tracking-tight text-sm text-gc-ink">{pc.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {pc.status === "available" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gc-prepay bg-gc-prepay-fill border border-gc-prepay/25 px-2.5 py-1 rounded-lg">
                            <span className="w-1.5 h-1.5 rounded-full bg-gc-prepay" />
                            Tersedia
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gc-postpay bg-gc-postpay-fill border border-gc-postpay/25 px-2.5 py-1 rounded-lg">
                            <span className="w-1.5 h-1.5 rounded-full bg-gc-postpay" />
                            Dipakai
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {pc.player ? (
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-gc-ink">
                            <GcIcon src="/gcnet/icons/nav/nav-account.svg" size={14} className="text-gc-muted" />
                            {pc.player}
                          </div>
                        ) : (
                          <span className="text-gc-muted">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-sm text-gc-ink font-medium">
                        {pc.paket || <span className="text-gc-muted">—</span>}
                      </td>
                      <td className="px-5 py-4 text-sm font-mono tabular-nums text-gc-muted font-medium">
                        {pc.started_at || <span>—</span>}
                      </td>
                      <td className="px-5 py-4">
                        {pc.time_left ? (
                          <div className="flex items-center gap-1.5 text-sm font-mono tabular-nums font-bold text-gc-postpay">
                            <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={14} />
                            {pc.time_left}
                          </div>
                        ) : (
                          <span className="text-gc-muted">—</span>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-gc-line">
              {MOCK_PCS.map((pc) => (
                <div key={pc.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center shrink-0">
                      <GcIcon
                        src="/gcnet/icons/nav/nav-komputer.svg"
                        size={18}
                        className={pc.status === "available" ? "text-gc-prepay" : "text-gc-accent"}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono tracking-tight text-sm font-bold text-gc-ink">{pc.name}</div>
                      {pc.player && <div className="text-xs text-gc-muted font-medium truncate">{pc.player}</div>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {pc.status === "available" ? (
                      <span className="text-xs font-bold text-gc-prepay bg-gc-prepay-fill border border-gc-prepay/25 px-2.5 py-1 rounded-lg">
                        Tersedia
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-gc-postpay bg-gc-postpay-fill border border-gc-postpay/25 px-2.5 py-1 rounded-lg">
                        <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={12} />
                        {pc.time_left}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
