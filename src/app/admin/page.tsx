"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ShoppingCart,
  Circle,
  Plus,
  Minus,
  Trash2,
  Search,
  Sparkles,
  DollarSign,
} from "lucide-react";
import { useDebounce } from "use-debounce";
import GcIcon from "@/components/gc-icon";

/* ── Mock Data ── */
const ADMIN_PCS = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1,
  name: `PC ${String(i + 1).padStart(2, "0")}`,
  status: [1, 4, 7].includes(i) ? ("occupied" as const) : ("available" as const),
  player: [1, 4, 7].includes(i) ? ["Agus", "Budi", "Citra"][Math.floor(i / 3)] : null,
  time_left: [1, 4, 7].includes(i) ? `${2 + i}:15:00` : null,
}));

const MOCK_ITEMS = [
  { id: 1, name: "Es Teh Manis", price: 5000, category: "Minuman" },
  { id: 2, name: "Kopi Hitam", price: 7000, category: "Minuman" },
  { id: 3, name: "Mie Goreng", price: 12000, category: "Makanan" },
  { id: 4, name: "Nasi Goreng", price: 15000, category: "Makanan" },
  { id: 5, name: "Gorengan 5 Pcs", price: 10000, category: "Makanan" },
  { id: 6, name: "Aqua 600ml", price: 4000, category: "Minuman" },
  { id: 7, name: "Pop Mie", price: 8000, category: "Makanan" },
  { id: 8, name: "Teh Botol", price: 5000, category: "Minuman" },
];

const MOCK_DAILY = {
  totalWarnet: 450000,
  totalFnb: 230000,
  totalTrx: 48,
  pcUsageHours: 64,
};

type CartItem = { id: number; name: string; price: number; qty: number };

