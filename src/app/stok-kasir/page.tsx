"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Plus,
  Minus,
  Pencil,
  Trash2,
  X,
  Check,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  ArrowUpDown,
  Package,
  Boxes,
  Tag,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { InventoryItem } from "@/lib/db";
import GcIcon from "@/components/gc-icon";
import HubLockNotice from "@/components/hub-lock-notice";

type ItemCategory = "food" | "drink" | "other";
type CategoryFilter = "all" | ItemCategory | "low";
type SortBy = "name_asc" | "stock_asc" | "price_desc";
type InputQtyMode = "pack" | "unit";
type CostInputBasis = "pack" | "unit";

type ToastState = {
  id: number;
  type: "success" | "error";
  message: string;
} | null;

const CATEGORY_OPTIONS: { value: ItemCategory; label: string; icon: string }[] = [
  { value: "food", label: "Makanan", icon: "/gcnet/icons/pos/pos-makanan.svg" },
  { value: "drink", label: "Minuman", icon: "/gcnet/icons/pos/pos-minuman.svg" },
  { value: "other", label: "Lainnya", icon: "/gcnet/icons/pos/pos-voucher.svg" },
];

const PACK_PRESETS = [10, 12, 20, 24, 40];

function formatThousands(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  return Number.parseInt(digits, 10).toLocaleString("id-ID");
}

