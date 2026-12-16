"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Database, CheckCircle2, AlertTriangle, Clock, XCircle, Plus, Search, Monitor, Sparkles, RotateCw, Pencil, Check, Trash2, Hourglass, User, Play, X, Volume2, VolumeX, Banknote, Lock, Moon, Zap, ChevronDown, Receipt, Download, ExternalLink } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import useSound from "use-sound";
import type { DatabaseSchema, Booking, PC, Paket } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import PinGuard from "@/components/PinGuard";
import GcIcon from "@/components/gc-icon";

export default function DataBookingPage() {
  const [db, setDb] = useState<DatabaseSchema | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [editBookingId, setEditBookingId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'pending' | 'active'>('all');
  const [searchQuery, setSearchQuery] = useState("");
  const [manualIsScheduled, setManualIsScheduled] = useState(false);
  const [manualScheduleTime, setManualScheduleTime] = useState("");

  const [popoverTime, setPopoverTime] = useState<string>("");
  const [receiptModal, setReceiptModal] = useState<{ id: string; playerName: string; pcName: string } | null>(null);
  const [receiptImgLoaded, setReceiptImgLoaded] = useState(false);
  const [receiptImgError, setReceiptImgError] = useState(false);

  const openReceiptModal = (id: string, playerName: string, pcName: string) => {
    setReceiptImgLoaded(false);
    setReceiptImgError(false);
    setReceiptModal({ id, playerName, pcName });
  };

  useEffect(() => {
    if (!receiptModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReceiptModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptModal]);

  const getDefaultScheduleTime = (b?: Booking | null) => {
    const raw = b?.start_time || b?.scheduled_at;
    if (raw) {
      if (typeof raw === 'string' && raw.includes(':') && !raw.includes('T')) {
        return raw.slice(0, 5);
      }
      try {
        const dt = new Date(raw);
        if (!isNaN(dt.getTime())) {
          return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        }
      } catch (_) {}
    }
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const isScheduledBooking = (b: Booking, currentDb: DatabaseSchema | null = db): boolean => {
    if (b.booking_type === 'slot' || b.booking_type === 'scheduled') return true;
    if (b.scheduled_at) return true;
    if (b.start_time) return true;
    const pkg = currentDb?.pakets?.find(p => p.id === b.paket_id);
    return Boolean(pkg?.fixed_start_time);
  };

  const getScheduleDisplay = (b: Booking, currentDb: DatabaseSchema | null = db): string => {
    const pkg = currentDb?.pakets?.find(p => p.id === b.paket_id);
    if (pkg?.fixed_start_time && pkg?.fixed_end_time) {
      return `${pkg.fixed_start_time} - ${pkg.fixed_end_time} WIB`;
    }
    const raw = b.start_time || b.scheduled_at;
    if (raw) {
      if (typeof raw === 'string' && raw.includes(':') && !raw.includes('T')) {
        return `${raw.slice(0, 5)} WIB`;
      }
      try {
        const dt = new Date(raw);
        if (!isNaN(dt.getTime())) {
          return `${dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')} WIB`;
        }
      } catch (_) {}
    }
    return 'Jam Tertentu';
  };

  const [openSchedId, setOpenSchedId] = useState<string | null>(null);
  const pendingMutationsRef = useRef(0);
  const mutationEpochRef = useRef(0);

  const beginMutation = () => {
    pendingMutationsRef.current += 1;
    mutationEpochRef.current += 1;
  };

  useEffect(() => {
    if (!openSchedId) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.sched-popover-container')) {
        setOpenSchedId(null);
      }
    };
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, [openSchedId]);

  const handleQuickApplySchedule = async (b: Booking, isSched: boolean, timeStr: string | null) => {
    let schedIso: string | null = null;
    if (isSched && timeStr) {
      try {
        const [hh, mm] = timeStr.split(':').map(Number);
        const d = new Date();
        d.setHours(hh || 0, mm || 0, 0, 0);
        schedIso = d.toISOString();
      } catch (_) {}
    }

    beginMutation();
    // Optimistic UI update: langsung render di tabel 0ms tanpa nunggu network
    setDb(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        bookings: prev.bookings.map(item => {
          if (item.id === b.id) {
            return {
              ...item,
              booking_type: isSched ? 'slot' : 'queue',
              start_time: isSched ? schedIso : null,
              scheduled_at: isSched ? schedIso : null,
            };
          }
          return item;
        })
      };
    });

    setOpenSchedId(null);
    setLoadingId(b.id);
    try {
      const res = await fetch(`/api/bookings/${b.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: 'edit_booking',
          booking_type: isSched ? 'slot' : 'queue',
          start_time: isSched ? schedIso : null,
          scheduled_at: isSched ? schedIso : null,
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Gagal mengubah jadwal booking");
      }
    } catch (err: any) {
      alert(err?.message || "Gagal mengubah jadwal booking.");
    } finally {
      setLoadingId(null);
      endMutation();
    }
  };
  const [isAlarmPlaying, setIsAlarmPlaying] = useState(false);
  const prevPendingCount = useRef<number>(0);
  const triggeredExpiredPcIds = useRef<Set<string>>(new Set());

  // 10-second buzzer alarm via use-sound
  const [playAlarm, { stop: stopAlarm }] = useSound('/sounds/timer-alarm-10s.wav', {
    volume: 0.85,
    onend: () => setIsAlarmPlaying(false)
  });

  const triggerAlarm = () => {
    try {
      playAlarm();
      setIsAlarmPlaying(true);
    } catch (_) {}
  };

  const handleStopAlarm = () => {
    stopAlarm();
    setIsAlarmPlaying(false);
  };

  const [showManual, setShowManual] = useState(false);
  const [manualData, setManualData] = useState({ playerName: "", pcId: "", searchPc: "" });
  const [showPcList, setShowPcList] = useState(false);
  const [searchPaket, setSearchPaket] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedPaket, setSelectedPaket] = useState<string | null>(null);

  const getPaketMeta = (pkg: {
    id: string;
    name: string;
    price: number;
    duration_minutes?: number | null;
    fixed_start_time?: string | null;
    fixed_end_time?: string | null;
    is_custom?: boolean;
  }) => {
    const formatMinutes = (mins: number) => {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h > 0 && m > 0) return `${h} Jam ${m} Menit`;
      if (h > 0) return `${h} Jam`;
      return `${mins} Menit`;
    };

    if (pkg.id.startsWith("custom-")) {
      const mins = pkg.duration_minutes || Math.floor((pkg.price / 4000) * 60);
      return {
        displayName: `Custom Rp ${pkg.price.toLocaleString('id-ID')}`,
        category: 'uang_pas' as const,
        duration: formatMinutes(mins),
        order: 999
      };
    }

    if (pkg.fixed_start_time && pkg.fixed_end_time) {
      return {
        displayName: pkg.name,
        category: 'spesial' as const,
        duration: `${pkg.fixed_start_time} - ${pkg.fixed_end_time}`,
        order: pkg.price
      };
    }

    if (pkg.name.endsWith(' Jam') && !pkg.is_custom) {
      const hMatch = pkg.name.match(/(\d+)\s*Jam/i);
      const h = hMatch ? parseInt(hMatch[1]) : Math.round((pkg.duration_minutes || 60) / 60);
      return {
        displayName: pkg.name,
        category: 'jam' as const,
        duration: null as string | null,
        order: h
      };
    }

    const mins = pkg.duration_minutes || Math.round((pkg.price / 4000) * 60);
    const dur = formatMinutes(mins);
    const sameAsName = pkg.name.trim().toLowerCase() === dur.trim().toLowerCase();

    return {
      displayName: pkg.name,
      category: 'uang_pas' as const,
      duration: sameAsName ? null : dur,
      order: pkg.price
    };
  };

  const playerInputRef = useRef<HTMLInputElement | null>(null);
  const pcInputRef = useRef<HTMLInputElement | null>(null);
  const paketInputRef = useRef<HTMLInputElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  const getNextUserNum = useCallback(() => {
    const settingCounter = db?.settings?.user_counter || 80;
    let maxNum = settingCounter;
    db?.bookings?.forEach(b => {
      const m = b.player_name?.match(/^User\s+(\d+)$/i);
      if (m) {
        const num = parseInt(m[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
    return maxNum + 1;
  }, [db?.settings?.user_counter, db?.bookings]);

  // Custom Confirm Modal State
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle?: string;
    description: string;
    confirmLabel: string;
    confirmVariant?: 'primary' | 'danger';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    confirmLabel: "Konfirmasi",
    confirmVariant: "primary",
    onConfirm: () => {}
  });

  const closeConfirm = () => {
    setConfirmState(prev => ({ ...prev, isOpen: false }));
  };

  // Auto focus Nama Pemain whenever manual modal opens
  useEffect(() => {
    if (showManual) {
      setTimeout(() => {
        playerInputRef.current?.focus();
      }, 50);
    }
  }, [showManual]);

  // Global Keyboard Shortcuts (F2 = Buka Tambah Booking, Enter = Konfirmasi Modal, Escape = Tutup Modal)
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (confirmState.isOpen) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const action = confirmState.onConfirm;
          closeConfirm();
          action();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeConfirm();
          return;
        }
      }

      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isInputActive = targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select';

      if (e.key === 'F2' || (!isInputActive && !showManual && !confirmState.isOpen && (e.key === 'n' || e.key === 'N'))) {
        e.preventDefault();
        setEditBookingId(null);
        setManualData({ playerName: "", pcId: "", searchPc: "" });
        setSearchPaket("");
        setSelectedPaket(null);
        setShowManual(true);
      }
      if (e.key === 'Escape') {
        if (showManual) {
          setShowManual(false);
          setEditBookingId(null);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [confirmState, showManual]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchPaket);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchPaket]);

  const dbRef = useRef(db);
  useEffect(() => { dbRef.current = db; }, [db]);
  const loadSeq = useRef(0);

  const loadData = async (opts?: { force?: boolean } | unknown) => {
    const force = Boolean(opts && typeof opts === 'object' && 'force' in opts && (opts as { force?: boolean }).force);
    // Skip background poll / realtime refetch while a local mutation is in-flight
    if (!force && pendingMutationsRef.current > 0) return;

    const seq = ++loadSeq.current;
    const epoch = mutationEpochRef.current;
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        // Drop stale response if a newer load OR any local mutation started while this fetch was in-flight
        if (seq !== loadSeq.current || epoch !== mutationEpochRef.current || pendingMutationsRef.current > 0) return;
        setDb(data);

        // Sound effect on new pending booking
        const pendingCount = data?.bookings?.filter((b: Booking) => b.status === "pending").length || 0;
        if (pendingCount > prevPendingCount.current) {
          try {
            const audio = new Audio("/sounds/new-booking.mp3");
            audio.play().catch(() => {});
          } catch (_) {}
        }
        prevPendingCount.current = pendingCount;
      }
    } catch (_) {}
  };

  const endMutation = () => {
    pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
    if (pendingMutationsRef.current === 0) {
      void loadData({ force: true });
    }
  };

  useEffect(() => {
    loadData();
    // bookings are not readable with the public key (no realtime on them), so new bookings arrive through this poll
    const interval = setInterval(() => {
      void loadData();
    }, 10000);

    // Fast 1-second ticker to check countdown expiry and trigger 10s buzzer alarm
    const timerTicker = setInterval(() => {
      const pcs = dbRef.current?.pcs;
      if (!pcs) return;
      const now = Date.now();

      pcs.forEach((pc: PC) => {
        if (pc?.expected_empty_time) {
          const expTime = new Date(pc.expected_empty_time).getTime();
          // If expired within the last 20 seconds and haven't triggered yet
          if (expTime <= now && now - expTime < 20000 && !triggeredExpiredPcIds.current.has(pc.id)) {
            triggeredExpiredPcIds.current.add(pc.id);
            triggerAlarm();
          }
        }
      });
    }, 1000);

    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel('public:gc-booking-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pcs' }, () => {
        if (pendingMutationsRef.current > 0) return;
        if (realtimeTimer) clearTimeout(realtimeTimer);
        realtimeTimer = setTimeout(() => {
          void loadData();
        }, 250);
      })
      .subscribe();

    return () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      supabase.removeChannel(channel);
      clearInterval(interval);
      clearInterval(timerTicker);
    };
  }, []);

  const executeAction = async (id: string, action: 'approve' | 'reject' | 'complete' | 'mark_paid', reason = '') => {
    setLoadingId(id);
    beginMutation();

    // Optimistic UI Update: 0ms latency update in React memory
    if (action === 'complete' || action === 'reject') {
      setDb(prev => {
        if (!prev) return prev;
        const targetBooking = prev.bookings.find(b => b.id === id);
        return {
          ...prev,
          bookings: prev.bookings.filter(b => b.id !== id),
          pcs: prev.pcs.map(p => {
            if (targetBooking && p.id === targetBooking.pc_id) {
              return { ...p, expected_empty_time: undefined, status: 'available' };
            }
            return p;
          })
        };
      });
    } else if (action === 'approve') {
      setDb(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          bookings: prev.bookings.map(b => b.id === id ? { ...b, status: 'active', payment_status: 'paid' } : b)
        };
      });
    } else if (action === 'mark_paid') {
      setDb(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          bookings: prev.bookings.map(b => b.id === id ? { ...b, payment_status: 'paid', payment_method: 'kasir', paid_at: new Date().toISOString() } : b)
        };
      });
    }

    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason })
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || "Gagal memproses aksi");
      }
    } catch (err: any) {
      alert(err?.message || "Gagal memproses aksi. Perubahan dikembalikan.");
    } finally {
      setLoadingId(null);
      endMutation();
    }
  };

  const handleAction = (id: string, action: 'approve' | 'reject' | 'complete' | 'mark_paid', playerName?: string, pcName?: string) => {
    if (action === 'complete') {
      const targetB = db?.bookings?.find(b => b.id === id);
      const isSched = targetB ? isScheduledBooking(targetB) : false;
      const schedTime = targetB ? getScheduleDisplay(targetB) : "";

      setConfirmState({
        isOpen: true,
        title: isSched ? "Mulai Sesi Jam Tertentu Lebih Awal?" : "Pemain Masuk Main",
        subtitle: isSched ? `${(pcName || "Unit PC").toUpperCase()} • ${schedTime}` : (pcName || "Unit PC").toUpperCase(),
        description: isSched
          ? `Booking pemain ${playerName || 'pelanggan'} terjadwal untuk ${schedTime}. Pemain sudah datang dan ingin mulai main sekarang?`
          : `Pemain ${playerName || 'pelanggan'} sudah di ${pcName || 'PC'}? Tandai booking selesai dan pemain mulai main.`,
        confirmLabel: isSched ? "Tandai Masuk Sekarang" : "Tandai Masuk",
        confirmVariant: "primary",
        onConfirm: () => executeAction(id, 'complete')
      });
    } else if (action === 'mark_paid') {
      setConfirmState({
        isOpen: true,
        title: "Terima Bayar Tunai",
        subtitle: (pcName || "Unit PC").toUpperCase(),
        description: `Uang dari ${playerName || 'pemain'} sudah diterima? Booking masuk antrean mulai sekarang.`,
        confirmLabel: "Sudah Diterima",
        confirmVariant: "primary",
        onConfirm: () => executeAction(id, 'mark_paid')
      });
    } else if (action === 'approve') {
      const targetBooking = db?.bookings?.find(x => x.id === id);
      const alreadyPaid = targetBooking?.payment_status === 'paid';
      const paidOnline = alreadyPaid && targetBooking?.payment_method === 'online';
      setConfirmState({
        isOpen: true,
        title: alreadyPaid ? "Konfirmasi Pemain Masuk" : "Verifikasi Bayar & Masuk",
        subtitle: (pcName || "Unit PC").toUpperCase(),
        description: paidOnline
          ? `Pembayaran ${playerName || 'pemain'} sudah lunas online${targetBooking?.paid_amount ? ` Rp${Number(targetBooking.paid_amount).toLocaleString('id-ID')}` : ''}. Masukkan ke antrean aktif?`
          : alreadyPaid
            ? `Pembayaran ${playerName || 'pemain'} sudah lunas tunai. Masukkan ke antrean aktif sekarang?`
            : `Pastikan uang tunai dari ${playerName || 'pemain'} sudah diterima sebelum memasukkan ke daftar booking terkonfirmasi.`,
        confirmLabel: alreadyPaid ? "Konfirmasi Masuk" : "Terima & Konfirmasi",
        confirmVariant: "primary",
        onConfirm: () => executeAction(id, 'approve')
      });
    } else if (action === 'reject') {
      const res = prompt("Alasan pembatalan booking:");
      if (res === null) return;
      executeAction(id, 'reject', res || "Dibatalkan Kasir");
    }
  };

  const handleEditClick = (b: Booking) => {
    setEditBookingId(b.id);
    const pcName = db?.pcs?.find(p => p.id === b.pc_id)?.name || "";
    setManualData({ playerName: b.player_name, pcId: b.pc_id, searchPc: pcName });
    setSelectedPaket(b.paket_id);
    const isSched = isScheduledBooking(b);
    setManualIsScheduled(isSched);
    if (b.start_time || b.scheduled_at) {
      setManualScheduleTime(getDefaultScheduleTime(b));
    } else {
      setManualScheduleTime("");
    }
    setShowManual(true);
  };

  const handleDelete = (id: string, name: string) => {
    setConfirmState({
      isOpen: true,
      title: "Hapus Booking PC",
      subtitle: "Batalkan Booking",
      description: `Hapus data booking pemain ${name} dari daftar antrean.`,
      confirmLabel: "Hapus",
      confirmVariant: "danger",
      onConfirm: async () => {
        beginMutation();
        // Optimistic delete: remove instantly from UI
        setDb(prev => prev ? ({
          ...prev,
          bookings: prev.bookings.filter(b => b.id !== id)
        }) : prev);

        setLoadingId(id);
        try {
          const res = await fetch(`/api/bookings/${id}`, { method: "DELETE" });
          if (!res.ok) throw new Error("Gagal menghapus antrean");
        } catch (err: any) {
          alert(err?.message || "Gagal menghapus antrean");
        } finally {
          setLoadingId(null);
          endMutation();
        }
      }
    });
  };

  const handleManualSubmit = async () => {
    let finalPcId = manualData.pcId;
    if (!finalPcId && manualData.searchPc) {
      const matched = db?.pcs?.find(p => p.name.toLowerCase() === manualData.searchPc.toLowerCase());
      if (matched) finalPcId = matched.id;
    }

    if (!finalPcId || !selectedPaket) return alert("Lengkapi data PC dan Paket!");
    
    // Auto-generate name if left empty
    let finalPlayerName = manualData.playerName.trim();
    if (!finalPlayerName) {
      const nextNum = getNextUserNum();
      finalPlayerName = `User ${nextNum}`;
    }

    let finalPaketId = selectedPaket;
    
    if (selectedPaket.startsWith("custom-")) {
      const priceNum = parseInt(selectedPaket.replace("custom-", ""));
      const mins = (priceNum / 1000) * 15;
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      let timeStr = "";
      if (hours > 0) timeStr += `${hours} Jam `;
      if (remMins > 0) timeStr += `${remMins} Menit`;

      const newPaketRes = await fetch("/api/pakets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `Personal ${timeStr.trim()}`, price: priceNum, is_custom: true })
      });
      const createdPaket = await newPaketRes.json();
      finalPaketId = createdPaket.id;
    }

    const chosenPkt = db?.pakets?.find(p => p.id === finalPaketId);
    const isFixedPkt = Boolean(chosenPkt?.fixed_start_time);
    const isSched = isFixedPkt || manualIsScheduled;
    const schedStartTime = chosenPkt?.fixed_start_time || (manualIsScheduled ? manualScheduleTime : null);
    let schedIso: string | null = null;
    if (schedStartTime) {
      try {
        const [hh, mm] = schedStartTime.split(':').map(Number);
        const d = new Date();
        d.setHours(hh || 0, mm || 0, 0, 0);
        schedIso = d.toISOString();
      } catch (_) {}
    }

    const currentEditId = editBookingId;
    const nowIso = new Date().toISOString();
    const tempId = !currentEditId ? `GC-TEMP-${Date.now().toString().slice(-4)}` : null;

    beginMutation();
    // Optimistic UI for manual booking & edit: show in table instantly
    if (currentEditId) {
      setDb(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          bookings: prev.bookings.map(item =>
            item.id === currentEditId
              ? {
                  ...item,
                  pc_id: finalPcId,
                  paket_id: finalPaketId,
                  player_name: finalPlayerName,
                  booking_type: isSched ? 'slot' : 'queue',
                  start_time: isSched ? schedIso : null,
                  scheduled_at: isSched ? schedIso : null,
                }
              : item
          )
        };
      });
    } else if (tempId) {
      const newBooking: Booking = {
        id: tempId,
        pc_id: finalPcId,
        paket_id: finalPaketId,
        player_name: finalPlayerName,
        status: 'active',
        created_at: nowIso,
        payment_method: 'kasir',
        payment_status: 'paid',
        paid_at: nowIso,
        booking_type: isSched ? 'slot' : 'queue',
        start_time: isSched ? schedIso : null,
        scheduled_at: isSched ? schedIso : null,
      };
      const userMatch = finalPlayerName.match(/^User\s+(\d+)$/i);
      const usedNum = userMatch ? parseInt(userMatch[1], 10) : 0;
      setDb(prev => {
        if (!prev) return prev;
        const currentCounter = prev.settings?.user_counter || 80;
        const newCounter = usedNum > currentCounter ? usedNum : currentCounter;
        return {
          ...prev,
          bookings: [newBooking, ...prev.bookings],
          settings: prev.settings ? { ...prev.settings, user_counter: newCounter } : prev.settings
        };
      });
    }

    setShowManual(false);
    setEditBookingId(null);
    setManualData({ playerName: "", pcId: "", searchPc: "" });
    setSearchPaket("");
    setSelectedPaket(null);
    setManualIsScheduled(false);
    setManualScheduleTime("");

    setLoadingId("manual-loading");
    try {
      if (currentEditId) {
        const res = await fetch(`/api/bookings/${currentEditId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: 'edit_booking',
            pc_id: finalPcId,
            player_name: finalPlayerName,
            paket_id: finalPaketId,
            booking_type: isSched ? 'slot' : 'queue',
            start_time: isSched ? schedIso : null,
            scheduled_at: isSched ? schedIso : null,
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || "Gagal mengubah antrean");
        }
      } else {
        const res = await fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pc_id: finalPcId,
            paket_id: finalPaketId,
            player_name: finalPlayerName,
            is_admin_manual: true,
            booking_type: isSched ? 'slot' : 'queue',
            start_time: isSched ? schedIso : null,
            scheduled_at: isSched ? schedIso : null,
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || "Gagal menambah antrean");
        }
        const createdBooking = await res.json().catch(() => null);
        if (createdBooking?.id && tempId) {
          setDb(prev => {
            if (!prev) return prev;
            return {
              ...prev,
              bookings: prev.bookings.map(item => item.id === tempId ? createdBooking : item)
            };
          });
        }
      }
    } catch (err: any) {
      if (tempId) {
        setDb(prev => prev ? ({
          ...prev,
          bookings: prev.bookings.filter(item => item.id !== tempId)
        }) : prev);
      }
      alert(err?.message || "Gagal menyimpan antrean.");
    } finally {
      setLoadingId(null);
      endMutation();
    }
  };

  if (!db) {
    return (
      <div className="min-h-screen bg-gc-bg p-8 flex items-center justify-center">
        <div className="text-gc-muted font-mono tracking-wider uppercase text-xs animate-pulse">
          Memuat data antrean...
        </div>
      </div>
    );
  }

  const allBookings = db.bookings || [];
  const pendingCount = allBookings.filter(b => b.status === "pending").length;
  const activeCount = allBookings.filter(b => b.status === "active").length;
  const filteredBookings = allBookings
    .filter(b => {
      if (filterTab === 'pending' && b.status !== 'pending') return false;
      if (filterTab === 'active' && b.status !== 'active') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = b.player_name.toLowerCase().includes(q);
        const matchPc = b.pc_id.toLowerCase().includes(q) || (db.pcs.find(p => p.id === b.pc_id)?.name.toLowerCase().includes(q));
        return matchName || matchPc;
      }
      return true;
    })
    .sort((a, b) => {
      // PRIORITAS UTAMA SISTEM:
      // 1. Antrean Langsung / Main Sekarang SELALU DI ATAS
      // 2. Booking Jam Tertentu (Scheduled / Slot) SELALU DI BAWAH
      const aSched = isScheduledBooking(a, db);
      const bSched = isScheduledBooking(b, db);
      if (!aSched && bSched) return -1;
      if (aSched && !bSched) return 1;

      if (aSched && bSched) {
        const aTime = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        const bTime = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
        if (aTime && bTime && aTime !== bTime) return aTime - bTime;
      }
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });

  const renderBookingRow = (b: Booking) => {
    const isSched = isScheduledBooking(b, db);
    const pc = db.pcs.find(p => p.id === b.pc_id);
    const pkg = db.pakets.find(p => p.id === b.paket_id);
    const resolvedPrice = pkg?.price || (b.paket_id?.startsWith('custom-') ? parseInt(b.paket_id.replace('custom-', '')) : 0);
    const isPending = b.status === "pending";
    const now = Date.now();
    const diff = pc?.expected_empty_time ? new Date(pc.expected_empty_time).getTime() - now : 0;
    const isExpired = !isPending && pc?.expected_empty_time && diff <= 0;
    const isWarning = !isPending && pc?.expected_empty_time && diff > 0 && diff <= 10 * 60 * 1000;

    const pkgTitle = pkg?.name || (b.paket_id?.startsWith('custom-') ? 'Kustom' : 'Tarif Langsung');

    const pcDirectBookings = allBookings
      .filter(item => item.pc_id === b.pc_id && !isScheduledBooking(item, db))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const queueIndex = pcDirectBookings.findIndex(item => item.id === b.id);
    const isLayered = !isSched && queueIndex > 0;
    const prevPlayerName = isLayered ? pcDirectBookings[queueIndex - 1]?.player_name : null;

    const cardBorderClass = isExpired
      ? "border-gc-red/60 group-hover:border-gc-red"
      : isWarning
      ? "border-gc-postpay/60 group-hover:border-gc-postpay"
      : isPending
      ? "border-gc-postpay/45 group-hover:border-gc-postpay/80"
      : "border-gc-line group-hover:border-gc-line-focus";

    return (
      <motion.tr
        key={b.id}
        animate={isExpired ? {
          opacity: [1, 0.84, 1],
        } : {}}
        transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
        className={`transition-all shadow-sm group ${openSchedId === b.id ? 'relative z-50' : 'relative z-10'} ${
          isExpired
            ? "bg-gc-red-soft/80"
            : isWarning
            ? "bg-gc-postpay-fill/75 hover:bg-gc-postpay-fill"
            : isPending
            ? "bg-gc-panel hover:bg-gc-soft/60"
            : "bg-gc-panel hover:bg-gc-soft/60"
        }`}
      >
        {/* 1. TARGET PC */}
        <td className={`py-2.5 xl:py-3 pl-5 pr-3 rounded-l-xl border-y border-l transition ${cardBorderClass}`}>
          <div className="flex flex-col items-start gap-0.5">
            <div className="flex items-center gap-2">
              <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={16} className="text-gc-accent shrink-0" />
              <span className="font-bold text-xs sm:text-sm text-gc-ink tracking-wide">
                {(pc?.name || b.pc_id).toUpperCase()}
              </span>
            </div>
            {isLayered && (
              <span className="text-[11px] font-semibold text-gc-muted inline-flex items-center gap-1">
                <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={11} className="shrink-0 text-gc-muted" />
                Antre setelah {prevPlayerName}
              </span>
            )}
          </div>
        </td>

        {/* 2. PAKET & TARIF */}
        <td className={`py-2.5 xl:py-3 px-3 border-y transition ${cardBorderClass}`}>
          <div className="flex flex-col">
            <span className="font-bold text-gc-ink text-xs tracking-tight flex items-center gap-1.5">
              <span>{pkgTitle}</span>
              {pkg?.fixed_start_time && (
                <span className="text-[10px] text-gc-accent px-1.5 py-0.5 rounded bg-gc-accent/10 border border-gc-accent/25 font-mono tabular-nums">
                  {pkg.fixed_start_time} - {pkg.fixed_end_time}
                </span>
              )}
            </span>
            <span className="text-xs font-mono font-bold tabular-nums mt-0.5 text-gc-accent">
              Rp {resolvedPrice.toLocaleString("id-ID")}
            </span>
          </div>
        </td>

        {/* 3. PEMAIN */}
        <td className={`py-2.5 xl:py-3 px-3 border-y transition ${cardBorderClass}`}>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md border flex items-center justify-center text-gc-ink text-xs font-bold shrink-0 bg-gc-soft border-gc-line">
              {b.player_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-gc-ink text-xs xl:text-sm leading-tight truncate">
                {b.player_name}
              </span>
              {b.member_id && (
                <span className="text-[10px] text-gc-accent font-bold uppercase tracking-wider">
                  Member
                </span>
              )}
            </div>
          </div>
        </td>

        {/* 4. STATUS BOOKING */}
        <td className={`py-2.5 xl:py-3 px-3 border-y transition ${cardBorderClass}`}>
          <div className="flex flex-col gap-1 items-start">
            {isPending ? (
              b.payment_status === 'paid' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-prepay-fill border border-gc-prepay/35 text-gc-prepay text-[11px] font-bold tracking-wide">
                  <Check size={11} /> {b.payment_method === 'online' ? 'Lunas Online' : 'Lunas Tunai'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-postpay-fill border border-gc-postpay/35 text-gc-postpay text-[11px] font-bold tracking-wide">
                  <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={11} /> Belum Bayar
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gc-soft border border-gc-line text-gc-ink text-[11px] font-bold tracking-wide">
                <Hourglass size={11} className="text-gc-accent" /> Menunggu Giliran
              </span>
            )}
            <span className="text-[11px] text-gc-muted pl-0.5 font-medium font-mono tabular-nums">
              {b.payment_status !== 'paid'
                ? 'Bayar di kasir'
                : b.payment_method === 'online'
                  ? (b.paid_amount ? `Masuk Rp${Number(b.paid_amount).toLocaleString('id-ID')}` : 'Lunas Online')
                  : 'Kasir'}
            </span>
          </div>
        </td>

        {/* 5. WAKTU BOOKING */}
        <td className={`py-2.5 xl:py-3 px-3 border-y transition text-xs font-mono font-bold tabular-nums text-gc-ink ${cardBorderClass}`}>
          {new Date(b.created_at).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' })} <span className="text-gc-muted text-[11px] font-normal">WIB</span>
        </td>

        {/* 6. JAM MAIN (1-KLIK INSTAN POPOVER) */}
        <td className={`py-2.5 xl:py-3 px-3 border-y transition ${cardBorderClass}`}>
          <div className="relative inline-block sched-popover-container">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (openSchedId === b.id) {
                  setOpenSchedId(null);
                } else {
                  setOpenSchedId(b.id);
                  setPopoverTime(getDefaultScheduleTime(b));
                }
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition active:scale-95 cursor-pointer ${
                isSched
                  ? "bg-gc-accent/10 hover:bg-gc-accent/15 border-gc-accent/35 text-gc-accent"
                  : "bg-gc-soft hover:bg-gc-hover border-gc-line text-gc-muted hover:text-gc-ink"
              }`}
              title="Klik untuk langsung ganti jadwal main"
            >
              {isSched ? (
                <>
                  <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={12} className="text-gc-accent shrink-0" />
                  <span className="tabular-nums font-mono text-[11px]">{getScheduleDisplay(b, db)}</span>
                  <ChevronDown size={10} className="opacity-70 shrink-0" />
                </>
              ) : (
                <>
                  <Zap size={11} className="text-gc-accent shrink-0" />
                  <span>Langsung</span>
                  <ChevronDown size={10} className="opacity-60 shrink-0" />
                </>
              )}
            </button>

            {/* Clean Popover */}
            {openSchedId === b.id && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-2 z-[100] w-64 bg-gc-panel border border-gc-line rounded-xl p-3 shadow-xl space-y-2.5 text-left animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="flex items-center justify-between text-xs font-bold text-gc-muted uppercase tracking-wider">
                  <span>Atur Jam Main</span>
                  <button
                    type="button"
                    onClick={() => setOpenSchedId(null)}
                    className="p-1 text-gc-muted hover:text-gc-ink hover:bg-gc-soft rounded-md transition"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleQuickApplySchedule(b, false, null)}
                    className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-bold transition flex items-center justify-between ${
                      !isSched
                        ? "bg-gc-accent text-gc-on-accent shadow-sm"
                        : "bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Zap size={12} className={!isSched ? "text-gc-on-accent" : "text-gc-accent"} />
                      <span>Langsung Main</span>
                    </span>
                    {!isSched && <Check size={12} className="text-gc-on-accent" />}
                  </button>

                  <div className="pt-2 border-t border-gc-line space-y-1.5">
                    <label className="text-[11px] font-semibold text-gc-muted block">
                      Jadwal Jam Main
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={popoverTime}
                        onChange={(e) => setPopoverTime(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && popoverTime) {
                            handleQuickApplySchedule(b, true, popoverTime);
                          }
                        }}
                        className="flex-1 bg-gc-soft border border-gc-line focus:border-gc-accent text-gc-ink font-mono tabular-nums text-xs font-bold px-2.5 py-1.5 rounded-lg outline-none transition"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (popoverTime) handleQuickApplySchedule(b, true, popoverTime);
                        }}
                        className="px-3 py-1.5 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold rounded-lg transition shadow-sm cursor-pointer"
                      >
                        Simpan
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </td>

        {/* 7. AKSI */}
        <td className={`py-2.5 xl:py-3 pr-5 pl-3 text-right rounded-r-xl border-y border-r transition ${cardBorderClass}`}>
          <div className="flex items-center justify-end gap-1.5 sm:gap-2">
            {isPending ? (
              <>
                {b.payment_status !== 'paid' && (
                  <button
                    disabled={loadingId === b.id}
                    onClick={() => handleAction(b.id, 'mark_paid', b.player_name)}
                    className="h-8 px-2.5 bg-gc-postpay-fill hover:bg-gc-postpay/20 border border-gc-postpay/40 text-gc-postpay text-xs font-bold rounded-lg transition inline-flex items-center gap-1.5"
                  >
                    <Banknote size={13} /> Terima Bayar
                  </button>
                )}
                {isLayered && b.payment_status === 'paid' ? (
                  <span
                    className="h-8 px-3 bg-gc-soft text-gc-muted border border-gc-line font-bold text-xs rounded-lg inline-flex items-center gap-1.5"
                    title={`Otomatis naik aktif begitu ${prevPlayerName} selesai`}
                  >
                    <Clock size={13} /> Menunggu {prevPlayerName}
                  </span>
                ) : (
                  <button
                    disabled={loadingId === b.id}
                    onClick={() => handleAction(b.id, 'approve', b.player_name, pc?.name || b.pc_id)}
                    className="h-8 px-3 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-xs rounded-lg transition shadow-sm flex items-center gap-1.5"
                  >
                    <Check size={13} /> {b.payment_status === 'paid' ? 'Konfirmasi Masuk' : 'Konfirmasi'}
                  </button>
                )}
                {b.payment_status === 'paid' && b.payment_method === 'online' ? (
                  <button
                    type="button"
                    onClick={() => openReceiptModal(b.id, b.player_name, pc?.name || b.pc_id)}
                    className="h-8 px-2.5 bg-gc-prepay-fill hover:bg-gc-prepay/20 text-gc-prepay border border-gc-prepay/35 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5"
                    title="Lihat tiket & bukti pembayaran resmi"
                  >
                    <Receipt size={13} /> Bukti Bayar
                  </button>
                ) : (
                  <button
                    disabled={loadingId === b.id}
                    onClick={() => handleAction(b.id, 'reject')}
                    className="h-8 px-2.5 bg-gc-red-soft hover:bg-gc-red text-gc-red hover:text-white border border-gc-red/30 rounded-lg text-xs font-semibold transition"
                  >
                    Batal
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  onClick={() => handleEditClick(b)}
                  className="w-8 h-8 flex items-center justify-center bg-gc-soft hover:bg-gc-hover text-gc-muted hover:text-gc-ink border border-gc-line rounded-lg transition"
                  title="Ubah Data Booking"
                >
                  <Pencil size={13} />
                </button>

                <button
                  disabled={loadingId === b.id}
                  onClick={() => handleDelete(b.id, b.player_name)}
                  className="w-8 h-8 flex items-center justify-center bg-gc-soft hover:bg-gc-red-soft text-gc-muted hover:text-gc-red border border-gc-line hover:border-gc-red/35 rounded-lg transition"
                  title="Hapus Antrean"
                >
                  <Trash2 size={13} />
                </button>

                {isLayered ? (
                  <button
                    disabled
                    className="h-8 px-3 font-bold text-xs rounded-lg bg-gc-soft text-gc-muted border border-gc-line opacity-70 cursor-not-allowed flex items-center gap-1.5 shrink-0 transition"
                    title={`Nunggu ${prevPlayerName} mulai main`}
                  >
                    <Lock size={12} className="shrink-0 text-gc-muted" />
                    Lapis ke {queueIndex + 1}
                  </button>
                ) : (
                  <button
                    disabled={loadingId === b.id}
                    onClick={() => handleAction(b.id, 'complete', b.player_name, pc?.name)}
                    className={`h-8 px-3.5 font-bold text-xs rounded-lg transition flex items-center gap-1.5 shrink-0 shadow-sm ${
                      isSched
                        ? "bg-gc-panel hover:bg-gc-soft text-gc-accent border border-gc-accent/45"
                        : "bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent"
                    }`}
                  >
                    <Play size={12} className="fill-current" />
                    <span>{isSched ? "Mulai Sesi" : "Tandai Masuk"}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </td>
      </motion.tr>
    );
  };

  const renderMobileCard = (b: Booking) => {
    const isSched = isScheduledBooking(b, db);
    const pc = db.pcs.find(p => p.id === b.pc_id);
    const pkg = db.pakets.find(p => p.id === b.paket_id);
    const resolvedPrice = pkg?.price || (b.paket_id?.startsWith('custom-') ? parseInt(b.paket_id.replace('custom-', '')) : 0);
    const isPending = b.status === "pending";
    const now = Date.now();
    const diff = pc?.expected_empty_time ? new Date(pc.expected_empty_time).getTime() - now : 0;
    const isExpired = !isPending && pc?.expected_empty_time && diff <= 0;
    const isWarning = !isPending && pc?.expected_empty_time && diff > 0 && diff <= 10 * 60 * 1000;

    const pkgTitle = pkg?.name || (b.paket_id?.startsWith('custom-') ? 'Kustom' : 'Tarif Langsung');

    const pcDirectBookings = allBookings
      .filter(item => item.pc_id === b.pc_id && !isScheduledBooking(item, db))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const queueIndex = pcDirectBookings.findIndex(item => item.id === b.id);
    const isLayered = !isSched && queueIndex > 0;
    const prevPlayerName = isLayered ? pcDirectBookings[queueIndex - 1]?.player_name : null;

    return (
      <div
        key={b.id}
        className={`bg-gc-panel border p-3 sm:p-3.5 rounded-xl shadow-sm relative overflow-hidden space-y-2.5 ${
          isPending
            ? "border-gc-postpay/50"
            : isExpired
            ? "border-gc-red/60 bg-gc-red-soft/50"
            : isWarning
            ? "border-gc-postpay/60 bg-gc-postpay-fill/50"
            : "border-gc-line"
        }`}
      >
        {/* Top Bar - High Visibility PC & Status */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gc-line">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border bg-gc-accent/10 border-gc-accent/35">
            <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={14} className="text-gc-accent" />
            <span className="font-bold text-xs sm:text-sm text-gc-ink tracking-wider">
              {(pc?.name || b.pc_id).toUpperCase()}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border ${b.payment_status === 'paid' ? 'bg-gc-prepay-fill text-gc-prepay border-gc-prepay/35' : 'bg-gc-postpay-fill text-gc-postpay border-gc-postpay/35'}`}>
              {b.payment_status === 'paid' ? (b.payment_method === 'online' ? 'LUNAS ONLINE' : 'LUNAS TUNAI') : 'BELUM BAYAR'}
            </span>
            {isPending ? (
              b.payment_status !== 'paid' ? (
                <span className="px-2 py-0.5 rounded-full bg-gc-postpay-fill border border-gc-postpay/40 text-gc-postpay text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
                  <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={10} /> Kasir
                </span>
              ) : null
            ) : (
              <div className="relative sched-popover-container">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (openSchedId === b.id) {
                      setOpenSchedId(null);
                    } else {
                      setOpenSchedId(b.id);
                      setPopoverTime(getDefaultScheduleTime(b));
                    }
                  }}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 transition active:scale-95 border ${
                    isSched
                      ? "bg-gc-accent/10 border-gc-accent/35 text-gc-accent"
                      : "bg-gc-soft border-gc-line text-gc-muted"
                  }`}
                  title="Atur Jam Main"
                >
                  {isSched ? <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={10} className="text-gc-accent" /> : <Zap size={10} className="text-gc-accent" />}
                  <span className={isSched ? "font-mono tabular-nums" : ""}>{isSched ? getScheduleDisplay(b, db) : "Langsung"}</span>
                  <ChevronDown size={9} className="opacity-60 ml-0.5" />
                </button>

                {openSchedId === b.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-2 z-50 w-60 bg-gc-panel border border-gc-line rounded-xl p-2.5 shadow-xl space-y-2 text-left animate-in fade-in zoom-in-95 duration-100"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-gc-muted uppercase tracking-wider">
                      <span>Set Jam Main</span>
                      <button
                        type="button"
                        onClick={() => setOpenSchedId(null)}
                        className="p-1 text-gc-muted hover:text-gc-ink"
                      >
                        <X size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleQuickApplySchedule(b, false, null)}
                      className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-bold transition flex items-center justify-between ${
                        !isSched ? "bg-gc-accent text-gc-on-accent" : "bg-gc-soft text-gc-ink border border-gc-line"
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Zap size={12} />
                        <span>Langsung Main</span>
                      </span>
                      {!isSched && <Check size={12} />}
                    </button>

                    <div className="pt-2 border-t border-gc-line space-y-1.5">
                      <label className="text-[11px] font-semibold text-gc-muted block">
                        Jadwal Jam Main
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={popoverTime}
                          onChange={(e) => setPopoverTime(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && popoverTime) {
                              handleQuickApplySchedule(b, true, popoverTime);
                            }
                          }}
                          className="flex-1 bg-gc-soft border border-gc-line focus:border-gc-accent text-gc-ink font-mono tabular-nums text-xs font-bold px-2.5 py-1.5 rounded-lg outline-none transition"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (popoverTime) handleQuickApplySchedule(b, true, popoverTime);
                          }}
                          className="px-3 py-1.5 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold rounded-lg transition shadow-sm cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Player & Highlighted Paket Box */}
        <div className="grid grid-cols-2 gap-2 bg-gc-bg p-2.5 sm:p-3 rounded-lg border border-gc-line text-xs">
          <div className="flex flex-col justify-center">
            <span className="text-[10px] text-gc-muted font-bold uppercase tracking-wider block mb-1">Pemain & Booking</span>
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded border flex items-center justify-center text-[10px] font-bold bg-gc-panel border-gc-line text-gc-ink">
                {b.player_name.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-gc-ink text-xs truncate">{b.player_name}</span>
                {b.member_id && (
                  <span className="text-[9px] text-gc-accent font-bold uppercase tracking-wider">Member</span>
                )}
                <span className="text-[11px] font-semibold text-gc-accent">{pkgTitle}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenSchedId(openSchedId === b.id ? null : b.id);
              }}
              className="text-[11px] font-semibold mt-1 flex items-center gap-1 text-left text-gc-muted"
            >
              {isSched ? <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={10} className="text-gc-accent" /> : <Zap size={10} className="text-gc-accent" />}
              <span className={isSched ? "font-mono tabular-nums" : ""}>Jam Main: {isSched ? getScheduleDisplay(b, db) : "Langsung"}</span>
            </button>
          </div>

          <div className="flex flex-col justify-center text-right px-2.5 py-1.5 rounded-lg bg-gc-panel border border-gc-line">
            <span className="text-[11px] text-gc-muted font-bold uppercase tracking-wider flex items-center justify-end gap-1 mb-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-gc-accent"></span>
              {pkgTitle}
            </span>
            <span className="font-mono font-bold text-sm tabular-nums text-gc-accent">
              Rp {resolvedPrice.toLocaleString("id-ID")}
            </span>
            {isLayered && (
              <span className="text-[11px] text-gc-muted font-semibold flex items-center justify-end gap-1 mt-0.5">
                <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={9} className="shrink-0" />
                Antre setelah {prevPlayerName}
              </span>
            )}
          </div>
        </div>

        {/* Mobile Actions */}
        {isPending ? (
          <div className="flex gap-1.5 pt-0.5">
            {b.payment_status !== 'paid' && (
              <button
                disabled={loadingId === b.id}
                onClick={() => handleAction(b.id, 'mark_paid', b.player_name)}
                className="flex-1 h-9 bg-gc-postpay-fill border border-gc-postpay/40 text-gc-postpay rounded-lg text-xs font-bold uppercase flex items-center justify-center gap-1"
              >
                <Banknote size={13} /> Terima Bayar
              </button>
            )}
            {isLayered && b.payment_status === 'paid' ? (
              <span className="flex-1 h-9 px-3 bg-gc-soft text-gc-muted border border-gc-line font-bold rounded-lg text-xs flex items-center justify-center gap-1.5">
                <Clock size={13} /> Menunggu {prevPlayerName}
              </span>
            ) : (
              <button
                disabled={loadingId === b.id}
                onClick={() => handleAction(b.id, 'approve', b.player_name, pc?.name || b.pc_id)}
                className="flex-1 h-9 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold rounded-lg text-xs uppercase flex items-center justify-center gap-1.5"
              >
                <Check size={13} /> {b.payment_status === 'paid' ? 'Konfirmasi Masuk' : 'Konfirmasi'}
              </button>
            )}
            {b.payment_status === 'paid' && b.payment_method === 'online' ? (
              <button
                type="button"
                onClick={() => openReceiptModal(b.id, b.player_name, pc?.name || b.pc_id)}
                className="h-9 px-3 bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/35 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Receipt size={13} /> Bukti
              </button>
            ) : (
              <button
                disabled={loadingId === b.id}
                onClick={() => handleAction(b.id, 'reject')}
                className="h-9 px-3 bg-gc-red-soft text-gc-red border border-gc-red/30 rounded-lg text-xs font-bold"
              >
                Batal
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleEditClick(b)}
                className="flex-1 h-8 bg-gc-soft hover:bg-gc-hover text-gc-ink border border-gc-line rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Pencil size={12} /> Ubah
              </button>
              <button
                disabled={loadingId === b.id}
                onClick={() => handleDelete(b.id, b.player_name)}
                className="flex-1 h-8 bg-gc-soft hover:bg-gc-red-soft text-gc-muted hover:text-gc-red border border-gc-line hover:border-gc-red/35 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Trash2 size={12} /> Hapus
              </button>
            </div>

            {isLayered ? (
              <button
                disabled
                className="w-full h-9 font-bold rounded-lg text-xs bg-gc-soft text-gc-muted border border-gc-line opacity-70 cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <Lock size={12} className="shrink-0 text-gc-muted" />
                Lapis ke {queueIndex + 1} • Nunggu {prevPlayerName}
              </button>
            ) : (
              <button
                disabled={loadingId === b.id}
                onClick={() => handleAction(b.id, 'complete', b.player_name, pc?.name)}
                className={`w-full h-9 font-bold rounded-lg text-xs uppercase transition flex items-center justify-center gap-1.5 shadow-sm ${
                  isSched
                    ? "bg-gc-panel hover:bg-gc-soft text-gc-accent border border-gc-accent/45"
                    : "bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent"
                }`}
              >
                <Play size={12} className="fill-current" />
                <span>{isSched ? "Mulai Sesi" : "Tandai Masuk"}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg p-3 sm:p-5 md:p-6 pt-14 md:pt-6 text-gc-ink space-y-5 pb-28">
        <div className="w-full max-w-6xl 2xl:max-w-[1360px] mx-auto space-y-4 sm:space-y-5">
          
          {/* Header Section */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gc-line pb-3 sm:pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 sm:p-2.5 bg-gc-accent/10 border border-gc-accent/25 rounded-lg text-gc-accent shrink-0">
                <GcIcon src="/gcnet/icons/nav/nav-transaksi.svg" size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-tight text-gc-ink">
                    Antrean Booking PC
                  </h1>
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gc-accent opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-gc-accent"></span>
                  </span>
                </div>
                <p className="text-xs text-gc-muted tracking-tight mt-0.5">
                  Kelola antrean dan konfirmasi masuk PC
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              <a
                href="/admin/pembayaran"
                className="h-9 px-3 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-accent inline-flex items-center gap-1.5 transition"
              >
                <Banknote size={14} /> Bukti Bayar
              </a>
              {isAlarmPlaying && (
                <button
                  onClick={handleStopAlarm}
                  className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 bg-gc-red hover:opacity-90 text-white font-bold text-xs uppercase tracking-wider rounded-lg transition animate-bounce shadow-sm"
                >
                  <VolumeX size={14} />
                  Matikan Alarm 10 Detik
                </button>
              )}
              <button
                onClick={loadData}
                className="p-2 bg-gc-panel hover:bg-gc-soft border border-gc-line hover:border-gc-line-focus rounded-lg text-gc-muted hover:text-gc-ink transition"
                title="Segarkan Data"
              >
                <RotateCw size={16} />
              </button>
            </div>
          </div>

          {/* Action Toolbar: Tambah Booking + Filter Tabs + Search Bar */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <button
                onClick={() => {
                  setEditBookingId(null);
                  setManualData({ playerName: "", pcId: "", searchPc: "" });
                  setSearchPaket("");
                  setSelectedPaket(null);
                  setManualIsScheduled(false);
                  setManualScheduleTime("15:00");
                  setShowManual(true);
                }}
                className="flex items-center gap-2 h-9 sm:h-10 px-3.5 sm:px-4 bg-gc-accent text-gc-on-accent hover:bg-gc-accent-hover font-bold text-xs uppercase tracking-wider rounded-lg transition shadow-sm shrink-0 active:scale-95"
              >
                <Plus size={15} className="stroke-[2.5]" />
                <span>Tambah Booking</span>
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-gc-on-accent/15 text-gc-on-accent rounded border border-gc-on-accent/25">F2</kbd>
              </button>

              {/* Status Filter Tabs */}
              <div className="bg-gc-panel border border-gc-line p-1 rounded-lg flex items-center gap-1 overflow-x-auto shrink-0">
                <button
                  onClick={() => setFilterTab('all')}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-xs font-semibold tracking-wide transition flex items-center gap-1.5 shrink-0 ${
                    filterTab === 'all'
                      ? "bg-gc-accent text-gc-on-accent shadow-sm"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft border border-transparent"
                  }`}
                >
                  <span>Semua Antrean</span>
                  <span className={`px-1.5 py-0.5 rounded font-mono font-bold tabular-nums text-[10px] ${
                    filterTab === 'all' ? "bg-black/15 text-gc-on-accent" : "bg-gc-soft text-gc-muted"
                  }`}>
                    {allBookings.length}
                  </span>
                </button>
                <button
                  onClick={() => setFilterTab('pending')}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-xs font-semibold tracking-wide transition flex items-center gap-1.5 shrink-0 ${
                    filterTab === 'pending'
                      ? "bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/40 shadow-sm"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft border border-transparent"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full bg-gc-postpay ${pendingCount > 0 ? "animate-pulse" : ""}`}></span>
                  <span>Menunggu Verifikasi</span>
                  <span className={`px-1.5 py-0.5 rounded font-mono font-bold tabular-nums text-[10px] ${
                    filterTab === 'pending' ? "bg-gc-postpay/20 text-gc-postpay" : "bg-gc-soft text-gc-muted"
                  }`}>
                    {pendingCount}
                  </span>
                </button>
                <button
                  onClick={() => setFilterTab('active')}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-xs font-semibold tracking-wide transition flex items-center gap-1.5 shrink-0 ${
                    filterTab === 'active'
                      ? "bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/40 shadow-sm"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-soft border border-transparent"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-gc-prepay"></span>
                  <span>Antrean Aktif</span>
                  <span className={`px-1.5 py-0.5 rounded font-mono font-bold tabular-nums text-[10px] ${
                    filterTab === 'active' ? "bg-gc-prepay/20 text-gc-prepay" : "bg-gc-soft text-gc-muted"
                  }`}>
                    {activeCount}
                  </span>
                </button>
              </div>

            </div>

            <div className="relative w-full sm:w-60 xl:w-72">
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari pemain atau PC..."
                className="w-full h-9 sm:h-10 bg-gc-panel border border-gc-line hover:border-gc-line-focus px-3 pl-8 sm:pl-9 rounded-lg text-xs text-gc-ink placeholder:text-gc-muted focus:border-gc-accent outline-none transition"
              />
              <Search size={14} className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-gc-muted" />
            </div>
          </div>

          {/* Desktop Card-Rows View */}
          <div className="hidden lg:block overflow-visible min-h-[520px] pb-44">
            <table className="w-full min-w-[1020px] text-left text-xs whitespace-nowrap border-separate border-spacing-y-3">
              <thead>
                <tr className="text-gc-muted text-[11px] xl:text-xs uppercase tracking-wider font-bold">
                  <th className="pb-1 pl-6 pr-4 font-bold text-gc-muted w-[20%]">Target PC</th>
                  <th className="pb-1 px-4 font-bold text-gc-muted w-[15%]">Paket / Tarif</th>
                  <th className="pb-1 px-4 font-bold text-gc-muted w-[15%]">Pemain</th>
                  <th className="pb-1 px-4 font-bold text-gc-muted w-[14%]">Status Booking</th>
                  <th className="pb-1 px-4 font-bold text-gc-muted w-[11%]">Waktu Booking</th>
                  <th className="pb-1 px-4 font-bold text-gc-muted w-[12%]">Jam Main</th>
                  <th className="pb-1 pr-6 pl-4 text-right font-bold text-gc-muted w-[13%]">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.map((b) => renderBookingRow(b))}

                {filteredBookings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-14 text-center bg-gc-panel rounded-2xl border border-gc-line">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <img
                          src="/gcnet/images/empty/empty-select-pc.png"
                          alt="Tidak ada data antrean"
                          width={96}
                          height={96}
                          className="w-24 h-24 object-contain"
                        />
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-gc-ink">Belum ada antrean booking</p>
                          <p className="text-xs text-gc-muted">Tekan F2 atau klik Tambah Booking untuk mencatat pemain baru.</p>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Advanced Mobile Cards View */}
          <div className="lg:hidden flex flex-col gap-4">
            {filteredBookings.map((b) => renderMobileCard(b))}

            {filteredBookings.length === 0 && (
              <div className="p-8 text-center bg-gc-panel border border-gc-line rounded-xl flex flex-col items-center justify-center gap-3">
                <img
                  src="/gcnet/images/empty/empty-select-pc.png"
                  alt="Tidak ada data antrean"
                  width={96}
                  height={96}
                  className="w-24 h-24 object-contain"
                />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-gc-ink">Belum ada antrean booking</p>
                  <p className="text-xs text-gc-muted">Klik Tambah Booking untuk mencatat pemain baru.</p>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Modal Manual Booking / Edit */}
        <AnimatePresence>
          {showManual && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowManual(false);
                setEditBookingId(null);
              }}
              className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={editBookingId ? "Ubah Data Booking" : "Booking Kasir Langsung"}
                initial={{ scale: 0.97, opacity: 0, y: 8 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.97, opacity: 0, y: 8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onClick={e => e.stopPropagation()}
                className="bg-gc-panel border border-gc-line w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gc-line">
                  <h2 className="text-base font-bold tracking-tight text-gc-ink">
                    {editBookingId ? "Ubah Booking" : "Booking Kasir"}
                  </h2>
                  <button
                    type="button"
                    aria-label="Tutup modal"
                    onClick={() => {
                      setShowManual(false);
                      setEditBookingId(null);
                    }}
                    className="text-gc-muted hover:text-gc-ink p-1.5 rounded-lg hover:bg-gc-soft transition focus-visible:outline-2 focus-visible:outline-gc-marka focus-visible:outline-offset-2"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Modal Body */}
                <div className="px-6 py-5 overflow-y-auto space-y-5 custom-scrollbar">
                  {/* Baris 1: Nama Pemain, Unit PC, & Waktu Mulai */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Nama Pemain */}
                    <div>
                      <label className="block text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em] mb-2">
                        Nama Pemain
                      </label>
                      <input
                        ref={playerInputRef}
                        type="text"
                        value={manualData.playerName}
                        onChange={e => setManualData({ ...manualData, playerName: e.target.value })}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === "Tab") {
                            e.preventDefault();
                            if (!manualData.playerName.trim()) {
                              const nextNum = getNextUserNum();
                              setManualData(prev => ({ ...prev, playerName: `User ${nextNum}` }));
                            }
                            setTimeout(() => {
                              pcInputRef.current?.focus();
                            }, 10);
                          }
                        }}
                        placeholder={`Kosongkan untuk User ${getNextUserNum()}`}
                        className="w-full h-10 bg-gc-soft border border-gc-line hover:border-gc-line-focus px-3 rounded-lg text-base sm:text-sm text-gc-ink placeholder:text-gc-muted focus-visible:outline-none focus-visible:border-gc-accent focus-visible:ring-2 focus-visible:ring-gc-accent/25 transition"
                      />
                    </div>

                    {/* Unit PC */}
                    <div className="relative">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                          Unit PC
                        </label>
                        {manualData.pcId && (
                          <span className="text-[11px] text-gc-accent font-semibold flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            {manualData.searchPc}
                          </span>
                        )}
                      </div>
                      <input
                        ref={pcInputRef}
                        type="text"
                        value={manualData.searchPc}
                        onChange={e => {
                          const val = e.target.value;
                          const cleanVal = val.toLowerCase().trim();
                          const matched = db?.pcs?.find(p => p.name.toLowerCase() === cleanVal || p.id.toLowerCase() === cleanVal);
                          if (matched) {
                            setManualData({ ...manualData, searchPc: matched.name, pcId: matched.id });
                          } else {
                            const partials = (db?.pcs || []).filter(p => p.name.toLowerCase().includes(cleanVal) || p.id.toLowerCase().includes(cleanVal));
                            setManualData({ ...manualData, searchPc: val, pcId: partials.length === 1 ? partials[0].id : "" });
                          }
                          setShowPcList(true);
                        }}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === "Tab") {
                            e.preventDefault();
                            const cleanVal = manualData.searchPc.toLowerCase().trim();
                            const matches = (db?.pcs || []).filter(p => p.name.toLowerCase().includes(cleanVal) || p.id.toLowerCase().includes(cleanVal));
                            if (matches.length > 0) {
                              setManualData({ ...manualData, searchPc: matches[0].name, pcId: matches[0].id });
                            }
                            setShowPcList(false);
                            setTimeout(() => {
                              paketInputRef.current?.focus();
                            }, 10);
                          }
                        }}
                        onFocus={() => setShowPcList(true)}
                        placeholder="Ketik nama PC..."
                        className="w-full h-10 bg-gc-soft border border-gc-line hover:border-gc-line-focus px-3 rounded-lg text-base sm:text-sm text-gc-ink placeholder:text-gc-muted focus-visible:outline-none focus-visible:border-gc-accent focus-visible:ring-2 focus-visible:ring-gc-accent/25 transition"
                      />
                      {showPcList && (
                        <div className="absolute z-[150] left-0 right-0 top-full mt-1.5 bg-gc-panel border border-gc-line max-h-52 overflow-y-auto rounded-xl shadow-xl divide-y divide-gc-line custom-scrollbar">
                          {db?.pcs?.filter(p => p.name.toLowerCase().includes(manualData.searchPc.toLowerCase()) || p.id.toLowerCase().includes(manualData.searchPc.toLowerCase())).map(pc => {
                            const isOccupied = pc.status === "occupied" || (pc.expected_empty_time && new Date(pc.expected_empty_time).getTime() > Date.now());
                            const isSelected = manualData.pcId === pc.id || manualData.searchPc.toLowerCase() === pc.name.toLowerCase();
                            return (
                              <button
                                key={pc.id}
                                type="button"
                                onClick={() => {
                                  setManualData({ ...manualData, pcId: pc.id, searchPc: pc.name });
                                  setShowPcList(false);
                                  paketInputRef.current?.focus();
                                }}
                                className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between transition hover:bg-gc-soft ${
                                  isSelected ? "bg-gc-accent/10 text-gc-accent font-bold" : "text-gc-ink"
                                }`}
                              >
                                <span className="font-semibold text-sm">{pc.name}</span>
                                <span className={`text-[11px] px-2 py-0.5 rounded font-semibold ${
                                  isOccupied ? "bg-gc-postpay-fill text-gc-postpay" : "bg-gc-prepay-fill text-gc-prepay"
                                }`}>
                                  {isOccupied ? "Dipakai" : "Kosong"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Baris 2: Waktu Mulai (ringkas, tanpa card berlapis) */}
                  {(() => {
                    const chosenPkt = db?.pakets?.find(p => p.id === selectedPaket);
                    const isFixedPkt = Boolean(chosenPkt?.fixed_start_time);

                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <label className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                          Waktu Mulai
                        </label>

                        {isFixedPkt ? (
                          <div className="inline-flex items-center gap-2 text-xs text-gc-ink bg-gc-soft border border-gc-line px-3 py-2 rounded-lg">
                            <Moon size={13} className="text-gc-muted" />
                            <span>Jadwal otomatis</span>
                            <span className="font-mono font-bold tabular-nums text-gc-accent">
                              {chosenPkt?.fixed_start_time} - {chosenPkt?.fixed_end_time} WIB
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex p-1 rounded-lg bg-gc-soft border border-gc-line">
                              <button
                                type="button"
                                onClick={() => setManualIsScheduled(false)}
                                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                                  !manualIsScheduled
                                    ? "bg-gc-accent text-gc-on-accent shadow-sm"
                                    : "text-gc-muted hover:text-gc-ink border border-transparent"
                                }`}
                              >
                                <Zap size={13} />
                                <span>Langsung</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setManualIsScheduled(true);
                                  if (!manualScheduleTime) setManualScheduleTime(getDefaultScheduleTime());
                                }}
                                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                                  manualIsScheduled
                                    ? "bg-gc-accent text-gc-on-accent shadow-sm"
                                    : "text-gc-muted hover:text-gc-ink border border-transparent"
                                }`}
                              >
                                <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={13} />
                                <span>Jam Tertentu</span>
                              </button>
                            </div>

                            {manualIsScheduled && (
                              <input
                                type="time"
                                aria-label="Jam mulai"
                                value={manualScheduleTime || getDefaultScheduleTime()}
                                onChange={e => setManualScheduleTime(e.target.value)}
                                className="h-9 bg-gc-soft border border-gc-line focus-visible:outline-none focus-visible:border-gc-accent text-gc-ink font-mono tabular-nums text-sm font-bold px-3 rounded-lg transition"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Baris 3: Pilihan Paket Billing */}
                  {(() => {
                    const query = searchPaket.toLowerCase().trim();
                    const parsedPrice = parseInt(query.replace(/\D/g, '')) || 0;

                    const rawList = (db?.pakets || []).filter(p => !p.is_custom).map(pkg => ({
                      ...pkg,
                      meta: getPaketMeta(pkg)
                    }));

                    let customItem: any = null;
                    if (query && parsedPrice >= 3000 && !rawList.some(p => p.price === parsedPrice)) {
                      const calcMins = Math.floor((parsedPrice / 4000) * 60);
                      const h = Math.floor(calcMins / 60);
                      const m = calcMins % 60;
                      const durStr = h > 0 && m > 0 ? `${h} Jam ${m} Menit` : h > 0 ? `${h} Jam` : `${calcMins} Menit`;
                      customItem = {
                        id: `custom-${parsedPrice}`,
                        name: `Custom Rp ${parsedPrice.toLocaleString('id-ID')}`,
                        price: parsedPrice,
                        duration_minutes: calcMins,
                        is_custom: true,
                        meta: {
                          displayName: `Custom Rp ${parsedPrice.toLocaleString('id-ID')}`,
                          category: 'uang_pas' as const,
                          duration: durStr,
                          order: 999
                        }
                      };
                    }

                    const jamGroup = rawList
                      .filter(p => p.meta.category === 'jam')
                      .sort((a, b) => a.meta.order - b.meta.order);

                    const uangPasGroup = rawList
                      .filter(p => p.meta.category === 'uang_pas')
                      .sort((a, b) => a.price - b.price);

                    const spesialGroup = rawList
                      .filter(p => p.meta.category === 'spesial')
                      .sort((a, b) => a.price - b.price);

                    const matchesQuery = (item: any) => {
                      if (!query) return true;
                      return (
                        item.name.toLowerCase().includes(query) ||
                        item.meta.displayName.toLowerCase().includes(query) ||
                        item.price.toString().includes(query) ||
                        (item.duration_minutes && item.duration_minutes.toString().includes(query)) ||
                        (item.fixed_start_time && item.fixed_start_time.includes(query))
                      );
                    };

                    const filteredJam = jamGroup.filter(matchesQuery);
                    const filteredUangPas = uangPasGroup.filter(matchesQuery);
                    const filteredSpesial = spesialGroup.filter(matchesQuery);

                    const keyboardList: any[] = [];
                    if (customItem) keyboardList.push(customItem);
                    keyboardList.push(...filteredJam);
                    keyboardList.push(...filteredUangPas);
                    keyboardList.push(...filteredSpesial);

                    const renderTile = (pkg: any) => {
                      const isSelected = selectedPaket === pkg.id;
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => {
                            setSelectedPaket(pkg.id);
                            submitBtnRef.current?.focus();
                          }}
                          className={`px-3.5 py-2.5 rounded-xl border text-left transition flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-gc-marka focus-visible:outline-offset-1 ${
                            isSelected
                              ? "bg-gc-accent/10 border-gc-accent text-gc-ink"
                              : "bg-gc-soft/60 border-gc-line hover:border-gc-line-focus hover:bg-gc-hover/60"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-gc-ink truncate">
                              {pkg.meta.displayName}
                            </div>
                            {pkg.meta.duration && (
                              <div className="text-[11px] text-gc-muted mt-0.5 truncate">
                                {pkg.meta.duration}
                              </div>
                            )}
                          </div>
                          <div className={`text-sm font-mono font-bold tabular-nums shrink-0 ${
                            isSelected ? "text-gc-accent" : "text-gc-ink"
                          }`}>
                            Rp {pkg.price.toLocaleString("id-ID")}
                          </div>
                        </button>
                      );
                    };

                    return (
                      <div className="space-y-3 border-t border-gc-line pt-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <label className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                            Paket Billing
                          </label>
                          <div className="relative w-full sm:w-72">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
                            <input
                              ref={paketInputRef}
                              type="text"
                              value={searchPaket}
                              onChange={e => {
                                const val = e.target.value;
                                setSearchPaket(val);
                                const q = val.toLowerCase().trim();
                                if (!q) {
                                  setSelectedPaket(null);
                                  return;
                                }
                                const parsed = parseInt(q.replace(/\D/g, '')) || 0;
                                const matches = rawList.filter(p =>
                                  p.name.toLowerCase().includes(q) ||
                                  p.meta.displayName.toLowerCase().includes(q) ||
                                  p.price.toString().includes(q)
                                );

                                if (matches.length > 0) {
                                  setSelectedPaket(matches[0].id);
                                } else if (parsed >= 3000) {
                                  setSelectedPaket(`custom-${parsed}`);
                                } else {
                                  setSelectedPaket(null);
                                }
                              }}
                              onKeyDown={e => {
                                if (e.key === "ArrowDown") {
                                  e.preventDefault();
                                  const idx = keyboardList.findIndex(p => p.id === selectedPaket);
                                  const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, keyboardList.length - 1);
                                  if (keyboardList[nextIdx]) {
                                    setSelectedPaket(keyboardList[nextIdx].id);
                                  }
                                } else if (e.key === "ArrowUp") {
                                  e.preventDefault();
                                  const idx = keyboardList.findIndex(p => p.id === selectedPaket);
                                  if (idx > 0) {
                                    setSelectedPaket(keyboardList[idx - 1].id);
                                  }
                                } else if (e.key === "Enter") {
                                  e.preventDefault();
                                  // Jika belum ngetik & belum pilih paket, jangan loncat fokus (cegah salah Enter 3x jadi lost)
                                  if (!selectedPaket && !searchPaket.trim()) {
                                    return;
                                  }
                                  if (!selectedPaket && keyboardList.length > 0) {
                                    setSelectedPaket(keyboardList[0].id);
                                  }
                                  setTimeout(() => {
                                    if (!manualData.pcId && !manualData.searchPc.trim()) {
                                      pcInputRef.current?.focus();
                                    } else {
                                      submitBtnRef.current?.focus();
                                    }
                                  }, 10);
                                } else if (e.key === "Tab" && !e.shiftKey) {
                                  if (selectedPaket && (manualData.pcId || manualData.searchPc.trim())) {
                                    e.preventDefault();
                                    submitBtnRef.current?.focus();
                                  }
                                }
                              }}
                              placeholder="Cari paket atau ketik nominal..."
                              className="w-full h-9 bg-gc-soft border border-gc-line hover:border-gc-line-focus pl-8 pr-8 rounded-lg text-base sm:text-xs text-gc-ink placeholder:text-gc-muted focus-visible:outline-none focus-visible:border-gc-accent focus-visible:ring-2 focus-visible:ring-gc-accent/25 transition"
                            />
                            {searchPaket && (
                              <button
                                type="button"
                                aria-label="Hapus pencarian"
                                onClick={() => setSearchPaket("")}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink p-1"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* List Paket Terkelompok */}
                        <div className="max-h-[280px] overflow-y-auto space-y-4 pr-1 custom-scrollbar">
                          {keyboardList.length === 0 ? (
                            <div className="py-8 text-center bg-gc-soft/60 border border-gc-line rounded-xl">
                              <p className="text-xs text-gc-ink font-medium">Tidak ada paket yang cocok.</p>
                              <p className="text-[11px] text-gc-muted mt-1">Ketik nominal minimal 3000 untuk buat paket custom.</p>
                            </div>
                          ) : (
                            <>
                              {customItem && (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-gc-accent uppercase tracking-[0.06em]">
                                    Nominal Custom
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {renderTile(customItem)}
                                  </div>
                                </div>
                              )}

                              {filteredJam.length > 0 && (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                                    Reguler
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {filteredJam.map(renderTile)}
                                  </div>
                                </div>
                              )}

                              {filteredUangPas.length > 0 && (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                                    Uang Pas
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {filteredUangPas.map(renderTile)}
                                  </div>
                                </div>
                              )}

                              {filteredSpesial.length > 0 && (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-gc-muted uppercase tracking-[0.06em]">
                                    Paket Spesial
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {filteredSpesial.map(renderTile)}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Modal Footer */}
                {(() => {
                  const selectedPaketObj = (db?.pakets || []).find(p => p.id === selectedPaket) || (
                    selectedPaket?.startsWith("custom-") ? {
                      id: selectedPaket,
                      name: `Custom Rp ${parseInt(selectedPaket.replace("custom-", "")).toLocaleString("id-ID")}`,
                      price: parseInt(selectedPaket.replace("custom-", "")),
                      is_custom: true
                    } : null
                  );
                  const selectedPaketMeta = selectedPaketObj ? getPaketMeta(selectedPaketObj) : null;

                  return (
                    <div className="px-6 py-4 border-t border-gc-line bg-gc-soft/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        {selectedPaketObj ? (
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-sm font-bold text-gc-ink">
                              {selectedPaketMeta?.displayName || selectedPaketObj.name}
                            </span>
                            <span className="text-sm font-mono font-bold text-gc-accent tabular-nums">
                              Rp {selectedPaketObj.price.toLocaleString("id-ID")}
                            </span>
                            <span className="text-xs text-gc-muted">
                              {manualData.searchPc ? `PC ${manualData.searchPc}` : "PC belum dipilih"}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-gc-muted">
                            Pilih paket untuk lanjut
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setShowManual(false);
                            setEditBookingId(null);
                          }}
                          className="h-10 px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-hover hover:border-gc-line-focus text-xs font-bold text-gc-ink transition active:scale-[0.98]"
                        >
                          Batal
                        </button>
                        <button
                          ref={submitBtnRef}
                          type="button"
                          onClick={handleManualSubmit}
                          onKeyDown={e => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleManualSubmit();
                            } else if (e.key === "Backspace" || e.key === "ArrowUp" || e.key === "ArrowDown") {
                              e.preventDefault();
                              paketInputRef.current?.focus();
                            } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                              e.preventDefault();
                              setSearchPaket(e.key);
                              paketInputRef.current?.focus();
                            }
                          }}
                          disabled={loadingId === 'manual-loading' || (!selectedPaket && !manualData.searchPc)}
                          className="h-10 px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover disabled:opacity-40 disabled:hover:bg-gc-accent text-gc-on-accent font-bold text-xs transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:ring-offset-2 focus-visible:ring-offset-gc-panel flex items-center gap-2"
                        >
                          {loadingId === 'manual-loading' ? (
                            <>
                              <RotateCw size={14} className="animate-spin" />
                              <span>Menyimpan...</span>
                            </>
                          ) : (
                            <span>{editBookingId ? 'Simpan Perubahan' : 'Simpan & Main'}</span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </motion.div>
            </motion.div>
          )}

        </AnimatePresence>

        {/* Custom Confirm Modal Mengikuti Design System Polished */}
        <AnimatePresence>
          {confirmState.isOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
              onClick={closeConfirm}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0, y: 10 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 10 }}
                transition={{ type: "spring", stiffness: 350, damping: 28 }}
                onClick={e => e.stopPropagation()}
                className="bg-gc-panel border border-gc-line rounded-xl p-4 sm:p-5 max-w-[360px] w-full shadow-2xl space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      confirmState.confirmVariant === 'danger'
                        ? 'bg-gc-red-soft border border-gc-red/35 text-gc-red'
                        : 'bg-gc-accent/10 border border-gc-accent/30 text-gc-accent'
                    }`}>
                      {confirmState.confirmVariant === 'danger' ? (
                        <AlertTriangle size={15} />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                    </div>
                    <div className="min-w-0">
                      {confirmState.subtitle && (
                        <span className="text-[9px] font-bold tracking-wider text-gc-accent uppercase bg-gc-accent/10 border border-gc-accent/25 px-2 py-0.5 rounded inline-block mb-1">
                          {confirmState.subtitle}
                        </span>
                      )}
                      <h3 className="text-xs sm:text-sm font-bold text-gc-ink uppercase tracking-tight leading-snug">
                        {confirmState.title}
                      </h3>
                    </div>
                  </div>
                  <button
                    onClick={closeConfirm}
                    className="w-6 h-6 rounded-md bg-gc-soft hover:bg-gc-hover text-gc-muted hover:text-gc-ink border border-gc-line flex items-center justify-center transition shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div className="p-2.5 rounded-lg bg-gc-soft/70 border border-gc-line text-xs text-gc-ink leading-relaxed">
                  {confirmState.description}
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-gc-line">
                  <div className="flex items-center gap-1.5 text-[9px] text-gc-muted">
                    <span className="flex items-center gap-1"><kbd className="px-1 py-0.5 bg-gc-soft border border-gc-line rounded font-mono font-semibold text-gc-ink">Enter</kbd> Ya</span>
                    <span className="flex items-center gap-1"><kbd className="px-1 py-0.5 bg-gc-soft border border-gc-line rounded font-mono font-semibold text-gc-ink">Esc</kbd> Batal</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={closeConfirm}
                      className="h-8 px-3 bg-gc-soft border border-gc-line hover:bg-gc-hover rounded-lg text-xs font-bold uppercase text-gc-ink transition"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => {
                        const action = confirmState.onConfirm;
                        closeConfirm();
                        action();
                      }}
                      className={`h-8 px-3.5 rounded-lg text-xs font-bold uppercase transition focus:ring-2 focus:outline-none shadow-sm ${
                        confirmState.confirmVariant === 'danger'
                          ? 'bg-gc-red hover:opacity-90 text-white focus:ring-gc-red/40'
                          : 'bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent focus:ring-gc-marka'
                      }`}
                    >
                      {confirmState.confirmLabel}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modal Preview Bukti Pembayaran Online (Struk PNG Resmi) */}
        <AnimatePresence>
          {receiptModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={() => setReceiptModal(null)}
              className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="receipt-modal-title"
                className="w-full max-w-md rounded-2xl bg-gc-panel border border-gc-line shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
              >
                <div className="px-4 py-3.5 border-b border-gc-line flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay flex items-center justify-center shrink-0">
                      <Receipt size={16} />
                    </div>
                    <div className="min-w-0">
                      <h3 id="receipt-modal-title" className="text-sm font-extrabold text-gc-ink truncate">
                        Bukti Bayar {receiptModal.id}
                      </h3>
                      <p className="text-[11px] text-gc-muted truncate">
                        {receiptModal.playerName} · {receiptModal.pcName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptModal(null)}
                    aria-label="Tutup modal bukti bayar"
                    className="w-8 h-8 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-muted hover:text-gc-ink flex items-center justify-center transition shrink-0"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="p-4 bg-gc-soft/60 overflow-y-auto flex flex-col items-center justify-center min-h-[280px]">
                  {!receiptImgLoaded && !receiptImgError && (
                    <div className="w-full max-w-[340px] aspect-[3/4] rounded-xl bg-gc-panel border border-gc-line animate-pulse flex flex-col items-center justify-center gap-2 text-gc-muted">
                      <Receipt size={24} className="opacity-40" />
                      <span className="text-xs font-semibold">Memuat struk resmi...</span>
                    </div>
                  )}
                  {receiptImgError ? (
                    <div role="alert" className="w-full p-4 rounded-xl bg-gc-red-soft border border-gc-red/30 text-center space-y-1.5">
                      <p className="text-xs font-bold text-gc-red">Struk belum bisa dimuat</p>
                      <p className="text-[11px] text-gc-muted">Coba cek langsung di halaman Bukti Bayar Midtrans.</p>
                    </div>
                  ) : (
                    <img
                      src={`/api/bookings/${receiptModal.id}/receipt`}
                      alt={`Bukti pembayaran ${receiptModal.id}`}
                      onLoad={() => setReceiptImgLoaded(true)}
                      onError={() => setReceiptImgError(true)}
                      className={`w-full max-w-[360px] rounded-xl border border-gc-line shadow-sm ${receiptImgLoaded ? "block" : "hidden"}`}
                    />
                  )}
                </div>

                <div className="px-4 py-3 border-t border-gc-line bg-gc-panel flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href="/admin/pembayaran"
                    className="h-9 px-3 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <ExternalLink size={13} /> Cek Midtrans
                  </Link>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/bookings/${receiptModal.id}/receipt`}
                      download={`bukti-gcnet-${receiptModal.id}.png`}
                      className="h-9 px-3.5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold inline-flex items-center gap-1.5 transition shadow-sm"
                    >
                      <Download size={13} /> Simpan PNG
                    </a>
                    <button
                      type="button"
                      onClick={() => setReceiptModal(null)}
                      className="h-9 px-3 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs font-bold transition"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </PinGuard>
  );
}