const TABS = [
  { key: "warnet", label: "Warnet", iconSrc: "/gcnet/icons/nav/nav-komputer.svg" },
  { key: "pos", label: "POS F&B", iconSrc: "/gcnet/icons/nav/nav-transaksi.svg" },
  { key: "analytics", label: "AI Analytics", iconSrc: "/gcnet/icons/nav/nav-log.svg" },
  { key: "report", label: "Laporan", iconSrc: "/gcnet/icons/nav/nav-transaksi.svg" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("warnet");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch] = useDebounce(searchText, 300);

  /* POS helpers */
  const addToCart = (item: (typeof MOCK_ITEMS)[number]) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) return prev.map((c) => (c.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { id: item.id, name: item.name, price: item.price, qty: 1 }];
    });
  };

  const updateQty = (id: number, delta: number) => {
    setCart((prev) =>
      prev.map((c) => (c.id === id ? { ...c, qty: Math.max(0, c.qty + delta) } : c)).filter((c) => c.qty > 0)
    );
  };

  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const filteredItems = MOCK_ITEMS.filter((item) =>
    item.name.toLowerCase().includes(debouncedSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-gc-bg text-gc-ink">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8 md:py-12 pt-16 md:pt-10">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-5 border-b border-gc-line">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gc-accent/12 border border-gc-accent/25 text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={22} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gc-ink flex items-center gap-2.5">
                Admin Dashboard
                <span className="px-2 py-0.5 bg-gc-postpay-fill text-gc-postpay text-[10px] font-bold uppercase tracking-wider rounded border border-gc-postpay/35">
                  WIP
                </span>
              </h1>
              <p className="text-xs text-gc-muted mt-0.5">
                Ringkasan operasional warnet, POS F&amp;B, dan rekap harian
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 p-1 bg-gc-soft rounded-xl border border-gc-line overflow-x-auto">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    isActive ? "text-gc-on-accent" : "text-gc-muted hover:text-gc-ink"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="admin-tab"
                      className="absolute inset-0 bg-gc-accent rounded-lg"
                      transition={{ type: "spring", stiffness: 350, damping: 30 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <GcIcon src={tab.iconSrc} size={14} />
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content */}
        <AnimatePresence mode="wait">
          {/* ══════ WARNET TAB ══════ */}
          {activeTab === "warnet" && (
            <motion.div
              key="warnet"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="bg-gc-panel border border-gc-line p-5 md:p-7 rounded-2xl"
            >
              <div className="flex-1 min-w-0 mb-5">
                <h2 className="text-base md:text-lg font-extrabold text-gc-ink tracking-tight">
                  Status Workstation Arena
                </h2>
                <p className="text-gc-muted text-xs mt-0.5">
                  Preview mock data status PC aktif dan tersedia
                </p>
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {ADMIN_PCS.map((pc) => {
                  const isOccupied = pc.status === "occupied";
                  return (
                    <button
                      key={pc.id}
                      type="button"
                      className={`relative rounded-xl border p-4 text-left transition-all min-h-[104px] flex flex-col justify-between group ${
                        isOccupied
                          ? "bg-gc-postpay-fill border-gc-postpay/35"
                          : "bg-gc-soft/60 border-gc-line hover:border-gc-accent hover:bg-gc-hover cursor-pointer"
                      }`}
                      onClick={() => {
                        if (!isOccupied) alert(`Mock: PC ${pc.name} diaktifkan! Timer mulai.`);
                      }}
                    >
                      <div className="flex justify-between items-start">
                        <span className="font-mono tabular-nums font-bold text-xs text-gc-ink">{pc.name}</span>
                        <Circle
                          size={8}
                          className={isOccupied ? "text-gc-postpay fill-gc-postpay" : "text-gc-prepay fill-gc-prepay"}
                        />
                      </div>
                      {isOccupied && pc.player && (
                        <div className="mt-3">
                          <div className="text-xs font-bold text-gc-ink">{pc.player}</div>
                          <div className="text-[11px] font-mono tabular-nums font-bold text-gc-postpay mt-0.5">{pc.time_left}</div>
                        </div>
                      )}
                      {!isOccupied && (
                        <div className="mt-3 text-[11px] text-gc-muted group-hover:text-gc-accent font-semibold transition-colors">
                          Klik untuk aktifkan
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ══════ POS TAB ══════ */}
          {activeTab === "pos" && (
            <motion.div
              key="pos"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-4"
            >
              {/* Menu */}
              <div className="lg:col-span-2 bg-gc-panel border border-gc-line p-5 md:p-7 rounded-2xl">
                <div className="mb-5">
                  <h2 className="text-base md:text-lg font-extrabold text-gc-ink mb-3">Menu F&amp;B</h2>
                  {/* Search */}
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Cari menu..."
                      aria-label="Cari menu F&B"
                      className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus rounded-lg pl-9 pr-4 py-2.5 text-sm text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addToCart(item)}
                      className="flex items-center justify-between p-4 rounded-xl border border-gc-line bg-gc-soft/45 hover:border-gc-accent hover:bg-gc-hover transition-all text-left group"
                    >
                      <div>
                        <div className="text-sm font-bold text-gc-ink">{item.name}</div>
                        <div className="text-xs text-gc-muted">{item.category}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono tabular-nums font-bold text-gc-accent">
                          Rp {item.price.toLocaleString("id-ID")}
                        </span>
                        <div className="w-7 h-7 rounded-lg bg-gc-panel border border-gc-line flex items-center justify-center group-hover:bg-gc-accent group-hover:border-gc-accent transition-colors">
                          <Plus size={12} className="text-gc-muted group-hover:text-gc-on-accent transition-colors" />
                        </div>
                      </div>
                    </button>
                  ))}
                  {filteredItems.length === 0 && (
                    <div className="col-span-2 text-center py-10 flex flex-col items-center gap-2">
                      <img
                        src="/gcnet/images/empty/empty-select-pc.png"
                        alt="Menu tidak ditemukan"
                        width={84}
                        height={84}
                        className="w-[84px] h-[84px] object-contain"
                      />
                      <p className="text-sm font-bold text-gc-ink">Tidak ada item ditemukan</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Cart */}
              <div className="bg-gc-panel border border-gc-line p-5 md:p-6 rounded-2xl flex flex-col">
                <h3 className="text-sm font-extrabold text-gc-ink mb-4 flex items-center gap-2">
                  <ShoppingCart size={16} className="text-gc-accent" />
                  Keranjang
                  {cart.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums font-bold bg-gc-accent/12 text-gc-accent border border-gc-accent/25 px-2 py-0.5 rounded-full ml-auto">
                      {cart.reduce((s, c) => s + c.qty, 0)} item
                    </span>
                  )}
                </h3>

                {cart.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-8 gap-2 text-center">
                    <img
                      src="/gcnet/images/empty/empty-select-pc.png"
                      alt="Keranjang kosong"
                      width={80}
                      height={80}
                      className="w-20 h-20 object-contain"
                    />
                    <span className="text-xs font-semibold text-gc-muted">Keranjang kosong</span>
                  </div>
                ) : (
                  <div className="flex-1 space-y-2 overflow-y-auto">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-3 rounded-xl bg-gc-soft/60 border border-gc-line">
                        <div>
                          <div className="text-xs font-bold text-gc-ink">{item.name}</div>
                          <div className="text-[11px] font-mono tabular-nums text-gc-muted">
                            Rp {(item.price * item.qty).toLocaleString("id-ID")}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            aria-label={`Kurangi ${item.name}`}
                            className="w-6 h-6 rounded-md bg-gc-panel border border-gc-line flex items-center justify-center hover:bg-gc-hover transition-colors"
                          >
                            {item.qty === 1 ? <Trash2 size={10} className="text-gc-red" /> : <Minus size={10} className="text-gc-ink" />}
                          </button>
                          <span className="text-xs font-mono tabular-nums font-bold w-6 text-center text-gc-ink">{item.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            aria-label={`Tambah ${item.name}`}
                            className="w-6 h-6 rounded-md bg-gc-panel border border-gc-line flex items-center justify-center hover:bg-gc-hover transition-colors"
                          >
                            <Plus size={10} className="text-gc-ink" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {cart.length > 0 && (
                  <div className="border-t border-gc-line pt-4 mt-4">
                    <div className="flex justify-between items-center mb-3">
                      <span className="text-xs text-gc-muted font-bold">Total</span>
                      <span className="font-mono tabular-nums font-extrabold text-base text-gc-accent">
                        Rp {cartTotal.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        alert(`Mock: Transaksi Rp ${cartTotal.toLocaleString("id-ID")} berhasil.`);
                        setCart([]);
                      }}
                      className="w-full bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold rounded-xl py-2.5 text-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                    >
                      <DollarSign size={16} />
                      Bayar
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* ══════ AI ANALYTICS TAB ══════ */}
          {activeTab === "analytics" && (
            <motion.div
              key="analytics"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="bg-gc-panel border border-gc-line p-6 md:p-8 rounded-2xl min-h-[380px] flex flex-col items-center justify-center text-center"
            >
              <div className="w-16 h-16 rounded-2xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center mb-5">
                <Sparkles size={28} className="text-gc-accent" />
              </div>
              <h2 className="text-lg font-extrabold text-gc-ink mb-2">Gemini AI Analytics</h2>
              <p className="text-sm text-gc-muted font-medium max-w-sm">
                Insight otomatis dari data omzet, pemakaian PC, dan stok F&amp;B. Menunggu integrasi backend di Step 3.
              </p>
              <div className="flex flex-wrap justify-center gap-2 mt-6">
                {["Ringkasan Omzet", "Trend Harian", "Rekomendasi Stok", "Peak Hours"].map((f) => (
                  <span key={f} className="text-xs text-gc-ink font-semibold bg-gc-soft border border-gc-line px-3 py-1 rounded-full">
                    {f}
                  </span>
                ))}
              </div>
            </motion.div>
          )}

          {/* ══════ REPORT TAB ══════ */}
          {activeTab === "report" && (
            <motion.div
              key="report"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="bg-gc-panel border border-gc-line p-5 md:p-7 rounded-2xl"
            >
              <h2 className="text-base md:text-lg font-extrabold text-gc-ink mb-5">Rekap Harian</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl bg-gc-soft/60 border border-gc-line p-4">
                  <div className="text-xs text-gc-muted font-bold mb-1.5">Omzet Warnet</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-gc-accent">
                    Rp {MOCK_DAILY.totalWarnet.toLocaleString("id-ID")}
                  </div>
                </div>
                <div className="rounded-xl bg-gc-soft/60 border border-gc-line p-4">
                  <div className="text-xs text-gc-muted font-bold mb-1.5">Omzet F&amp;B</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-gc-accent">
                    Rp {MOCK_DAILY.totalFnb.toLocaleString("id-ID")}
                  </div>
                </div>
                <div className="rounded-xl bg-gc-soft/60 border border-gc-line p-4">
                  <div className="text-xs text-gc-muted font-bold mb-1.5">Total Transaksi</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-gc-ink">{MOCK_DAILY.totalTrx}</div>
                </div>
                <div className="rounded-xl bg-gc-soft/60 border border-gc-line p-4">
                  <div className="text-xs text-gc-muted font-bold mb-1.5">Jam Pemakaian PC</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-gc-ink">{MOCK_DAILY.pcUsageHours} jam</div>
                </div>
              </div>

              <div className="mt-5 rounded-xl bg-gc-accent/10 border border-gc-accent/30 p-5">
                <div className="text-xs text-gc-muted font-bold uppercase tracking-wider mb-1.5">Grand Total Hari Ini</div>
                <div className="text-3xl font-extrabold font-mono tabular-nums text-gc-accent">
                  Rp {(MOCK_DAILY.totalWarnet + MOCK_DAILY.totalFnb).toLocaleString("id-ID")}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