function parseDigits(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

function getPosIconSrc(item: Pick<InventoryItem, "name" | "category">): string {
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
}

function getCategoryLabel(category: string): string {
  if (category === "food") return "Makanan";
  if (category === "drink") return "Minuman";
  return "Lainnya";
}

function formatSyncTime(date: Date | null): string {
  if (!date) return "--:--";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function computeMargin(price: number, costPrice: number) {
  if (costPrice <= 0 || price <= 0) {
    return { profit: 0, pct: null as number | null };
  }
  const profit = price - costPrice;
  const pct = Math.round((profit / costPrice) * 100);
  return { profit, pct };
}

export default function StokKasirPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // Add item modal & form state
  const [showAddModal, setShowAddModal] = useState(false);
  const [qtyMode, setQtyMode] = useState<InputQtyMode>("pack");
  const [costBasis, setCostBasis] = useState<CostInputBasis>("pack");
  const [newInv, setNewInv] = useState<{
    name: string;
    sellPrice: string;
    costInput: string;
    packCount: string;
    packSize: string;
    unitQty: string;
    bundleQty: string;
    bundlePrice: string;
    category: ItemCategory;
  }>({
    name: "",
    sellPrice: "",
    costInput: "",
    packCount: "1",
    packSize: "24",
    unitQty: "",
    bundleQty: "",
    bundlePrice: "",
    category: "drink",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // Filter & sort state
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("name_asc");

  // Edit & delete modal state
  const [editingInv, setEditingInv] = useState<InventoryItem | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    price: string;
    costPrice: string;
    packSize: string;
    bundleQty: string;
    bundlePrice: string;
    stock: string;
    category: ItemCategory;
  }>({
    name: "",
    price: "",
    costPrice: "",
    packSize: "1",
    bundleQty: "",
    bundlePrice: "",
    stock: "",
    category: "food",
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingInv, setDeletingInv] = useState<InventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [hubActive, setHubActive] = useState(false);

  // Per-row optimistic feedback state
  const [syncingIds, setSyncingIds] = useState<Record<string, boolean>>({});
  const [flashIds, setFlashIds] = useState<Record<string, number>>({});
  const pendingStockTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const committedStockRef = useRef<Record<string, number>>({});
  const latestItemRef = useRef<Record<string, InventoryItem>>({});

  // Toast feedback
  const [toast, setToast] = useState<ToastState>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, message });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const flashRow = useCallback((id: string) => {
    setFlashIds((prev) => ({ ...prev, [id]: Date.now() }));
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 900);
  }, []);

  const fetchInventory = useCallback(
    async (opts?: { manual?: boolean; isInitial?: boolean }) => {
      try {
        const res = await fetch("/api/inventory", { cache: "no-store" });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.error || "Gagal memuat data stok etalase");
        }
        const data = await res.json();
        const nextItems: InventoryItem[] = Array.isArray(data?.items)
          ? data.items.filter((i: InventoryItem) => i.category !== "staff_account")
          : [];

        setItems(nextItems);
        setHubActive(Boolean(data?.hub_active));
        const committed: Record<string, number> = {};
        const latest: Record<string, InventoryItem> = {};
        for (const item of nextItems) {
          committed[item.id] = item.stock;
          latest[item.id] = item;
        }
        committedStockRef.current = committed;
        latestItemRef.current = latest;
        setLoadError(null);
        setLastSyncedAt(new Date());

        if (opts?.manual) {
          showToast("success", `Tabel diperbarui, ${nextItems.length} item tersinkron`);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Koneksi terputus saat memuat stok";
        if (opts?.isInitial) {
          setLoadError(msg);
        } else if (opts?.manual) {
          showToast("error", msg);
        }
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [showToast]
  );

  const handleManualRefresh = useCallback(() => {
    setIsRefreshing(true);
    void fetchInventory({ manual: true });
  }, [fetchInventory]);

  useEffect(() => {
    const timers = pendingStockTimers.current;
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const res = await fetch("/api/inventory", { cache: "no-store" });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.error || "Gagal memuat data stok etalase");
        }
        const data = await res.json();
        if (cancelled) return;
        const nextItems: InventoryItem[] = Array.isArray(data?.items)
          ? data.items.filter((i: InventoryItem) => i.category !== "staff_account")
          : [];

        setItems(nextItems);
        setHubActive(Boolean(data?.hub_active));
        const committed: Record<string, number> = {};
        const latest: Record<string, InventoryItem> = {};
        for (const item of nextItems) {
          committed[item.id] = item.stock;
          latest[item.id] = item;
        }
        committedStockRef.current = committed;
        latestItemRef.current = latest;
        setLoadError(null);
        setLastSyncedAt(new Date());
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Koneksi terputus saat memuat stok");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadInitial();

    const interval = setInterval(() => {
      if (!document.hidden && Object.keys(timers).length === 0) {
        void fetchInventory();
      }
    }, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      Object.values(timers).forEach(clearTimeout);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchInventory]);

  // Escape key closes active modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showAddModal && !isSubmitting) setShowAddModal(false);
      if (editingInv && !isSubmitting) setEditingInv(null);
      if (deletingInv && !isDeleting) setDeletingInv(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAddModal, editingInv, deletingInv, isSubmitting, isDeleting]);

  const handleOpenAddModal = () => {
    setFormError(null);
    setShowAddModal(true);
    setTimeout(() => nameInputRef.current?.focus(), 60);
  };

  // Live calculation for Add Item modal
  const formCalc = useMemo(() => {
    const sellPrice = parseDigits(newInv.sellPrice);
    const costRaw = parseDigits(newInv.costInput);
    const packCount = Math.max(0, parseDigits(newInv.packCount));
    const packSize = Math.max(1, parseDigits(newInv.packSize) || 1);
    const unitQty = Math.max(0, parseDigits(newInv.unitQty));
    const bundleQty = parseDigits(newInv.bundleQty);
    const bundlePrice = parseDigits(newInv.bundlePrice);

    const totalStock = qtyMode === "pack" ? packCount * packSize : unitQty;
    const effectivePackSize = qtyMode === "pack" ? packSize : 1;

    const unitCost =
      qtyMode === "pack" && costBasis === "pack"
        ? costRaw > 0
          ? Math.round(costRaw / packSize)
          : 0
        : costRaw;

    const totalCapital =
      qtyMode === "pack" && costBasis === "pack"
        ? costRaw * packCount
        : unitCost * totalStock;

    const { profit, pct } = computeMargin(sellPrice, unitCost);
    const hasBundle = bundleQty >= 2 && bundlePrice > 0;
    const bundleUnitPrice = hasBundle ? Math.round(bundlePrice / bundleQty) : 0;
    const bundleSave = hasBundle && sellPrice > 0 ? sellPrice * bundleQty - bundlePrice : 0;

    return {
      sellPrice,
      unitCost,
      totalStock,
      packCount,
      packSize: effectivePackSize,
      totalCapital,
      profit,
      pct,
      hasBundle,
      bundleQty,
      bundlePrice,
      bundleUnitPrice,
      bundleSave,
    };
  }, [newInv, qtyMode, costBasis]);

  const handleSwitchQtyMode = (mode: InputQtyMode) => {
    setQtyMode(mode);
    setFormError(null);
    if (mode === "unit") {
      setCostBasis("unit");
    } else {
      setCostBasis("pack");
    }
  };

  const handleAddInv = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = newInv.name.trim();
    if (!trimmedName) {
      setFormError("Nama barang wajib diisi.");
      nameInputRef.current?.focus();
      return;
    }
    if (formCalc.sellPrice <= 0) {
      setFormError("Masukkan harga jual per pcs yang valid.");
      return;
    }
    if (qtyMode === "pack") {
      if (parseDigits(newInv.packCount) <= 0) {
        setFormError("Jumlah pack atau dus minimal 1.");
        return;
      }
      if (parseDigits(newInv.packSize) <= 0) {
        setFormError("Isi per pack minimal 1 pcs.");
        return;
      }
    } else if (newInv.unitQty === "") {
      setFormError("Masukkan qty stok awal, isi 0 jika belum tersedia.");
      return;
    }

    const rawBundleQty = parseDigits(newInv.bundleQty);
    const rawBundlePrice = parseDigits(newInv.bundlePrice);
    if ((rawBundleQty > 0 && rawBundlePrice <= 0) || (rawBundleQty <= 0 && rawBundlePrice > 0)) {
      setFormError("Lengkapi jumlah beli dan harga paketnya, atau kosongkan keduanya.");
      return;
    }
    if (rawBundleQty === 1) {
      setFormError("Jumlah beli harga paket minimal 2 pcs.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          price: formCalc.sellPrice,
          cost_price: formCalc.unitCost,
          pack_size: formCalc.packSize,
          bundle_qty: formCalc.hasBundle ? formCalc.bundleQty : 0,
          bundle_price: formCalc.hasBundle ? formCalc.bundlePrice : 0,
          stock: formCalc.totalStock,
          category: newInv.category,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || "Gagal menambah barang");
      }

      const created: InventoryItem = payload;
      setItems((prev) => [created, ...prev]);
      committedStockRef.current[created.id] = created.stock;
      latestItemRef.current[created.id] = created;
      setLastSyncedAt(new Date());

      setNewInv((prev) => ({
        ...prev,
        name: "",
        sellPrice: "",
        costInput: "",
        packCount: "1",
        unitQty: "",
        bundleQty: "",
        bundlePrice: "",
      }));
      setShowAddModal(false);
      flashRow(created.id);
      showToast("success", `${created.name} masuk stok ${created.stock} pcs`);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Gagal menambah barang");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (inv: InventoryItem) => {
    setEditError(null);
    setEditingInv(inv);
    setEditForm({
      name: inv.name,
      price: formatThousands(String(inv.price)),
      costPrice: inv.cost_price ? formatThousands(String(inv.cost_price)) : "",
      packSize: String(inv.pack_size && inv.pack_size > 0 ? inv.pack_size : 1),
      bundleQty: inv.bundle_qty && inv.bundle_qty >= 2 ? String(inv.bundle_qty) : "",
      bundlePrice: inv.bundle_price && inv.bundle_price > 0 ? formatThousands(String(inv.bundle_price)) : "",
      stock: String(inv.stock),
      category: inv.category === "drink" || inv.category === "other" ? inv.category : "food",
    });
  };

  const editMargin = useMemo(() => {
    return computeMargin(parseDigits(editForm.price), parseDigits(editForm.costPrice));
  }, [editForm.price, editForm.costPrice]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInv) return;
    setEditError(null);

    const trimmedName = editForm.name.trim();
    const priceNum = parseDigits(editForm.price);
    const costNum = parseDigits(editForm.costPrice);
    const packNum = Math.max(1, parseDigits(editForm.packSize) || 1);
    const stockNum = parseDigits(editForm.stock);
    const bundleQtyNum = parseDigits(editForm.bundleQty);
    const bundlePriceNum = parseDigits(editForm.bundlePrice);

    if (!trimmedName) {
      setEditError("Nama barang tidak boleh kosong.");
      return;
    }
    if (!editForm.price || priceNum <= 0) {
      setEditError("Harga jual harus lebih dari 0.");
      return;
    }
    if (editForm.stock === "") {
      setEditError("Jumlah stok wajib diisi.");
      return;
    }
    if ((bundleQtyNum > 0 && bundlePriceNum <= 0) || (bundleQtyNum <= 0 && bundlePriceNum > 0)) {
      setEditError("Lengkapi jumlah beli dan harga paketnya, atau kosongkan keduanya.");
      return;
    }
    if (bundleQtyNum === 1) {
      setEditError("Jumlah beli harga paket minimal 2 pcs.");
      return;
    }

    const hasBundle = bundleQtyNum >= 2 && bundlePriceNum > 0;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingInv.id,
          name: trimmedName,
          price: priceNum,
          cost_price: costNum,
          pack_size: packNum,
          bundle_qty: hasBundle ? bundleQtyNum : 0,
          bundle_price: hasBundle ? bundlePriceNum : 0,
          stock: stockNum,
          category: editForm.category,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || "Gagal menyimpan perubahan");
      }

      const updated: InventoryItem = payload?.item || {
        id: editingInv.id,
        name: trimmedName,
        price: priceNum,
        cost_price: costNum,
        pack_size: packNum,
        bundle_qty: hasBundle ? bundleQtyNum : 0,
        bundle_price: hasBundle ? bundlePriceNum : 0,
        stock: stockNum,
        category: editForm.category,
      };

      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      committedStockRef.current[updated.id] = updated.stock;
      latestItemRef.current[updated.id] = updated;
      setLastSyncedAt(new Date());
      setEditingInv(null);
      flashRow(updated.id);
      showToast("success", `${updated.name} berhasil diperbarui`);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Gagal memperbarui data barang");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingInv) return;
    setIsDeleting(true);
    const target = deletingInv;
    try {
      const res = await fetch("/api/inventory", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || "Gagal menghapus barang");
      }
      setItems((prev) => prev.filter((it) => it.id !== target.id));
      delete committedStockRef.current[target.id];
      delete latestItemRef.current[target.id];
      setLastSyncedAt(new Date());
      setDeletingInv(null);
      showToast("success", `${target.name} dihapus dari etalase`);
    } catch (err: unknown) {
      showToast("error", err instanceof Error ? err.message : "Gagal menghapus barang");
    } finally {
      setIsDeleting(false);
    }
  };

  // Optimistic + debounced quick stock update so rapid clicks accumulate cleanly
  const updateStockQuick = (inv: InventoryItem, delta: number) => {
    const current = latestItemRef.current[inv.id] || inv;
    const nextStock = Math.max(0, current.stock + delta);
    if (nextStock === current.stock) return;

    const optimisticItem: InventoryItem = { ...current, stock: nextStock };
    latestItemRef.current[inv.id] = optimisticItem;

    setItems((prev) => prev.map((it) => (it.id === inv.id ? optimisticItem : it)));
    flashRow(inv.id);

    if (pendingStockTimers.current[inv.id]) {
      clearTimeout(pendingStockTimers.current[inv.id]);
    }

    pendingStockTimers.current[inv.id] = setTimeout(async () => {
      delete pendingStockTimers.current[inv.id];
      const toSave = latestItemRef.current[inv.id];
      if (!toSave) return;

      const rollbackStock = committedStockRef.current[inv.id] ?? inv.stock;
      setSyncingIds((prev) => ({ ...prev, [inv.id]: true }));

      try {
        const res = await fetch("/api/inventory", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toSave),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.error || "Gagal menyimpan stok");
        }
        committedStockRef.current[inv.id] = toSave.stock;
        setLastSyncedAt(new Date());
      } catch (err: unknown) {
        if (!pendingStockTimers.current[inv.id]) {
          const reverted = { ...toSave, stock: rollbackStock };
          latestItemRef.current[inv.id] = reverted;
          setItems((prev) => prev.map((it) => (it.id === inv.id ? reverted : it)));
        }
        showToast("error", err instanceof Error ? err.message : `Gagal update stok ${inv.name}`);
      } finally {
        setSyncingIds((prev) => {
          const next = { ...prev };
          delete next[inv.id];
          return next;
        });
      }
    }, 320);
  };

  const counts = useMemo(() => {
    let food = 0;
    let drink = 0;
    let other = 0;
    let low = 0;
    for (const item of items) {
      if (item.category === "food") food++;
      else if (item.category === "drink") drink++;
      else other++;
      if (item.stock < 5) low++;
    }
    return { all: items.length, food, drink, other, low };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (categoryFilter === "low" && item.stock >= 5) return false;
      if (
        categoryFilter !== "all" &&
        categoryFilter !== "low" &&
        item.category !== categoryFilter
      ) {
        return false;
      }
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          getCategoryLabel(item.category).toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "stock_asc") {
        if (a.stock !== b.stock) return a.stock - b.stock;
        return a.name.localeCompare(b.name, "id");
      }
      if (sortBy === "price_desc") {
        if (a.price !== b.price) return b.price - a.price;
        return a.name.localeCompare(b.name, "id");
      }
      return a.name.localeCompare(b.name, "id");
    });
  }, [items, searchQuery, categoryFilter, sortBy]);

  const hasActiveFilter = searchQuery.trim() !== "" || categoryFilter !== "all";

  if (loading) {
    return (
      <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink">
        <div className="max-w-[1400px] 2xl:max-w-[1640px] mx-auto space-y-5 animate-pulse">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-gc-line">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gc-panel border border-gc-line" />
              <div className="space-y-2">
                <div className="h-5 w-44 rounded bg-gc-panel border border-gc-line" />
                <div className="h-3 w-64 rounded bg-gc-soft" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-10 w-56 rounded-lg bg-gc-panel border border-gc-line" />
              <div className="h-10 w-24 rounded-lg bg-gc-panel border border-gc-line" />
              <div className="h-10 w-32 rounded-lg bg-gc-panel border border-gc-line" />
            </div>
          </div>
          <div className="h-12 rounded-xl bg-gc-panel border border-gc-line" />
          <div className="rounded-xl bg-gc-panel border border-gc-line divide-y divide-gc-line">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-16 px-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-gc-soft" />
                  <div className="h-4 w-40 rounded bg-gc-soft" />
                </div>
                <div className="h-6 w-20 rounded bg-gc-soft" />
                <div className="h-4 w-24 rounded bg-gc-soft" />
                <div className="h-8 w-44 rounded bg-gc-soft" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadError && items.length === 0) {
    return (
      <div className="min-h-screen bg-gc-bg p-4 sm:p-6 pt-16 md:pt-8 text-gc-ink flex items-center justify-center">
        <div className="bg-gc-panel border border-gc-line rounded-xl p-6 max-w-md w-full text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-gc-red-soft text-gc-red border border-gc-red/30 flex items-center justify-center mx-auto">
            <AlertCircle size={22} />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-gc-ink">Gagal Memuat Stok Etalase</h2>
            <p className="text-xs text-gc-muted">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setIsRefreshing(true);
              void fetchInventory({ manual: true, isInitial: true });
            }}
            className="nvidia-button gap-2"
          >
            <RefreshCw size={15} />
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink pb-28">
      <div className="max-w-[1400px] 2xl:max-w-[1640px] mx-auto space-y-5">
        {/* Header */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 border-b border-gc-line pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-gc-accent/10 border border-gc-accent/25 rounded-lg text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-gc-ink">
                Stok Etalase POS
              </h1>
              <p className="text-xs text-gc-muted mt-0.5">
                Kelola modal, harga jual, harga paket beli banyak, dan restok cepat kasir
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial min-w-[200px] sm:w-60">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Cari item stok etalase"
                placeholder="Cari nama atau kategori..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 bg-gc-panel border border-gc-line hover:border-gc-line-focus focus:border-gc-accent rounded-lg pl-9 pr-8 text-xs sm:text-sm text-gc-ink placeholder:text-gc-muted outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-gc-muted hover:text-gc-ink rounded"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="h-10 px-3.5 bg-gc-panel hover:bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink rounded-lg text-xs font-bold inline-flex items-center gap-2 transition active:scale-[0.98] disabled:opacity-60 shrink-0 whitespace-nowrap"
              title="Sinkron ulang data dari server"
            >
              <RefreshCw
                size={14}
                className={`text-gc-accent shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{isRefreshing ? "Sinkron..." : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              disabled={hubActive}
              className="h-10 px-4 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-40 text-gc-on-accent font-bold rounded-lg text-xs inline-flex items-center gap-1.5 transition active:scale-[0.98] shrink-0 whitespace-nowrap"
            >
              <Plus size={15} className="shrink-0" aria-hidden="true" />
              <span>Tambah Item</span>
            </button>
          </div>
        </header>

        {hubActive && (
          <HubLockNotice>Stok dan harga ikut GC Net Hub. Tambah, ubah, atau hapus barang di menu toko di Hub.</HubLockNotice>
        )}

        {/* Table Toolbar: Filter Pills + Sort + Sync Meta */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="flex items-center gap-1.5 flex-wrap"
            role="tablist"
            aria-label="Filter kategori stok"
          >
            {(
              [
                { id: "all", label: "Semua", count: counts.all },
                { id: "food", label: "Makanan", count: counts.food },
                { id: "drink", label: "Minuman", count: counts.drink },
                { id: "other", label: "Lainnya", count: counts.other },
                { id: "low", label: "Stok Menipis", count: counts.low },
              ] as { id: CategoryFilter; label: string; count: number }[]
            ).map((tab) => {
              const active = categoryFilter === tab.id;
              const isLowAlert = tab.id === "low" && tab.count > 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition whitespace-nowrap ${
                    active
                      ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                      : isLowAlert
                      ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35 hover:border-gc-postpay"
                      : "bg-gc-panel text-gc-muted border-gc-line hover:text-gc-ink hover:border-gc-line-focus"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded leading-none ${
                      active
                        ? "bg-white/20 text-gc-on-accent"
                        : isLowAlert
                        ? "bg-gc-postpay/15 text-gc-postpay"
                        : "bg-gc-soft text-gc-muted"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3 text-xs text-gc-muted shrink-0">
            <span className="font-mono tabular-nums text-[11px] whitespace-nowrap">
              Sinkron {formatSyncTime(lastSyncedAt)}
            </span>
            <label className="inline-flex items-center gap-1.5 bg-gc-panel border border-gc-line rounded-lg px-2.5 h-8 shrink-0">
              <ArrowUpDown size={13} className="text-gc-muted shrink-0" aria-hidden="true" />
              <span className="sr-only">Urutkan tabel</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="bg-transparent text-xs font-semibold text-gc-ink outline-none pr-1"
              >
                <option value="name_asc">Nama A-Z</option>
                <option value="stock_asc">Stok Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
              </select>
            </label>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block bg-gc-panel border border-gc-line rounded-xl overflow-hidden shadow-xs relative">
          {/* Non-intrusive top refresh bar */}
          <div className="h-0.5 w-full bg-transparent overflow-hidden">
            {isRefreshing && (
              <div className="h-full w-1/3 bg-gc-accent animate-shimmer rounded-full" />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gc-soft/75 text-gc-muted text-[11px] uppercase tracking-wider font-bold border-b border-gc-line">
                <tr>
                  <th className="px-4 py-3 font-bold">Item Etalase</th>
                  <th className="px-3.5 py-3 font-bold whitespace-nowrap">Kategori</th>
                  <th className="px-3.5 py-3 font-bold text-right whitespace-nowrap">Stok</th>
                  <th className="px-3.5 py-3 font-bold text-right whitespace-nowrap">Modal</th>
                  <th className="px-3.5 py-3 font-bold text-right whitespace-nowrap">Harga Jual</th>
                  <th className="px-4 py-3 font-bold text-right whitespace-nowrap">Restok &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gc-line">
                {filteredItems.map((inv) => {
                  const iconSrc = getPosIconSrc(inv);
                  const isFlashing = Boolean(flashIds[inv.id]);
                  const isRowSyncing = Boolean(syncingIds[inv.id]);
                  const costPrice = inv.cost_price ?? 0;
                  const packSize = inv.pack_size && inv.pack_size > 1 ? inv.pack_size : 1;
                  const hasBundle = Boolean(inv.bundle_qty && inv.bundle_qty >= 2 && inv.bundle_price && inv.bundle_price > 0);
                  const { profit } = computeMargin(inv.price, costPrice);

                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors duration-300 ${
                        isFlashing ? "bg-gc-accent/8" : "hover:bg-gc-soft/50"
                      }`}
                    >
                      <td className="px-4 py-3.5 min-w-[200px]">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center shrink-0">
                            <GcIcon src={iconSrc} size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-gc-ink leading-snug">
                              {inv.name}
                            </div>
                            {packSize > 1 && (
                              <div className="text-[11px] font-mono text-gc-muted tabular-nums">
                                1 pack = {packSize} pcs
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-3.5 py-3.5 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border font-semibold ${
                            inv.category === "food"
                              ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30"
                              : inv.category === "drink"
                              ? "bg-gc-accent/10 text-gc-accent border-gc-accent/25"
                              : "bg-gc-soft text-gc-muted border-gc-line"
                          }`}
                        >
                          {getCategoryLabel(inv.category)}
                        </span>
                      </td>

                      <td className="px-3.5 py-3.5 text-right whitespace-nowrap">
                        <span
                          key={`${inv.id}-${inv.stock}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-mono font-bold text-xs tabular-nums border ${
                            isFlashing ? "animate-gc-bump" : ""
                          } ${
                            inv.stock <= 0
                              ? "bg-gc-red-soft text-gc-red border-gc-red/35"
                              : inv.stock < 5
                              ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35"
                              : "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                          }`}
                        >
                          {isRowSyncing && (
                            <RefreshCw size={11} className="animate-spin opacity-75" aria-hidden="true" />
                          )}
                          <span>{inv.stock} PCS</span>
                        </span>
                      </td>

                      <td className="px-3.5 py-3.5 text-right whitespace-nowrap font-mono text-xs text-gc-muted tabular-nums">
                        {costPrice > 0 ? `Rp ${costPrice.toLocaleString("id-ID")}` : "-"}
                      </td>

                      <td className="px-3.5 py-3.5 text-right whitespace-nowrap">
                        <div className="font-mono font-bold text-sm text-gc-ink tabular-nums">
                          Rp {inv.price.toLocaleString("id-ID")}
                        </div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          {costPrice > 0 && (
                            <span
                              className={`text-[11px] font-mono font-semibold tabular-nums ${
                                profit > 0
                                  ? "text-gc-prepay"
                                  : profit === 0
                                  ? "text-gc-postpay"
                                  : "text-gc-red"
                              }`}
                            >
                              {profit >= 0 ? "+" : ""}
                              Rp {profit.toLocaleString("id-ID")}
                            </span>
                          )}
                          {hasBundle && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gc-accent/10 text-gc-accent border border-gc-accent/25 text-[10px] font-mono font-bold tabular-nums">
                              {inv.bundle_qty}x Rp {(inv.bundle_price ?? 0).toLocaleString("id-ID")}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <fieldset disabled={hubActive} className="inline-flex items-center justify-end gap-1.5 disabled:opacity-40">
                          {/* Grouped Quick Stock Controls */}
                          <div className="inline-flex items-center bg-gc-soft/80 border border-gc-line rounded-lg p-0.5">
                            <button
                              type="button"
                              disabled={inv.stock <= 0}
                              onClick={() => updateStockQuick(inv, -1)}
                              className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-muted hover:bg-gc-panel hover:text-gc-red disabled:opacity-35 rounded-md transition"
                              title="Kurangi 1 stok"
                              aria-label={`Kurangi 1 stok ${inv.name}`}
                            >
                              -1
                            </button>
                            <span className="w-px h-4 bg-gc-line" aria-hidden="true" />
                            <button
                              type="button"
                              onClick={() => updateStockQuick(inv, 1)}
                              className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-ink hover:bg-gc-accent hover:text-gc-on-accent rounded-md transition"
                              title="Tambah 1 stok"
                              aria-label={`Tambah 1 stok ${inv.name}`}
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => updateStockQuick(inv, 5)}
                              className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-ink hover:bg-gc-accent hover:text-gc-on-accent rounded-md transition"
                              title="Tambah 5 stok"
                              aria-label={`Tambah 5 stok ${inv.name}`}
                            >
                              +5
                            </button>
                            {packSize > 1 ? (
                              <button
                                type="button"
                                onClick={() => updateStockQuick(inv, packSize)}
                                className="h-7 px-2.5 text-xs font-mono tabular-nums font-bold text-gc-accent hover:bg-gc-accent hover:text-gc-on-accent rounded-md transition"
                                title={`Tambah 1 pack (${packSize} pcs)`}
                                aria-label={`Tambah 1 pack ${packSize} pcs untuk ${inv.name}`}
                              >
                                +1 Pack
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => updateStockQuick(inv, 10)}
                                className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-accent hover:bg-gc-accent hover:text-gc-on-accent rounded-md transition"
                                title="Tambah 10 stok"
                                aria-label={`Tambah 10 stok ${inv.name}`}
                              >
                                +10
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(inv)}
                            className="h-8 w-8 inline-flex items-center justify-center bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-ink border border-gc-line rounded-lg transition shrink-0"
                            title="Edit barang"
                            aria-label={`Edit ${inv.name}`}
                          >
                            <Pencil size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingInv(inv)}
                            className="h-8 w-8 inline-flex items-center justify-center bg-gc-red-soft hover:bg-gc-red hover:text-white text-gc-red border border-gc-red/25 rounded-lg transition shrink-0"
                            title="Hapus barang"
                            aria-label={`Hapus ${inv.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </fieldset>
                      </td>
                    </tr>
                  );
                })}

                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 px-6 text-center">
                      <div className="space-y-2 max-w-xs mx-auto">
                        <p className="text-sm font-bold text-gc-ink">
                          {hasActiveFilter
                            ? "Tidak ada item yang cocok"
                            : "Etalase masih kosong"}
                        </p>
                        <p className="text-xs text-gc-muted">
                          {hasActiveFilter
                            ? "Coba ubah kata kunci pencarian atau pilih kategori lain."
                            : "Tambahkan item pertama agar langsung muncul di kasir POS."}
                        </p>
                        {hasActiveFilter ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              setCategoryFilter("all");
                            }}
                            className="mt-2 h-8 px-3 rounded-lg bg-gc-soft hover:bg-gc-hover border border-gc-line text-xs font-bold text-gc-ink transition"
                          >
                            Reset Filter
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleOpenAddModal}
                            className="mt-2 h-9 px-4 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <Plus size={14} aria-hidden="true" />
                            <span>Tambah Item Pertama</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile & Tablet Cards */}
        <div className="lg:hidden space-y-2.5">
          {isRefreshing && (
            <div className="h-0.5 w-full bg-gc-soft rounded-full overflow-hidden">
              <div className="h-full w-1/3 bg-gc-accent animate-shimmer rounded-full" />
            </div>
          )}

          {filteredItems.map((inv) => {
            const iconSrc = getPosIconSrc(inv);
            const isFlashing = Boolean(flashIds[inv.id]);
            const isRowSyncing = Boolean(syncingIds[inv.id]);
            const costPrice = inv.cost_price ?? 0;
            const packSize = inv.pack_size && inv.pack_size > 1 ? inv.pack_size : 1;
            const hasBundle = Boolean(inv.bundle_qty && inv.bundle_qty >= 2 && inv.bundle_price && inv.bundle_price > 0);
            const { profit } = computeMargin(inv.price, costPrice);

            return (
              <div
                key={inv.id}
                className={`bg-gc-panel border rounded-xl p-3.5 space-y-3 transition-colors duration-300 ${
                  isFlashing ? "border-gc-accent bg-gc-accent/5" : "border-gc-line"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center shrink-0 mt-0.5">
                      <GcIcon src={iconSrc} size={17} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-gc-ink leading-snug">{inv.name}</h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                        <span className="font-mono font-bold text-xs text-gc-accent tabular-nums">
                          Jual Rp {inv.price.toLocaleString("id-ID")}
                        </span>
                        {costPrice > 0 && (
                          <span className="font-mono text-[11px] text-gc-muted tabular-nums">
                            Modal Rp {costPrice.toLocaleString("id-ID")}
                          </span>
                        )}
                        {costPrice > 0 && (
                          <span
                            className={`font-mono text-[11px] font-semibold tabular-nums ${
                              profit >= 0 ? "text-gc-prepay" : "text-gc-red"
                            }`}
                          >
                            {profit >= 0 ? "+" : ""}
                            Rp {profit.toLocaleString("id-ID")}
                          </span>
                        )}
                        {hasBundle && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-gc-accent/10 text-gc-accent border border-gc-accent/25 text-[10px] font-mono font-bold tabular-nums">
                            {inv.bundle_qty}x Rp {(inv.bundle_price ?? 0).toLocaleString("id-ID")}
                          </span>
                        )}
                      </div>
                      {packSize > 1 && (
                        <div className="text-[11px] font-mono text-gc-muted mt-0.5">
                          1 pack = {packSize} pcs
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    key={`${inv.id}-${inv.stock}`}
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono font-bold text-xs tabular-nums border ${
                      isFlashing ? "animate-gc-bump" : ""
                    } ${
                      inv.stock <= 0
                        ? "bg-gc-red-soft text-gc-red border-gc-red/35"
                        : inv.stock < 5
                        ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35"
                        : "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                    }`}
                  >
                    {isRowSyncing && (
                      <RefreshCw size={10} className="animate-spin opacity-75" aria-hidden="true" />
                    )}
                    <span>{inv.stock} PCS</span>
                  </span>
                </div>

                <fieldset disabled={hubActive} className="flex items-center justify-between border-t border-gc-line pt-2.5 gap-2 flex-wrap disabled:opacity-40">
                  <div className="inline-flex items-center bg-gc-soft border border-gc-line rounded-lg p-0.5">
                    <button
                      type="button"
                      disabled={inv.stock <= 0}
                      onClick={() => updateStockQuick(inv, -1)}
                      className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-muted hover:text-gc-red disabled:opacity-35 rounded-md"
                      aria-label={`Kurangi 1 stok ${inv.name}`}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="w-px h-4 bg-gc-line" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => updateStockQuick(inv, 1)}
                      className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-ink hover:bg-gc-accent hover:text-gc-on-accent rounded-md"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStockQuick(inv, 5)}
                      className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-ink hover:bg-gc-accent hover:text-gc-on-accent rounded-md"
                    >
                      +5
                    </button>
                    {packSize > 1 ? (
                      <button
                        type="button"
                        onClick={() => updateStockQuick(inv, packSize)}
                        className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-accent hover:bg-gc-accent hover:text-gc-on-accent rounded-md whitespace-nowrap"
                      >
                        +1 Pack
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateStockQuick(inv, 10)}
                        className="h-7 px-2 text-xs font-mono tabular-nums font-bold text-gc-accent hover:bg-gc-accent hover:text-gc-on-accent rounded-md"
                      >
                        +10
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(inv)}
                      className="h-8 w-8 inline-flex items-center justify-center bg-gc-soft text-gc-ink border border-gc-line rounded-lg"
                      aria-label={`Edit ${inv.name}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingInv(inv)}
                      className="h-8 w-8 inline-flex items-center justify-center bg-gc-red-soft text-gc-red border border-gc-red/25 rounded-lg"
                      aria-label={`Hapus ${inv.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </fieldset>
              </div>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="p-8 text-center bg-gc-panel border border-gc-line rounded-xl space-y-2">
              <p className="text-sm font-bold text-gc-ink">
                {hasActiveFilter ? "Tidak ada item yang cocok" : "Etalase masih kosong"}
              </p>
              <p className="text-xs text-gc-muted">
                {hasActiveFilter
                  ? "Ubah kata kunci atau filter kategori."
                  : "Tambahkan item pertama agar muncul di kasir POS."}
              </p>
              {hasActiveFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCategoryFilter("all");
                  }}
                  className="mt-1 h-8 px-3 rounded-lg bg-gc-soft border border-gc-line text-xs font-bold text-gc-ink"
                >
                  Reset Filter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenAddModal}
                  className="mt-1 h-9 px-4 rounded-lg bg-gc-accent text-gc-on-accent text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Tambah Item Pertama</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Item Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isSubmitting && setShowAddModal(false)}
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-modal-title"
              className="bg-gc-panel border border-gc-line p-5 sm:p-6 w-full max-w-xl rounded-2xl shadow-xl text-gc-ink max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-gc-line">
                <h3
                  id="add-modal-title"
                  className="text-base font-bold text-gc-ink flex items-center gap-2"
                >
                  <Plus size={18} className="text-gc-accent shrink-0" aria-hidden="true" />
                  <span>Tambah Item Etalase</span>
                </h3>
                <button
                  type="button"
                  aria-label="Tutup modal tambah item"
                  onClick={() => !isSubmitting && setShowAddModal(false)}
                  className="p-1.5 hover:bg-gc-soft rounded-lg text-gc-muted hover:text-gc-ink transition"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddInv} className="space-y-4" noValidate>
                {/* Nama Barang */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="inv-name"
                    className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                  >
                    Nama Barang
                  </label>
                  <input
                    ref={nameInputRef}
                    id="inv-name"
                    type="text"
                    autoComplete="off"
                    placeholder="Contoh: Teh Pucuk 350ml atau Indomie Goreng"
                    value={newInv.name}
                    onChange={(e) => {
                      setFormError(null);
                      setNewInv((prev) => ({ ...prev, name: e.target.value }));
                    }}
                    className="w-full h-10 bg-gc-bg/60 border border-gc-line hover:border-gc-line-focus focus:border-gc-accent focus:bg-gc-panel text-gc-ink placeholder:text-gc-muted px-3 rounded-lg text-sm outline-none transition"
                  />
                </div>

                {/* Kategori (full width so labels never clip) */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted">
                    Kategori
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Kategori item baru"
                    className="grid grid-cols-3 gap-1.5 bg-gc-soft p-1 rounded-lg border border-gc-line"
                  >
                    {CATEGORY_OPTIONS.map((opt) => {
                      const active = newInv.category === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setNewInv((prev) => ({ ...prev, category: opt.value }))}
                          className={`py-2 px-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                            active
                              ? "bg-gc-panel text-gc-accent shadow-xs border border-gc-line"
                              : "text-gc-muted hover:text-gc-ink border border-transparent"
                          }`}
                        >
                          <GcIcon src={opt.icon} size={13} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode Beli Qty */}
                <div className="space-y-2.5 bg-gc-bg/45 border border-gc-line rounded-xl p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">
                      Cara Input Stok Masuk
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Mode input qty"
                      className="inline-flex items-center bg-gc-soft p-0.5 rounded-lg border border-gc-line"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={qtyMode === "pack"}
                        onClick={() => handleSwitchQtyMode("pack")}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                          qtyMode === "pack"
                            ? "bg-gc-panel text-gc-accent shadow-xs border border-gc-line"
                            : "text-gc-muted hover:text-gc-ink border border-transparent"
                        }`}
                      >
                        <Boxes size={13} className="shrink-0" aria-hidden="true" />
                        <span>Pack / Dus</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={qtyMode === "unit"}
                        onClick={() => handleSwitchQtyMode("unit")}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                          qtyMode === "unit"
                            ? "bg-gc-panel text-gc-accent shadow-xs border border-gc-line"
                            : "text-gc-muted hover:text-gc-ink border border-transparent"
                        }`}
                      >
                        <Package size={13} className="shrink-0" aria-hidden="true" />
                        <span>Satuan</span>
                      </button>
                    </div>
                  </div>

                  {qtyMode === "pack" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5 space-y-1.5">
                        <label
                          htmlFor="inv-pack-count"
                          className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                        >
                          Beli Berapa
                        </label>
                        <div className="flex items-center h-10 bg-gc-panel border border-gc-line hover:border-gc-line-focus focus-within:border-gc-accent rounded-lg overflow-hidden transition">
                          <input
                            id="inv-pack-count"
                            type="text"
                            inputMode="numeric"
                            placeholder="1"
                            value={newInv.packCount}
                            onChange={(e) => {
                              setFormError(null);
                              setNewInv((prev) => ({
                                ...prev,
                                packCount: e.target.value.replace(/[^\d]/g, ""),
                              }));
                            }}
                            className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                          />
                          <span className="shrink-0 whitespace-nowrap pr-3 text-[11px] font-mono font-bold text-gc-muted select-none">
                            PACK
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-7 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label
                            htmlFor="inv-pack-size"
                            className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                          >
                            Isi per Pack
                          </label>
                          <div className="flex items-center gap-1">
                            {PACK_PRESETS.map((preset) => {
                              const selected = parseDigits(newInv.packSize) === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => {
                                    setFormError(null);
                                    setNewInv((prev) => ({ ...prev, packSize: String(preset) }));
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums border transition ${
                                    selected
                                      ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                                      : "bg-gc-soft text-gc-muted border-gc-line hover:text-gc-ink"
                                  }`}
                                >
                                  {preset}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="flex items-center h-10 bg-gc-panel border border-gc-line hover:border-gc-line-focus focus-within:border-gc-accent rounded-lg overflow-hidden transition">
                          <input
                            id="inv-pack-size"
                            type="text"
                            inputMode="numeric"
                            placeholder="24"
                            value={newInv.packSize}
                            onChange={(e) => {
                              setFormError(null);
                              setNewInv((prev) => ({
                                ...prev,
                                packSize: e.target.value.replace(/[^\d]/g, ""),
                              }));
                            }}
                            className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                          />
                          <span className="shrink-0 whitespace-nowrap pr-3 text-[11px] font-mono font-bold text-gc-muted select-none">
                            PCS
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="inv-unit-qty"
                        className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                      >
                        Qty Stok Masuk
                      </label>
                      <div className="flex items-center h-10 bg-gc-panel border border-gc-line hover:border-gc-line-focus focus-within:border-gc-accent rounded-lg overflow-hidden transition">
                        <input
                          id="inv-unit-qty"
                          type="text"
                          inputMode="numeric"
                          placeholder="20"
                          value={newInv.unitQty}
                          onChange={(e) => {
                            setFormError(null);
                            setNewInv((prev) => ({
                              ...prev,
                              unitQty: e.target.value.replace(/[^\d]/g, ""),
                            }));
                          }}
                          className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                        />
                        <span className="shrink-0 whitespace-nowrap pr-3 text-[11px] font-mono font-bold text-gc-muted select-none">
                          PCS
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Harga Modal & Harga Jual */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label
                        htmlFor="inv-cost"
                        className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                      >
                        Harga Modal
                      </label>
                      {qtyMode === "pack" && (
                        <div className="inline-flex items-center bg-gc-soft border border-gc-line rounded p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setCostBasis("pack")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap transition ${
                              costBasis === "pack"
                                ? "bg-gc-panel text-gc-accent shadow-2xs"
                                : "text-gc-muted hover:text-gc-ink"
                            }`}
                          >
                            Per Pack
                          </button>
                          <button
                            type="button"
                            onClick={() => setCostBasis("unit")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap transition ${
                              costBasis === "unit"
                                ? "bg-gc-panel text-gc-accent shadow-2xs"
                                : "text-gc-muted hover:text-gc-ink"
                            }`}
                          >
                            Per PCS
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line hover:border-gc-line-focus focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden transition">
                      <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                        Rp
                      </span>
                      <input
                        id="inv-cost"
                        type="text"
                        inputMode="numeric"
                        placeholder={qtyMode === "pack" && costBasis === "pack" ? "52.000" : "2.200"}
                        value={newInv.costInput}
                        onChange={(e) => {
                          setFormError(null);
                          setNewInv((prev) => ({
                            ...prev,
                            costInput: formatThousands(e.target.value),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                      />
                      <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted select-none">
                        {qtyMode === "pack" && costBasis === "pack" ? "/pack" : "/pcs"}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="inv-price"
                      className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                    >
                      Harga Jual Satuan
                    </label>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line hover:border-gc-line-focus focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden transition">
                      <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                        Rp
                      </span>
                      <input
                        id="inv-price"
                        type="text"
                        inputMode="numeric"
                        placeholder="3.000"
                        value={newInv.sellPrice}
                        onChange={(e) => {
                          setFormError(null);
                          setNewInv((prev) => ({
                            ...prev,
                            sellPrice: formatThousands(e.target.value),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                      />
                      <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted select-none">
                        /pcs
                      </span>
                    </div>
                  </div>
                </div>

                {/* Harga Paket / Beli Banyak (Opsional) */}
                <div className="space-y-2.5 bg-gc-bg/45 border border-gc-line rounded-xl p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gc-muted inline-flex items-center gap-1.5">
                      <Tag size={12} className="text-gc-accent shrink-0" aria-hidden="true" />
                      <span>Harga Paket Beli Banyak</span>
                    </span>
                    <span className="text-[11px] text-gc-muted">Opsional</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5 space-y-1">
                      <label
                        htmlFor="inv-bundle-qty"
                        className="block text-[11px] font-semibold text-gc-muted"
                      >
                        Kalau Beli
                      </label>
                      <div className="flex items-center h-9 bg-gc-panel border border-gc-line focus-within:border-gc-accent rounded-lg overflow-hidden">
                        <input
                          id="inv-bundle-qty"
                          type="text"
                          inputMode="numeric"
                          placeholder="2"
                          value={newInv.bundleQty}
                          onChange={(e) => {
                            setFormError(null);
                            setNewInv((prev) => ({
                              ...prev,
                              bundleQty: e.target.value.replace(/[^\d]/g, ""),
                            }));
                          }}
                          className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                        />
                        <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted select-none">
                          PCS
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-7 space-y-1">
                      <label
                        htmlFor="inv-bundle-price"
                        className="block text-[11px] font-semibold text-gc-muted"
                      >
                        Jadi Total Harga
                      </label>
                      <div className="flex items-center h-9 bg-gc-panel border border-gc-line focus-within:border-gc-accent rounded-lg overflow-hidden">
                        <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                          Rp
                        </span>
                        <input
                          id="inv-bundle-price"
                          type="text"
                          inputMode="numeric"
                          placeholder="5.000"
                          value={newInv.bundlePrice}
                          onChange={(e) => {
                            setFormError(null);
                            setNewInv((prev) => ({
                              ...prev,
                              bundlePrice: formatThousands(e.target.value),
                            }));
                          }}
                          className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                        />
                      </div>
                    </div>
                  </div>
                  {formCalc.hasBundle && (
                    <p className="text-[11px] font-mono text-gc-accent tabular-nums">
                      Beli {formCalc.bundleQty} pcs jadi Rp{" "}
                      {formCalc.bundlePrice.toLocaleString("id-ID")} (Rp{" "}
                      {formCalc.bundleUnitPrice.toLocaleString("id-ID")}/pcs
                      {formCalc.bundleSave > 0
                        ? `, hemat Rp ${formCalc.bundleSave.toLocaleString("id-ID")}`
                        : ""}
                      )
                    </p>
                  )}
                </div>

                {/* Live Calculation Summary */}
                <div className="bg-gc-soft/60 border border-gc-line rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gc-muted">Total Stok Masuk</span>
                    <span className="font-mono font-bold text-gc-ink tabular-nums text-right">
                      {formCalc.totalStock} PCS
                      {qtyMode === "pack" && formCalc.packCount > 0 && (
                        <span className="text-[11px] font-normal text-gc-muted ml-1">
                          ({formCalc.packCount} x {formCalc.packSize})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gc-muted">Modal per PCS</span>
                    <span className="font-mono font-bold text-gc-ink tabular-nums">
                      {formCalc.unitCost > 0
                        ? `Rp ${formCalc.unitCost.toLocaleString("id-ID")}`
                        : "-"}
                    </span>
                  </div>
                  {formCalc.totalCapital > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gc-muted">Total Modal Beli</span>
                      <span className="font-mono font-semibold text-gc-ink tabular-nums">
                        Rp {formCalc.totalCapital.toLocaleString("id-ID")}
                      </span>
                    </div>
                  )}
                  {formCalc.unitCost > 0 && formCalc.sellPrice > 0 && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-gc-line">
                      <span className="text-gc-muted font-semibold">Margin Satuan</span>
                      <span
                        className={`font-mono font-bold tabular-nums px-2 py-0.5 rounded-md border ${
                          formCalc.profit > 0
                            ? "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                            : formCalc.profit === 0
                            ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35"
                            : "bg-gc-red-soft text-gc-red border-gc-red/35"
                        }`}
                      >
                        {formCalc.profit >= 0 ? "+" : ""}
                        Rp {formCalc.profit.toLocaleString("id-ID")}/pcs
                        {formCalc.pct !== null
                          ? ` (${formCalc.pct >= 0 ? "+" : ""}${formCalc.pct}%)`
                          : ""}
                      </span>
                    </div>
                  )}
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-gc-red bg-gc-red-soft border border-gc-red/25 rounded-lg px-3 py-2 flex items-center gap-2"
                  >
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </p>
                )}

                <div className="flex justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowAddModal(false)}
                    className="h-10 px-4 border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink rounded-lg text-xs font-bold transition"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-10 px-5 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-55 font-bold text-xs rounded-lg inline-flex items-center gap-1.5 transition"
                  >
                    {isSubmitting ? (
                      <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Check size={15} aria-hidden="true" />
                    )}
                    <span>{isSubmitting ? "Menyimpan..." : "Simpan Item"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Modal */}
      <AnimatePresence>
        {editingInv && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isSubmitting && setEditingInv(null)}
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-modal-title"
              className="bg-gc-panel border border-gc-line p-5 sm:p-6 w-full max-w-lg rounded-2xl shadow-xl text-gc-ink max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-gc-line">
                <h3
                  id="edit-modal-title"
                  className="text-base font-bold text-gc-ink flex items-center gap-2"
                >
                  <Pencil size={17} className="text-gc-accent shrink-0" aria-hidden="true" />
                  <span>Edit Item Etalase</span>
                </h3>
                <button
                  type="button"
                  aria-label="Tutup modal edit"
                  onClick={() => setEditingInv(null)}
                  className="p-1.5 hover:bg-gc-soft rounded-lg text-gc-muted hover:text-gc-ink transition"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-inv-name"
                    className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                  >
                    Nama Barang
                  </label>
                  <input
                    id="edit-inv-name"
                    type="text"
                    value={editForm.name}
                    onChange={(e) => {
                      setEditError(null);
                      setEditForm((prev) => ({ ...prev, name: e.target.value }));
                    }}
                    className="w-full h-10 bg-gc-bg/60 border border-gc-line hover:border-gc-line-focus focus:border-gc-accent focus:bg-gc-panel px-3 text-sm text-gc-ink outline-none rounded-lg transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-inv-cost"
                      className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                    >
                      Modal / PCS
                    </label>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden">
                      <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                        Rp
                      </span>
                      <input
                        id="edit-inv-cost"
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={editForm.costPrice}
                        onChange={(e) => {
                          setEditError(null);
                          setEditForm((prev) => ({
                            ...prev,
                            costPrice: formatThousands(e.target.value),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-inv-price"
                      className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                    >
                      Harga Jual / PCS
                    </label>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden">
                      <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                        Rp
                      </span>
                      <input
                        id="edit-inv-price"
                        type="text"
                        inputMode="numeric"
                        value={editForm.price}
                        onChange={(e) => {
                          setEditError(null);
                          setEditForm((prev) => ({
                            ...prev,
                            price: formatThousands(e.target.value),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink outline-none"
                      />
                    </div>
                  </div>
                </div>

                {editMargin.pct !== null && (
                  <div className="flex items-center justify-between text-xs bg-gc-soft/60 border border-gc-line rounded-lg px-3 py-2">
                    <span className="text-gc-muted">Margin Satuan</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        editMargin.profit > 0
                          ? "text-gc-prepay"
                          : editMargin.profit === 0
                          ? "text-gc-postpay"
                          : "text-gc-red"
                      }`}
                    >
                      {editMargin.profit >= 0 ? "+" : ""}
                      Rp {editMargin.profit.toLocaleString("id-ID")}/pcs ({editMargin.pct >= 0 ? "+" : ""}
                      {editMargin.pct}%)
                    </span>
                  </div>
                )}

                {/* Edit Harga Paket Beli Banyak */}
                <div className="space-y-2 bg-gc-bg/45 border border-gc-line rounded-xl p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gc-muted inline-flex items-center gap-1.5">
                      <Tag size={12} className="text-gc-accent shrink-0" aria-hidden="true" />
                      <span>Harga Paket Beli Banyak</span>
                    </span>
                    <span className="text-[11px] text-gc-muted">Opsional</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5">
                      <div className="flex items-center h-9 bg-gc-panel border border-gc-line focus-within:border-gc-accent rounded-lg overflow-hidden">
                        <input
                          aria-label="Jumlah beli paket"
                          type="text"
                          inputMode="numeric"
                          placeholder="2"
                          value={editForm.bundleQty}
                          onChange={(e) => {
                            setEditError(null);
                            setEditForm((prev) => ({
                              ...prev,
                              bundleQty: e.target.value.replace(/[^\d]/g, ""),
                            }));
                          }}
                          className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                        />
                        <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted select-none">
                          PCS
                        </span>
                      </div>
                    </div>
                    <div className="sm:col-span-7">
                      <div className="flex items-center h-9 bg-gc-panel border border-gc-line focus-within:border-gc-accent rounded-lg overflow-hidden">
                        <span className="shrink-0 px-2.5 text-xs font-mono font-bold text-gc-muted border-r border-gc-line bg-gc-soft/60 h-full flex items-center select-none">
                          Rp
                        </span>
                        <input
                          aria-label="Harga paket"
                          type="text"
                          inputMode="numeric"
                          placeholder="5.000"
                          value={editForm.bundlePrice}
                          onChange={(e) => {
                            setEditError(null);
                            setEditForm((prev) => ({
                              ...prev,
                              bundlePrice: formatThousands(e.target.value),
                            }));
                          }}
                          className="flex-1 min-w-0 h-full bg-transparent px-2.5 text-sm font-mono tabular-nums text-gc-ink placeholder:text-gc-muted outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-inv-stock"
                      className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                    >
                      Stok Saat Ini
                    </label>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden">
                      <input
                        id="edit-inv-stock"
                        type="text"
                        inputMode="numeric"
                        value={editForm.stock}
                        onChange={(e) => {
                          setEditError(null);
                          setEditForm((prev) => ({
                            ...prev,
                            stock: e.target.value.replace(/[^\d]/g, ""),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink outline-none"
                      />
                      <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted">
                        PCS
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-inv-pack"
                      className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted"
                    >
                      Isi per Pack
                    </label>
                    <div className="flex items-center h-10 bg-gc-bg/60 border border-gc-line focus-within:border-gc-accent focus-within:bg-gc-panel rounded-lg overflow-hidden">
                      <input
                        id="edit-inv-pack"
                        type="text"
                        inputMode="numeric"
                        value={editForm.packSize}
                        onChange={(e) => {
                          setEditError(null);
                          setEditForm((prev) => ({
                            ...prev,
                            packSize: e.target.value.replace(/[^\d]/g, ""),
                          }));
                        }}
                        className="flex-1 min-w-0 h-full bg-transparent pl-3 pr-2 text-sm font-mono tabular-nums text-gc-ink outline-none"
                      />
                      <span className="shrink-0 whitespace-nowrap pr-2.5 text-[11px] font-mono font-bold text-gc-muted">
                        PCS
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-gc-muted">
                    Kategori
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 bg-gc-soft p-1 rounded-lg border border-gc-line">
                    {CATEGORY_OPTIONS.map((opt) => {
                      const active = editForm.category === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEditForm((prev) => ({ ...prev, category: opt.value }))}
                          className={`py-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                            active
                              ? "bg-gc-panel text-gc-accent shadow-xs border border-gc-line"
                              : "text-gc-muted hover:text-gc-ink border border-transparent"
                          }`}
                        >
                          <GcIcon src={opt.icon} size={13} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {editError && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-gc-red bg-gc-red-soft border border-gc-red/25 rounded-lg px-3 py-2 flex items-center gap-2"
                  >
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                    <span>{editError}</span>
                  </p>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingInv(null)}
                    className="h-10 px-4 border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink rounded-lg text-xs font-bold transition"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-10 px-4 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent disabled:opacity-55 font-bold text-xs rounded-lg inline-flex items-center gap-1.5 transition"
                  >
                    {isSubmitting ? (
                      <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Check size={15} aria-hidden="true" />
                    )}
                    <span>{isSubmitting ? "Menyimpan..." : "Simpan Perubahan"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deletingInv && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isDeleting && setDeletingInv(null)}
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-modal-title"
              className="bg-gc-panel border border-gc-line p-5 sm:p-6 w-full max-w-sm rounded-2xl shadow-xl text-gc-ink space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-gc-red-soft text-gc-red border border-gc-red/25 flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </div>
                <div className="space-y-1">
                  <h3 id="delete-modal-title" className="text-base font-bold text-gc-ink">
                    Hapus Item Etalase
                  </h3>
                  <p className="text-xs text-gc-muted leading-relaxed">
                    Hapus <span className="font-bold text-gc-ink">{deletingInv.name}</span> dari
                    daftar stok kasir? Aksi ini tidak bisa dibatalkan.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingInv(null)}
                  className="h-9 px-4 border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink rounded-lg text-xs font-bold transition"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="h-9 px-4 bg-gc-red hover:opacity-90 text-white disabled:opacity-55 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  {isDeleting ? (
                    <RefreshCw size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={13} aria-hidden="true" />
                  )}
                  <span>{isDeleting ? "Menghapus..." : "Hapus"}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-intrusive Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-[110] max-w-sm px-4 py-2.5 rounded-xl border shadow-lg text-xs font-bold flex items-center gap-2 ${
              toast.type === "success"
                ? "bg-gc-panel text-gc-ink border-gc-line"
                : "bg-gc-red-soft text-gc-red border-gc-red/30"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 size={15} className="text-gc-prepay shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle size={15} className="text-gc-red shrink-0" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setToast(null)}
              className="ml-1 text-gc-muted hover:text-gc-ink"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
