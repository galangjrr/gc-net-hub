"use client";

import { useState, useEffect, useRef } from "react";
import { ShoppingCart, Coffee, Utensils, Package, Trash2, Check, LayoutGrid, List, Monitor, User, Plus, Minus, X } from "lucide-react";
import { calcItemLineTotal, type DatabaseSchema, type InventoryItem } from "@/lib/db";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";
import HubLockNotice from "@/components/hub-lock-notice";

export default function KasirPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [cart, setCart] = useState<{ product: InventoryItem; qty: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Destination delivery state
  const [targetType, setTargetType] = useState<"walkin" | "pc">("walkin");
  const [selectedPc, setSelectedPc] = useState<string>("");
  const [buyerName, setBuyerName] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("gc_kasir_view_mode") as "grid" | "list" | null;
      if (saved === "grid" || saved === "list") {
        setViewMode(saved);
      } else if (window.innerWidth < 768) {
        setViewMode("list");
      }
    } catch (_) {}
  }, []);

  const handleSetViewMode = (mode: "grid" | "list") => {
    setViewMode(mode);
    try {
      localStorage.setItem("gc_kasir_view_mode", mode);
    } catch (_) {}
  };

  const loadData = async () => {
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDb(data);
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => { if (!document.hidden) loadData(); }, 30000);
    return () => clearInterval(interval);
  }, []);

  const addToCart = (product: InventoryItem) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      if (product.stock <= 0) return prev;
      return [...prev, { product, qty: 1 }];
    });
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== id));
  };

  const decrementCart = (id: string) => {
    setCart((prev) =>
      prev
        .map((item) => (item.product.id === id ? { ...item, qty: item.qty - 1 } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const total = cart.reduce((sum, item) => sum + calcItemLineTotal(item.product, item.qty), 0);

  const handleCheckout = async () => {
    setShowConfirm(false);
    setLoading(true);
    try {
      const targetPcVal = targetType === "pc" ? (selectedPc || "PC-01") : "KASIR";
      const buyerNameVal = buyerName.trim() || (targetType === "pc" ? `Pemain ${targetPcVal}` : "Tamu Kasir");

      const res = await fetch("/api/kasir/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cart,
          total,
          target_pc: targetPcVal,
          buyer_name: buyerNameVal
        })
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data?.error || "Gagal memproses pembayaran kasir");
        setLoading(false);
        return;
      }

      setCart([]);
      setBuyerName("");
      await loadData();
      alert("Pembayaran lunas dan stok barang berhasil dipotong");
    } catch (_) {
      alert("Terjadi gangguan koneksi jaringan");
    } finally {
      setLoading(false);
    }
  };

  const hubActive = Boolean(db?.settings?.hub_active);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showConfirm) {
        if (e.key === "Escape") {
          e.preventDefault();
          setShowConfirm(false);
          return;
        }
        if (e.key === "Enter" && !loading) {
          e.preventDefault();
          handleCheckout();
          return;
        }
        return;
      }

      if ((e.key === "/" || e.key === "F3") && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (search) {
          e.preventDefault();
          setSearch("");
        } else if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (e.key === "F9" && cart.length > 0 && !loading && !hubActive) {
        e.preventDefault();
        setShowConfirm(true);
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showConfirm, loading, search, cart, total, targetType, selectedPc, buyerName, hubActive]);

  const cleanName = (name: string) => {
    return name.replace(/\(|\)/g, "").replace(/\//g, " atau ");
  };

  const getCategoryLabel = (cat: string) => {
    if (cat === "food") return "Makanan";
    if (cat === "drink") return "Minuman";
    return "Lainnya";
  };

  const getPosIconSrc = (item: InventoryItem) => {
    const lower = item.name.toLowerCase();
    if (/(kopi|coffee|good\s*day|kapal\s*api|cappuccino|latte|torabika|nescafe|luwak)/.test(lower)) {
      return "/gcnet/icons/pos/pos-kopi.svg";
    }
    if (/(snack|chitato|keripik|wafer|biskuit|kacang|beng|tango|oreo|qtela|kusuka|nabati|ciki|roti)/.test(lower)) {
      return "/gcnet/icons/pos/pos-snack.svg";
    }
    if (item.category === "food") return "/gcnet/icons/pos/pos-makanan.svg";
    if (item.category === "drink") return "/gcnet/icons/pos/pos-minuman.svg";
    return "/gcnet/icons/pos/pos-voucher.svg";
  };

  if (!db) {
    return (
      <div className="min-h-screen bg-gc-bg p-8 flex items-center justify-center">
        <div className="font-mono tracking-wider uppercase text-gc-muted text-xs animate-pulse">
          Memuat data kasir...
        </div>
      </div>
    );
  }

  const inventoryItems = (db.inventory || []).filter((p: InventoryItem) => {
    if (p.category === "staff_account") return false;
    const matchCat = selectedCategory === "all" || p.category === selectedCategory;
    const matchSearch = cleanName(p.name).toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const activePcs = db.pcs || [];

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink">
        <div className="max-w-[1440px] 2xl:max-w-[1720px] mx-auto flex flex-col lg:flex-row gap-4 sm:gap-5 items-start">
          
          {/* Sisi Kiri: Katalog Barang */}
          <div className="flex-1 w-full space-y-4">
            
            {hubActive && (
              <HubLockNotice>Penjualan dicatat di GC Net Hub. Halaman ini hanya untuk melihat harga dan stok.</HubLockNotice>
            )}

            {/* Header Toolbar */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 pb-3 sm:pb-3.5 border-b border-gc-line">
              <div className="flex items-center gap-3">
                <div className="p-2 sm:p-2.5 bg-gc-accent/10 border border-gc-accent/25 rounded-lg text-gc-accent shrink-0">
                  <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={22} />
                </div>
                <div>
                  <h1 className="text-lg sm:text-xl md:text-2xl font-bold text-gc-ink tracking-tight">
                    Meja Kasir dan Warung
                  </h1>
                  <p className="text-xs text-gc-muted mt-0.5">
                    Penjualan makanan, minuman, dan inventaris kasir warnet
                  </p>
                </div>
              </div>

              {/* Kontrol Pencarian, Filter Kategori, dan Mode Tampilan */}
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                
                {/* Input Pencarian dengan Shortcut Badge */}
                <div className="relative w-full sm:w-44 xl:w-52">
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Cari barang kasir..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full h-9 bg-gc-panel border border-gc-line hover:border-gc-line-focus pl-3 pr-7 text-xs text-gc-ink placeholder:text-gc-muted rounded-lg outline-none focus:border-gc-accent focus-visible:ring-2 focus-visible:ring-gc-accent/25 transition"
                  />
                  {search ? (
                    <button
                      onClick={() => setSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink transition"
                      title="Bersihkan pencarian"
                    >
                      <X size={13} />
                    </button>
                  ) : (
                    <kbd
                      className="hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 px-1 py-0.5 text-[10px] font-mono font-semibold text-gc-muted bg-gc-soft border border-gc-line rounded pointer-events-none"
                      title="Shortcut keyboard tombol garis miring"
                    >
                      /
                    </kbd>
                  )}
                </div>

                {/* Filter Kategori */}
                <div className="bg-gc-panel border border-gc-line p-0.5 rounded-lg flex gap-1 overflow-x-auto">
                  {(["all", "food", "drink", "other"] as const).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                        selectedCategory === cat
                          ? "bg-gc-accent text-gc-on-accent shadow-sm font-bold"
                          : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft"
                      }`}
                    >
                      {cat === "all" ? "Semua" : cat === "food" ? "Makanan" : cat === "drink" ? "Minuman" : "Lainnya"}
                    </button>
                  ))}
                </div>

                {/* Tombol Pengalih Tampilan Kotak vs Baris */}
                <div className="bg-gc-panel border border-gc-line p-0.5 rounded-lg flex items-center gap-1">
                  <button
                    onClick={() => handleSetViewMode("grid")}
                    title="Tampilan Kotak Kompak"
                    className={`p-1.5 rounded-md transition ${
                      viewMode === "grid"
                        ? "bg-gc-accent text-gc-on-accent font-bold shadow-sm"
                        : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft"
                    }`}
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    onClick={() => handleSetViewMode("list")}
                    title="Tampilan Baris Cepat"
                    className={`p-1.5 rounded-md transition ${
                      viewMode === "list"
                        ? "bg-gc-accent text-gc-on-accent font-bold shadow-sm"
                        : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft"
                    }`}
                  >
                    <List size={15} />
                  </button>
                </div>

                {/* Hint Bar Tombol Cepat Keyboard */}
                <div className="hidden lg:flex items-center gap-2 text-[10px] text-gc-muted bg-gc-panel border border-gc-line px-2.5 py-1 rounded-lg">
                  <span className="flex items-center gap-1">
                    <kbd className="px-1 py-0.5 bg-gc-soft border border-gc-line rounded text-[9px] text-gc-ink font-mono font-semibold">/</kbd> Cari
                  </span>
                  <span className="text-gc-line-focus">•</span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1 py-0.5 bg-gc-soft border border-gc-line rounded text-[9px] text-gc-ink font-mono font-semibold">F9</kbd> Bayar
                  </span>
                  <span className="text-gc-line-focus">•</span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1 py-0.5 bg-gc-soft border border-gc-line rounded text-[9px] text-gc-ink font-mono font-semibold">Esc</kbd> Reset
                  </span>
                </div>

              </div>
            </div>

            {/* Tampilan 1: Mode Kotak Kompak Berwarna (Grid Tile) */}
            {viewMode === "grid" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
                {inventoryItems.map((p: InventoryItem) => {
                  const inCart = cart.find((c) => c.product.id === p.id)?.qty || 0;
                  const isOutOfStock = p.stock - inCart <= 0;
                  const isFood = p.category === "food";
                  const isDrink = p.category === "drink";
                  const iconSrc = getPosIconSrc(p);

                  return (
                    <button
                      key={p.id}
                      disabled={isOutOfStock}
                      onClick={() => addToCart(p)}
                      className={`relative text-left p-2.5 sm:p-3 rounded-xl border transition-all flex flex-col justify-between min-h-[96px] sm:min-h-[102px] overflow-hidden ${
                        isOutOfStock
                          ? "opacity-45 cursor-not-allowed bg-gc-soft border-gc-line"
                          : inCart > 0
                          ? "bg-gc-panel border-gc-accent ring-1 ring-gc-accent/35 shadow-sm"
                          : "bg-gc-panel border-gc-line hover:border-gc-line-focus hover:bg-gc-soft/50"
                      }`}
                    >
                      {/* Baris Atas: Kategori dan Stok */}
                      <div className="flex items-center justify-between w-full gap-1">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                            isFood
                              ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30"
                              : isDrink
                              ? "bg-gc-accent/10 text-gc-accent border-gc-accent/25"
                              : "bg-gc-soft text-gc-muted border-gc-line"
                          }`}
                        >
                          <GcIcon src={iconSrc} size={11} />
                          <span>{getCategoryLabel(p.category)}</span>
                        </span>

                        <div className="flex items-center gap-1">
                          {inCart > 0 && (
                            <span className="bg-gc-accent text-gc-on-accent font-mono font-black tabular-nums text-[10px] px-1.5 py-0.5 rounded-full shadow-sm">
                              x{inCart}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded border ${
                              p.stock <= 3
                                ? "bg-gc-red-soft text-gc-red border-gc-red/35 font-bold"
                                : p.stock <= 5
                                ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35"
                                : "bg-gc-soft text-gc-muted border-gc-line"
                            }`}
                          >
                            {isOutOfStock ? "Habis" : `Stok ${p.stock}`}
                          </span>
                        </div>
                      </div>

                      {/* Baris Bawah: Judul Alami dan Harga */}
                      <div className="mt-2">
                        <h3 className="text-xs sm:text-sm font-semibold text-gc-ink tracking-normal line-clamp-2 min-h-[2.2rem] leading-snug">
                          {cleanName(p.name)}
                        </h3>
                        <p className="text-gc-accent font-mono font-bold text-xs sm:text-sm tabular-nums mt-0.5">
                          <span className="text-[10px] font-semibold mr-0.5">Rp</span>
                          {p.price.toLocaleString("id-ID")}
                        </p>
                        {p.bundle_qty && p.bundle_qty >= 2 && p.bundle_price && p.bundle_price > 0 ? (
                          <p className="text-[10px] font-mono font-bold text-gc-prepay tabular-nums mt-0.5">
                            Beli {p.bundle_qty} jadi Rp {p.bundle_price.toLocaleString("id-ID")}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tampilan 2: Mode Baris Cepat (List View) */}
            {viewMode === "list" && (
              <div className="space-y-1.5">
                {inventoryItems.map((p: InventoryItem) => {
                  const inCart = cart.find((c) => c.product.id === p.id)?.qty || 0;
                  const isOutOfStock = p.stock - inCart <= 0;
                  const isFood = p.category === "food";
                  const isDrink = p.category === "drink";
                  const iconSrc = getPosIconSrc(p);

                  return (
                    <div
                      key={p.id}
                      className={`p-2 px-3 sm:px-3.5 bg-gc-panel border rounded-xl flex items-center justify-between gap-2.5 transition-all ${
                        isOutOfStock
                          ? "opacity-45 border-gc-line"
                          : inCart > 0
                          ? "border-gc-accent ring-1 ring-gc-accent/25"
                          : "border-gc-line hover:border-gc-line-focus"
                      }`}
                    >
                      {/* Kiri: Icon Kategori dan Nama */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                            isFood
                              ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30"
                              : isDrink
                              ? "bg-gc-accent/10 text-gc-accent border-gc-accent/25"
                              : "bg-gc-soft text-gc-muted border-gc-line"
                          }`}
                        >
                          <GcIcon src={iconSrc} size={15} />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-xs sm:text-sm font-semibold text-gc-ink break-words line-clamp-1">
                              {cleanName(p.name)}
                            </h3>
                            <span
                              className={`text-[10px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded shrink-0 border ${
                                p.stock <= 3
                                  ? "bg-gc-red-soft text-gc-red border-gc-red/35 font-bold"
                                  : "bg-gc-soft text-gc-muted border-gc-line"
                              }`}
                            >
                              {isOutOfStock ? "Habis" : `Sisa ${p.stock}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] text-gc-muted font-medium">
                              {getCategoryLabel(p.category)}
                            </span>
                            {p.bundle_qty && p.bundle_qty >= 2 && p.bundle_price && p.bundle_price > 0 ? (
                              <span className="text-[10px] font-mono font-bold text-gc-prepay tabular-nums">
                                {p.bundle_qty}x Rp {p.bundle_price.toLocaleString("id-ID")}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Kanan: Harga dan Kontrol Tambah */}
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-gc-accent font-mono font-bold text-xs sm:text-sm tabular-nums">
                          <span className="text-[10px] font-semibold mr-0.5">Rp</span>
                          {p.price.toLocaleString("id-ID")}
                        </span>

                        {inCart > 0 ? (
                          <div className="flex items-center gap-1 bg-gc-soft border border-gc-line px-1 py-0.5 rounded-lg">
                            <button
                              onClick={() => decrementCart(p.id)}
                              className="w-5 h-5 flex items-center justify-center text-gc-ink hover:bg-gc-hover rounded transition"
                            >
                              <Minus size={11} />
                            </button>
                            <span className="w-5 text-center font-mono tabular-nums font-bold text-xs text-gc-accent">
                              {inCart}
                            </span>
                            <button
                              onClick={() => addToCart(p)}
                              disabled={isOutOfStock}
                              className="w-5 h-5 flex items-center justify-center text-gc-ink hover:bg-gc-hover disabled:opacity-30 rounded transition"
                            >
                              <Plus size={11} />
                            </button>
                          </div>
                        ) : (
                          <button
                            disabled={isOutOfStock}
                            onClick={() => addToCart(p)}
                            className="h-7 px-2.5 bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-ink border border-gc-line disabled:opacity-30 rounded-lg text-xs font-semibold transition"
                          >
                            Tambah
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {inventoryItems.length === 0 && (
              <div className="text-gc-muted text-xs p-8 text-center bg-gc-panel border border-gc-line rounded-xl">
                Tidak ada barang jualan yang cocok dengan pencarian.
              </div>
            )}

          </div>

          {/* Sisi Kanan: Keranjang Kasir & Konteks Pengantaran */}
          <div className="w-full lg:w-[340px] xl:w-[360px] 2xl:w-[400px] shrink-0 lg:sticky lg:top-6 pb-20 lg:pb-0">
            <div className="bg-gc-panel border border-gc-line rounded-xl p-3.5 sm:p-4 flex flex-col shadow-sm gap-3 lg:h-[calc(100dvh-6.5rem)]">
              
              {/* Header Keranjang */}
              <div className="flex items-center justify-between pb-2.5 border-b border-gc-line shrink-0">
                <h2 className="font-bold text-xs sm:text-sm text-gc-ink flex items-center gap-2 tracking-tight">
                  <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={16} className="text-gc-accent" />
                  <span>Keranjang Kasir</span>
                  {cart.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-gc-accent/10 text-gc-accent border border-gc-accent/25 font-mono text-[10px] font-bold tabular-nums">
                      {cart.reduce((sum, i) => sum + i.qty, 0)} pcs
                    </span>
                  )}
                </h2>
                {cart.length > 0 && (
                  <button
                    onClick={() => setCart([])}
                    className="text-[11px] text-gc-red font-bold hover:underline"
                  >
                    Kosongkan
                  </button>
                )}
              </div>

              {/* Konteks Target Pesanan Kasir */}
              <div className="space-y-2 bg-gc-soft border border-gc-line p-2.5 rounded-lg shrink-0">
                <span className="text-[11px] font-semibold text-gc-muted block">
                  Tujuan Pesanan
                </span>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTargetType("walkin")}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      targetType === "walkin"
                        ? "bg-gc-panel text-gc-ink border border-gc-line-focus shadow-sm font-bold"
                        : "text-gc-muted hover:text-gc-ink"
                    }`}
                  >
                    <User size={13} />
                    <span>Bawa Sendiri</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetType("pc")}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      targetType === "pc"
                        ? "bg-gc-accent text-gc-on-accent font-bold shadow-sm"
                        : "text-gc-muted hover:text-gc-ink"
                    }`}
                  >
                    <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={13} />
                    <span>Antar ke PC</span>
                  </button>
                </div>

                {targetType === "pc" && (
                  <div className="pt-0.5 space-y-1">
                    <label className="text-[11px] text-gc-muted font-medium block">
                      Pilih Nomor PC
                    </label>
                    <select
                      value={selectedPc}
                      onChange={(e) => setSelectedPc(e.target.value)}
                      className="w-full bg-gc-panel border border-gc-line p-1.5 rounded-md text-xs text-gc-ink focus:border-gc-accent outline-none"
                    >
                      <option value="">Pilih PC Pemesan</option>
                      {activePcs.map((pc) => (
                        <option key={pc.id} value={pc.id}>
                          {pc.name} • {pc.status === "occupied" ? "Sedang Main" : "Tersedia"}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Daftar Barang di Keranjang */}
              {cart.length === 0 ? (
                <div className="flex-1 min-h-[200px] py-8 flex flex-col items-center justify-center text-gc-muted font-medium text-xs space-y-1.5 border border-dashed border-gc-line rounded-lg bg-gc-soft/40">
                  <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={24} className="opacity-45" />
                  <span>Keranjang Masih Kosong</span>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gc-line pr-1 custom-card-scrollbar">
                  {cart.map((item) => {
                    const lineTotal = calcItemLineTotal(item.product, item.qty);
                    const normalTotal = item.product.price * item.qty;
                    const saved = normalTotal - lineTotal;
                    return (
                    <div key={item.product.id} className="py-2.5 first:pt-1 flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0 pr-1">
                        <h4 className="font-semibold text-gc-ink text-xs break-words line-clamp-1">
                          {cleanName(item.product.name)}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <p className="text-gc-accent font-mono font-bold text-xs tabular-nums">
                            <span className="text-[10px] font-semibold mr-0.5">Rp</span>
                            {lineTotal.toLocaleString("id-ID")}
                          </p>
                          {saved > 0 && (
                            <span className="text-[10px] font-mono font-bold text-gc-prepay tabular-nums">
                              hemat Rp {saved.toLocaleString("id-ID")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => decrementCart(item.product.id)}
                          className="w-5 h-5 flex items-center justify-center bg-gc-soft border border-gc-line text-gc-ink hover:bg-gc-hover font-bold text-xs transition rounded"
                        >
                          -
                        </button>
                        <span className="w-5 text-center font-mono tabular-nums font-bold text-xs text-gc-ink">
                          {item.qty}
                        </span>
                        <button
                          onClick={() => addToCart(item.product)}
                          disabled={item.qty >= item.product.stock}
                          className="w-5 h-5 flex items-center justify-center bg-gc-soft border border-gc-line text-gc-ink hover:bg-gc-hover font-bold text-xs transition rounded disabled:opacity-30"
                        >
                          +
                        </button>
                        <button
                          onClick={() => removeFromCart(item.product.id)}
                          className="p-1 text-gc-muted hover:text-gc-red transition ml-0.5"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}

              {/* Total dan Tombol Bayar */}
              <div className="pt-3 border-t border-gc-line space-y-2.5 shrink-0 mt-auto">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gc-muted font-medium">
                    Total Pembayaran
                  </span>
                  <span className="text-lg sm:text-xl font-mono font-black text-gc-accent tabular-nums">
                    <span className="text-xs font-bold mr-0.5">Rp</span>
                    {total.toLocaleString("id-ID")}
                  </span>
                </div>

                <button
                  disabled={cart.length === 0 || loading || hubActive}
                  onClick={() => setShowConfirm(true)}
                  className="w-full h-10 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-40 text-gc-on-accent font-bold text-xs uppercase tracking-wider rounded-lg transition shadow-sm flex items-center justify-center gap-2 active:scale-95"
                >
                  <span>{loading ? "Memproses..." : "Bayar Cash Lunas"}</span>
                  <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-gc-on-accent/15 text-gc-on-accent font-bold rounded border border-gc-on-accent/25" title="Shortcut keyboard F9">
                    F9
                  </kbd>
                </button>
              </div>

            </div>
          </div>

        </div>

        {/* Modal Konfirmasi Pembayaran Polished */}
        {showConfirm && (
          <div className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-gc-panel border border-gc-line rounded-2xl p-5 sm:p-6 w-full max-w-sm shadow-2xl space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-extrabold tracking-wider text-gc-accent bg-gc-accent/10 border border-gc-accent/25 px-2.5 py-0.5 rounded-full uppercase">
                    KASIR F&B
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-gc-muted">
                    {cart.length} Item
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-black text-gc-ink tracking-tight uppercase">
                  Konfirmasi Pembayaran
                </h2>
                <div className="text-xs text-gc-muted mt-1 flex items-center justify-between">
                  <span>Tujuan Pesanan:</span>
                  <strong className="text-gc-ink font-bold">{targetType === "pc" ? `Antar ke ${selectedPc || "Meja PC"}` : "Bawa Sendiri"}</strong>
                </div>
              </div>

              <div className="border border-gc-line divide-y divide-gc-line rounded-xl max-h-48 overflow-y-auto bg-gc-soft/60 custom-scrollbar">
                {cart.map((item) => (
                  <div key={item.product.id} className="flex justify-between items-center px-3 py-2 text-xs">
                    <span className="text-gc-ink font-medium">{cleanName(item.product.name)} ×{item.qty}</span>
                    <span className="text-gc-accent font-mono font-bold tabular-nums">
                      <span className="text-[10px] font-semibold mr-0.5">Rp</span>
                      {(item.product.price * item.qty).toLocaleString("id-ID")}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-between">
                <span className="text-xs text-gc-muted font-bold uppercase">Total Tagihan:</span>
                <span className="text-lg font-mono font-black text-gc-ink tabular-nums tracking-tight">
                  Rp {total.toLocaleString("id-ID")}
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] text-gc-muted">
                <span>Enter konfirmasi lunas</span>
                <span>Esc batal</span>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 h-10 bg-gc-soft border border-gc-line hover:bg-gc-hover text-gc-ink rounded-xl font-bold text-xs uppercase flex items-center justify-center gap-1.5 transition"
                >
                  <span>Batal</span>
                  <kbd className="px-1.5 py-0.5 bg-gc-panel border border-gc-line text-gc-muted text-[9px] font-mono rounded font-semibold">Esc</kbd>
                </button>
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={loading}
                  className="flex-1 h-10 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-50 text-gc-on-accent rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5 transition shadow-sm"
                >
                  <Check size={15} />
                  <span>{loading ? "Memproses..." : "Lunas"}</span>
                  <kbd className="px-1.5 py-0.5 bg-black/15 text-gc-on-accent text-[9px] font-mono rounded font-black">Enter</kbd>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </PinGuard>
  );
}
