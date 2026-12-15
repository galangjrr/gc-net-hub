"use client";

import { useState, useEffect } from "react";
import { Plus, Pencil, Trash2, Package, X, Check } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, InventoryItem } from "@/lib/db";
import GcIcon from "@/components/gc-icon";

export default function StokKasirPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [newInv, setNewInv] = useState({ name: "", price: "", stock: "", category: "food" });
  const [editingInv, setEditingInv] = useState<InventoryItem | null>(null);
  const [editForm, setEditForm] = useState({ name: "", price: "", stock: "", category: "food" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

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
    const interval = setInterval(() => { if (!document.hidden) loadData(); }, 60000);
    return () => clearInterval(interval);
  }, []);

  const addInv = async () => {
    if (!newInv.name.trim() || !newInv.price || newInv.stock === "") {
      return alert("Lengkapi nama barang, harga, dan stok awal!");
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newInv.name.trim(),
          price: Number(newInv.price),
          stock: Number(newInv.stock),
          category: newInv.category,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menambah barang");
      }
      setNewInv({ name: "", price: "", stock: "", category: "food" });
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal menambah barang");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (inv: InventoryItem) => {
    setEditingInv(inv);
    setEditForm({
      name: inv.name,
      price: String(inv.price),
      stock: String(inv.stock),
      category: inv.category,
    });
  };

  const saveEdit = async () => {
    if (!editingInv) return;
    if (!editForm.name.trim() || !editForm.price || editForm.stock === "") {
      return alert("Lengkapi semua field edit barang!");
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingInv.id,
          name: editForm.name.trim(),
          price: Number(editForm.price),
          stock: Number(editForm.stock),
          category: editForm.category,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal update data stok");
      }
      setEditingInv(null);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal update data stok");
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteInv = async (id: string, name: string) => {
    if (!confirm(`Yakin hapus stok barang "${name}"?`)) return;
    try {
      const res = await fetch("/api/inventory", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menghapus barang");
      }
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal menghapus barang");
    }
  };

  const updateStockQuick = async (inv: InventoryItem, delta: number) => {
    const newStock = Math.max(0, inv.stock + delta);
    try {
      const res = await fetch("/api/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...inv, stock: newStock }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal update stok");
      }
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Gagal update stok");
    }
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

  if (loading || !db) {
    return (
      <div className="min-h-screen bg-gc-bg p-8 font-mono tracking-wider text-gc-muted uppercase text-xs xl:text-sm animate-pulse flex items-center justify-center">
        Memuat Database Stok Kasir...
      </div>
    );
  }

  const items = (db.inventory || []).filter(i => {
    if (i.category === 'staff_account') return false;
    if (searchQuery) {
      return i.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        i.category.toLowerCase().includes(searchQuery.toLowerCase());
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink space-y-4 sm:space-y-5 pb-28">
      <div className="max-w-[1400px] 2xl:max-w-[1720px] mx-auto space-y-4 sm:space-y-5">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gc-line pb-3 sm:pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 bg-gc-accent/10 border border-gc-accent/25 rounded-lg text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={22} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-tight text-gc-ink flex items-center gap-2.5">
                Master Data Stok Kasir
              </h1>
              <p className="text-xs text-gc-muted tracking-tight mt-0.5">
                Manajemen inventaris makanan, minuman, dan item kasir warnet
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 self-start md:self-auto w-full md:w-auto">
            <input
              type="text"
              placeholder="Cari item stok kasir..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-gc-panel border border-gc-line hover:border-gc-line-focus px-3 h-9 sm:h-10 rounded-lg text-xs text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none w-full md:w-60 xl:w-72 transition"
            />
          </div>
        </div>
        
        {/* Form Tambah Item */}
        <div className="bg-gc-panel border border-gc-line rounded-xl p-4 xl:p-6 shadow-sm space-y-3">
          <h3 className="text-xs xl:text-sm uppercase tracking-wider font-bold text-gc-muted">
            Tambah Item Baru
          </h3>
          <div className="flex flex-wrap gap-3 xl:gap-4">
            <input
              type="text"
              placeholder="Nama Barang, contoh: Indomie Goreng"
              className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 xl:p-3.5 rounded-xl tracking-tight text-xs xl:text-sm flex-1 min-w-[200px] focus:border-gc-accent outline-none transition"
              value={newInv.name}
              onChange={(e) => setNewInv({...newInv, name: e.target.value})}
              onKeyDown={(e) => e.key === 'Enter' && addInv()}
            />
            <input
              type="number"
              placeholder="Harga Rp"
              className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 xl:p-3.5 rounded-xl text-xs xl:text-sm w-36 xl:w-44 focus:border-gc-accent outline-none font-mono tabular-nums transition"
              value={newInv.price}
              onChange={(e) => setNewInv({...newInv, price: e.target.value})}
              onKeyDown={(e) => e.key === 'Enter' && addInv()}
            />
            <input
              type="number"
              placeholder="Stok Awal"
              className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted p-3 xl:p-3.5 rounded-xl text-xs xl:text-sm w-32 xl:w-36 focus:border-gc-accent outline-none font-mono tabular-nums transition"
              value={newInv.stock}
              onChange={(e) => setNewInv({...newInv, stock: e.target.value})}
              onKeyDown={(e) => e.key === 'Enter' && addInv()}
            />
            <select
              className="bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink p-3 xl:p-3.5 rounded-xl tracking-tight text-xs xl:text-sm focus:border-gc-accent outline-none transition"
              value={newInv.category}
              onChange={(e) => setNewInv({...newInv, category: e.target.value})}
            >
              <option value="food">Makanan</option>
              <option value="drink">Minuman</option>
              <option value="other">Lainnya</option>
            </select>
            <button
              disabled={isSubmitting}
              onClick={addInv}
              className="shrink-0 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-50 font-bold flex items-center gap-2 rounded-xl text-xs xl:text-sm px-4 xl:px-6 py-3 xl:py-3.5 transition shadow-sm active:scale-95"
            >
              <Plus size={18} /> Tambah Stok
            </button>
          </div>
        </div>

        {/* Desktop View Table */}
        <div className="hidden md:block bg-gc-panel border border-gc-line rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left tracking-tight whitespace-nowrap">
              <thead className="bg-gc-soft text-gc-muted text-[10px] xl:text-xs uppercase font-bold border-b border-gc-line">
                <tr>
                  <th className="px-4 xl:px-6 py-3.5 xl:py-4 font-bold">Nama Barang</th>
                  <th className="px-4 xl:px-6 py-3.5 xl:py-4 font-bold">Kategori</th>
                  <th className="px-4 xl:px-6 py-3.5 xl:py-4 font-bold">Stok</th>
                  <th className="px-4 xl:px-6 py-3.5 xl:py-4 font-bold">Harga</th>
                  <th className="px-4 xl:px-6 py-3.5 xl:py-4 font-bold text-right">Aksi dan Quick Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gc-line bg-gc-panel">
                {items.map((inv: InventoryItem) => {
                  const iconSrc = getPosIconSrc(inv);
                  return (
                  <tr key={inv.id} className="hover:bg-gc-soft/60 transition-colors">
                    <td className="px-4 xl:px-6 py-4 xl:py-5 font-bold text-gc-ink text-sm xl:text-base">{inv.name}</td>
                    <td className="px-4 xl:px-6 py-4 xl:py-5 text-xs">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold ${
                        inv.category === 'food'
                          ? 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30'
                          : inv.category === 'drink'
                          ? 'bg-gc-accent/10 text-gc-accent border-gc-accent/25'
                          : 'bg-gc-soft text-gc-muted border-gc-line'
                      }`}>
                        <GcIcon src={iconSrc} size={13} />
                        <span>{inv.category === 'food' ? 'Makanan' : inv.category === 'drink' ? 'Minuman' : 'Lainnya'}</span>
                      </span>
                    </td>
                    <td className="px-4 xl:px-6 py-4 xl:py-5">
                      <span className={`px-3 py-1 rounded-lg font-mono font-bold text-xs xl:text-sm tabular-nums border ${
                        inv.stock <= 0
                          ? 'bg-gc-red-soft text-gc-red border-gc-red/40 animate-pulse'
                          : inv.stock < 5
                          ? 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay/40'
                          : 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30'
                      }`}>
                        {inv.stock} PCS
                      </span>
                    </td>
                    <td className="px-4 xl:px-6 py-4 xl:py-5 text-gc-accent font-mono font-extrabold text-base xl:text-lg tabular-nums">
                      Rp {inv.price.toLocaleString("id-ID")}
                    </td>
                    <td className="px-4 xl:px-6 py-4 xl:py-5 text-right">
                      <div className="flex items-center justify-end gap-2 xl:gap-2.5">
                        <button
                          onClick={() => updateStockQuick(inv, 1)}
                          className="text-xs font-mono tabular-nums font-bold bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-accent px-2.5 xl:px-3 py-1.5 border border-gc-line rounded-lg transition"
                          title="Tambah 1 Stok"
                        >
                          +1
                        </button>
                        <button
                          onClick={() => updateStockQuick(inv, 5)}
                          className="text-xs font-mono tabular-nums font-bold bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-accent px-2.5 xl:px-3 py-1.5 border border-gc-line rounded-lg transition"
                          title="Tambah 5 Stok"
                        >
                          +5
                        </button>
                        <button
                          onClick={() => updateStockQuick(inv, 10)}
                          className="text-xs font-mono tabular-nums font-bold bg-gc-accent/10 text-gc-accent hover:bg-gc-accent hover:text-gc-on-accent px-3 py-1.5 border border-gc-accent/30 rounded-lg transition"
                          title="Tambah 10 Stok"
                        >
                          +10
                        </button>
                        <button
                          onClick={() => handleOpenEdit(inv)}
                          className="p-2 bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-accent border border-gc-line rounded-lg transition"
                          title="Edit Barang"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => deleteInv(inv.id, inv.name)}
                          className="p-2 bg-gc-red-soft hover:bg-gc-red hover:text-white text-gc-red border border-gc-red/30 rounded-lg transition"
                          title="Hapus Barang"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-gc-muted text-xs xl:text-sm uppercase tracking-wider font-bold">
                      Belum ada data stok barang
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile View */}
        <div className="md:hidden flex flex-col gap-3">
          {items.map((inv: InventoryItem) => {
            const iconSrc = getPosIconSrc(inv);
            return (
            <div key={inv.id} className="bg-gc-panel border border-gc-line p-4 rounded-xl flex flex-col gap-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-gc-ink text-sm">{inv.name}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-gc-accent font-mono font-bold text-sm tabular-nums">
                      Rp {inv.price.toLocaleString("id-ID")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-gc-muted text-xs font-medium">
                      • <GcIcon src={iconSrc} size={12} /> {inv.category === 'food' ? 'Makanan' : inv.category === 'drink' ? 'Minuman' : 'Lainnya'}
                    </span>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-lg font-mono font-bold text-xs tabular-nums border ${
                  inv.stock <= 0
                    ? 'bg-gc-red-soft text-gc-red border-gc-red/40'
                    : inv.stock < 5
                    ? 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay/40'
                    : 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30'
                }`}>
                  {inv.stock} PCS
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-gc-line pt-3">
                <div className="flex gap-1.5">
                  <button
                    onClick={() => updateStockQuick(inv, 1)}
                    className="text-xs font-mono tabular-nums font-bold bg-gc-soft border border-gc-line hover:bg-gc-accent hover:text-gc-on-accent text-gc-ink px-2.5 py-1 rounded-lg transition"
                  >
                    +1
                  </button>
                  <button
                    onClick={() => updateStockQuick(inv, 5)}
                    className="text-xs font-mono tabular-nums font-bold bg-gc-soft border border-gc-line hover:bg-gc-accent hover:text-gc-on-accent text-gc-ink px-2.5 py-1 rounded-lg transition"
                  >
                    +5
                  </button>
                  <button
                    onClick={() => updateStockQuick(inv, 10)}
                    className="text-xs font-mono tabular-nums font-bold bg-gc-accent/10 text-gc-accent border border-gc-accent/30 hover:bg-gc-accent hover:text-gc-on-accent px-2.5 py-1 rounded-lg transition"
                  >
                    +10
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleOpenEdit(inv)}
                    className="p-1.5 bg-gc-soft text-gc-accent border border-gc-line hover:bg-gc-accent hover:text-gc-on-accent rounded-lg transition"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => deleteInv(inv.id, inv.name)}
                    className="p-1.5 bg-gc-red-soft text-gc-red border border-gc-red/30 hover:bg-gc-red hover:text-white rounded-lg transition"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
          {items.length === 0 && (
            <div className="p-8 text-center text-gc-muted text-xs uppercase bg-gc-panel border border-gc-line rounded-xl font-bold">
              Belum ada data stok barang
            </div>
          )}
        </div>
      </div>

      {/* Edit Inventory Modal */}
      <AnimatePresence>
        {editingInv && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-gc-panel border border-gc-line p-6 xl:p-8 w-full max-w-md 2xl:max-w-lg rounded-2xl shadow-2xl relative text-gc-ink"
            >
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-gc-line">
                <h3 className="text-lg xl:text-xl font-bold uppercase text-gc-ink flex items-center gap-2.5">
                  <Pencil size={20} className="text-gc-accent" />
                  Edit Stok Barang
                </h3>
                <button
                  onClick={() => setEditingInv(null)}
                  className="p-1.5 hover:bg-gc-soft rounded-lg text-gc-muted hover:text-gc-ink transition"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4 mb-6">
                <div>
                  <label className="text-[10px] xl:text-xs text-gc-muted uppercase font-bold block mb-1.5">
                    Nama Barang
                  </label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-3 text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none rounded-xl transition"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gc-muted uppercase font-bold block mb-1.5">
                      Harga Jual Rp
                    </label>
                    <input
                      type="number"
                      value={editForm.price}
                      onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                      className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-3 text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none rounded-xl font-mono tabular-nums transition"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-gc-muted uppercase font-bold block mb-1.5">
                      Jumlah Stok
                    </label>
                    <input
                      type="number"
                      value={editForm.stock}
                      onChange={(e) => setEditForm({ ...editForm, stock: e.target.value })}
                      className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-3 text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none rounded-xl font-mono tabular-nums transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] xl:text-xs text-gc-muted uppercase font-bold block mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="w-full bg-gc-soft border border-gc-line hover:border-gc-line-focus p-3 text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none rounded-xl transition"
                  >
                    <option value="food">Makanan</option>
                    <option value="drink">Minuman</option>
                    <option value="other">Lainnya</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setEditingInv(null)}
                  className="px-4 xl:px-5 py-2.5 xl:py-3 border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink rounded-xl text-xs xl:text-sm font-bold uppercase transition"
                >
                  Batal
                </button>
                <button
                  disabled={isSubmitting}
                  onClick={saveEdit}
                  className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-50 font-bold text-xs xl:text-sm px-4 xl:px-5 py-2.5 xl:py-3 rounded-xl flex items-center gap-2 transition shadow-sm"
                >
                  <Check size={16} /> Simpan Perubahan
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
