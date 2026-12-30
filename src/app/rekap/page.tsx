"use client";

import { useState, useEffect } from "react";
import { Banknote, Users, Coins, RotateCw, Receipt, Monitor, ShoppingCart, Upload, Calendar, AlertTriangle, Eye, X, Check, FileText, Search, XCircle, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, Booking } from "@/lib/db";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";

export default function RekapKeuanganPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [pdfRevenue, setPdfRevenue] = useState<number>(0);
  const [filterPeriod, setFilterPeriod] = useState<"today" | "all" | "custom">("today");
  const [customDate, setCustomDate] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Selesai" | "Batal">("all");

  // Modal Upload PDF States
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [pdfDate, setPdfDate] = useState<string>("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    const today = new Date().toLocaleDateString("en-CA");
    setPdfDate(today);
    setCustomDate(today);
  }, []);

  const loadData = async () => {
    try {
      const res = await fetch("/api/data?includeLogs=true", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDb(data);
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => { if (!document.hidden) loadData(); }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (db?.settings?.daily_pdf_revenue) {
      setPdfRevenue(db.settings.daily_pdf_revenue);
    }
  }, [db?.settings?.daily_pdf_revenue]);

  const handleUploadSubmit = async () => {
    if (!pdfFile) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", pdfFile);
    formData.append("date", pdfDate);

    try {
      const res = await fetch("/api/upload-pdf", { method: "POST", body: formData });
      const data = await res.json();
      if (data.total > 0) {
        const todayIso = new Date().toLocaleDateString("en-CA");
        if (pdfDate === todayIso) {
          setPdfRevenue(data.total);
        }
        setShowPdfModal(false);
        setPdfFile(null);
        await loadData();
      } else {
        alert("Gagal menemukan total angka di berkas PDF");
      }
    } catch (_) {
      alert("Terjadi kesalahan saat memproses berkas PDF");
    } finally {
      setIsUploading(false);
    }
  };

  if (!db) {
    return (
      <PinGuard>
        <div className="min-h-screen bg-gc-bg p-4 md:p-8 pt-16 md:pt-8">
          <div className="w-full max-w-6xl mx-auto space-y-4 animate-pulse">
            <div className="h-14 rounded-xl bg-gc-panel border border-gc-line" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-xl bg-gc-panel border border-gc-line" />
              ))}
            </div>
            <div className="h-64 rounded-xl bg-gc-panel border border-gc-line" />
          </div>
        </div>
      </PinGuard>
    );
  }

  const todayIsoStr = new Date().toLocaleDateString("en-CA");

  // Helper to extract booking price reliably
  const getBookingPrice = (b: Booking) => {
    const pkg = db.pakets?.find(p => p.id === b.paket_id);
    if (pkg && pkg.price) return pkg.price;
    if (b.paket_id?.startsWith('custom-')) {
      return parseInt(b.paket_id.replace('custom-', '')) || 0;
    }
    if (b.paket_id?.startsWith('paket-custom-')) {
      const parsed = parseInt(b.paket_id.replace('paket-custom-', ''));
      if (!isNaN(parsed)) return parsed;
    }
    return 0;
  };

  // Filter logs by period (khusus transaksi finansial: Selesai atau Batal)
  const allLogs = (db.logs || []).filter(l => l.status === 'Selesai' || l.status === 'Batal');
  const periodLogs = allLogs.filter(l => {
    const logDateStr = l.end_time 
      ? new Date(l.end_time).toLocaleDateString("en-CA") 
      : (l.start_time ? new Date(l.start_time).toLocaleDateString("en-CA") : "");
    if (filterPeriod === 'today') {
      return logDateStr === todayIsoStr;
    }
    if (filterPeriod === 'custom' && customDate) {
      return logDateStr === customDate;
    }
    return true;
  });

  // Financial calculations strictly from completed transactions
  const completedLogs = periodLogs.filter(l => l.status === 'Selesai');

  // Search and status filtering for table display
  const displayLogs = periodLogs.filter(l => {
    if (statusFilter !== 'all' && l.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        (l.player_name || "").toLowerCase().includes(q) ||
        (l.pc_name || "").toLowerCase().includes(q) ||
        (l.paket_name || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  // 1. Booking PC Logs
  const completedBookingLogs = completedLogs.filter(l => l.pc_name !== 'KASIR' && l.pc_name !== 'BILLING_SERVER');
  const bookingRevenue = completedBookingLogs.reduce((sum, l) => sum + (Number(l.price) || 0), 0);

  // 2. F&B Logs
  const completedFnbLogs = completedLogs.filter(l => l.pc_name === 'KASIR');
  const fnbRevenue = completedFnbLogs.reduce((sum, l) => sum + (Number(l.price) || 0), 0);

  // 3. PDF Logs
  const completedPdfLogs = completedLogs.filter(l => l.pc_name === 'BILLING_SERVER');
  const effectivePdfRevenue = completedPdfLogs.length > 0 
    ? completedPdfLogs.reduce((sum, l) => sum + (Number(l.price) || 0), 0)
    : (filterPeriod === 'today' ? pdfRevenue : 0);

  // Total Revenue
  const totalRevenue = fnbRevenue + bookingRevenue + effectivePdfRevenue;

  // Total Completed Transactions
  const totalTransactions = completedBookingLogs.length + completedFnbLogs.length;

  // Active / Ongoing Booking Pooling
  const activeBookings = (db.bookings || []).filter(b => b.status === 'active' || b.status === 'pending');
  const activePooling = activeBookings.reduce((sum, b) => sum + getBookingPrice(b), 0);

  // Check if database on selected pdf date exists
  const existingDateLogs = allLogs.filter(l => {
    if (l.status !== 'Selesai' || !l.end_time) return false;
    return new Date(l.end_time).toLocaleDateString("en-CA") === pdfDate;
  });
  const hasExistingDateData = existingDateLogs.length > 0;
  const existingDateTotal = existingDateLogs.reduce((sum, l) => sum + (Number(l.price) || 0), 0);

  return (
    <PinGuard>
      <div className="bg-gc-bg min-h-screen p-4 md:p-8 pt-16 md:pt-8 text-gc-ink pb-24">
        <div className="w-full max-w-6xl 2xl:max-w-[1360px] mx-auto space-y-5">
          
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gc-line">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-gc-accent/12 border border-gc-accent/25 rounded-xl text-gc-accent shrink-0">
                <GcIcon src="/gcnet/icons/nav/nav-transaksi.svg" size={24} />
              </div>
              <div>
                <h1 className="text-xl md:text-2xl 2xl:text-3xl font-extrabold tracking-tight text-gc-ink">
                  Rekap dan Pooling
                </h1>
                <p className="text-xs text-gc-muted mt-0.5">
                  Analitik omzet warung dan money pooling PC warnet
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Filter Tabs */}
              <div className="bg-gc-soft border border-gc-line p-1 rounded-xl flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterPeriod("today")}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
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
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    filterPeriod === "all"
                      ? "bg-gc-accent text-gc-on-accent"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel"
                  }`}
                >
                  Semua Riwayat
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPeriod("custom")}
                  className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 ${
                    filterPeriod === "custom"
                      ? "bg-gc-accent text-gc-on-accent"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel"
                  }`}
                >
                  <Calendar size={13} />
                  <span className={filterPeriod === "custom" && customDate ? "font-mono tabular-nums" : ""}>
                    {filterPeriod === "custom" && customDate ? customDate : "Pilih Tanggal"}
                  </span>
                </button>
              </div>

              {filterPeriod === "custom" && (
                <input
                  type="date"
                  value={customDate}
                  aria-label="Pilih tanggal rekap"
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="bg-gc-panel border border-gc-line p-1.5 rounded-lg text-xs text-gc-ink font-mono tabular-nums focus:border-gc-accent outline-none"
                />
              )}

              <button
                type="button"
                onClick={loadData}
                className="p-2 bg-gc-panel hover:bg-gc-soft border border-gc-line rounded-lg text-gc-muted hover:text-gc-ink transition"
                title="Segarkan Data"
                aria-label="Segarkan Data"
              >
                <RotateCw size={16} />
              </button>

              {/* Tombol Buka Modal Upload PDF */}
              <button
                type="button"
                onClick={() => setShowPdfModal(true)}
                className="flex items-center gap-2 px-3.5 py-2 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-xs tracking-wide rounded-lg transition active:scale-[0.98]"
              >
                <Upload size={14} className="stroke-[2.5]" />
                <span>Unggah PDF Cyberindo</span>
              </button>
            </div>
          </div>

          {/* Compact KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            
            {/* Total Revenue Card */}
            <div className="p-4 xl:p-5 rounded-xl border border-gc-accent/35 bg-gc-panel flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-gc-muted text-xs uppercase tracking-wider font-bold mb-1">
                  <span>Total Pendapatan</span>
                  <Banknote size={16} className="text-gc-accent" />
                </div>
                <p className="text-2xl xl:text-3xl font-extrabold text-gc-accent font-mono tabular-nums">
                  <span className="text-lg font-bold mr-1">Rp</span>
                  {totalRevenue.toLocaleString("id-ID")}
                </p>
              </div>
              
              <div className="mt-3 pt-3 border-t border-gc-line flex flex-wrap gap-x-3 gap-y-1 text-xs text-gc-muted font-mono tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <ShoppingCart size={12} className="text-gc-accent" /> F&amp;B Rp {fnbRevenue.toLocaleString("id-ID")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Monitor size={12} className="text-gc-prepay" /> Rental PC Rp {bookingRevenue.toLocaleString("id-ID")}
                </span>
                {effectivePdfRevenue > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Receipt size={12} className="text-gc-postpay" /> PDF Rp {effectivePdfRevenue.toLocaleString("id-ID")}
                  </span>
                )}
              </div>
            </div>

            {/* Total Transactions Card */}
            <div className="p-4 xl:p-5 rounded-xl border border-gc-line bg-gc-panel flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-gc-muted text-xs uppercase tracking-wider font-bold mb-1">
                  <span>Transaksi Selesai</span>
                  <Users size={16} className="text-gc-muted" />
                </div>
                <p className="text-2xl xl:text-3xl font-extrabold text-gc-ink font-mono tabular-nums">
                  {totalTransactions} <span className="text-xs text-gc-muted font-sans font-semibold">transaksi</span>
                </p>
              </div>
              <p className="text-xs text-gc-muted mt-3 pt-3 border-t border-gc-line font-medium">
                Gabungan pesanan warung dan sewa PC
              </p>
            </div>

            {/* Money Pooling Card */}
            <div className="p-4 xl:p-5 rounded-xl bg-gc-panel border border-gc-line flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-gc-muted text-xs uppercase tracking-wider font-bold mb-1">
                  <span>Money Pooling Antrean</span>
                  <Coins size={16} className="text-gc-prepay" />
                </div>
                <p className="text-2xl xl:text-3xl font-extrabold text-gc-ink font-mono tabular-nums flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gc-prepay opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-gc-prepay"></span>
                  </span>
                  <span className="text-lg font-bold mr-1">Rp</span>
                  {activePooling.toLocaleString("id-ID")}
                </p>
              </div>
              <p className="text-xs text-gc-muted mt-3 pt-3 border-t border-gc-line font-medium">
                Uang tertahan di <span className="text-gc-accent font-bold font-mono tabular-nums">{activeBookings.length} booking</span> antrean aktif
              </p>
            </div>

          </div>

          {/* Compact Money Pooling Breakdown */}
          {activeBookings.length > 0 && (
            <div className="bg-gc-panel border border-gc-line p-4 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gc-ink flex items-center gap-2">
                  <Coins size={15} className="text-gc-prepay" />
                  <span>
                    Rincian Money Pooling Berjalan • <span className="font-mono tabular-nums">{activeBookings.length}</span> Antrean
                  </span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {activeBookings.map(b => {
                  const pc = db.pcs?.find(p => p.id === b.pc_id);
                  const pkg = db.pakets?.find(p => p.id === b.paket_id);
                  const price = getBookingPrice(b);
                  return (
                    <div key={b.id} className="p-2.5 bg-gc-soft/60 border border-gc-line rounded-lg flex justify-between items-center text-xs">
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-gc-ink truncate">{b.player_name}</div>
                        <div className="text-xs text-gc-accent font-semibold truncate">{pc?.name || b.pc_id} • {pkg?.name || 'Paket'}</div>
                      </div>
                      <div className="font-bold text-gc-ink text-right shrink-0 font-mono tabular-nums">
                        Rp {price.toLocaleString("id-ID")}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Riwayat Transaksi Log Table */}
          <div className="bg-gc-panel border border-gc-line rounded-xl overflow-hidden">
            <div className="p-4 border-b border-gc-line flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-gc-accent shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-gc-ink">
                  Riwayat Transaksi • {filterPeriod === "today" ? "Hari Ini" : filterPeriod === "custom" ? customDate : "Semua Riwayat"}
                </h3>
                <span className="font-mono tabular-nums font-bold text-xs text-gc-muted bg-gc-soft border border-gc-line px-2 py-0.5 rounded ml-1 shrink-0">
                  {displayLogs.length} Data
                </span>
              </div>

              {/* Filter Status dan Search Input */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex bg-gc-soft border border-gc-line rounded-lg p-0.5 gap-0.5 text-xs">
                  {(["all", "Selesai", "Batal"] as const).map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusFilter(s)}
                      className={`px-2.5 py-1 rounded font-bold text-[11px] transition ${
                        statusFilter === s
                          ? s === "Batal"
                            ? "bg-gc-red-soft text-gc-red border border-gc-red/30"
                            : "bg-gc-accent text-gc-on-accent"
                          : "text-gc-muted hover:text-gc-ink"
                      }`}
                    >
                      {s === "all" ? "Semua Status" : s}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-60">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari pelanggan, PC, menu..."
                    aria-label="Cari transaksi berdasarkan pelanggan, PC, atau menu"
                    className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-1.5 pl-7 pr-7 rounded-lg text-xs text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                  />
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            </div>
            
            {displayLogs.length === 0 ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-2.5">
                <img
                  src="/gcnet/images/empty/empty-select-pc.png"
                  alt="Tidak ada transaksi"
                  width={96}
                  height={96}
                  className="w-24 h-24 object-contain"
                />
                <p className="text-gc-ink text-sm font-bold">
                  Tidak ada data transaksi yang sesuai
                </p>
                <p className="text-gc-muted text-xs">
                  Ubah periode tanggal atau kata kunci pencarian untuk melihat riwayat lainnya.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto custom-card-scrollbar">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-gc-soft border-b border-gc-line text-gc-muted text-[11px] uppercase tracking-wider font-bold">
                    <tr>
                      <th scope="col" className="py-3 pl-5 pr-3">Waktu</th>
                      <th scope="col" className="py-3 px-3">Pelanggan atau Pemain</th>
                      <th scope="col" className="py-3 px-3">Tipe Unit</th>
                      <th scope="col" className="py-3 px-3">Item atau Paket</th>
                      <th scope="col" className="py-3 px-3">Nominal</th>
                      <th scope="col" className="py-3 pr-5 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gc-line">
                    {displayLogs.map((log) => {
                      const isSelesai = log.status === "Selesai";
                      return (
                        <tr key={log.id} className="hover:bg-gc-soft/50 transition-colors">
                          <td className="py-3 pl-5 pr-3 text-gc-muted text-xs font-mono tabular-nums">
                            {filterPeriod === "today"
                              ? (log.end_time ? new Date(log.end_time).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' }) : (log.start_time ? new Date(log.start_time).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' }) : "-"))
                              : (log.end_time ? `${new Date(log.end_time).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} ${new Date(log.end_time).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' })}` : "-")}
                          </td>
                          <td className="py-3 px-3 font-bold text-gc-ink text-xs">{log.player_name}</td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                              log.pc_name === "KASIR" 
                                ? "bg-gc-accent/12 text-gc-accent border-gc-accent/25" 
                                : log.pc_name === "BILLING_SERVER"
                                ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30"
                                : "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                            }`}>
                              {log.pc_name?.replace("KASIR", "ADMIN")}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-gc-ink/85 text-xs">
                            <div>{log.paket_name}</div>
                            {log.reason && <div className="text-[10px] text-gc-red">{log.reason}</div>}
                          </td>
                          <td className="py-3 px-3 font-bold text-gc-ink text-xs xl:text-sm font-mono tabular-nums">
                            Rp {Number(log.price).toLocaleString("id-ID")}
                          </td>
                          <td className="py-3 pr-5 pl-3 text-right">
                            {isSelesai ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30 text-[10px] font-bold uppercase tracking-wider">
                                <CheckCircle2 size={11} /> Selesai
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gc-red-soft text-gc-red border border-gc-red/30 text-[10px] font-bold uppercase tracking-wider">
                                <XCircle size={11} /> Batal
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>

        {/* Modal Unggah PDF Billing */}
        <AnimatePresence>
          {showPdfModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] flex items-center justify-center bg-gc-ink/45 backdrop-blur-sm p-4"
              onClick={() => setShowPdfModal(false)}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-gc-panel border border-gc-line rounded-2xl p-5 md:p-6 max-w-md w-full shadow-2xl space-y-4 text-gc-ink"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between pb-3 border-b border-gc-line">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-gc-accent/12 border border-gc-accent/25 text-gc-accent rounded-lg">
                      <FileText size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-gc-ink">
                        Unggah Laporan PDF Cyberindo
                      </h3>
                      <p className="text-[11px] text-gc-muted">
                        Pilih tanggal database dan masukkan berkas laporan
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPdfModal(false)}
                    aria-label="Tutup modal"
                    className="text-gc-muted hover:text-gc-ink p-1 rounded-lg hover:bg-gc-soft transition"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Input Tanggal Laporan */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gc-muted uppercase block">
                    Tanggal Laporan Database
                  </label>
                  <input
                    type="date"
                    value={pdfDate}
                    onChange={(e) => setPdfDate(e.target.value)}
                    className="w-full bg-gc-soft/60 border border-gc-line p-2.5 rounded-lg text-xs text-gc-ink font-mono tabular-nums focus:border-gc-accent outline-none"
                  />
                </div>

                {/* Peringatan Jika Database Tanggal Sudah Ada */}
                {hasExistingDateData ? (
                  <div className="bg-gc-postpay-fill border border-gc-postpay/35 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle size={16} className="text-gc-postpay shrink-0 mt-0.5" />
                      <div className="text-xs text-gc-ink leading-relaxed">
                        Database pada tanggal <strong className="text-gc-postpay font-bold font-mono tabular-nums">{pdfDate}</strong> sudah tersimpan di sistem dengan total omzet <strong className="text-gc-ink font-bold font-mono tabular-nums">Rp {existingDateTotal.toLocaleString("id-ID")}</strong>.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterPeriod("custom");
                        setCustomDate(pdfDate);
                        setShowPdfModal(false);
                      }}
                      className="w-full py-1.5 px-3 bg-gc-panel hover:bg-gc-soft border border-gc-postpay/40 text-gc-postpay font-bold text-xs rounded-lg transition flex items-center justify-center gap-1.5"
                    >
                      <Eye size={13} />
                      <span>Lihat Rekap Tanggal Tersebut</span>
                    </button>
                  </div>
                ) : (
                  <div className="bg-gc-prepay-fill border border-gc-prepay/30 rounded-lg p-2.5 text-[11px] text-gc-prepay font-semibold flex items-center gap-2">
                    <Check size={14} className="shrink-0" />
                    <span>Belum ada laporan di tanggal ini.</span>
                  </div>
                )}

                {/* Dropzone PDF File Input */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-gc-muted uppercase block">
                    Pilih Berkas PDF
                  </label>
                  <div className="relative border border-dashed border-gc-line-focus hover:border-gc-accent bg-gc-soft/50 rounded-xl p-4 text-center transition">
                    <input
                      type="file"
                      accept="application/pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setPdfFile(f);
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      disabled={isUploading}
                    />
                    {pdfFile ? (
                      <div className="flex items-center justify-center gap-2 text-xs text-gc-ink">
                        <FileText size={16} className="text-gc-accent" />
                        <span className="font-bold truncate max-w-[220px]">{pdfFile.name}</span>
                        <span className="text-xs text-gc-muted font-mono tabular-nums">
                          {Math.round(pdfFile.size / 1024)} KB
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Upload size={22} className="mx-auto text-gc-muted" />
                        <p className="text-xs text-gc-ink font-bold">
                          Klik atau seret file PDF ke sini
                        </p>
                        <p className="text-xs text-gc-muted font-medium">
                          Format berkas wajib dokumen PDF billing
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gc-line">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPdfModal(false);
                      setPdfFile(null);
                    }}
                    className="px-4 py-2 bg-gc-panel border border-gc-line hover:bg-gc-soft rounded-lg text-xs font-bold text-gc-muted hover:text-gc-ink transition"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!pdfFile || isUploading}
                    onClick={handleUploadSubmit}
                    className="px-5 py-2 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-50 text-gc-on-accent font-bold text-xs tracking-wide rounded-lg transition"
                  >
                    {isUploading ? "Memproses..." : "Simpan Laporan PDF"}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </PinGuard>
  );
}
