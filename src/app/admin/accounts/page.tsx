"use client";

import { useState, useEffect } from "react";
import { User, Key, Plus, Trash2, Pencil, ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";

interface Account {
  id: string;
  username: string;
  role: 'super_admin' | 'owner' | 'admin' | 'operator';
  fullName: string;
  createdAt: string;
  active: boolean;
}

export default function AccountsManagementPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedAcc, setSelectedAcc] = useState<Account | null>(null);

  // Owner Master Passkey States
  const [isOwnerUnlocked, setIsOwnerUnlocked] = useState(false);
  const [passkeyInput, setPasskeyInput] = useState("");
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [isVerifyingPasskey, setIsVerifyingPasskey] = useState(false);

  // Form states
  const [formUsername, setFormUsername] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formRole, setFormRole] = useState<'super_admin' | 'owner' | 'admin' | 'operator'>('operator');
  const [formActive, setFormActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const loadAccounts = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/accounts");
      if (res.status === 403 || res.status === 401) {
        setIsOwnerUnlocked(false);
        setLoading(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setAccounts(data);
        setIsOwnerUnlocked(true);
      }
    } catch (_) {
      setIsOwnerUnlocked(false);
    }
    setLoading(false);
  };

  const handleVerifyPasskey = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPasskeyError(null);
    if (!passkeyInput.trim()) {
      setPasskeyError("Master Passkey wajib diisi");
      return;
    }

    setIsVerifyingPasskey(true);
    try {
      const res = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passkey: passkeyInput.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPasskeyError(data.error || "Master Passkey tidak cocok");
        return;
      }

      setIsOwnerUnlocked(true);
      setPasskeyInput("");
      await loadAccounts();
    } catch (err: any) {
      setPasskeyError(err?.message || "Gagal memverifikasi passkey");
    } finally {
      setIsVerifyingPasskey(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleCreate = async () => {
    setErrorMsg("");
    if (!formUsername || !formPassword) {
      setErrorMsg("Username dan Password wajib diisi!");
      return;
    }

    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: formUsername,
          password: formPassword,
          fullName: formFullName,
          role: formRole
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal membuat akun.");
        return;
      }

      setShowAddModal(false);
      setFormUsername("");
      setFormPassword("");
      setFormFullName("");
      setFormRole("operator");
      loadAccounts();
    } catch (_) {
      setErrorMsg("Terjadi kesalahan jaringan.");
    }
  };

  const handleUpdate = async () => {
    if (!selectedAcc) return;
    setErrorMsg("");

    try {
      const res = await fetch("/api/accounts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedAcc.id,
          password: formPassword || undefined,
          fullName: formFullName,
          role: formRole,
          active: formActive
        })
      });

      if (!res.ok) {
        const data = await res.json();
        setErrorMsg(data.error || "Gagal mengupdate akun.");
        return;
      }

      setShowEditModal(false);
      setSelectedAcc(null);
      setFormPassword("");
      loadAccounts();
    } catch (_) {
      setErrorMsg("Terjadi kesalahan jaringan.");
    }
  };

  const handleDelete = async (acc: Account) => {
    if (acc.username.toLowerCase() === "gcnet" || acc.role === "super_admin") {
      alert("Akun Super Admin master tidak dapat dihapus.");
      return;
    }
    if (!confirm(`Hapus akun staff "${acc.username}"?`)) return;

    try {
      const res = await fetch("/api/accounts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: acc.id })
      });

      if (res.ok) {
        loadAccounts();
      } else {
        const data = await res.json();
        alert(data.error || "Gagal menghapus akun.");
      }
    } catch (_) {
      alert("Terjadi kesalahan jaringan.");
    }
  };

  const openEdit = (acc: Account) => {
    setSelectedAcc(acc);
    setFormFullName(acc.fullName);
    setFormRole(acc.role);
    setFormActive(acc.active);
    setFormPassword("");
    setErrorMsg("");
    setShowEditModal(true);
  };

  if (loading) {
    return (
      <PinGuard>
        <div className="min-h-screen bg-gc-bg flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-gc-accent border-t-transparent animate-spin" />
            <span className="text-xs text-gc-muted font-semibold">Memeriksa Hak Otoritas Pemilik...</span>
          </div>
        </div>
      </PinGuard>
    );
  }

  if (!isOwnerUnlocked) {
    return (
      <PinGuard>
        <div className="min-h-screen bg-gc-bg text-gc-ink flex items-center justify-center p-4">
          <div className="bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-8 w-full max-w-md relative overflow-hidden space-y-6 shadow-sm">
            <div className="absolute -right-4 -top-4 opacity-5 pointer-events-none text-gc-ink">
              <Lock size={140} />
            </div>

            <div className="flex items-center gap-3.5 border-b border-gc-line pb-4">
              <div className="w-12 h-12 rounded-xl bg-gc-postpay-fill border border-gc-postpay/35 text-gc-postpay flex items-center justify-center shrink-0">
                <Key size={22} />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-gc-ink tracking-tight">
                  Brankas Akun Staf
                </h2>
                <p className="text-xs text-gc-muted">
                  Otoritas Tingkat Dua Pemilik GC Net
                </p>
              </div>
            </div>

            <p className="text-xs text-gc-muted leading-relaxed">
              Halaman ini mengelola hak akses seluruh staf kasir dan admin warnet. Masukkan Master Passkey Pemilik untuk membuka brankas.
            </p>

            {passkeyError && (
              <div role="alert" className="p-3 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs font-semibold flex items-center gap-2">
                <Lock size={14} className="shrink-0" />
                <span>{passkeyError}</span>
              </div>
            )}

            <form onSubmit={handleVerifyPasskey} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-gc-muted uppercase tracking-wider block">
                  Master Passkey Pemilik
                </label>
                <input
                  type="password"
                  value={passkeyInput}
                  onChange={(e) => setPasskeyInput(e.target.value)}
                  placeholder="Masukkan passkey rahasia pemilik"
                  className="w-full px-4 py-3 rounded-lg bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus focus:border-gc-accent text-gc-ink text-sm outline-none transition placeholder:text-gc-muted"
                  autoFocus
                  required
                />
                <span className="text-[11px] text-gc-muted block">
                  Diatur secara terisolasi pada variabel <code className="font-mono">OWNER_PASSKEY</code> di file env server.
                </span>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <Link
                  href="/data-booking"
                  className="px-4 py-2.5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold transition flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} />
                  <span>Kembali</span>
                </Link>

                <button
                  type="submit"
                  disabled={isVerifyingPasskey || !passkeyInput.trim()}
                  className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-bold text-xs tracking-wide transition disabled:opacity-50"
                >
                  {isVerifyingPasskey ? (
                    <div className="w-4 h-4 rounded-full border-2 border-gc-on-accent border-t-transparent animate-spin" />
                  ) : (
                    <>
                      <Key size={14} />
                      <span>Buka Brankas</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </PinGuard>
    );
  }

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink p-4 md:p-8 pt-16 md:pt-8 space-y-6 pb-32">
        <div className="max-w-[1400px] 2xl:max-w-[1720px] mx-auto space-y-6">
          
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gc-line pb-4 xl:pb-6">
            <div className="flex items-center gap-3 xl:gap-4">
              <Link
                href="/data-booking"
                aria-label="Kembali ke Antrean Booking"
                className="p-2.5 bg-gc-panel hover:bg-gc-soft border border-gc-line rounded-xl text-gc-muted hover:text-gc-ink transition"
              >
                <ArrowLeft size={20} />
              </Link>
              <div className="p-2.5 bg-gc-accent/12 border border-gc-accent/25 rounded-xl text-gc-accent shrink-0">
                <GcIcon src="/gcnet/icons/nav/nav-setting.svg" size={24} />
              </div>
              <div>
                <h1 className="text-xl md:text-2xl 2xl:text-3xl font-extrabold tracking-tight text-gc-ink">
                  Manajemen Akun Staf
                </h1>
                <p className="text-xs xl:text-sm text-gc-muted font-medium mt-0.5">
                  Kelola hak akses kasir, operator, dan admin warnet
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setFormUsername("");
                setFormPassword("");
                setFormFullName("");
                setFormRole("operator");
                setErrorMsg("");
                setShowAddModal(true);
              }}
              className="bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent flex items-center justify-center gap-2 px-4 xl:px-5 py-2.5 rounded-lg font-bold text-xs xl:text-sm tracking-wide shrink-0 transition active:scale-[0.98]"
            >
              <Plus size={17} />
              Tambah Akun Staf
            </button>
          </div>

          {/* Accounts Grid */}
          {accounts.length === 0 ? (
            <div className="bg-gc-panel border border-gc-line rounded-xl p-10 text-center flex flex-col items-center gap-2.5">
              <img
                src="/gcnet/images/empty/empty-select-pc.png"
                alt="Belum ada akun staf"
                width={92}
                height={92}
                className="w-[92px] h-[92px] object-contain"
              />
              <p className="text-sm font-bold text-gc-ink">Belum ada akun staf terdaftar</p>
              <p className="text-xs text-gc-muted">Tambahkan akun operator atau admin baru lewat tombol di atas.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 xl:gap-5">
              {accounts.map(acc => (
                <div
                  key={acc.id}
                  className={`bg-gc-panel border p-5 xl:p-6 rounded-xl flex flex-col justify-between relative overflow-hidden transition ${
                    acc.active ? "border-gc-line hover:border-gc-line-focus" : "border-gc-red/35 opacity-75"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2.5 bg-gc-soft border border-gc-line rounded-xl text-gc-accent shrink-0">
                          <User size={20} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-extrabold text-sm xl:text-base text-gc-ink tracking-tight truncate">
                            {acc.fullName || acc.username}
                          </h3>
                          <span className="text-xs text-gc-muted font-mono font-semibold">@{acc.username}</span>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] xl:text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border shrink-0 ${
                          acc.role === "super_admin"
                            ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                            : acc.role === "owner"
                            ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35"
                            : acc.role === "admin"
                            ? "bg-gc-accent/12 text-gc-accent border-gc-accent/30"
                            : "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                        }`}
                      >
                        {acc.role === "super_admin" ? "Super Admin" : acc.role}
                      </span>
                    </div>

                    <div className="text-xs text-gc-muted font-semibold uppercase tracking-wider space-y-1 mb-5">
                      <div className="flex items-center gap-2">
                        <span>Status:</span>
                        <span className={acc.active ? "text-gc-prepay font-bold" : "text-gc-red font-bold"}>
                          {acc.active ? "Aktif" : "Dinonaktifkan"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-4 border-t border-gc-line">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs xl:text-sm font-bold rounded-lg transition border border-gc-line"
                    >
                      <Pencil size={14} />
                      Ubah Akun
                    </button>
                    {acc.username.toLowerCase() !== "gcnet" && acc.role !== "super_admin" && (
                      <button
                        type="button"
                        onClick={() => handleDelete(acc)}
                        className="p-2.5 bg-gc-red-soft hover:bg-gc-red text-gc-red hover:text-gc-on-accent rounded-lg transition border border-gc-red/30 shrink-0"
                        title="Hapus Akun"
                        aria-label={`Hapus akun ${acc.username}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Modal Tambah Akun */}
          <AnimatePresence>
            {showAddModal && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0.95 }}
                  className="bg-gc-panel border border-gc-line p-6 xl:p-7 rounded-2xl max-w-md xl:max-w-lg w-full space-y-5 shadow-2xl relative text-gc-ink"
                >
                  <h2 className="text-lg xl:text-xl font-extrabold tracking-tight text-gc-ink flex items-center gap-2.5">
                    <Plus size={20} className="text-gc-accent" />
                    Tambah Akun Baru
                  </h2>

                  {errorMsg && (
                    <div role="alert" className="p-3 bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs rounded-lg font-bold">
                      {errorMsg}
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Username Login</label>
                      <input
                        type="text"
                        value={formUsername}
                        onChange={e => setFormUsername(e.target.value)}
                        placeholder="contoh: kasir_pagi"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted font-mono focus:border-gc-accent outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Password</label>
                      <input
                        type="password"
                        value={formPassword}
                        onChange={e => setFormPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Nama Lengkap atau Panggilan</label>
                      <input
                        type="text"
                        value={formFullName}
                        onChange={e => setFormFullName(e.target.value)}
                        placeholder="contoh: Budi Kasir Siang"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Role atau Jabatan</label>
                      <select
                        value={formRole}
                        onChange={e => setFormRole(e.target.value as any)}
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none"
                      >
                        <option value="operator">Operator Kasir: Shift Harian</option>
                        <option value="admin">Admin: Akses Penuh Manajemen dan Rekap</option>
                        <option value="owner">Owner: Hak Akses Pemilik</option>
                        <option value="super_admin">Super Admin: Hak Akses Sistem Mutlak</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="flex-1 py-2.5 bg-gc-panel hover:bg-gc-soft rounded-lg text-xs xl:text-sm font-bold text-gc-muted hover:text-gc-ink border border-gc-line transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleCreate}
                      className="flex-1 py-2.5 bg-gc-accent text-gc-on-accent hover:bg-gc-accent-hover rounded-lg text-xs xl:text-sm font-bold transition"
                    >
                      Simpan Akun
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Modal Ubah Akun / Password */}
          <AnimatePresence>
            {showEditModal && selectedAcc && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0.95 }}
                  className="bg-gc-panel border border-gc-line p-6 xl:p-7 rounded-2xl max-w-md xl:max-w-lg w-full space-y-5 shadow-2xl relative text-gc-ink"
                >
                  <h2 className="text-lg xl:text-xl font-extrabold tracking-tight text-gc-ink flex items-center gap-2.5">
                    <Pencil size={18} className="text-gc-accent" />
                    Ubah Akun <span className="font-mono">@{selectedAcc.username}</span>
                  </h2>

                  {errorMsg && (
                    <div role="alert" className="p-3 bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs rounded-lg font-bold">
                      {errorMsg}
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Nama Lengkap</label>
                      <input
                        type="text"
                        value={formFullName}
                        onChange={e => setFormFullName(e.target.value)}
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">
                        Ganti Password, kosongkan jika tidak diubah
                      </label>
                      <input
                        type="password"
                        value={formPassword}
                        onChange={e => setFormPassword(e.target.value)}
                        placeholder="Masukkan password baru"
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gc-muted uppercase block mb-1.5">Role atau Jabatan</label>
                      <select
                        value={formRole}
                        onChange={e => setFormRole(e.target.value as any)}
                        disabled={selectedAcc.username.toLowerCase() === "gcnet" || selectedAcc.role === "super_admin"}
                        className="w-full bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus p-3 rounded-lg text-xs xl:text-sm text-gc-ink focus:border-gc-accent outline-none disabled:opacity-50"
                      >
                        <option value="operator">Operator Kasir</option>
                        <option value="admin">Admin</option>
                        <option value="owner">Owner</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </div>

                    {selectedAcc.username.toLowerCase() !== "gcnet" && selectedAcc.role !== "super_admin" && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <input
                          type="checkbox"
                          id="chkActive"
                          checked={formActive}
                          onChange={e => setFormActive(e.target.checked)}
                          className="w-4 h-4 rounded accent-gc-accent"
                        />
                        <label htmlFor="chkActive" className="text-xs xl:text-sm font-bold text-gc-ink cursor-pointer">
                          Akun Aktif
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-3 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowEditModal(false)}
                      className="flex-1 py-2.5 bg-gc-panel hover:bg-gc-soft rounded-lg text-xs xl:text-sm font-bold text-gc-muted hover:text-gc-ink border border-gc-line transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleUpdate}
                      className="flex-1 py-2.5 bg-gc-accent text-gc-on-accent hover:bg-gc-accent-hover rounded-lg text-xs xl:text-sm font-bold transition"
                    >
                      Simpan Perubahan
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
    </PinGuard>
  );
}
