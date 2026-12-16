"use client";

import { useState, useEffect } from "react";
import { 
  Play, ArrowRightLeft, Lock, Unlock, RotateCw, Power, 
  Clock, CheckCircle2, RefreshCw, ChevronRight, X
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, PC } from "@/lib/db";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";
import { supabase } from "@/lib/supabase";

export default function CompanionPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [selectedPc, setSelectedPc] = useState<PC | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Form State for Open Session
  const [selectedPaketId, setSelectedPaketId] = useState<string>("");
  const [customPlayerName, setCustomPlayerName] = useState<string>("");
  const [customMinutes, setCustomMinutes] = useState<number>(60);
  const [targetMovePcId, setTargetMovePcId] = useState<string>("");

  const loadData = async () => {
    try {
      // no cache-buster: every companion PC shares the 2s edge cache of /api/data instead of each hitting Supabase
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDb(data);
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadData();
    // bookings are not readable with the public key, so booking changes arrive through this poll
    const interval = setInterval(() => { if (!document.hidden) loadData(); }, 15000);

    const channel = supabase
      .channel("companion-realtime-pcs")
      .on("postgres_changes", { event: "*", schema: "public", table: "pcs" }, () => {
        loadData();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, []);

  // Set default package selection when pakets load
  useEffect(() => {
    if (db?.pakets && db.pakets.length > 0 && !selectedPaketId) {
      setSelectedPaketId(db.pakets[0].id);
    }
  }, [db?.pakets]);

  // Keep selected PC data fresh
  useEffect(() => {
    if (selectedPc && db?.pcs) {
      const updated = db.pcs.find((p) => p.id === selectedPc.id);
      if (updated) setSelectedPc(updated);
    }
  }, [db?.pcs]);

  const sendRemoteCommand = async (workstationId: string, command: string, payload: any = {}) => {
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await fetch("/api/remote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workstation_id: workstationId,
          command,
          payload
        })
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Perintah [${command}] berhasil dikirim ke ${workstationId}!`);
        await loadData();
      } else {
        setActionMessage(`Gagal: ${data.error || "Terjadi kesalahan"}`);
      }
    } catch (err: any) {
      setActionMessage(`Error: ${err?.message || "Gagal konek ke server"}`);
    } finally {
      setLoading(false);
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // 1. Action: Buka Billing (Start Session)
  const handleStartSession = async () => {
    if (!selectedPc) return;
    const paket = db?.pakets.find((p) => p.id === selectedPaketId);
    const durMin = paket?.duration_minutes || customMinutes || 60;
    const price = paket?.price || 4000;
    const pName = paket?.name || `${durMin} Menit`;
    const player = customPlayerName.trim() || `Pelanggan-${selectedPc.name}`;

    await sendRemoteCommand(selectedPc.id, "start_session", {
      username: player,
      player_name: player,
      durationMinutes: durMin,
      price,
      packageName: pName
    });

    setCustomPlayerName("");
    setSelectedPc(null);
  };

  // 2. Action: Tambah Jam (Extend / Stack Package)
  const handleAddTime = async (minutes: number, price: number, name: string) => {
    if (!selectedPc) return;
    await sendRemoteCommand(selectedPc.id, "add_time", {
      durationMinutes: minutes,
      price,
      packageName: name
    });
    setSelectedPc(null);
  };

  // 3. Action: Pindah PC (Move Station)
  const handleMovePc = async () => {
    if (!selectedPc || !targetMovePcId) return;
    await sendRemoteCommand(selectedPc.id, "move_station", {
      target_pc_id: targetMovePcId
    });
    setTargetMovePcId("");
    setSelectedPc(null);
  };

  const pcs = db?.pcs || [];
  const activePcsCount = pcs.filter((p: any) => p.status === "occupied" || (p.expected_empty_time && new Date(p.expected_empty_time).getTime() > Date.now())).length;
  const availablePcsCount = pcs.length - activePcsCount;

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink pb-24 select-none">
        
        {/* Top Floating App Bar */}
        <header className="sticky top-0 z-40 bg-gc-panel/95 backdrop-blur-md border-b border-gc-line px-4 py-3">
          <div className="max-w-md mx-auto flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent shrink-0">
                <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={18} />
              </div>
              <div>
                <h1 className="text-sm font-extrabold tracking-tight text-gc-ink flex items-center gap-1.5">
                  GC HUB MOBILE
                  <span className="w-2 h-2 rounded-full bg-gc-prepay animate-pulse" />
                </h1>
                <p className="text-[11px] text-gc-muted">Monitoring &amp; Kontrol PC Warnet</p>
              </div>
            </div>

            <button 
              type="button"
              onClick={loadData}
              aria-label="Segarkan status PC"
              className="p-2 rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-muted hover:text-gc-ink border border-gc-line transition"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-gc-accent" : ""} />
            </button>
          </div>

          {/* Quick Counter Pills */}
          <div className="max-w-md mx-auto grid grid-cols-3 gap-2 mt-3">
            <div className="bg-gc-soft border border-gc-line rounded-xl px-3 py-1.5 text-center">
              <span className="text-[10px] text-gc-muted uppercase font-bold">Total PC</span>
              <div className="text-base font-extrabold text-gc-ink font-mono tabular-nums">{pcs.length}</div>
            </div>
            <div className="bg-gc-prepay-fill border border-gc-prepay/30 rounded-xl px-3 py-1.5 text-center">
              <span className="text-[10px] text-gc-prepay uppercase font-bold">Aktif</span>
              <div className="text-base font-extrabold text-gc-prepay font-mono tabular-nums">{activePcsCount}</div>
            </div>
            <div className="bg-gc-panel border border-gc-line rounded-xl px-3 py-1.5 text-center">
              <span className="text-[10px] text-gc-muted uppercase font-bold">Tersedia</span>
              <div className="text-base font-extrabold text-gc-accent font-mono tabular-nums">{availablePcsCount}</div>
            </div>
          </div>
        </header>

        {/* Global Toast Alert */}
        <AnimatePresence>
          {actionMessage && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-md mx-auto px-4 mt-3"
            >
              <div role="status" className="bg-gc-prepay-fill border border-gc-prepay/40 text-gc-prepay px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{actionMessage}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Area: Pure PC Cards Grid */}
        <main className="max-w-md mx-auto px-4 mt-4 space-y-3">
          {/* Polishing Notice Banner */}
          <div className="bg-gc-postpay-fill border border-gc-postpay/35 rounded-xl p-3 flex items-start gap-2.5">
            <div className="w-2 h-2 rounded-full bg-gc-postpay mt-1.5 shrink-0 animate-ping" />
            <div>
              <div className="text-xs font-extrabold text-gc-postpay flex items-center gap-1.5">
                Under Development
              </div>
              <p className="text-[11px] text-gc-ink/85 leading-snug mt-0.5">
                Halaman ini akan aktif otomatis setelah software <b>GC Hub Billing</b> dirilis.
              </p>
            </div>
          </div>

          {pcs.length === 0 ? (
            <div className="bg-gc-panel border border-gc-line rounded-xl p-8 text-center flex flex-col items-center gap-2.5">
              <img
                src="/gcnet/images/empty/empty-no-pc.png"
                alt="Belum ada unit PC"
                width={92}
                height={92}
                className="w-[92px] h-[92px] object-contain"
              />
              <p className="text-sm font-bold text-gc-ink">Belum ada unit PC terdaftar</p>
              <p className="text-xs text-gc-muted">Tambahkan unit PC di halaman Data PC terlebih dahulu.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {pcs.map((pc: any) => {
                const now = Date.now();
                const hasTimer = Boolean(pc.expected_empty_time);
                const diff = pc.expected_empty_time ? new Date(pc.expected_empty_time).getTime() - now : 0;
                const isExpired = hasTimer && diff <= 0;
                const isWarning = hasTimer && diff > 0 && diff <= 10 * 60 * 1000;
                const isOccupied = pc.status === "occupied" || hasTimer;
                const isMaintenance = pc.status === "maintenance";

                let remainingMin = 0;
                if (hasTimer && diff > 0) {
                  remainingMin = Math.ceil(diff / 60000);
                }
                const hh = String(Math.floor(remainingMin / 60)).padStart(2, "0");
                const mm = String(remainingMin % 60).padStart(2, "0");
                const gcbTimeLabel = `${hh}:${mm}`;

                return (
                  <motion.div
                    key={pc.id}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setSelectedPc(pc)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedPc(pc);
                      }
                    }}
                    className={`relative p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between min-h-[115px] ${
                      isExpired
                        ? "bg-gc-red-soft border-gc-red/60"
                        : isWarning
                        ? "bg-gc-postpay-fill border-gc-postpay/60"
                        : isOccupied
                        ? "bg-gc-prepay-fill border-gc-prepay/45"
                        : isMaintenance
                        ? "bg-gc-postpay-fill border-gc-postpay/40"
                        : "bg-gc-panel border-gc-line hover:border-gc-line-focus"
                    }`}
                  >
                    {/* Header: PC ID & Status Dot */}
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-gc-ink tracking-tight">{pc.name}</span>
                      <span className={`w-2.5 h-2.5 rounded-full ${
                        isExpired
                          ? "bg-gc-red animate-pulse"
                          : isWarning
                          ? "bg-gc-postpay animate-ping"
                          : isOccupied 
                          ? "bg-gc-prepay" 
                          : isMaintenance 
                          ? "bg-gc-postpay" 
                          : "bg-gc-line-focus"
                      }`} />
                    </div>

                    {/* Middle: User or Status */}
                    <div className="my-1.5">
                      {isOccupied ? (
                        <div>
                          <div className={`text-[11px] font-bold truncate ${
                            isExpired ? "text-gc-red" : isWarning ? "text-gc-postpay" : "text-gc-prepay"
                          }`}>
                            {pc.player_name || (isExpired ? "Waktu Habis" : "Sedang Bermain")}
                          </div>
                          <div className="text-[10px] text-gc-muted truncate">
                            {pc.paket_name || "Paket Billing"}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-gc-muted font-semibold flex items-center gap-1">
                          <Unlock size={12} /> Tersedia
                        </div>
                      )}
                    </div>

                    {/* Footer: Timer or Action Hint */}
                    <div className="pt-1.5 border-t border-gc-line/70 flex items-center justify-between text-[10px]">
                      {isExpired ? (
                        <div className="flex items-center gap-1 text-gc-red font-bold font-mono tabular-nums animate-pulse">
                          <Clock size={11} /> Waktu Habis
                        </div>
                      ) : isWarning ? (
                        <div className="flex items-center gap-1 text-gc-postpay font-bold font-mono tabular-nums">
                          <Clock size={11} className="animate-spin" /> {gcbTimeLabel} tersisa
                        </div>
                      ) : isOccupied ? (
                        <div className="flex items-center gap-1 text-gc-prepay font-bold font-mono tabular-nums">
                          <Clock size={11} /> {remainingMin > 0 ? `${gcbTimeLabel} tersisa` : "Aktif"}
                        </div>
                      ) : (
                        <div className="text-gc-accent font-bold flex items-center gap-0.5">
                          Tap untuk buka <ChevronRight size={12} />
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </main>

        {/* BOTTOM SHEET DRAWER PC ACTION MODAL */}
        <AnimatePresence>
          {selectedPc && (
            <>
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedPc(null)}
                className="fixed inset-0 bg-gc-ink/45 backdrop-blur-sm z-50"
              />

              {/* Bottom Sheet Modal */}
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-gc-panel border-t border-gc-line rounded-t-3xl p-5 z-50 max-h-[85vh] overflow-y-auto shadow-2xl text-gc-ink"
              >
                {/* Drag Handle */}
                <div className="w-12 h-1 bg-gc-line-focus rounded-full mx-auto mb-4" />

                {/* PC Header */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent font-bold">
                      <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={20} />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-gc-ink">{selectedPc.name}</h3>
                      <p className="text-xs text-gc-muted flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${selectedPc.status === "occupied" ? "bg-gc-prepay" : "bg-gc-line-focus"}`} />
                        {selectedPc.status === "occupied" ? "Sedang Aktif Main" : "PC Tersedia Standby"}
                      </p>
                    </div>
                  </div>

                  <button 
                    type="button"
                    onClick={() => setSelectedPc(null)}
                    aria-label="Tutup panel PC"
                    className="p-2 rounded-full bg-gc-soft text-gc-muted hover:text-gc-ink transition"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* SCENARIO A: PC KOSONG -> BUKA BILLING SEKARANG */}
                {selectedPc.status !== "occupied" ? (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-gc-muted mb-1.5 block">
                        Pilih Paket Tarif
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(db?.pakets || []).map((pkt) => (
                          <button
                            key={pkt.id}
                            type="button"
                            onClick={() => setSelectedPaketId(pkt.id)}
                            className={`p-3 rounded-xl border text-left transition ${
                              selectedPaketId === pkt.id
                                ? "bg-gc-accent/12 border-gc-accent text-gc-ink"
                                : "bg-gc-soft/50 border-gc-line text-gc-ink hover:border-gc-line-focus"
                            }`}
                          >
                            <div className="font-bold text-xs">{pkt.name}</div>
                            <div className="text-[11px] text-gc-accent font-extrabold font-mono tabular-nums mt-0.5">
                              Rp {pkt.price.toLocaleString("id-ID")}
                            </div>
                            <div className="text-[11px] text-gc-muted font-medium font-mono tabular-nums mt-0.5">
                              {pkt.duration_minutes ? `${pkt.duration_minutes} Menit` : "Paket Malam"}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted mb-1.5 block">
                        Nama Pemain Opsional
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Galang atau Budi"
                        value={customPlayerName}
                        onChange={(e) => setCustomPlayerName(e.target.value)}
                        className="w-full bg-gc-soft/60 border border-gc-line rounded-xl px-3.5 py-2.5 text-sm text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleStartSession}
                      disabled={loading}
                      className="w-full py-3 bg-gc-accent hover:bg-gc-accent-hover active:scale-[0.98] text-gc-on-accent font-bold rounded-xl transition flex items-center justify-center gap-2 text-sm disabled:opacity-50"
                    >
                      <Play size={16} className="fill-current" />
                      Buka Billing Sekarang
                    </button>
                  </div>
                ) : (
                  /* SCENARIO B: PC AKTIF -> TAMBAH WAKTU, PINDAH PC, KONTROL */
                  <div className="space-y-4">
                    
                    {/* Quick Add Time */}
                    <div>
                      <label className="text-xs font-bold text-gc-muted mb-1.5 block">
                        Tambah Waktu Cepat Stacking
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddTime(60, 4000, "Tambah 1 Jam")}
                          className="py-2.5 bg-gc-soft hover:bg-gc-hover border border-gc-line rounded-xl text-center transition"
                        >
                          <div className="text-xs font-bold text-gc-ink">+1 Jam</div>
                          <div className="text-[10px] text-gc-accent font-mono tabular-nums font-bold">Rp 4.000</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddTime(120, 7000, "Tambah 2 Jam")}
                          className="py-2.5 bg-gc-soft hover:bg-gc-hover border border-gc-line rounded-xl text-center transition"
                        >
                          <div className="text-xs font-bold text-gc-ink">+2 Jam</div>
                          <div className="text-[10px] text-gc-accent font-mono tabular-nums font-bold">Rp 7.000</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddTime(180, 10000, "Tambah 3 Jam")}
                          className="py-2.5 bg-gc-soft hover:bg-gc-hover border border-gc-line rounded-xl text-center transition"
                        >
                          <div className="text-xs font-bold text-gc-ink">+3 Jam</div>
                          <div className="text-[10px] text-gc-accent font-mono tabular-nums font-bold">Rp 10.000</div>
                        </button>
                      </div>
                    </div>

                    {/* Move Station */}
                    <div className="p-3 bg-gc-soft/60 border border-gc-line rounded-xl">
                      <label className="text-xs font-bold text-gc-ink mb-2 flex items-center gap-1.5">
                        <ArrowRightLeft size={13} className="text-gc-accent" /> Pindahkan Pemain ke PC Lain
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={targetMovePcId}
                          onChange={(e) => setTargetMovePcId(e.target.value)}
                          className="flex-1 bg-gc-panel border border-gc-line rounded-lg px-2.5 py-1.5 text-xs text-gc-ink focus:outline-none focus:border-gc-accent"
                        >
                          <option value="">-- Pilih PC Tujuan --</option>
                          {pcs.filter((p: any) => p.id !== selectedPc.id && p.status !== "occupied").map((p: any) => (
                            <option key={p.id} value={p.id}>
                              {p.name} Tersedia
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleMovePc}
                          disabled={!targetMovePcId || loading}
                          className="px-3.5 py-1.5 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-xs rounded-lg transition disabled:opacity-50"
                        >
                          Pindah
                        </button>
                      </div>
                    </div>

                    {/* Remote Power & Lock Controls */}
                    <div>
                      <label className="text-xs font-bold text-gc-muted mb-1.5 block">
                        Kontrol Cepat PC
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => sendRemoteCommand(selectedPc.id, "lock")}
                          className="py-2.5 px-3 bg-gc-postpay-fill hover:opacity-90 border border-gc-postpay/35 rounded-xl text-gc-postpay text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <Lock size={14} /> Kunci AFK
                        </button>
                        <button
                          type="button"
                          onClick={() => sendRemoteCommand(selectedPc.id, "unlock")}
                          className="py-2.5 px-3 bg-gc-prepay-fill hover:opacity-90 border border-gc-prepay/35 rounded-xl text-gc-prepay text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <Unlock size={14} /> Buka Kunci
                        </button>
                        <button
                          type="button"
                          onClick={() => sendRemoteCommand(selectedPc.id, "restart")}
                          className="py-2.5 px-3 bg-gc-soft hover:bg-gc-hover border border-gc-line rounded-xl text-gc-ink text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <RotateCw size={14} /> Restart PC
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Yakin ingin menghentikan billing ${selectedPc.name} sekarang?`)) {
                              sendRemoteCommand(selectedPc.id, "stop_session");
                              setSelectedPc(null);
                            }
                          }}
                          className="py-2.5 px-3 bg-gc-red-soft hover:bg-gc-red hover:text-gc-on-accent border border-gc-red/35 rounded-xl text-gc-red text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <Power size={14} /> Hentikan Sesi
                        </button>
                      </div>
                    </div>

                  </div>
                )}
              </motion.div>
            </>
          )}
        </AnimatePresence>

      </div>
    </PinGuard>
  );
}
