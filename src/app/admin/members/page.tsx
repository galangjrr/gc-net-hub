"use client";

import { useState, useEffect, useMemo } from "react";
import { 
  Search, 
  RotateCw, 
  Pencil, 
  Trash2, 
  Phone, 
  Mail, 
  Monitor, 
  Check, 
  X, 
  AlertCircle, 
  Sparkles,
  Key,
  Copy,
  MessageSquareShare
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";

interface Member {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  balance: number;
  gc_user_id: string | null;
  created_at: string;
  updated_at: string;
}

interface MemberStats {
  totalMembers: number;
  totalDeposit: number;
  newThisMonth: number;
}

export default function MemberManagementPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [stats, setStats] = useState<MemberStats>({ totalMembers: 0, totalDeposit: 0, newThisMonth: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Top Up Modal State
  const [topUpMember, setTopUpMember] = useState<Member | null>(null);
  const [topUpAmount, setTopUpAmount] = useState<number>(20000);
  const [customTopUpInput, setCustomTopUpInput] = useState<string>("20000");
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);

  // Edit Modal State
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editGcUserId, setEditGcUserId] = useState("");
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Delete Confirm State
  const [deletingMember, setDeletingMember] = useState<Member | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Reset Password State
  const [resetMember, setResetMember] = useState<Member | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState<string>("gcnet123");
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);
  const [generatedRecoveryLink, setGeneratedRecoveryLink] = useState<string | null>(null);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [resetModalMode, setResetModalMode] = useState<"direct" | "link">("direct");

  const loadMembers = async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/members", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal mengambil data member dari server");
      const data = await res.json();
      setMembers(data.members || []);
      setStats(data.stats || { totalMembers: 0, totalDeposit: 0, newThisMonth: 0 });
    } catch (err: any) {
      setError(err?.message || "Terjadi kesalahan saat memuat data member");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, []);

  const filteredMembers = useMemo(() => {
    if (!searchQuery.trim()) return members;
    const q = searchQuery.toLowerCase();
    return members.filter((m) =>
      (m.username || "").toLowerCase().includes(q) ||
      (m.full_name || "").toLowerCase().includes(q) ||
      (m.email || "").toLowerCase().includes(q) ||
      (m.phone || "").toLowerCase().includes(q) ||
      (m.gc_user_id || "").toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  // Handle Top Up
  const handleOpenTopUp = (member: Member) => {
    setTopUpMember(member);
    setTopUpAmount(20000);
    setCustomTopUpInput("20000");
  };

  const handleSelectPreset = (amount: number) => {
    setTopUpAmount(amount);
    setCustomTopUpInput(amount.toString());
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomTopUpInput(val);
    const parsed = parseInt(val.replace(/\D/g, ""), 10);
    setTopUpAmount(isNaN(parsed) ? 0 : parsed);
  };

  const submitTopUp = async () => {
    if (!topUpMember) return;
    if (topUpAmount < 5000) {
      alert("Minimal top up saldo adalah Rp 5.000");
      return;
    }
    if (topUpAmount > 500000) {
      alert("Maksimal top up kasir sekali transaksi adalah Rp 500.000");
      return;
    }
    const currentBal = Number(topUpMember.balance) || 0;
    if (currentBal + topUpAmount > 1000000) {
      const maxAllowed = Math.max(0, 1000000 - currentBal);
      alert(`Saldo akun tidak boleh melebihi batas maksimal Rp 1.000.000. Sisa kuota pengisian saat ini adalah Rp ${maxAllowed.toLocaleString("id-ID")}`);
      return;
    }
    setIsSubmittingTopUp(true);
    try {
      const res = await fetch("/api/admin/members", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: topUpMember.id,
          action: "topup",
          amount: topUpAmount,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Gagal memproses top up saldo");
      }

      setTopUpMember(null);
      await loadMembers();
    } catch (err: any) {
      alert(err.message || "Gagal memproses top up");
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  // Handle Edit Profile
  const handleOpenEdit = (member: Member) => {
    setEditMember(member);
    setEditFullName(member.full_name || "");
    setEditPhone(member.phone || "");
    setEditGcUserId(member.gc_user_id || "");
  };

  const submitEdit = async () => {
    if (!editMember) return;
    setIsSubmittingEdit(true);
    try {
      const res = await fetch("/api/admin/members", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editMember.id,
          action: "update_profile",
          full_name: editFullName,
          phone: editPhone,
          gc_user_id: editGcUserId,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Gagal memperbarui profil member");
      }

      setEditMember(null);
      await loadMembers();
    } catch (err: any) {
      alert(err.message || "Gagal memperbarui data member");
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Handle Delete
  const confirmDelete = async () => {
    if (!deletingMember) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/admin/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deletingMember.id }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Gagal menghapus member");
      }

      setDeletingMember(null);
      await loadMembers();
    } catch (err: any) {
      alert(err.message || "Gagal menghapus member");
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle Reset Password Modal
  const handleOpenResetPassword = (member: Member) => {
    setResetMember(member);
    setNewPasswordInput("gcnet123");
    setGeneratedRecoveryLink(null);
    setCopiedLink(false);
    setResetSuccessMessage(null);
    setResetModalMode("direct");
  };

  const submitDirectPasswordReset = async () => {
    if (!resetMember) return;
    if (!newPasswordInput.trim() || newPasswordInput.trim().length < 6) {
      alert("Password minimal 6 karakter");
      return;
    }
    setIsSubmittingReset(true);
    setResetSuccessMessage(null);
    try {
      const res = await fetch("/api/admin/members", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: resetMember.id,
          action: "reset_password",
          new_password: newPasswordInput.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengatur password baru");

      setResetSuccessMessage(`Password member @${resetMember.username} berhasil diatur ulang menjadi ${newPasswordInput.trim()}`);
    } catch (err: any) {
      alert(err.message || "Gagal mengatur password baru");
    } finally {
      setIsSubmittingReset(false);
    }
  };

  const submitGenerateRecoveryLink = async () => {
    if (!resetMember) return;
    setIsGeneratingLink(true);
    setCopiedLink(false);
    try {
      const res = await fetch("/api/admin/members", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: resetMember.id,
          action: "generate_recovery_link",
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat tautan pemulihan");

      setGeneratedRecoveryLink(data.link);
    } catch (err: any) {
      alert(err.message || "Gagal membuat tautan pemulihan");
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const copyRecoveryLink = async () => {
    if (!generatedRecoveryLink) return;
    await navigator.clipboard.writeText(generatedRecoveryLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const sendRecoveryLinkWhatsApp = () => {
    if (!resetMember || !generatedRecoveryLink) return;
    let phoneNum = (resetMember.phone || "").replace(/[^0-9]/g, "");
    if (phoneNum.startsWith("0")) {
      phoneNum = "62" + phoneNum.slice(1);
    }
    const message = `Halo ${resetMember.full_name || resetMember.username}, berikut adalah tautan pemulihan kata sandi akun GC Net kamu:\n\n${generatedRecoveryLink}\n\nSilakan klik tautan di atas untuk mengatur kata sandi baru kamu.`;
    window.open(`https://wa.me/${phoneNum}?text=${encodeURIComponent(message)}`, "_blank");
  };

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink pb-20 pt-16 md:pt-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-6">
          
          {/* HEADER SECTION */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gc-line pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gc-accent/12 border border-gc-accent/25 flex items-center justify-center text-gc-accent shrink-0">
                  <GcIcon src="/gcnet/icons/nav/nav-account.svg" size={20} />
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gc-ink">
                  Kelola Data Member
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-gc-muted">
                Database pelanggan warnet, pemantauan saldo deposit kasir, dan penautan akun billing.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => loadMembers(true)}
                disabled={isRefreshing}
                aria-label="Segarkan data member"
                className="px-3.5 py-2 rounded-lg bg-gc-panel hover:bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink text-xs font-bold flex items-center gap-2 transition disabled:opacity-50"
              >
                <RotateCw size={13} className={isRefreshing ? "animate-spin text-gc-accent" : "text-gc-muted"} />
                {isRefreshing ? "Memperbarui..." : "Segarkan"}
              </button>
            </div>
          </div>

          {/* STATS CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-xl bg-gc-panel border border-gc-line space-y-1.5">
              <span className="text-[11px] font-bold text-gc-muted uppercase tracking-wider block">
                Total Member
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-gc-ink font-mono tabular-nums tracking-tight">
                  {stats.totalMembers}
                </span>
                <span className="text-xs text-gc-muted font-medium">pelanggan terdaftar</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gc-panel border border-gc-accent/35 space-y-1.5">
              <span className="text-[11px] font-bold text-gc-muted uppercase tracking-wider block">
                Total Saldo Mengendap
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-gc-accent font-mono tabular-nums tracking-tight">
                  Rp {stats.totalDeposit.toLocaleString("id-ID")}
                </span>
                <span className="text-xs text-gc-muted font-medium">deposit aktif</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gc-panel border border-gc-line space-y-1.5">
              <span className="text-[11px] font-bold text-gc-muted uppercase tracking-wider block">
                Member Baru Bulan Ini
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-gc-ink font-mono tabular-nums tracking-tight">
                  {stats.newThisMonth}
                </span>
                <span className="text-xs text-gc-muted font-medium">registrasi baru</span>
              </div>
            </div>
          </div>

          {/* SEARCH CONTROLS */}
          <div className="p-3.5 rounded-xl bg-gc-panel border border-gc-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="relative w-full sm:w-80">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
              <input
                type="text"
                placeholder="Cari username, nama, no HP, email..."
                aria-label="Cari member berdasarkan username atau kontak"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line hover:border-gc-line-focus text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition"
              />
            </div>

            <span className="text-gc-muted font-medium self-end sm:self-center">
              Menampilkan <strong className="text-gc-ink font-mono tabular-nums">{filteredMembers.length}</strong> dari <span className="font-mono tabular-nums">{members.length}</span> member
            </span>
          </div>

          {/* 4 UI STATES */}

          {/* 1. LOADING STATE */}
          {loading && (
            <div className="rounded-xl bg-gc-panel border border-gc-line p-6 space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="animate-pulse flex items-center justify-between gap-4 py-3 border-b border-gc-line last:border-b-0">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gc-soft" />
                    <div className="space-y-1.5">
                      <div className="w-32 h-4 bg-gc-soft rounded" />
                      <div className="w-48 h-3 bg-gc-soft rounded" />
                    </div>
                  </div>
                  <div className="w-24 h-6 bg-gc-soft rounded-md" />
                  <div className="w-28 h-8 bg-gc-soft rounded-lg" />
                </div>
              ))}
            </div>
          )}

          {/* 2. ERROR STATE */}
          {!loading && error && (
            <div role="alert" className="p-8 rounded-xl bg-gc-panel border border-gc-red/30 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red flex items-center justify-center mx-auto">
                <AlertCircle size={22} />
              </div>
              <h3 className="font-extrabold text-gc-ink text-base">Gagal Memuat Data Member</h3>
              <p className="text-xs text-gc-muted max-w-md mx-auto">{error}</p>
              <button
                type="button"
                onClick={() => loadMembers(true)}
                className="px-4 py-2 rounded-lg bg-gc-red-soft hover:bg-gc-red hover:text-gc-on-accent border border-gc-red/30 text-gc-red text-xs font-bold transition"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* 3. EMPTY STATE */}
          {!loading && !error && filteredMembers.length === 0 && (
            <div className="p-12 rounded-xl bg-gc-panel border border-gc-line text-center flex flex-col items-center gap-3">
              <img
                src="/gcnet/images/empty/empty-select-pc.png"
                alt="Belum ada member ditemukan"
                width={96}
                height={96}
                className="w-24 h-24 object-contain"
              />
              <h3 className="font-extrabold text-gc-ink text-base">Belum Ada Member Ditemukan</h3>
              <p className="text-xs text-gc-muted max-w-sm mx-auto">
                {searchQuery ? "Tidak ada member yang cocok dengan kata kunci pencarian." : "Belum ada pelanggan yang mendaftar sebagai member warnet."}
              </p>
            </div>
          )}

          {/* 4. SUCCESS STATE: MEMBERS TABLE */}
          {!loading && !error && filteredMembers.length > 0 && (
            <div className="rounded-xl bg-gc-panel border border-gc-line overflow-hidden">
              {/* Desktop Table View */}
              <div className="hidden lg:block overflow-x-auto custom-card-scrollbar">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gc-line text-gc-muted uppercase tracking-wider text-[11px] font-bold bg-gc-soft">
                      <th scope="col" className="py-3.5 pl-6 pr-4 w-[26%]">Member</th>
                      <th scope="col" className="py-3.5 px-4 w-[18%]">Kontak</th>
                      <th scope="col" className="py-3.5 px-4 w-[18%]">Saldo Deposit</th>
                      <th scope="col" className="py-3.5 px-4 w-[16%]">Akun Billing</th>
                      <th scope="col" className="py-3.5 pr-6 pl-4 text-right w-[22%]">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gc-line">
                    {filteredMembers.map((m) => {
                      const joinDate = new Date(m.created_at).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric"
                      });

                      return (
                        <tr key={m.id} className="hover:bg-gc-soft/50 transition-colors">
                          {/* Member Profile */}
                          <td className="py-3.5 pl-6 pr-4">
                            <div className="flex items-center gap-3">
                              <img
                                src="/gcnet/images/avatars/avatar-cat-1.png"
                                alt={`Avatar ${m.username}`}
                                width={32}
                                height={32}
                                className="w-8 h-8 rounded-full border border-gc-line shrink-0"
                              />
                              <div className="flex flex-col min-w-0">
                                <span className="font-bold text-gc-ink text-sm truncate">
                                  {m.full_name || m.username}
                                </span>
                                <span className="text-[11px] text-gc-muted font-medium font-mono tabular-nums">
                                  @{m.username} • {joinDate}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Kontak */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-col gap-0.5">
                              {m.phone ? (
                                <span className="text-gc-ink font-semibold font-mono tabular-nums flex items-center gap-1.5">
                                  <Phone size={11} className="text-gc-muted" />
                                  {m.phone}
                                </span>
                              ) : (
                                <span className="text-gc-muted italic font-medium">No HP belum ada</span>
                              )}
                              <span className="text-[11px] text-gc-muted truncate flex items-center gap-1.5">
                                <Mail size={11} className="text-gc-muted" />
                                {m.email}
                              </span>
                            </div>
                          </td>

                          {/* Saldo Deposit */}
                          <td className="py-3.5 px-4 font-mono tabular-nums">
                            <div className="flex items-center gap-2">
                              <span className={`font-extrabold text-sm ${m.balance > 0 ? "text-gc-accent" : "text-gc-muted"}`}>
                                Rp {Number(m.balance).toLocaleString("id-ID")}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleOpenTopUp(m)}
                                aria-label={`Top up saldo ${m.username}`}
                                className="px-2 py-1 rounded-md bg-gc-prepay-fill hover:bg-gc-accent hover:text-gc-on-accent border border-gc-prepay/30 hover:border-gc-accent text-gc-prepay text-[10px] font-sans font-bold uppercase transition"
                              >
                                + Top Up
                              </button>
                            </div>
                          </td>

                          {/* Akun Billing PC */}
                          <td className="py-3.5 px-4">
                            {m.gc_user_id ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gc-accent/12 border border-gc-accent/25 text-gc-accent font-mono font-bold text-xs">
                                <Monitor size={11} /> {m.gc_user_id}
                              </span>
                            ) : (
                              <span className="text-xs text-gc-muted italic font-medium">
                                Belum ditautkan
                              </span>
                            )}
                          </td>

                          {/* Aksi */}
                          <td className="py-3.5 pr-6 pl-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenResetPassword(m)}
                                aria-label={`Reset password ${m.username}`}
                                className="p-2 rounded-lg bg-gc-soft hover:bg-gc-postpay-fill text-gc-muted hover:text-gc-postpay border border-gc-line hover:border-gc-postpay/35 transition"
                                title="Reset Password Akun"
                              >
                                <Key size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(m)}
                                aria-label={`Ubah profil ${m.username}`}
                                className="p-2 rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-muted hover:text-gc-ink border border-gc-line transition"
                                title="Ubah Profil Member"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingMember(m)}
                                aria-label={`Hapus member ${m.username}`}
                                className="p-2 rounded-lg bg-gc-red-soft hover:bg-gc-red text-gc-red hover:text-gc-on-accent border border-gc-red/25 transition"
                                title="Hapus Member"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View */}
              <div className="lg:hidden divide-y divide-gc-line">
                {filteredMembers.map((m) => (
                  <div key={m.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src="/gcnet/images/avatars/avatar-cat-1.png"
                          alt={`Avatar ${m.username}`}
                          width={32}
                          height={32}
                          className="w-8 h-8 rounded-full border border-gc-line shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold text-gc-ink text-sm truncate">{m.full_name || m.username}</span>
                          <span className="text-xs text-gc-muted font-mono">@{m.username}</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-gc-muted font-bold uppercase block">Saldo</span>
                        <span className="font-extrabold text-sm text-gc-accent font-mono tabular-nums">
                          Rp {Number(m.balance).toLocaleString("id-ID")}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gc-line text-xs">
                      <div className="flex items-center gap-3 text-gc-muted">
                        {m.phone && <span className="flex items-center gap-1 font-mono tabular-nums"><Phone size={11} /> {m.phone}</span>}
                        {m.gc_user_id ? (
                          <span className="text-gc-accent font-mono font-bold flex items-center gap-1"><Monitor size={11} /> {m.gc_user_id}</span>
                        ) : (
                          <span className="italic text-gc-muted font-medium">Tanpa ID Billing</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenTopUp(m)}
                          className="px-2.5 py-1 rounded-md bg-gc-prepay-fill text-gc-prepay font-bold text-xs border border-gc-prepay/30"
                        >
                          + Top Up
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenResetPassword(m)}
                          className="p-1.5 rounded-md bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/30"
                          title="Reset Password Akun"
                          aria-label={`Reset password ${m.username}`}
                        >
                          <Key size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(m)}
                          className="p-1.5 rounded-md bg-gc-soft text-gc-ink border border-gc-line"
                          aria-label={`Ubah profil ${m.username}`}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMember(m)}
                          className="p-1.5 rounded-md bg-gc-red-soft text-gc-red border border-gc-red/25"
                          aria-label={`Hapus member ${m.username}`}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MODAL TOP UP SALDO */}
          <AnimatePresence>
            {topUpMember && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  className="w-full max-w-md bg-gc-panel border border-gc-line rounded-2xl p-5 space-y-4 shadow-2xl text-gc-ink"
                >
                  <div className="flex items-center justify-between border-b border-gc-line pb-3">
                    <div>
                      <h2 className="text-base font-extrabold text-gc-ink">Top Up Saldo Member</h2>
                      <p className="text-xs text-gc-muted">
                        Pelanggan: <strong className="text-gc-ink font-mono">@{topUpMember.username}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTopUpMember(null)}
                      aria-label="Tutup modal top up"
                      className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-gc-soft/60 border border-gc-line space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gc-muted font-semibold">Saldo Saat Ini</span>
                      <span className="font-extrabold text-gc-ink font-mono tabular-nums text-sm">
                        Rp {Number(topUpMember.balance).toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-gc-line">
                      <span className="text-gc-muted font-semibold">Sisa Kuota Pengisian</span>
                      <span className="font-bold text-gc-accent font-mono tabular-nums">
                        Rp {Math.max(0, 1000000 - Number(topUpMember.balance)).toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>

                  {Number(topUpMember.balance) >= 1000000 ? (
                    <div className="p-3 rounded-xl bg-gc-postpay-fill border border-gc-postpay/35 text-gc-postpay text-xs font-semibold">
                      Akun member ini sudah mencapai batas maksimal saldo satu juta rupiah. Pengisian saldo ditutup sementara sampai saldo digunakan bermain.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gc-ink block">
                          Pilih Nominal Cepat
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {[10000, 20000, 50000, 100000].map((nominal) => {
                            const remainingQuota = Math.max(0, 1000000 - Number(topUpMember.balance));
                            const isExceeded = nominal > remainingQuota;
                            return (
                              <button
                                key={nominal}
                                type="button"
                                disabled={isExceeded}
                                onClick={() => handleSelectPreset(nominal)}
                                className={`py-2 px-3 rounded-lg border text-xs font-bold font-mono tabular-nums transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                  topUpAmount === nominal
                                    ? "bg-gc-accent text-gc-on-accent border-gc-accent"
                                    : "bg-gc-soft border-gc-line text-gc-ink hover:bg-gc-hover"
                                }`}
                              >
                                + Rp {nominal.toLocaleString("id-ID")}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-gc-ink block">
                          Nominal Kustom Rupiah
                        </label>
                        <input
                          type="text"
                          value={customTopUpInput}
                          onChange={(e) => handleCustomAmountChange(e.target.value)}
                          placeholder="Minimal 5000, maksimal 500000"
                          className="w-full px-3.5 py-2.5 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink font-mono tabular-nums font-bold text-sm placeholder:text-gc-muted focus:outline-none focus:border-gc-accent"
                        />
                        <span className="text-xs text-gc-muted font-medium block">
                          Maksimal pengisian per transaksi lima ratus ribu rupiah.
                        </span>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-gc-line">
                    <button
                      type="button"
                      onClick={() => setTopUpMember(null)}
                      className="px-4 py-2 bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold rounded-lg border border-gc-line transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={
                        isSubmittingTopUp || 
                        topUpAmount < 5000 || 
                        Number(topUpMember.balance) >= 1000000 ||
                        Number(topUpMember.balance) + topUpAmount > 1000000
                      }
                      onClick={submitTopUp}
                      className="px-5 py-2 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-50 text-gc-on-accent text-xs font-bold rounded-lg transition"
                    >
                      {isSubmittingTopUp ? "Menyimpan..." : "Konfirmasi Top Up"}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* MODAL EDIT PROFIL */}
          <AnimatePresence>
            {editMember && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  className="w-full max-w-md bg-gc-panel border border-gc-line rounded-2xl p-5 space-y-4 shadow-2xl text-gc-ink"
                >
                  <div className="flex items-center justify-between border-b border-gc-line pb-3">
                    <div>
                      <h2 className="text-base font-extrabold text-gc-ink">Ubah Data Member</h2>
                      <p className="text-xs text-gc-muted">
                        Akun: <strong className="text-gc-ink font-mono">@{editMember.username}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditMember(null)}
                      aria-label="Tutup modal ubah member"
                      className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gc-ink block">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        placeholder="Nama lengkap member"
                        className="w-full px-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink placeholder:text-gc-muted text-xs focus:outline-none focus:border-gc-accent"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gc-ink block">
                        Nomor HP / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="0812xxxx"
                        className="w-full px-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink placeholder:text-gc-muted text-xs font-mono tabular-nums focus:outline-none focus:border-gc-accent"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gc-ink block">
                        ID Akun Billing PC
                      </label>
                      <input
                        type="text"
                        value={editGcUserId}
                        onChange={(e) => setEditGcUserId(e.target.value)}
                        placeholder="Username akun billing Cyberindo"
                        className="w-full px-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink placeholder:text-gc-muted text-xs font-mono focus:outline-none focus:border-gc-accent"
                      />
                      <span className="text-xs text-gc-muted font-medium block">
                        Tautkan dengan ID akun billing pemain untuk integrasi otomatis.
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-gc-line">
                    <button
                      type="button"
                      onClick={() => setEditMember(null)}
                      className="px-4 py-2 bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold rounded-lg border border-gc-line transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isSubmittingEdit}
                      onClick={submitEdit}
                      className="px-5 py-2 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-50 text-gc-on-accent text-xs font-bold rounded-lg transition"
                    >
                      {isSubmittingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* MODAL KONFIRMASI HAPUS */}
          <AnimatePresence>
            {deletingMember && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  className="w-full max-w-sm bg-gc-panel border border-gc-red/35 rounded-2xl p-5 space-y-4 shadow-2xl text-center text-gc-ink"
                >
                  <div className="w-12 h-12 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red flex items-center justify-center mx-auto">
                    <Trash2 size={20} />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-gc-ink">Hapus Member</h2>
                    <p className="text-xs text-gc-muted mt-1">
                      Yakin ingin menghapus member <strong className="text-gc-ink font-mono">@{deletingMember.username}</strong>? Seluruh catatan profil akan dihapus permanen.
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setDeletingMember(null)}
                      className="flex-1 py-2 bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold rounded-lg border border-gc-line transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={confirmDelete}
                      className="flex-1 py-2 bg-gc-red hover:opacity-90 disabled:opacity-50 text-gc-on-accent text-xs font-bold rounded-lg transition"
                    >
                      {isDeleting ? "Menghapus..." : "Hapus Permanen"}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* MODAL RESET PASSWORD */}
          <AnimatePresence>
            {resetMember && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-gc-ink/45 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 1 }}
                  className="w-full max-w-md bg-gc-panel border border-gc-line rounded-2xl p-5 space-y-4 shadow-2xl text-gc-ink"
                >
                  <div className="flex items-center justify-between border-b border-gc-line pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gc-postpay-fill border border-gc-postpay/35 text-gc-postpay flex items-center justify-center">
                        <Key size={16} />
                      </div>
                      <div>
                        <h2 className="text-base font-extrabold text-gc-ink">Atur Ulang Password</h2>
                        <p className="text-xs text-gc-muted font-mono">
                          Akun member @{resetMember.username}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setResetMember(null)}
                      aria-label="Tutup modal atur ulang password"
                      className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Tab Pemilihan Metode */}
                  <div className="grid grid-cols-2 p-1 rounded-xl bg-gc-soft border border-gc-line">
                    <button
                      type="button"
                      onClick={() => {
                        setResetModalMode("direct");
                        setResetSuccessMessage(null);
                      }}
                      className={`py-1.5 text-xs font-bold rounded-lg transition ${
                        resetModalMode === "direct"
                          ? "bg-gc-accent text-gc-on-accent"
                          : "text-gc-muted hover:text-gc-ink"
                      }`}
                    >
                      Password Baru
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetModalMode("link");
                        setResetSuccessMessage(null);
                      }}
                      className={`py-1.5 text-xs font-bold rounded-lg transition ${
                        resetModalMode === "link"
                          ? "bg-gc-accent text-gc-on-accent"
                          : "text-gc-muted hover:text-gc-ink"
                      }`}
                    >
                      Tautan Pemulihan
                    </button>
                  </div>

                  {/* Notifikasi Sukses */}
                  {resetSuccessMessage && (
                    <div role="status" className="p-3 rounded-xl bg-gc-prepay-fill border border-gc-prepay/35 text-gc-prepay text-xs font-semibold flex items-center gap-2">
                      <Check size={14} className="shrink-0" />
                      <span>{resetSuccessMessage}</span>
                    </div>
                  )}

                  {/* KONTEN METODE 1: DIRECT RESET */}
                  {resetModalMode === "direct" && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-gc-ink block">
                            Password Sementara Baru
                          </label>
                          <button
                            type="button"
                            onClick={() => setNewPasswordInput("gcnet123")}
                            className="text-[11px] text-gc-accent hover:underline font-bold"
                          >
                            Isi Otomatis gcnet123
                          </button>
                        </div>
                        <input
                          type="text"
                          value={newPasswordInput}
                          onChange={(e) => setNewPasswordInput(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full px-3.5 py-2 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-ink placeholder:text-gc-muted text-xs font-mono focus:outline-none focus:border-gc-accent"
                        />
                        <span className="text-xs text-gc-muted font-medium block">
                          Kasir dapat memberitahukan kata sandi sementara ini langsung ke member.
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gc-line">
                        <button
                          type="button"
                          onClick={() => setResetMember(null)}
                          className="px-4 py-2 bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold rounded-lg border border-gc-line transition"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={isSubmittingReset || newPasswordInput.trim().length < 6}
                          onClick={submitDirectPasswordReset}
                          className="px-5 py-2 bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-50 text-gc-on-accent text-xs font-bold rounded-lg transition"
                        >
                          {isSubmittingReset ? "Memproses..." : "Terapkan Password Baru"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* KONTEN METODE 2: RECOVERY LINK */}
                  {resetModalMode === "link" && (
                    <div className="space-y-3">
                      <p className="text-xs text-gc-muted leading-relaxed">
                        Sistem akan membuat tautan pemulihan resmi dari Supabase Auth untuk alamat email <span className="font-mono text-gc-ink">{resetMember.email}</span>. Member cukup membuka tautan tersebut untuk mengatur kata sandi baru secara mandiri.
                      </p>

                      {!generatedRecoveryLink ? (
                        <button
                          type="button"
                          disabled={isGeneratingLink}
                          onClick={submitGenerateRecoveryLink}
                          className="w-full py-2.5 rounded-lg bg-gc-soft hover:bg-gc-hover border border-gc-line text-gc-ink text-xs font-bold flex items-center justify-center gap-2 transition"
                        >
                          {isGeneratingLink ? (
                            <div className="w-4 h-4 border-2 border-gc-accent border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <Sparkles size={14} className="text-gc-postpay" />
                              <span>Buat Tautan Pemulihan</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <div className="p-2.5 rounded-lg bg-gc-soft border border-gc-line flex items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={generatedRecoveryLink}
                              className="bg-transparent text-[11px] text-gc-ink font-mono w-full focus:outline-none truncate select-all"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={copyRecoveryLink}
                              className="py-2 px-3 rounded-lg bg-gc-soft hover:bg-gc-hover border border-gc-line text-gc-ink text-xs font-bold flex items-center justify-center gap-1.5 transition"
                            >
                              {copiedLink ? <Check size={13} className="text-gc-prepay" /> : <Copy size={13} />}
                              <span>{copiedLink ? "Tersalin" : "Salin Tautan"}</span>
                            </button>

                            {resetMember.phone ? (
                              <button
                                type="button"
                                onClick={sendRecoveryLinkWhatsApp}
                                className="py-2 px-3 rounded-lg bg-gc-prepay-fill hover:opacity-90 border border-gc-prepay/35 text-gc-prepay text-xs font-bold flex items-center justify-center gap-1.5 transition"
                              >
                                <MessageSquareShare size={13} />
                                <span>Kirim via WA</span>
                              </button>
                            ) : (
                              <div className="py-2 px-3 rounded-lg bg-gc-soft/60 border border-gc-line text-gc-muted text-xs font-medium flex items-center justify-center text-center">
                                No WhatsApp tidak ada
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end pt-2 border-t border-gc-line">
                        <button
                          type="button"
                          onClick={() => setResetMember(null)}
                          className="px-4 py-2 bg-gc-panel hover:bg-gc-soft text-gc-muted hover:text-gc-ink text-xs font-bold rounded-lg border border-gc-line transition"
                        >
                          Selesai
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
    </PinGuard>
  );
}
