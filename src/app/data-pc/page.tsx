"use client";

import { useState, useEffect, useMemo } from "react";
import { Plus, Pencil, Trash2, Search, X, Check, ShieldAlert, Wrench } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { DatabaseSchema, PC } from "@/lib/db";
import GcIcon from "@/components/gc-icon";
import PinGuard from "@/components/PinGuard";

export default function DataPC() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  
  // Modal State for Add & Edit
  const [showModal, setShowModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Modal State for Confirm Delete
  const [deletingPc, setDeletingPc] = useState<PC | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const toggleMaintenance = async (pc: PC) => {
    if (togglingId) return;
    const isCurrentlyMaint = pc.status === "maintenance";
    const nextStatus: "available" | "maintenance" = isCurrentlyMaint ? "available" : "maintenance";

    setTogglingId(pc.id);
    setDb((prev) =>
      prev
        ? {
            ...prev,
            pcs: prev.pcs.map((item) =>
              item.id === pc.id
                ? {
                    ...item,
                    status: nextStatus,
                    expected_empty_time: nextStatus === "maintenance" ? undefined : item.expected_empty_time,
                  }
                : item
            ),
          }
        : prev
    );

    try {
      const res = await fetch("/api/pcs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pc.id,
          status: nextStatus,
          ...(nextStatus === "maintenance" ? { expected_empty_time: null } : {}),
        }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status maintenance");
    } catch {
      await loadData();
    } finally {
      setTogglingId(null);
    }
  };

  // Form State
  const initialFormState: PC = {
    id: "",
    name: "",
    specs: {
      cpu: "",
      gpu: "",
      mainboard: "",
      ram: "",
      storage: "",
      monitor: "",
      keyboard: "",
      mouse: "",
      headset: "",
      koneksi: "",
      games: []
    }
  };
  const [form, setForm] = useState<PC>(initialFormState);

  const loadData = async () => {
    try {
      const res = await fetch("/api/data");
      const data = await res.json();
      setDb(data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Keyboard shortcut listener for delete modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!deletingPc) return;
      if (e.key === "Escape") {
        setDeletingPc(null);
      } else if (e.key === "Enter") {
        e.preventDefault();
        confirmDelete();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deletingPc]);

  const openAdd = () => {
    setForm(initialFormState);
    setErrorMessage("");
    setEditMode(false);
    setShowModal(true);
  };

  const openEdit = (pc: PC) => {
    setForm({
      id: pc.id,
      name: pc.name || "",
      specs: {
        cpu: pc.specs?.cpu || "",
        gpu: pc.specs?.gpu || "",
        mainboard: pc.specs?.mainboard || "",
        ram: pc.specs?.ram || "",
        storage: pc.specs?.storage || "",
        monitor: pc.specs?.monitor || "",
        keyboard: pc.specs?.keyboard || "",
        mouse: pc.specs?.mouse || "",
        headset: pc.specs?.headset || "",
        koneksi: pc.specs?.koneksi || "",
        games: pc.specs?.games || []
      }
    });
    setErrorMessage("");
    setEditMode(true);
    setShowModal(true);
  };

  const handleSave = async () => {
    const cleanId = form.id.trim().toLowerCase();
    const cleanName = form.name.trim();

    if (!cleanId) {
      setErrorMessage("ID PC wajib diisi");
      return;
    }
    if (!cleanName) {
      setErrorMessage("Nama PC wajib diisi");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    const payload: PC = {
      ...form,
      id: cleanId,
      name: cleanName
    };

    try {
      const method = editMode ? "PUT" : "POST";
      const res = await fetch("/api/pcs", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menyimpan data unit PC");
      }

      // Optimistic update
      setDb(prev => {
        if (!prev) return prev;
        const exists = prev.pcs.some(p => p.id === cleanId);
        let updatedPcs: PC[];
        if (exists) {
          updatedPcs = prev.pcs.map(p => (p.id === cleanId ? { ...p, ...payload } : p));
        } else {
          updatedPcs = [...prev.pcs, payload];
        }
        return { ...prev, pcs: updatedPcs };
      });

      setShowModal(false);
      loadData();
    } catch (error: any) {
      console.error(error);
      setErrorMessage(error?.message || "Terjadi kesalahan saat menyimpan data unit PC");
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestDelete = (pc: PC) => {
    setDeletingPc(pc);
  };

  const confirmDelete = async () => {
    if (!deletingPc) return;
    const targetId = deletingPc.id;
    setIsDeleting(true);

    // Optimistic UI delete
    setDb(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        pcs: prev.pcs.filter(p => p.id !== targetId)
      };
    });

    try {
      const res = await fetch("/api/pcs", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetId })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error || "Gagal menghapus unit PC");
      }
      setDeletingPc(null);
      loadData();
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Gagal menghapus unit PC dari server");
      loadData();
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredPcs = useMemo(() => {
    const list = db?.pcs || [];
    if (!searchQuery) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(pc =>
      pc.name.toLowerCase().includes(q) ||
      pc.id.toLowerCase().includes(q) ||
      (pc.specs?.cpu || "").toLowerCase().includes(q) ||
      (pc.specs?.gpu || "").toLowerCase().includes(q) ||
      (pc.specs?.ram || "").toLowerCase().includes(q) ||
      (pc.specs?.storage || "").toLowerCase().includes(q) ||
      (pc.specs?.monitor || "").toLowerCase().includes(q) ||
      (pc.specs?.keyboard || "").toLowerCase().includes(q) ||
      (pc.specs?.mouse || "").toLowerCase().includes(q) ||
      (pc.specs?.headset || "").toLowerCase().includes(q)
    );
  }, [db?.pcs, searchQuery]);

  const totalCount = db?.pcs?.length || 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-gc-bg p-4 sm:p-6 md:p-8 pt-16 md:pt-8">
        <div className="w-full max-w-[1680px] mx-auto space-y-4 animate-pulse">
          <div className="h-14 rounded-xl bg-gc-panel border border-gc-line" />
          <div className="h-14 rounded-xl bg-gc-panel border border-gc-line" />
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-gc-panel border border-gc-line" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const maintCount = (db?.pcs || []).filter((p) => p.status === "maintenance").length;

  return (
    <PinGuard>
    <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink space-y-4 sm:space-y-5 pb-28">
      <div className="w-full max-w-[1680px] 2xl:max-w-[2200px] mx-auto space-y-4 sm:space-y-5">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gc-line pb-3 sm:pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gc-accent/12 border border-gc-accent/25 rounded-xl text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={22} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl md:text-2xl font-extrabold tracking-tight text-gc-ink flex items-center gap-2.5">
                Data PC &amp; Spesifikasi
              </h1>
              <p className="text-xs text-gc-muted mt-0.5">
                Daftar unit PC warnet dan rincian spesifikasi hardware
              </p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <span className="bg-gc-panel border border-gc-line px-3 py-2 rounded-lg text-xs font-bold font-mono tabular-nums text-gc-ink">
              Total: {totalCount} Unit PC
            </span>
            {maintCount > 0 && (
              <span className="bg-gc-red-soft border border-gc-red/30 px-3 py-2 rounded-lg text-xs font-bold font-mono tabular-nums text-gc-red inline-flex items-center gap-1.5">
                <Wrench size={13} />
                {maintCount} Maintenance
              </span>
            )}
            <button 
              type="button"
              onClick={openAdd}
              className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent flex items-center gap-2 h-9 sm:h-10 px-3.5 sm:px-4 rounded-lg font-bold text-xs tracking-wide shrink-0 transition active:scale-[0.98]"
            >
              <Plus size={16} />
              Tambah Unit PC
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="bg-gc-panel border border-gc-line p-3 xl:p-4 rounded-xl">
          <div className="relative w-full">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
            <input 
              type="text" 
              placeholder="Cari PC berdasarkan nama, ID, prosesor CPU, GPU, monitor, keyboard, atau storage..."
              aria-label="Cari PC berdasarkan nama, ID, atau spesifikasi"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus pl-11 pr-10 py-2.5 xl:py-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-4 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink transition"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block bg-gc-panel border border-gc-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-card-scrollbar">
            <table className="w-full text-left text-xs xl:text-sm">
              <thead className="bg-gc-soft text-gc-muted text-[11px] xl:text-xs uppercase tracking-wider font-bold border-b border-gc-line">
                <tr>
                  <th scope="col" className="px-5 xl:px-6 py-3.5 font-bold w-[16%]">Unit PC</th>
                  <th scope="col" className="px-5 xl:px-6 py-3.5 font-bold w-[25%]">Mesin dan Hardware Inti</th>
                  <th scope="col" className="px-5 xl:px-6 py-3.5 font-bold w-[27%]">Peripheral dan Layar</th>
                  <th scope="col" className="px-5 xl:px-6 py-3.5 font-bold w-[16%]">Storage dan Jaringan</th>
                  <th scope="col" className="px-5 xl:px-6 py-3.5 font-bold text-right w-[16%]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gc-line bg-gc-panel">
                {filteredPcs.map(pc => {
                  const isMaint = pc.status === "maintenance";
                  const isBusy = togglingId === pc.id;
                  return (
                  <tr key={pc.id} className={`transition-colors ${isMaint ? "bg-gc-red-soft/25 hover:bg-gc-red-soft/40" : "hover:bg-gc-soft/50"}`}>
                    {/* ID dan Nama Unit */}
                    <td className="px-5 xl:px-6 py-4 align-top">
                      <div className="flex flex-col gap-1.5">
                        <span className="font-extrabold text-gc-ink text-base xl:text-lg tracking-tight">
                          {pc.name || pc.id}
                        </span>
                        <span className="text-xs text-gc-accent font-bold uppercase tracking-wide font-mono tabular-nums">
                          ID: {pc.id}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isMaint}
                          disabled={isBusy}
                          onClick={() => toggleMaintenance(pc)}
                          className={`mt-1 inline-flex items-center gap-2 self-start px-2.5 py-1 rounded-full border text-[11px] font-bold transition disabled:opacity-50 ${
                            isMaint
                              ? "bg-gc-red-soft border-gc-red/40 text-gc-red"
                              : "bg-gc-soft border-gc-line text-gc-muted hover:text-gc-ink hover:border-gc-line-focus"
                          }`}
                          title={isMaint ? "Matikan mode maintenance" : "Aktifkan mode maintenance"}
                        >
                          <span
                            className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                              isMaint ? "bg-gc-red" : "bg-gc-line-focus/60"
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                isMaint ? "translate-x-3.5" : "translate-x-0.5"
                              }`}
                            />
                          </span>
                          <Wrench size={11} />
                          <span>{isMaint ? "Maintenance" : "Aktif"}</span>
                        </button>
                      </div>
                    </td>

                    {/* Mesin dan Hardware Inti */}
                    <td className="px-5 xl:px-6 py-4 align-top">
                      <div className="space-y-1.5">
                        <div className="text-gc-ink font-bold text-xs xl:text-sm leading-snug">
                          {pc.specs?.cpu || "CPU belum diatur"}
                        </div>
                        <div className="text-gc-ink/85 text-xs xl:text-sm leading-snug">
                          GPU: {pc.specs?.gpu || "-"}
                        </div>
                        <div className="text-gc-muted text-xs flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                          <span className="font-mono tabular-nums font-medium">RAM: {pc.specs?.ram || "-"}</span>
                          {pc.specs?.mainboard && (
                            <>
                              <span className="text-gc-line-focus">•</span>
                              <span>MBD: {pc.specs.mainboard}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Peripheral dan Layar */}
                    <td className="px-5 xl:px-6 py-4 align-top">
                      <div className="space-y-1.5">
                        <div className="text-gc-ink font-bold text-xs xl:text-sm leading-snug">
                          Layar: {pc.specs?.monitor || "-"}
                        </div>
                        <div className="text-gc-ink/85 text-xs xl:text-sm leading-snug">
                          Keyboard: {pc.specs?.keyboard || "-"}
                        </div>
                        <div className="text-gc-muted text-xs flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                          <span>Mouse: {pc.specs?.mouse || "-"}</span>
                          {pc.specs?.headset && (
                            <>
                              <span className="text-gc-line-focus">•</span>
                              <span>Headset: {pc.specs.headset}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Storage dan Jaringan */}
                    <td className="px-5 xl:px-6 py-4 align-top">
                      <div className="space-y-1.5">
                        <div className="text-gc-ink font-bold text-xs xl:text-sm leading-snug">
                          Storage: {pc.specs?.storage || "-"}
                        </div>
                        <div className="text-gc-muted text-xs leading-snug">
                          LAN: {pc.specs?.koneksi || "Fiber Optic"}
                        </div>
                      </div>
                    </td>

                    {/* Tombol Aksi */}
                    <td className="px-5 xl:px-6 py-4 align-top text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          type="button"
                          onClick={() => openEdit(pc)}
                          className="flex items-center gap-1.5 px-3 py-2 bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent text-gc-accent border border-gc-line hover:border-gc-accent rounded-lg text-xs font-bold transition"
                          title="Edit Spesifikasi PC"
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                        <button 
                          type="button"
                          onClick={() => requestDelete(pc)}
                          className="p-2 bg-gc-red-soft hover:bg-gc-red hover:text-gc-on-accent text-gc-red border border-gc-red/25 rounded-lg transition"
                          title="Hapus Unit PC"
                          aria-label={`Hapus ${pc.name || pc.id}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {filteredPcs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <img
                          src="/gcnet/images/empty/empty-no-pc.png"
                          alt="Tidak ada unit PC"
                          width={96}
                          height={96}
                          className="w-24 h-24 object-contain"
                        />
                        <p className="text-gc-ink font-bold text-sm">
                          Tidak ada unit PC yang cocok dengan pencarian
                        </p>
                        <p className="text-gc-muted text-xs">
                          Coba kata kunci lain atau tambah unit PC baru.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile View Cards */}
        <div className="md:hidden flex flex-col gap-3.5">
          {filteredPcs.map(pc => {
            const isMaint = pc.status === "maintenance";
            const isBusy = togglingId === pc.id;
            return (
            <div key={pc.id} className={`border p-4 rounded-xl space-y-3.5 ${isMaint ? "bg-gc-red-soft/20 border-gc-red/35" : "bg-gc-panel border-gc-line"}`}>
              <div className="flex justify-between items-start gap-2">
                <div>
                  <h3 className="font-extrabold text-gc-ink text-base">{pc.name || pc.id}</h3>
                  <span className="text-gc-accent text-xs font-bold font-mono tabular-nums uppercase">ID: {pc.id}</span>
                </div>
                <div className="flex gap-2">
                  <button 
                    type="button"
                    onClick={() => openEdit(pc)}
                    className="p-2 bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line rounded-lg transition"
                    title="Edit PC"
                    aria-label={`Edit ${pc.name || pc.id}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button 
                    type="button"
                    onClick={() => requestDelete(pc)}
                    className="p-2 bg-gc-red-soft hover:bg-gc-red text-gc-red hover:text-gc-on-accent border border-gc-red/25 rounded-lg transition"
                    title="Hapus PC"
                    aria-label={`Hapus ${pc.name || pc.id}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Mobile Maintenance Toggle */}
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-gc-soft/70 border border-gc-line">
                <span className={`text-xs font-bold inline-flex items-center gap-1.5 ${isMaint ? "text-gc-red" : "text-gc-ink"}`}>
                  <Wrench size={13} />
                  {isMaint ? "Sedang Maintenance" : "Status Unit Aktif"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isMaint}
                  aria-label={`Toggle maintenance ${pc.name || pc.id}`}
                  disabled={isBusy}
                  onClick={() => toggleMaintenance(pc)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${
                    isMaint ? "bg-gc-red" : "bg-gc-line-focus/60"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      isMaint ? "translate-x-4.5" : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div>

              <div className="space-y-2.5 text-xs bg-gc-soft/60 p-3.5 rounded-lg border border-gc-line">
                <div>
                  <span className="text-[10px] text-gc-muted uppercase font-bold block">Prosesor CPU</span>
                  <span className="font-bold text-gc-ink leading-snug block">{pc.specs?.cpu || "-"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-gc-muted uppercase font-bold block">Kartu Grafis GPU</span>
                  <span className="font-bold text-gc-ink leading-snug block">{pc.specs?.gpu || "-"}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gc-line">
                  <div>
                    <span className="text-[10px] text-gc-muted uppercase font-bold block">RAM</span>
                    <span className="text-gc-ink font-mono tabular-nums">{pc.specs?.ram || "-"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gc-muted uppercase font-bold block">Storage</span>
                    <span className="text-gc-ink font-mono tabular-nums">{pc.specs?.storage || "-"}</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-gc-line">
                  <span className="text-[10px] text-gc-muted uppercase font-bold block">Layar dan Peripheral</span>
                  <span className="text-gc-ink/85 leading-snug block">
                    {pc.specs?.monitor || "-"} • {pc.specs?.keyboard || "-"} • {pc.specs?.mouse || "-"}
                  </span>
                </div>
              </div>
            </div>
            );
          })}
          {filteredPcs.length === 0 && (
            <div className="p-8 text-center bg-gc-panel border border-gc-line rounded-xl flex flex-col items-center gap-2.5">
              <img
                src="/gcnet/images/empty/empty-no-pc.png"
                alt="Tidak ada unit PC"
                width={88}
                height={88}
                className="w-[88px] h-[88px] object-contain"
              />
              <p className="text-gc-ink text-xs font-bold">
                Tidak ada unit PC yang cocok
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Form Modal: Tambah dan Edit PC */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-gc-panel border border-gc-line p-6 xl:p-8 w-full max-w-2xl 2xl:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl relative text-gc-ink custom-card-scrollbar"
            >
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-gc-line">
                <h3 className="text-lg xl:text-xl font-extrabold text-gc-ink flex items-center gap-2.5">
                  <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={20} className="text-gc-accent" />
                  {editMode ? "Edit Spesifikasi Unit PC" : "Tambah Unit PC Baru"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  aria-label="Tutup modal"
                  className="p-1.5 hover:bg-gc-soft rounded-lg text-gc-muted hover:text-gc-ink transition"
                >
                  <X size={20} />
                </button>
              </div>

              {errorMessage && (
                <div role="alert" className="mb-4 p-3 bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs rounded-lg font-bold">
                  {errorMessage}
                </div>
              )}

              <div className="space-y-6">
                {/* Section 1: Identitas Unit */}
                <div>
                  <h4 className="text-xs uppercase font-bold text-gc-accent tracking-wider mb-3">
                    Identitas Unit PC
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 xl:gap-4">
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        ID PC Unik
                      </label>
                      <input 
                        type="text" 
                        value={form.id} 
                        onChange={e => setForm({ ...form, id: e.target.value.toLowerCase().trim() })}
                        disabled={editMode}
                        placeholder="contoh: pc-01 atau pc-vip"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none font-mono tabular-nums disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Nama Tampilan Unit
                      </label>
                      <input 
                        type="text" 
                        value={form.name} 
                        onChange={e => setForm({ ...form, name: e.target.value })}
                        placeholder="contoh: PC 01 VIP"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Hardware Mesin Inti */}
                <div>
                  <h4 className="text-xs uppercase font-bold text-gc-accent tracking-wider mb-3">
                    Hardware Mesin Inti
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 xl:gap-4">
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Prosesor CPU
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.cpu || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, cpu: e.target.value } })}
                        placeholder="contoh: AMD Ryzen 5 5600X"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Kartu Grafis GPU
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.gpu || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, gpu: e.target.value } })}
                        placeholder="contoh: NVIDIA RTX 4060 8GB"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Kapasitas RAM
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.ram || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, ram: e.target.value } })}
                        placeholder="contoh: 16 GB DDR4 3200 MHz"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Penyimpanan Storage
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.storage || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, storage: e.target.value } })}
                        placeholder="contoh: ADATA NVMe 512GB"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Motherboard Mainboard
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.mainboard || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, mainboard: e.target.value } })}
                        placeholder="contoh: ASRock B450M-HDV R4.0"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Peripheral dan Layar */}
                <div>
                  <h4 className="text-xs uppercase font-bold text-gc-accent tracking-wider mb-3">
                    Peripheral dan Layar
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 xl:gap-4">
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Layar Monitor
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.monitor || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, monitor: e.target.value } })}
                        placeholder="contoh: GIGABYTE 25 Inch 240Hz"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Keyboard Gaming
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.keyboard || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, keyboard: e.target.value } })}
                        placeholder="contoh: Fantech ATOM MK886 RGB"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Mouse Gaming
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.mouse || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, mouse: e.target.value } })}
                        placeholder="contoh: Fantech THOR X9 Macro"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Headset Gaming
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.headset || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, headset: e.target.value } })}
                        placeholder="contoh: Fantech Flash HQ53 7.1"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 4: Jaringan dan Game */}
                <div>
                  <h4 className="text-xs uppercase font-bold text-gc-accent tracking-wider mb-3">
                    Jaringan dan Game Terpasang
                  </h4>
                  <div className="grid grid-cols-1 gap-3 xl:gap-4">
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Koneksi Jaringan
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.koneksi || ""} 
                        onChange={e => setForm({ ...form, specs: { ...form.specs!, koneksi: e.target.value } })}
                        placeholder="contoh: Fiber Optic High Speed Low Latency"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gc-muted uppercase font-bold block mb-1.5">
                        Daftar Game, pisahkan dengan koma
                      </label>
                      <input 
                        type="text" 
                        value={form.specs?.games?.join(", ") || ""} 
                        onChange={e => {
                          const arr = e.target.value.split(",").map(s => s.trim()).filter(Boolean);
                          setForm({ ...form, specs: { ...form.specs!, games: arr } });
                        }}
                        placeholder="contoh: Valorant, Dota 2, Point Blank, GTA V, Steam"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-6 mt-6 border-t border-gc-line">
                <button 
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 xl:px-5 py-2.5 border border-gc-line bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink rounded-lg text-xs xl:text-sm font-bold transition"
                >
                  Batal
                </button>
                <button 
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSave}
                  className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs xl:text-sm font-bold px-5 xl:px-6 py-2.5 rounded-lg flex items-center gap-2 transition disabled:opacity-50"
                >
                  <Check size={16} />
                  {editMode ? "Simpan Perubahan" : "Tambah PC Sekarang"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Delete Confirmation Modal */}
      <AnimatePresence>
        {deletingPc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-gc-panel border border-gc-line p-6 xl:p-8 rounded-2xl max-w-md w-full shadow-2xl space-y-5 text-gc-ink relative"
            >
              <div className="flex items-center gap-3">
                <div className="p-3 bg-gc-red-soft border border-gc-red/30 rounded-xl text-gc-red shrink-0">
                  <ShieldAlert size={26} />
                </div>
                <div>
                  <h3 className="text-base xl:text-lg font-extrabold tracking-tight text-gc-ink">
                    Hapus Unit PC
                  </h3>
                  <p className="text-xs text-gc-muted mt-0.5">
                    Konfirmasi penghapusan unit dari database
                  </p>
                </div>
              </div>

              <div className="bg-gc-soft/60 border border-gc-line p-4 rounded-xl space-y-2 text-xs xl:text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-gc-muted">Unit PC:</span>
                  <span className="font-bold text-gc-ink">{deletingPc.name || deletingPc.id}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gc-muted">ID PC:</span>
                  <span className="text-gc-accent uppercase font-bold font-mono tabular-nums">{deletingPc.id}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gc-muted">Spesifikasi:</span>
                  <span className="text-gc-ink text-right">{deletingPc.specs?.cpu || "-"}</span>
                </div>
              </div>

              <p className="text-xs text-gc-red leading-relaxed font-medium">
                Peringatan: Seluruh data antrean dan riwayat yang terkait dengan unit PC ini akan otomatis dibersihkan.
              </p>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingPc(null)}
                  className="flex-1 py-2.5 bg-gc-panel hover:bg-gc-soft rounded-lg text-xs xl:text-sm font-bold text-gc-muted hover:text-gc-ink border border-gc-line transition"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={confirmDelete}
                  className="flex-1 py-2.5 bg-gc-red text-gc-on-accent hover:opacity-90 rounded-lg text-xs xl:text-sm font-bold transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Trash2 size={16} />
                  Hapus Unit PC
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
