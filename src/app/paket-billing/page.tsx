"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { 
  Plus, Pencil, Trash2, Sliders, X, Check, 
  Clock, Sparkles, Zap, Search, Calendar, ChevronDown, CheckCircle2, Calculator
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, Paket } from "@/lib/db";
import GcIcon from "@/components/gc-icon";
import HubLockNotice from "@/components/hub-lock-notice";
import PricingDecisionHelper from "@/components/pricing-decision-helper";

const ALL_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function PaketBillingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageView, setPageView] = useState<'katalog' | 'simulasi'>(tabParam === "simulasi" ? "simulasi" : "katalog");

  useEffect(() => {
    setPageView(tabParam === "simulasi" ? "simulasi" : "katalog");
  }, [tabParam]);

  const switchPageView = (next: 'katalog' | 'simulasi') => {
    setPageView(next);
    if (next === "simulasi") setShowAddForm(false);
    router.replace(next === "simulasi" ? "/paket-billing?tab=simulasi" : "/paket-billing", { scroll: false });
  };
  const [activeTab, setActiveTab] = useState<'all' | 'jam' | 'uang_pas' | 'spesial'>('all');
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  // Form State Tambah Paket
  const [newCategory, setNewCategory] = useState<'jam' | 'uang_pas' | 'spesial'>('jam');
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newDuration, setNewDuration] = useState("60");
  const [newStartTime, setNewStartTime] = useState("22:00");
  const [newEndTime, setNewEndTime] = useState("04:00");
  const [newDays, setNewDays] = useState<string[]>(ALL_DAYS);

  // Edit State
  const [editingPaket, setEditingPaket] = useState<Paket | null>(null);
  const [editCategory, setEditCategory] = useState<'jam' | 'uang_pas' | 'spesial'>('jam');
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDuration, setEditDuration] = useState("");
  const [editStartTime, setEditStartTime] = useState("");
  const [editEndTime, setEditEndTime] = useState("");
  const [editDays, setEditDays] = useState<string[]>(ALL_DAYS);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      const data = await res.json();
      setDb(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const getPaketType = (p: Paket): 'jam' | 'uang_pas' | 'spesial' => {
    if (p.fixed_start_time) return 'spesial';
    if (p.duration_minutes && p.duration_minutes % 60 === 0 && !p.name.toLowerCase().startsWith("paket ")) {
      return 'jam';
    }
    if (p.name.endsWith(" Jam")) return 'jam';
    return 'uang_pas';
  };

  const formatDurationText = (mins?: number) => {
    if (!mins) return "-";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h} Jam ${m} Menit`;
    if (h > 0) return `${h} Jam`;
    return `${m} Menit`;
  };

  // Filter Data
  const paketsWithMeta = useMemo(() => {
    if (!db?.pakets) return [];
    return db.pakets.map(p => ({
      ...p,
      type: getPaketType(p),
    }));
  }, [db?.pakets]);

  const filteredPakets = useMemo(() => {
    return paketsWithMeta.filter(p => {
      // Tab filter
      if (activeTab !== 'all' && p.type !== activeTab) return false;
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = p.name.toLowerCase().includes(q);
        const matchPrice = p.price.toString().includes(q);
        const matchTime = p.fixed_start_time ? `${p.fixed_start_time}-${p.fixed_end_time}`.includes(q) : false;
        return matchName || matchPrice || matchTime;
      }
      return true;
    });
  }, [paketsWithMeta, activeTab, searchQuery]);

  // Counts
  const counts = useMemo(() => {
    const jam = paketsWithMeta.filter(p => p.type === 'jam').length;
    const uang_pas = paketsWithMeta.filter(p => p.type === 'uang_pas').length;
    const spesial = paketsWithMeta.filter(p => p.type === 'spesial').length;
    return { all: paketsWithMeta.length, jam, uang_pas, spesial };
  }, [paketsWithMeta]);

  const getPaketDesc = (p: Paket) => {
    if (p.fixed_start_time) {
      if (p.name.toLowerCase().includes("malam")) return "Sesi malam lancar sampai subuh.";
      if (p.name.toLowerCase().includes("pagi") || p.name.toLowerCase().includes("subuh")) return "Sesi pagi tenang dan fokus.";
      return "Sesi waktu tetap sesuai jadwal.";
    }
    if (p.name.endsWith(" Jam")) {
      const h = Math.round((p.duration_minutes || 60) / 60);
      if (h === 1) return "Sesi kilat pemanasan santai.";
      if (h === 2) return "Pas buat dua sampai tiga match.";
      if (h === 3) return "Paling favorit buat mabar bareng.";
      if (h === 4) return "Fokus kejar win streak kompetitif.";
      if (h === 5) return "Sesi panjang leluasa tanpa buru-buru.";
      if (h === 6) return "Fokus leveling quest dan raid game.";
      if (h === 7) return "Sesi komitmen dungeon bareng squad.";
      if (h === 8) return "Setara satu shift warnet seharian.";
      if (h === 9) return "Sesi gaming intensif tanpa jeda.";
      if (h >= 10) return "Durasi maksimal puas seharian penuh.";
      return `Sesi ${h} jam reguler standar.`;
    }
    if (p.price === 3000) return "Durasi kilat urusan cepat.";
    if (p.price === 5000) return "Goceng dapat satu jam lebih.";
    if (p.price === 6000) return "Satu setengah jam santai.";
    if (p.price === 7000) return "Waktu main leluasa.";
    if (p.price === 9000) return "Cukup push rank beberapa match.";
    if (p.price === 10000) return "Ceban dapat dua setengah jam.";
    if (p.price === 15000) return "Sesi panjang puas tanpa ribet.";
    return "Pecahan nominal pas di kantong.";
  };

  const groupedPakets = useMemo(() => {
    const jam = filteredPakets.filter(p => p.type === 'jam');
    const uangPas = filteredPakets.filter(p => p.type === 'uang_pas');
    const spesial = filteredPakets.filter(p => p.type === 'spesial');

    const groups: {
      id: 'jam' | 'uang_pas' | 'spesial';
      title: string;
      description: string;
      badge: string;
      badgeColor: string;
      icon: typeof Clock;
      items: typeof filteredPakets;
    }[] = [];

    // 1. Jam Reguler
    if (activeTab === 'all' || activeTab === 'jam') {
      if (jam.length > 0 || activeTab === 'jam') {
        groups.push({
          id: 'jam',
          title: 'Paket Jam Reguler',
          description: 'Durasi per jam standar warnet mulai 1 jam sampai 10 jam',
          badge: `${jam.length} Paket`,
          badgeColor: 'bg-gc-accent/10 text-gc-accent border-gc-accent/30',
          icon: Clock,
          items: jam.sort((a, b) => (a.duration_minutes || 0) - (b.duration_minutes || 0)),
        });
      }
    }

    // 2. Uang Pas
    if (activeTab === 'all' || activeTab === 'uang_pas') {
      if (uangPas.length > 0 || activeTab === 'uang_pas') {
        groups.push({
          id: 'uang_pas',
          title: 'Paket Uang Pas',
          description: 'Pecahan nominal pas di kantong seperti Kilat, Goceng, dan Ceban',
          badge: `${uangPas.length} Paket`,
          badgeColor: 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35',
          icon: Zap,
          items: uangPas.sort((a, b) => a.price - b.price),
        });
      }
    }

    // 3. Spesial & Malam
    if (activeTab === 'all' || activeTab === 'spesial') {
      if (spesial.length > 0 || activeTab === 'spesial') {
        groups.push({
          id: 'spesial',
          title: 'Paket Spesial & Malam',
          description: 'Sesi jadwal khusus seperti Paket Malam, Subuh, dan Ramadan',
          badge: `${spesial.length} Paket`,
          badgeColor: 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/35',
          icon: Sparkles,
          items: spesial.sort((a, b) => a.price - b.price),
        });
      }
    }

    return groups;
  }, [filteredPakets, activeTab]);

  // Tambah Paket
  const handleAddPaket = async () => {
    if (!newName.trim() || !newPrice) {
      return alert("Nama paket dan harga wajib diisi");
    }
    setIsSubmitting(true);
    try {
      const payload: any = {
        name: newName.trim(),
        price: Number(newPrice),
        is_custom: false,
      };

      if (newCategory === 'spesial') {
        payload.fixed_start_time = newStartTime;
        payload.fixed_end_time = newEndTime;
        payload.days = newDays;
        payload.duration_minutes = null;
      } else {
        payload.duration_minutes = Number(newDuration) || (newCategory === 'jam' ? 60 : 45);
        payload.fixed_start_time = null;
        payload.fixed_end_time = null;
        payload.days = null;
      }

      const res = await fetch("/api/pakets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menambah paket");
      }

      setNewName("");
      setNewPrice("");
      setNewDuration("60");
      setShowAddForm(false);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal menambah paket");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Buka Edit
  const handleOpenEdit = (p: Paket) => {
    const type = getPaketType(p);
    setEditingPaket(p);
    setEditCategory(type);
    setEditName(p.name);
    setEditPrice(String(p.price));
    setEditDuration(p.duration_minutes ? String(p.duration_minutes) : "60");
    setEditStartTime(p.fixed_start_time || "22:00");
    setEditEndTime(p.fixed_end_time || "04:00");
    setEditDays(p.days && p.days.length > 0 ? p.days : ALL_DAYS);
  };

  // Simpan Edit
  const handleSaveEdit = async () => {
    if (!editingPaket) return;
    if (!editName.trim() || !editPrice) {
      return alert("Nama paket dan harga tidak boleh kosong");
    }
    setIsSubmitting(true);
    try {
      const payload: any = {
        id: editingPaket.id,
        name: editName.trim(),
        price: Number(editPrice),
      };

      if (editCategory === 'spesial') {
        payload.fixed_start_time = editStartTime;
        payload.fixed_end_time = editEndTime;
        payload.days = editDays;
        payload.duration_minutes = null;
      } else {
        payload.duration_minutes = Number(editDuration) || 60;
        payload.fixed_start_time = null;
        payload.fixed_end_time = null;
        payload.days = null;
      }

      const res = await fetch("/api/pakets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal update paket");
      }

      setEditingPaket(null);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal update paket");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Hapus Paket
  const deletePaket = async (id: string, name: string) => {
    if (!confirm(`Yakin hapus paket "${name}"?`)) return;
    try {
      const res = await fetch("/api/pakets", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menghapus paket");
      }
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal menghapus paket");
    }
  };

  const toggleDay = (day: string, currentDays: string[], setFn: (d: string[]) => void) => {
    if (currentDays.includes(day)) {
      if (currentDays.length === 1) return; // minimal 1 hari
      setFn(currentDays.filter(d => d !== day));
    } else {
      setFn([...currentDays, day]);
    }
  };

  const defaultHourlyRate = useMemo(() => {
    const oneHour = db?.pakets?.find(
      (p) => p.duration_minutes === 60 || p.name.trim().toLowerCase() === "1 jam"
    );
    return oneHour?.price || 4000;
  }, [db?.pakets]);

  const defaultPcCount = db?.pcs?.length || 15;
  const hubActive = Boolean(db?.settings?.hub_active);

  if (loading || !db) {
    return (
      <div className="min-h-screen bg-gc-bg p-8 font-mono tracking-wider text-gc-muted uppercase text-xs xl:text-sm animate-pulse flex items-center justify-center">
        Memuat Master Data Paket...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink space-y-4 sm:space-y-5 pb-28">
      <div className="max-w-[1400px] 2xl:max-w-[1720px] mx-auto space-y-4 sm:space-y-5">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gc-line pb-3 sm:pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 bg-gc-accent/10 border border-gc-accent/25 rounded-lg text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-harga.svg" size={22} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-tight text-gc-ink flex items-center gap-2.5">
                Master Data Paket dan Tarif
              </h1>
              <p className="text-xs text-gc-muted tracking-tight mt-0.5">
                Kelola paket jam reguler, paket malam dan spesial, serta paket hemat fleksibel
              </p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex p-1 rounded-lg bg-gc-soft border border-gc-line">
              <button
                type="button"
                onClick={() => switchPageView("katalog")}
                className={`px-3 h-8 rounded-md text-xs font-bold transition ${
                  pageView === "katalog"
                    ? "bg-gc-panel text-gc-ink shadow-sm"
                    : "text-gc-muted hover:text-gc-ink"
                }`}
              >
                Katalog Paket
              </button>
              <button
                type="button"
                onClick={() => switchPageView("simulasi")}
                className={`px-3 h-8 rounded-md text-xs font-bold flex items-center gap-1.5 transition ${
                  pageView === "simulasi"
                    ? "bg-gc-accent text-gc-on-accent shadow-sm"
                    : "text-gc-muted hover:text-gc-ink"
                }`}
              >
                <Calculator size={13} />
                <span>Simulasi Harga</span>
              </button>
            </div>

            {pageView === "katalog" && (
              <button
                onClick={() => setShowAddForm(prev => !prev)}
                disabled={hubActive}
                className="bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-40 text-gc-on-accent font-bold flex items-center gap-2 rounded-lg text-xs h-9 sm:h-10 px-3.5 sm:px-4 shadow-sm transition active:scale-95"
              >
                <Plus size={15} />
                <span>{showAddForm ? "Tutup Form" : "Tambah Paket"}</span>
              </button>
            )}
          </div>
        </div>

        {pageView === "simulasi" ? (
          <PricingDecisionHelper
            defaultHourlyRate={defaultHourlyRate}
            defaultPcCount={defaultPcCount}
            pcs={db.pcs || []}
          />
        ) : (
        <>
        {hubActive && (
          <HubLockNotice>
            Harga dan jadwal ikut GC Net Hub. Di sini cuma nama paket yang bisa diubah. Paket yang sudah dihapus di Hub bisa dihapus juga di sini.
          </HubLockNotice>
        )}

        {/* Telemetry Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-gc-panel border border-gc-line flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">Total Paket</span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-mono font-black text-gc-ink tabular-nums">{counts.all}</span>
              <span className="text-[10px] font-mono font-bold text-gc-muted">KATALOG</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-gc-panel border border-gc-line flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-1.5 text-gc-accent">
              <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={13} />
              <span className="text-[11px] font-bold uppercase tracking-wider text-gc-accent">Jam Reguler</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-mono font-black text-gc-ink tabular-nums">{counts.jam}</span>
              <span className="text-[10px] font-mono font-bold text-gc-accent/80">1-10 JAM</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-gc-panel border border-gc-line flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-1.5 text-gc-postpay">
              <Zap size={13} />
              <span className="text-[11px] font-bold uppercase tracking-wider text-gc-postpay">Uang Pas</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-mono font-black text-gc-ink tabular-nums">{counts.uang_pas}</span>
              <span className="text-[10px] font-mono font-bold text-gc-postpay/80">NOMINAL</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-gc-panel border border-gc-line flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-1.5 text-gc-prepay">
              <Sparkles size={13} />
              <span className="text-[11px] font-bold uppercase tracking-wider text-gc-prepay">Spesial & Malam</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-mono font-black text-gc-ink tabular-nums">{counts.spesial}</span>
              <span className="text-[10px] font-mono font-bold text-gc-prepay/80">JADWAL FIX</span>
            </div>
          </div>
        </div>

        {/* Form Tambah Paket (Expandable) */}
        <AnimatePresence>
          {showAddForm && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-gc-panel border border-gc-accent/40 rounded-2xl p-5 xl:p-6 shadow-sm space-y-4 overflow-hidden"
            >
              <div className="flex items-center justify-between pb-3 border-b border-gc-line">
                <h3 className="text-sm xl:text-base uppercase tracking-wider font-bold text-gc-ink flex items-center gap-2">
                  <Plus size={18} className="text-gc-accent" />
                  Tambah Paket Billing Baru
                </h3>
                <span className="text-[11px] text-gc-muted">Pilih kategori paket untuk menentukan tipe durasi</span>
              </div>

              {/* Tipe Kategori */}
              <div>
                <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1.5">
                  Kategori Paket
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewCategory('jam');
                      setNewDuration("60");
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-2 transition ${
                      newCategory === 'jam'
                        ? 'bg-gc-accent text-gc-on-accent border-gc-accent shadow-sm'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={14} /> Jam Reguler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewCategory('uang_pas');
                      setNewDuration("45");
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-2 transition ${
                      newCategory === 'uang_pas'
                        ? 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay shadow-sm'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <Zap size={14} /> Uang Pas
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewCategory('spesial')}
                    className={`p-2.5 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-2 transition ${
                      newCategory === 'spesial'
                        ? 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay shadow-sm'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <Sparkles size={14} /> Spesial & Malam
                  </button>
                </div>
              </div>

              {/* Fields Input */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                    Nama Paket
                  </label>
                  <input
                    type="text"
                    placeholder={
                      newCategory === 'jam' ? "Contoh: 3 Jam, 5 Jam Sultan" :
                      newCategory === 'spesial' ? "Contoh: Paket Malam Pro, Paket Pagi" :
                      "Contoh: Paket Kilat, Paket Santai, Paket Goceng"
                    }
                    className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 rounded-xl text-xs xl:text-sm focus:border-gc-accent outline-none transition"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                    Tarif (Rp)
                  </label>
                  <input
                    type="number"
                    placeholder="Contoh: 12000"
                    className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 rounded-xl text-xs xl:text-sm focus:border-gc-accent outline-none font-mono tabular-nums transition"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                  />
                </div>

                {newCategory !== 'spesial' ? (
                  <div>
                    <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                      Durasi (Menit)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        placeholder="Menit"
                        className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 rounded-xl text-xs xl:text-sm focus:border-gc-accent outline-none font-mono tabular-nums transition"
                        value={newDuration}
                        onChange={(e) => setNewDuration(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setNewDuration("60")}
                        className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line shrink-0 transition"
                      >
                        1 Jam
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewDuration("120")}
                        className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line shrink-0 transition"
                      >
                        2 Jam
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                      Jadwal Jam (Mulai - Selesai)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={newStartTime}
                        onChange={(e) => setNewStartTime(e.target.value)}
                        className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink font-mono tabular-nums p-2.5 rounded-xl text-xs flex-1 focus:border-gc-accent outline-none text-center transition"
                      />
                      <span className="text-gc-muted font-bold">-</span>
                      <input
                        type="time"
                        value={newEndTime}
                        onChange={(e) => setNewEndTime(e.target.value)}
                        className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink font-mono tabular-nums p-2.5 rounded-xl text-xs flex-1 focus:border-gc-accent outline-none text-center transition"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Hari Berlaku (khusus spesial) */}
              {newCategory === 'spesial' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] uppercase font-bold text-gc-muted block">
                      Hari Aktif Berlaku
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNewDays(ALL_DAYS)}
                        className="text-[10px] text-gc-prepay hover:underline font-bold"
                      >
                        Semua Hari
                      </button>
                      <span className="text-gc-line-focus">•</span>
                      <button
                        type="button"
                        onClick={() => setNewDays(["Sen", "Sel", "Rab", "Kam", "Jum"])}
                        className="text-[10px] text-gc-prepay hover:underline font-bold"
                      >
                        Senin - Jumat
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_DAYS.map(day => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day, newDays, setNewDays)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition border ${
                          newDays.includes(day)
                            ? 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/50'
                            : 'bg-gc-soft text-gc-muted border-gc-line hover:text-gc-ink'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Action */}
              <div className="flex justify-end gap-2 pt-2 border-t border-gc-line">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2.5 rounded-xl border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs font-bold uppercase transition"
                >
                  Batal
                </button>
                <button
                  disabled={isSubmitting}
                  onClick={handleAddPaket}
                  className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-50 font-bold flex items-center gap-2 rounded-xl text-xs px-5 py-2.5 transition shadow-sm"
                >
                  <Plus size={16} /> Simpan Paket Baru
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tab Filter & Search Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gc-panel p-3 rounded-2xl border border-gc-line shadow-sm">
          {/* Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition shrink-0 ${
                activeTab === 'all'
                  ? 'bg-gc-accent text-gc-on-accent shadow-sm font-black'
                  : 'bg-gc-soft text-gc-muted hover:text-gc-ink border border-gc-line'
              }`}
            >
              Semua ({counts.all})
            </button>
            <button
              onClick={() => setActiveTab('jam')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition shrink-0 flex items-center gap-1.5 ${
                activeTab === 'jam'
                  ? 'bg-gc-accent text-gc-on-accent shadow-sm font-black'
                  : 'bg-gc-soft text-gc-muted hover:text-gc-ink border border-gc-line'
              }`}
            >
              <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={13} />
              <span>Jam Reguler ({counts.jam})</span>
            </button>
            <button
              onClick={() => setActiveTab('uang_pas')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition shrink-0 flex items-center gap-1.5 ${
                activeTab === 'uang_pas'
                  ? 'bg-gc-postpay-fill text-gc-postpay border border-gc-postpay shadow-sm font-black'
                  : 'bg-gc-soft text-gc-muted hover:text-gc-ink border border-gc-line'
              }`}
            >
              <Zap size={13} />
              <span>Uang Pas ({counts.uang_pas})</span>
            </button>
            <button
              onClick={() => setActiveTab('spesial')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition shrink-0 flex items-center gap-1.5 ${
                activeTab === 'spesial'
                  ? 'bg-gc-prepay-fill text-gc-prepay border border-gc-prepay shadow-sm font-black'
                  : 'bg-gc-soft text-gc-muted hover:text-gc-ink border border-gc-line'
              }`}
            >
              <Sparkles size={13} />
              <span>Spesial & Malam ({counts.spesial})</span>
            </button>
          </div>

          {/* Search Box */}
          <div className="relative min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
            <input
              type="text"
              placeholder="Cari nama paket atau harga..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus pl-9 pr-3 py-1.5 rounded-xl text-xs text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none transition"
            />
          </div>
        </div>

        {/* Render Paket Dikelompokkan per Kategori */}
        {groupedPakets.length > 0 ? (
          <div className="space-y-8">
            {groupedPakets.map((group) => {
              const IconComp = group.icon;
              return (
                <div key={group.id} className="space-y-3.5">
                  {/* Header Kelompok Paket */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${group.badgeColor}`}>
                        {group.id === 'jam' ? (
                          <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={16} />
                        ) : (
                          <IconComp size={16} />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm xl:text-base font-bold text-gc-ink uppercase tracking-wider">
                            {group.title}
                          </h3>
                          <span className={`text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded-full border ${group.badgeColor}`}>
                            {group.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-gc-muted mt-0.5">
                          {group.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Tabel Paket Desktop untuk Grup Ini */}
                  <div className="bg-gc-panel border border-gc-line rounded-2xl overflow-hidden shadow-sm hidden md:block">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left whitespace-nowrap">
                        <thead className="bg-gc-soft text-gc-muted text-[11px] uppercase font-bold border-b border-gc-line">
                          <tr>
                            <th className="px-5 py-3 font-bold">Nama Paket & Karakter</th>
                            <th className="px-5 py-3 font-bold">Durasi / Jadwal Main</th>
                            <th className="px-5 py-3 font-bold">Hari Berlaku</th>
                            <th className="px-5 py-3 font-bold">Tarif</th>
                            <th className="px-5 py-3 font-bold text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gc-line bg-gc-panel">
                          {group.items.map((p) => {
                            return (
                              <tr key={p.id} className="hover:bg-gc-soft/60 transition-colors group">
                                {/* 1. Nama Paket & Deskripsi */}
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-2.5">
                                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${group.badgeColor}`}>
                                      {group.id === 'jam' ? (
                                        <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={15} />
                                      ) : (
                                        <IconComp size={15} />
                                      )}
                                    </div>
                                    <div className="min-w-0 max-w-[320px]">
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-gc-ink text-sm leading-tight truncate">
                                          {p.name}
                                        </span>
                                        {p.duration_minutes && p.type === 'uang_pas' && (
                                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-gc-soft border border-gc-line text-gc-muted font-bold shrink-0">
                                            {formatDurationText(p.duration_minutes)}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-xs text-gc-muted block mt-0.5 line-clamp-2 break-words transition-colors">
                                        {getPaketDesc(p)}
                                      </span>
                                    </div>
                                  </div>
                                </td>

                                {/* 2. Durasi / Waktu */}
                                <td className="px-5 py-3.5">
                                  {p.type === 'spesial' ? (
                                    <div className="flex items-center gap-1.5 text-xs text-gc-prepay font-mono tabular-nums font-bold">
                                      <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={12} className="text-gc-prepay" />
                                      <span>{p.fixed_start_time} - {p.fixed_end_time} WIB</span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 text-xs text-gc-ink font-medium">
                                      <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={12} className="text-gc-muted" />
                                      <span>{formatDurationText(p.duration_minutes)}</span>
                                      {p.duration_minutes && (
                                        <span className="text-xs text-gc-muted tabular-nums font-mono">
                                          · {p.duration_minutes} mnt
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* 3. Hari Berlaku */}
                                <td className="px-5 py-3.5">
                                  {p.type === 'spesial' && p.days && p.days.length > 0 ? (
                                    <div className="flex items-center gap-1 flex-wrap">
                                      {p.days.length === 7 ? (
                                        <span className="text-xs text-gc-ink font-medium">Semua Hari</span>
                                      ) : (
                                        p.days.map(d => (
                                          <span key={d} className="text-[9px] px-1.5 py-0.5 rounded bg-gc-soft text-gc-ink border border-gc-line font-bold">
                                            {d}
                                          </span>
                                        ))
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-xs text-gc-muted font-medium">Setiap Hari</span>
                                  )}
                                </td>

                                {/* 4. Tarif */}
                                <td className="px-5 py-3.5">
                                  <span className="text-gc-accent font-mono font-black text-sm xl:text-base tabular-nums">
                                    Rp {p.price.toLocaleString("id-ID")}
                                  </span>
                                </td>

                                {/* 5. Aksi */}
                                <td className="px-5 py-3.5 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => handleOpenEdit(p)}
                                      className="p-2 bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent border border-gc-line rounded-lg text-gc-accent transition-colors"
                                      title="Edit Detail Paket"
                                    >
                                      <Pencil size={14} />
                                    </button>
                                    <button
                                      onClick={() => deletePaket(p.id, p.name)}
                                      className="p-2 bg-gc-red-soft hover:bg-gc-red hover:text-white border border-gc-red/30 rounded-lg text-gc-red transition-colors"
                                      title="Hapus Paket"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Card View untuk Grup Ini (< md) */}
                  <div className="space-y-2.5 md:hidden">
                    {group.items.map((p) => (
                      <div
                        key={p.id}
                        className="bg-gc-panel border border-gc-line p-3.5 rounded-2xl space-y-2.5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${group.badgeColor}`}>
                              {group.id === 'jam' ? (
                                <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={15} />
                              ) : (
                                <IconComp size={15} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-gc-ink text-sm break-words">{p.name}</h4>
                              <span className="text-xs text-gc-muted block font-medium leading-relaxed mt-0.5">{getPaketDesc(p)}</span>
                            </div>
                          </div>
                          <span className="text-gc-accent font-mono font-black text-sm tabular-nums shrink-0">
                            Rp {p.price.toLocaleString("id-ID")}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-1.5 border-t border-gc-line">
                          <div>
                            <span className="text-gc-muted text-[10px] uppercase font-bold block">Durasi Waktu</span>
                            <span className="text-gc-ink font-mono tabular-nums font-semibold">
                              {p.type === 'spesial' ? `${p.fixed_start_time}-${p.fixed_end_time}` : formatDurationText(p.duration_minutes)}
                            </span>
                          </div>
                          <div>
                            <span className="text-gc-muted text-[10px] uppercase font-bold block">Hari</span>
                            <span className="text-gc-ink font-medium">
                              {p.type === 'spesial' && p.days && p.days.length > 0 && p.days.length < 7
                                ? p.days.join(", ")
                                : "Setiap Hari"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-gc-line">
                          <button
                            onClick={() => handleOpenEdit(p)}
                            className="px-3 py-1.5 bg-gc-soft border border-gc-line hover:bg-gc-accent hover:text-gc-on-accent rounded-lg text-gc-accent text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            onClick={() => deletePaket(p.id, p.name)}
                            className="px-3 py-1.5 bg-gc-red-soft border border-gc-red/30 hover:bg-gc-red hover:text-white rounded-lg text-gc-red text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <Trash2 size={13} /> Hapus
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-12 text-center text-gc-muted text-xs uppercase tracking-wider font-bold bg-gc-panel border border-gc-line rounded-2xl">
            Tidak ada paket yang sesuai dengan filter atau kata kunci
          </div>
        )}
        </>
        )}
      </div>

      {/* Edit Modal (Lengkap dengan Tipe, Jadwal & Hari) */}
      <AnimatePresence>
        {editingPaket && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-gc-panel border border-gc-line p-5 xl:p-7 w-full max-w-lg rounded-2xl shadow-2xl relative space-y-4 my-8"
            >
              <div className="flex items-center justify-between pb-3 border-b border-gc-line">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-gc-accent/10 border border-gc-accent/25 flex items-center justify-center text-gc-accent">
                    <Pencil size={16} />
                  </div>
                  <div>
                    <h3 className="text-base xl:text-lg font-bold uppercase text-gc-ink">
                      Edit Detail Paket
                    </h3>
                    <span className="text-[10px] font-mono text-gc-muted">{editingPaket.id}</span>
                  </div>
                </div>
                <button
                  onClick={() => setEditingPaket(null)}
                  className="p-1.5 hover:bg-gc-soft rounded-lg text-gc-muted hover:text-gc-ink transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Tipe Kategori */}
              <fieldset disabled={hubActive} className="disabled:opacity-50">
                <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1.5">
                  Tipe Kategori
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditCategory('jam')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-1.5 transition ${
                      editCategory === 'jam'
                        ? 'bg-gc-accent text-gc-on-accent border-gc-accent font-black'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={13} /> Reguler
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditCategory('uang_pas')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-1.5 transition ${
                      editCategory === 'uang_pas'
                        ? 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay font-black'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <Zap size={13} /> Uang Pas
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditCategory('spesial')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold uppercase flex items-center justify-center gap-1.5 transition ${
                      editCategory === 'spesial'
                        ? 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay font-black'
                        : 'bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink'
                    }`}
                  >
                    <Sparkles size={13} /> Spesial
                  </button>
                </div>
              </fieldset>

              {/* Input Nama & Harga */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                    Nama Paket
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-2.5 text-xs text-gc-ink focus:border-gc-accent outline-none rounded-xl transition"
                  />
                </div>

                <div>
                  <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                    Tarif (Rp)
                  </label>
                  <input
                    type="number"
                    value={editPrice}
                    disabled={hubActive}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="disabled:opacity-50 w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-2.5 text-xs text-gc-ink focus:border-gc-accent outline-none rounded-xl font-mono tabular-nums transition"
                  />
                </div>
              </div>

              {/* Detail Durasi / Jadwal */}
              {editCategory !== 'spesial' ? (
                <fieldset disabled={hubActive} className="disabled:opacity-50">
                  <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                    Durasi Bermain (Menit)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={editDuration}
                      onChange={(e) => setEditDuration(e.target.value)}
                      className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-2.5 text-xs text-gc-ink focus:border-gc-accent outline-none rounded-xl font-mono tabular-nums transition"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditDuration("60")}
                        className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line transition"
                      >
                        1 Jam
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditDuration("120")}
                        className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line transition"
                      >
                        2 Jam
                      </button>
                    </div>
                  </div>
                </fieldset>
              ) : (
                <fieldset disabled={hubActive} className="space-y-3 disabled:opacity-50">
                  <div>
                    <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1">
                      Jam Operasional (Mulai - Selesai)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={editStartTime}
                        onChange={(e) => setEditStartTime(e.target.value)}
                        className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink font-mono tabular-nums p-2.5 rounded-xl text-xs flex-1 text-center focus:border-gc-accent outline-none transition"
                      />
                      <span className="text-gc-muted font-bold">-</span>
                      <input
                        type="time"
                        value={editEndTime}
                        onChange={(e) => setEditEndTime(e.target.value)}
                        className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink font-mono tabular-nums p-2.5 rounded-xl text-xs flex-1 text-center focus:border-gc-accent outline-none transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] uppercase font-bold text-gc-muted block mb-1.5">
                      Hari Aktif Berlaku
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_DAYS.map(day => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleDay(day, editDays, setEditDays)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition border ${
                            editDays.includes(day)
                              ? 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/50'
                              : 'bg-gc-soft text-gc-muted border-gc-line hover:text-gc-ink'
                          }`}
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                  </div>
                </fieldset>
              )}

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-3 border-t border-gc-line">
                <button
                  type="button"
                  onClick={() => setEditingPaket(null)}
                  className="px-4 py-2 border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink rounded-xl text-xs font-bold uppercase transition"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSaveEdit}
                  className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-50 font-bold text-xs px-5 py-2 rounded-xl flex items-center gap-1.5 transition shadow-sm"
                >
                  <Check size={15} /> Simpan Perubahan
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function PaketBillingPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-gc-bg" />}>
      <PaketBillingContent />
    </Suspense>
  );
}
