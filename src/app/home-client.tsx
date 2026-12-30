"use client";

import { motion, AnimatePresence, Variants } from "motion/react";
import { Monitor, ArrowRight, CheckCircle2, Sparkles, Clock, Crown, UtensilsCrossed, Ban, Banknote, AlertTriangle, Check, X, Hourglass, Flame, MapPin, ScrollText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import type { DatabaseSchema, PC, Paket } from "@/lib/db";
import { pcWaitMinutes, billingStale, formatCompactWait } from "@/lib/booking-rules";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";
import PCCarousel from "@/components/pc-carousel";
import GameIcons from "@/components/game-icons";
import PriceList from "@/components/price-list";
import DurationCalc from "@/components/duration-calc";
import GcIcon from "@/components/gc-icon";

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08 }
  }
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 26 } }
};

export default function HomeClient({ initialDb = null }: { initialDb?: DatabaseSchema | null }) {
  const router = useRouter();
  const [db, setDb] = useState<DatabaseSchema | null>(initialDb);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [isMobile, setIsMobile] = useState(false);
  const [showTcModal, setShowTcModal] = useState(false);
  const [antreanSearch, setAntreanSearch] = useState("");
  const [antreanCategoryTab, setAntreanCategoryTab] = useState<'all' | 'now' | 'scheduled'>('all');
  const triggeredExpiredPcIds = useRef<Set<string>>(new Set());

  const [memberSession, setMemberSession] = useState<any>(null);
  const [memberProfile, setMemberProfile] = useState<any>(null);

  const isScheduledBooking = useCallback((b: any) => {
    if (b.booking_type === 'scheduled' || b.booking_type === 'slot') return true;
    if (b.scheduled_at) return true;
    if (b.start_time) return true;
    const pkg = db?.pakets?.find(p => p.id === b.paket_id);
    return Boolean(pkg?.fixed_start_time);
  }, [db?.pakets]);

  const getBookingScheduleLabel = useCallback((b: any) => {
    const pkg = db?.pakets?.find(p => p.id === b.paket_id);
    if (pkg?.fixed_start_time && pkg?.fixed_end_time) {
      return `${pkg.fixed_start_time} - ${pkg.fixed_end_time} WIB`;
    }
    const raw = b.start_time || b.scheduled_at;
    if (raw) {
      if (typeof raw === 'string' && raw.includes(':') && !raw.includes('T')) {
        return `Jam ${raw.slice(0, 5)} WIB`;
      }
      try {
        const dt = new Date(raw);
        if (!isNaN(dt.getTime())) {
          return `Jam ${dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')} WIB`;
        }
      } catch (_) {}
    }
    return null;
  }, [db?.pakets]);

  const loadData = async () => {
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setDb(data);
      setLoadError(null);
    } catch {
      setLoadError("Gagal memuat data PC dan antrean. Cek koneksi internet lalu coba lagi.");
    }
  };

  useEffect(() => {
    if (!showTcModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowTcModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showTcModal]);

  useEffect(() => {
    setMounted(true);
    loadData();
    const interval = setInterval(() => { if (!document.hidden) loadData(); }, 30000);

    const timerInterval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);

    const fetchMemberProfile = async (accessToken: string) => {
      try {
        const res = await memberFetch("/api/member/profile", {}, accessToken);
        const data = await res.json();
        if (res.ok && data.member) {
          setMemberProfile(data.member);
        }
      } catch (_) {}
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setMemberSession(session.user);
        fetchMemberProfile(session.access_token);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setMemberSession(session?.user || null);
      if (session?.user) {
        fetchMemberProfile(session.access_token);
      } else {
        setMemberProfile(null);
      }
    });

    const channel = supabase
      .channel('public:gc-booking-home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pcs' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        loadData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      subscription.unsubscribe();
      clearInterval(interval);
      clearInterval(timerInterval);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    if (!db?.pcs) return;
    db.pcs.forEach((pc: PC) => {
      if (pc.expected_empty_time) {
        const expTime = new Date(pc.expected_empty_time).getTime();
        if (expTime <= now && now - expTime < 15000 && !triggeredExpiredPcIds.current.has(pc.id)) {
          triggeredExpiredPcIds.current.add(pc.id);
          try {
            const audio = new Audio("/sounds/timer-alarm-10s.wav");
            audio.volume = 0.6;
            audio.play().catch(() => {});
          } catch (_) {}
        }
      }
    });
  }, [now, db?.pcs]);

  // Hitungannya sama dengan kotak unit PC: yang maintenance tidak dihitung kosong maupun dipakai.
  const pcWaits = (db?.pcs || []).map((pc) => pcWaitMinutes(pc, db?.bookings || [], db?.pakets || []));
  const freeCount = pcWaits.filter((wait) => wait === 0).length;
  const bookedPcsCount = pcWaits.filter((wait) => wait !== null && wait > 0).length;

  const allAntreanBookings = useMemo(() => {
    if (!db?.bookings) return [];
    return db.bookings.filter((b) => {
      const pc = db.pcs?.find((p) => p.id === b.pc_id);
      const playerName = b.player_name || "";
      const pcName = pc?.name || b.pc_id || "";
      const search = (antreanSearch || "").toLowerCase();
      return playerName.toLowerCase().includes(search) || pcName.toLowerCase().includes(search);
    });
  }, [db?.bookings, db?.pcs, antreanSearch]);

  const directAntreanCount = useMemo(() => {
    return allAntreanBookings.filter(b => !isScheduledBooking(b)).length;
  }, [allAntreanBookings, isScheduledBooking]);

  const scheduledAntreanCount = useMemo(() => {
    return allAntreanBookings.filter(b => isScheduledBooking(b)).length;
  }, [allAntreanBookings, isScheduledBooking]);

  const filteredBookings = useMemo(() => {
    return allAntreanBookings
      .filter((b) => {
        const isSched = isScheduledBooking(b);
        if (antreanCategoryTab === 'now' && isSched) return false;
        if (antreanCategoryTab === 'scheduled' && !isSched) return false;
        return true;
      })
      .sort((a, b) => {
        const aSched = isScheduledBooking(a);
        const bSched = isScheduledBooking(b);
        if (!aSched && bSched) return -1;
        if (aSched && !bSched) return 1;

        if (aSched && bSched) {
          const aTime = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
          const bTime = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
          if (aTime && bTime && aTime !== bTime) return aTime - bTime;
        }
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
  }, [allAntreanBookings, antreanCategoryTab, isScheduledBooking]);

  const myActiveBooking = useMemo(() => {
    if (!db?.bookings || !memberSession) return null;
    const currentUsername = (memberProfile?.username || memberSession.user_metadata?.username || memberSession.email?.split("@")[0] || "").toLowerCase();
    return db.bookings.find(b => {
      const matchName = (b.player_name || "").trim().toLowerCase() === currentUsername;
      const matchMemberId = (b as any).member_id === memberSession.id;
      return (matchName || matchMemberId) && (b.status === "pending" || b.status === "active");
    }) || null;
  }, [db?.bookings, memberSession, memberProfile]);

  if (!db) {
    if (loadError) {
      return (
        <div className="min-h-[100dvh] bg-gc-bg flex items-center justify-center p-6" role="alert">
          <div className="max-w-md w-full rounded-2xl border border-gc-line bg-gc-panel p-7 text-center space-y-3 shadow-sm">
            <img
              src="/gcnet/images/empty/empty-no-pc.png"
              alt=""
              width={112}
              height={112}
              className="w-28 h-28 mx-auto object-contain"
            />
            <h1 className="text-base font-extrabold text-gc-ink">Gagal memuat portal GC Net</h1>
            <p className="text-sm text-gc-muted">{loadError}</p>
            <button
              type="button"
              onClick={loadData}
              className="mt-2 h-10 px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold transition active:scale-[0.98]"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      );
    }
    return (
      <div suppressHydrationWarning className="min-h-[100dvh] bg-gc-bg p-6 sm:p-10" aria-busy="true" aria-label="Memuat portal GC Net">
        <div className="max-w-6xl mx-auto animate-pulse space-y-6 pt-8">
          <div className="h-10 w-72 bg-gc-soft rounded-xl" />
          <div className="h-5 w-96 max-w-full bg-gc-soft rounded-lg" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
            <div className="md:col-span-2 h-44 bg-gc-panel border border-gc-line rounded-2xl" />
            <div className="h-44 bg-gc-panel border border-gc-line rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative bg-gc-bg text-gc-ink">
      {/* ── Hero Section (Tokyo Light Diorama Kucing Pastel / Tokyo Night Dusk) ── */}
      <section className="relative w-full border-b border-gc-line overflow-hidden pt-6 pb-10 md:pt-12 md:pb-14">
        <div className="absolute inset-0 z-0 pointer-events-none select-none">
          {/* Light Mode Wallpaper: Diorama Kucing Pastel */}
          <img
            src="/gcnet/images/lock-bg.png"
            alt=""
            className="w-full h-full object-cover object-center opacity-45 dark:hidden"
          />
          {/* Dark Mode Wallpaper: Pastel Dusk */}
          <img
            src="/gcnet/images/desktop-bg.png"
            alt=""
            className="w-full h-full object-cover object-center opacity-35 hidden dark:block"
          />
          {/* Soft Readable Scrim */}
          <div className="absolute inset-0 bg-gradient-to-r from-gc-bg via-gc-bg/88 to-gc-bg/55" />
          <div className="absolute inset-0 bg-gradient-to-t from-gc-bg via-transparent to-gc-bg/50" />
        </div>

        <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 lg:gap-10">

          <div className="max-w-xl flex-1 w-full">
            {/* ── Member Personalization Widget ── */}
            {myActiveBooking ? (
              <div className="mb-4 p-3.5 rounded-xl bg-gc-panel/95 border border-gc-accent/35 shadow-sm backdrop-blur-md">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex rounded-full h-2 w-2 bg-gc-prepay" aria-hidden="true" />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-gc-accent">
                      Antrean Aktif Kamu
                    </span>
                    <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-gc-soft text-gc-ink border border-gc-line">
                      {myActiveBooking.id}
                    </span>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    myActiveBooking.status === "active"
                      ? "bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30"
                      : "bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/30"
                  }`}>
                    {myActiveBooking.status === "active" ? "Lagi Main" : "Lunas, Antre"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-base font-extrabold text-gc-ink uppercase tracking-tight block">
                      {db?.pcs?.find(p => p.id === myActiveBooking.pc_id)?.name || myActiveBooking.pc_id}
                    </span>
                    <span className="text-xs text-gc-muted block">
                      {db?.pakets?.find(p => p.id === myActiveBooking.paket_id)?.name || "Paket Warnet"}
                    </span>
                  </div>

                  <Link
                    href={`/booking/${myActiveBooking.id}`}
                    className="px-3 py-1.5 rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs font-bold transition"
                  >
                    Lihat Status →
                  </Link>
                </div>
              </div>
            ) : memberSession ? (
              <div className="mb-4 p-3 rounded-xl bg-gc-panel/95 border border-gc-line backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/gcnet/images/avatars/avatar-cat-1.png"
                    alt=""
                    width={32}
                    height={32}
                    className="w-8 h-8 rounded-full border border-gc-line shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-gc-ink tracking-tight">
                        Halo, @{memberProfile?.username || memberSession.user_metadata?.username || memberSession.email?.split("@")[0]}
                      </span>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-gc-accent bg-gc-soft px-1.5 py-0.5 rounded">
                        Member
                      </span>
                    </div>
                    <span className="text-[11px] text-gc-muted block">
                      Saldo Deposit: <strong className="font-mono text-gc-ink">Rp {(memberProfile?.balance || 0).toLocaleString("id-ID")}</strong>
                    </span>
                  </div>
                </div>

                <Link
                  href="/member"
                  className="px-3 py-1.5 rounded-lg bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs font-bold transition"
                >
                  Profil
                </Link>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <div className="md:hidden flex items-center gap-2 bg-gc-panel/95 border border-gc-line px-3 py-1 rounded-full shadow-2xs">
                  <span className="inline-flex rounded-full h-2 w-2 bg-gc-prepay" aria-hidden="true" />
                  <span className="text-xs font-bold text-gc-ink">
                    {freeCount} PC Kosong
                  </span>
                </div>

                <Link
                  href="/member"
                  className="text-xs font-bold text-gc-muted hover:text-gc-accent transition flex items-center gap-1.5 px-3 py-1 rounded-full bg-gc-panel/95 border border-gc-line hover:border-gc-accent/40 shadow-2xs"
                >
                  <GcIcon src="/gcnet/icons/nav/nav-account.svg" size={13} />
                  <span>Masuk Member</span>
                </Link>
              </div>
            )}

            <motion.h1
              className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-[1.08] text-gc-ink mb-4"
            >
              {freeCount > 0 ? "Ada PC kosong," : "Warnet penuh?"}{" "}
              <span className="text-gc-accent block sm:inline">
                {freeCount > 0 ? "langsung main aja." : "Cek PC yang paling cepat selesai."}
              </span>
            </motion.h1>

            {/* Mobile Compact Live PC Status */}
            <div className="md:hidden flex items-center justify-between p-3 rounded-xl bg-gc-panel/95 border border-gc-line mb-4 shadow-2xs">
              <div className="flex items-center gap-2">
                <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={15} className="text-gc-accent" />
                <span className="text-xs font-extrabold text-gc-ink">Status PC</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <div className="text-gc-muted">
                  Kosong: <span className="text-gc-prepay font-mono font-extrabold tabular-nums">{freeCount}</span>
                </div>
                <span className="text-gc-line">•</span>
                <div className="text-gc-muted">
                  Dipakai: <span className="text-gc-ink font-mono font-extrabold tabular-nums">{bookedPcsCount}</span>
                </div>
              </div>
            </div>

            {/* Kotak Aturan Booking */}
            <div className="bg-gc-panel/95 border border-gc-line p-4 rounded-xl mb-6 max-w-[460px] space-y-2.5 backdrop-blur-sm shadow-2xs">
              {[
                "Lihat sisa waktu tiap PC, pilih yang paling cepat selesai",
                "Giliranmu tercatat setelah pembayaran diterima",
                "Bisa pilih PC atau jam tertentu, tapi pemain yang sudah di warnet didahulukan",
              ].map((rule) => (
                <div key={rule} className="flex items-center gap-2.5 text-xs sm:text-sm text-gc-ink font-medium">
                  <div className="w-5 h-5 rounded-full bg-gc-prepay-fill border border-gc-prepay/30 flex items-center justify-center shrink-0">
                    <Check className="text-gc-prepay" size={11} strokeWidth={3} />
                  </div>
                  <span>{rule}</span>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 items-center">
                <Link
                  href="/booking"
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 sm:px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm transition active:scale-[0.98] shadow-xs group"
                >
                  <span>Booking Sekarang</span>
                  <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5 shrink-0" />
                </Link>

                <Link
                  href="/bayar"
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 bg-gc-panel hover:bg-gc-soft text-gc-ink border border-gc-line hover:border-gc-line-focus rounded-lg font-bold text-sm transition active:scale-[0.98]"
                >
                  <GcIcon src="/gcnet/icons/action/act-qris.svg" size={15} className="text-gc-accent shrink-0" />
                  <span>Lanjut Bayar</span>
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 items-center">
                <button
                  type="button"
                  onClick={() => setShowTcModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-gc-panel/85 hover:bg-gc-soft text-gc-ink border border-gc-line hover:border-gc-line-focus font-bold text-xs transition active:scale-[0.98]"
                >
                  <ScrollText size={14} className="text-gc-accent shrink-0" />
                  <span>Aturan Main</span>
                </button>
                <a
                  href="https://maps.app.goo.gl/8cUKdmQDwXJ4vh9L9"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-gc-panel/85 hover:bg-gc-soft text-gc-ink border border-gc-line hover:border-gc-line-focus font-bold text-xs transition active:scale-[0.98]"
                >
                  <MapPin size={14} className="text-gc-accent shrink-0" />
                  <span>Lokasi Warnet</span>
                </a>
              </div>
            </div>
          </div>

          {/* Live PC Panel (Kanan Hero di Desktop, Full Grid di Mobile) */}
          <div className="flex w-full lg:w-[410px] xl:w-[430px] shrink-0">
            <div className="p-5 w-full bg-gc-panel/95 backdrop-blur-md border border-gc-line rounded-2xl relative shadow-[0_12px_32px_rgba(52,59,88,0.08)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-gc-line">
                <div className="flex items-center gap-2">
                  <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={16} className="text-gc-accent" />
                  <h2 className="text-xs font-extrabold text-gc-ink tracking-wider uppercase">Status PC Live</h2>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gc-prepay-fill border border-gc-prepay/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-gc-prepay" />
                  <span className="text-[11px] font-bold text-gc-prepay uppercase tracking-wide">Live</span>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-gc-line pb-4 mb-4 border-b border-gc-line">
                <div className="pr-3">
                  <span className="block text-[11px] font-bold text-gc-muted">PC Tersedia</span>
                  <span className="mt-1 block font-mono text-2xl font-extrabold text-gc-ink tabular-nums">
                    {freeCount}
                    <span className="text-xs font-sans font-semibold text-gc-muted ml-1">Unit</span>
                  </span>
                </div>
                <div className="pl-4">
                  <span className="block text-[11px] font-bold text-gc-muted">Sedang Dipakai</span>
                  <span className="mt-1 block font-mono text-2xl font-extrabold text-gc-ink tabular-nums">
                    {bookedPcsCount}
                    <span className="text-xs font-sans font-semibold text-gc-muted ml-1">Unit</span>
                  </span>
                </div>
              </div>

              {/* Quick Live PC Seat Grid */}
              {db?.pcs && db.pcs.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-[11px] text-gc-muted mb-2.5">
                    <span className="font-bold uppercase tracking-wider">Pilih Unit PC</span>
                    <span className="text-gc-accent font-bold">PC terpakai juga bisa dibooking</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {db.pcs.slice(0, 12).map((pc) => {
                      const waitMin = pcWaitMinutes(pc, db.bookings || [], db.pakets || []);
                      const isMaint = pc.status === "maintenance" || waitMin === null;
                      const isFree = !isMaint && waitMin === 0;
                      return (
                        <Link
                          key={pc.id}
                          href={isMaint ? "/booking" : `/booking?pc=${encodeURIComponent(pc.id)}`}
                          className={`px-2 py-2 rounded-lg border text-center transition ${
                            isMaint
                              ? "border-gc-red/30 bg-gc-red-soft/60 text-gc-red"
                              : "border-gc-line bg-gc-bg/65 text-gc-ink hover:border-gc-accent hover:bg-gc-soft"
                          }`}
                        >
                          <span className="block font-mono text-[11px] font-extrabold truncate">{pc.name}</span>
                          <span className="mt-0.5 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-gc-muted">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isMaint ? "bg-gc-red" : isFree ? "bg-gc-prepay" : "bg-gc-postpay"
                              }`}
                              aria-hidden="true"
                            />
                            <span className={isMaint ? "text-gc-red" : isFree ? "text-gc-ink/80" : "text-gc-postpay font-mono tabular-nums"}>
                              {isMaint ? "Off" : isFree ? "Kosong" : `${formatCompactWait(waitMin)} lagi`}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Daftar Harga ── */}
      <section id="harga" aria-labelledby="harga-title" className="relative z-20 py-10 md:py-14 border-b border-gc-line bg-gc-bg scroll-mt-16">
        <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6">
          <div className="text-center mb-6 md:mb-8">
            <h2 id="harga-title" className="text-2xl sm:text-3xl font-extrabold text-gc-ink tracking-tight mb-1.5">
              Daftar Harga Paket Billing
            </h2>
            <p className="text-xs sm:text-sm text-gc-muted max-w-lg mx-auto">
              Pilih durasi atau paket yang pas, klik untuk langsung booking.
            </p>
          </div>
          <div className="flex flex-col gap-8">
            <DurationCalc pakets={db.pakets || []} />
            <PriceList pakets={db.pakets || []} isMobile={isMobile} />
          </div>
        </div>
      </section>

      {/* ── Live Antrean & Status Section ── */}
      <motion.section
        id="antrean"
        className="relative z-20 py-10 md:py-14 border-b border-gc-line bg-gc-bg scroll-mt-16"
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-80px" }}
        variants={containerVariants}
      >
        <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 mb-6 pb-4 border-b border-gc-line">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex rounded-full h-2 w-2 bg-gc-prepay" aria-hidden="true" />
                <span className="text-[11px] font-extrabold text-gc-prepay uppercase tracking-wider">Live Monitoring</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-gc-ink tracking-tight">Status Antrean Booking</h2>
              <p className="text-gc-muted text-xs sm:text-sm mt-1 max-w-xl">
                Pantau posisi antrean pemain dan estimasi sisa waktu PC secara langsung.
              </p>
            </div>

            {/* Filter Tabs & Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <div className="flex items-center gap-1 p-1 bg-gc-soft border border-gc-line rounded-lg overflow-x-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setAntreanCategoryTab('all')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition whitespace-nowrap ${
                    antreanCategoryTab === 'all'
                      ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
                  }`}
                >
                  Semua ({allAntreanBookings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAntreanCategoryTab('now')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition whitespace-nowrap ${
                    antreanCategoryTab === 'now'
                      ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
                  }`}
                >
                  Langsung ({directAntreanCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAntreanCategoryTab('scheduled')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition whitespace-nowrap ${
                    antreanCategoryTab === 'scheduled'
                      ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                      : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
                  }`}
                >
                  Jam Tertentu ({scheduledAntreanCount})
                </button>
              </div>

              <input
                type="text"
                placeholder="Cari nama atau PC..."
                aria-label="Cari nama pemain atau nomor PC"
                value={antreanSearch}
                onChange={(e) => setAntreanSearch(e.target.value)}
                className="tactical-input sm:w-56"
              />
            </div>
          </div>

          {/* Cards Grid */}
          {filteredBookings.length === 0 ? (
            <div className="py-10 px-6 rounded-2xl bg-gc-panel border border-gc-line flex flex-col items-center justify-center text-center gap-2">
              <img
                src="/gcnet/images/empty/empty-select-pc.png"
                alt=""
                width={104}
                height={104}
                className="w-24 h-24 object-contain"
              />
              <p className="text-sm font-bold text-gc-ink">Belum ada antrean di daftar ini</p>
              <p className="text-xs text-gc-muted max-w-sm">
                PC lagi santai. Kalau mau langsung amankan tempat, klik Booking Sekarang di atas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBookings.map((b) => {
                const pc = db.pcs?.find((p: PC) => p.id === b.pc_id);
                const pkg = db.pakets?.find((p: Paket) => p.id === b.paket_id);
                const isPending = b.status === "pending";
                const isSched = isScheduledBooking(b);
                const schedLabel = getBookingScheduleLabel(b);

                const pkgTitle = pkg?.name || (b.paket_id?.startsWith('custom-') ? 'Kustom' : 'Tarif Langsung');

                const pcDiff = pc?.expected_empty_time ? new Date(pc.expected_empty_time).getTime() - now : 0;
                const pcHasTimer = Boolean(pc?.expected_empty_time);
                const pcExpired = !isPending && pcHasTimer && pcDiff <= 0;
                const pcWarning = !isPending && pcHasTimer && pcDiff > 0 && pcDiff <= 10 * 60 * 1000;
                const pcMins = Math.max(0, Math.floor(pcDiff / 60000));
                const pcSecs = Math.max(0, Math.floor((pcDiff % 60000) / 1000));

                const rawPc = pc?.name || b.pc_id;
                const pcLabel = rawPc.toUpperCase().startsWith("PC") ? rawPc : `PC ${rawPc}`;

                return (
                  <motion.div
                    key={b.id}
                    variants={itemVariants}
                    className={`p-4 rounded-2xl flex flex-col justify-between gap-3 relative overflow-hidden transition-all duration-150 bg-gc-panel border shadow-2xs ${
                      pcExpired
                        ? "border-gc-red/60 bg-gc-red-soft/40"
                        : pcWarning
                          ? "border-gc-postpay/60 bg-gc-postpay-fill/40"
                          : "border-gc-line hover:border-gc-line-focus"
                    }`}
                  >
                    {/* Baris 1: Pemain & Target PC */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isPending ? (
                          <div className="w-7 h-7 rounded-full bg-gc-postpay-fill border border-gc-postpay/35 flex items-center justify-center shrink-0">
                            <Clock size={13} className="text-gc-postpay" />
                          </div>
                        ) : pcExpired ? (
                          <div className="w-7 h-7 rounded-full bg-gc-red-soft border border-gc-red/35 flex items-center justify-center shrink-0">
                            <Flame size={13} className="text-gc-red" />
                          </div>
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-gc-prepay-fill border border-gc-prepay/35 flex items-center justify-center shrink-0">
                            <CheckCircle2 size={14} className="text-gc-prepay" />
                          </div>
                        )}
                        <span className="font-extrabold text-gc-ink text-sm sm:text-base tracking-tight truncate">
                          {b.player_name}
                        </span>
                      </div>

                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gc-accent text-gc-on-accent font-mono font-bold text-xs shrink-0">
                        <Monitor size={12} />
                        <span>{pcLabel}</span>
                      </div>
                    </div>

                    {/* Baris 2: Paket & Status Bayar */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs text-gc-muted font-semibold truncate">
                          {pkgTitle}
                        </span>
                        <span className="text-gc-line shrink-0">•</span>
                        <span className="text-xs sm:text-sm font-mono font-bold text-gc-ink tabular-nums shrink-0">
                          Rp {(pkg?.price || (b.paket_id?.startsWith('custom-') ? parseInt(b.paket_id.replace('custom-', '')) || 0 : 0)).toLocaleString("id-ID")}
                        </span>
                      </div>

                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        b.payment_status === 'paid'
                          ? 'bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30'
                          : 'bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/30'
                      }`}>
                        {b.payment_status === 'paid' ? (b.payment_method === 'online' ? 'Lunas Online' : 'Lunas Tunai') : 'Belum Bayar'}
                      </span>
                    </div>

                    {/* Baris 3: Status Giliran */}
                    <div className="px-3 py-2 rounded-lg bg-gc-soft/75 border border-gc-line flex items-center justify-between text-xs mt-auto">
                      {isSched ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-ink">
                            <Clock size={13} className="text-gc-muted shrink-0" />
                            <span className="truncate font-semibold">{schedLabel ? `Mulai ${schedLabel}` : 'Sesi Jam Tertentu'}</span>
                          </div>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gc-panel text-gc-ink border border-gc-line shrink-0 ml-2">
                            {isPending ? 'Menunggu OP' : 'Terjadwal'}
                          </span>
                        </>
                      ) : isPending ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-postpay">
                            <Clock size={13} className="shrink-0" />
                            <span className="truncate font-bold">Menunggu Konfirmasi OP</span>
                          </div>
                          <span suppressHydrationWarning className="text-gc-muted text-xs tabular-nums font-mono font-semibold shrink-0 ml-2">
                            {new Date(b.created_at).toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' })} WIB
                          </span>
                        </>
                      ) : pcExpired ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-red">
                            <Flame size={13} className="shrink-0" />
                            <span className="truncate font-bold">Giliran Main Sekarang</span>
                          </div>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gc-red-soft text-gc-red border border-gc-red/30 shrink-0 ml-2">
                            Waktu Habis
                          </span>
                        </>
                      ) : pcWarning ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-postpay">
                            <Clock size={13} className="shrink-0" />
                            <span className="truncate font-bold">Sebentar lagi giliran</span>
                          </div>
                          <span suppressHydrationWarning className="text-xs font-mono font-bold text-gc-postpay tabular-nums shrink-0 ml-2">
                            {pcMins}:{pcSecs.toString().padStart(2, '0')}
                          </span>
                        </>
                      ) : pcHasTimer && pcMins > 0 ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-ink">
                            <Hourglass size={13} className="text-gc-accent shrink-0" />
                            <span className="truncate font-semibold">Antre di PC ini</span>
                          </div>
                          <span suppressHydrationWarning className="text-gc-accent font-mono font-bold tabular-nums shrink-0 ml-2">
                            ~{formatCompactWait(pcMins)}
                          </span>
                        </>
                      ) : billingStale(db.settings?.pc_synced_at, now) ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-ink">
                            <Hourglass size={13} className="text-gc-muted shrink-0" />
                            <span className="truncate font-semibold">Menunggu giliran {pcLabel}</span>
                          </div>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gc-panel text-gc-muted border border-gc-line shrink-0 ml-2">
                            Antre
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 text-gc-prepay">
                            <CheckCircle2 size={13} className="shrink-0" />
                            <span className="truncate font-bold">{pcLabel} sudah kosong, siap masuk</span>
                          </div>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/25 shrink-0 ml-2">
                            Bisa Masuk
                          </span>
                        </>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </motion.section>

      {/* Fitur member jalan lewat Hub di warnet, jadi hanya tampil kalau Hub tersambung. */}
      {db.settings?.hub_active && (
        <section aria-labelledby="member-title" className="relative z-20 py-10 md:py-14 border-b border-gc-line bg-gc-bg">
          <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6">
            <div className="text-center mb-6 md:mb-8">
              <h2 id="member-title" className="text-2xl sm:text-3xl font-extrabold text-gc-ink tracking-tight mb-1.5">
                Satu akun untuk web dan PC
              </h2>
              <p className="text-xs sm:text-sm text-gc-muted max-w-lg mx-auto">
                Daftar member sekali, lalu pakai akunnya untuk main di warnet.
              </p>
            </div>
            <ul className="grid gap-x-8 gap-y-5 md:grid-cols-3">
              {[
                { icon: Monitor, title: "Login langsung di PC", body: "Buat password PC di web, lalu masuk dengan akunmu di PC mana pun yang kosong." },
                { icon: Clock, title: "Sisa waktu tersimpan", body: "Beli paket dari layar PC. Sisa waktunya tetap ada di akun selama paket masih berlaku." },
                { icon: UtensilsCrossed, title: "Pesan jajanan dari kursi", body: "Pilih menu di layar PC, bayar QRIS atau tunai, operator yang menyiapkan." },
              ].map((item) => (
                <li key={item.title} className="flex gap-3">
                  <item.icon size={20} className="text-gc-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-extrabold text-gc-ink">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-gc-muted leading-relaxed mt-1">{item.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-7 text-center">
              <Link
                href="/member"
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-sm font-bold text-gc-ink transition"
              >
                {memberSession ? "Buka Akun Member" : "Daftar atau Masuk Member"} <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── Spesifikasi PC Section ── */}
      <section
        id="showcase"
        className="relative z-20 py-12 md:py-16 flex flex-col justify-center overflow-hidden bg-gc-bg"
      >
        <div className="max-w-[1280px] w-full mx-auto relative z-10">
          <div className="text-center mb-8 px-4">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-gc-ink tracking-tight">Spesifikasi PC</h2>
            <p className="text-gc-muted text-xs sm:text-sm mt-1.5 max-w-lg mx-auto">
              Cek spek tiap unit sebelum pilih kursi.
            </p>
            <div className="mt-3.5">
              <Link
                href="/specs"
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink transition"
              >
                Lihat Semua Spek <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          {mounted && (
            <PCCarousel
              pcs={db.pcs || []}
              waits={Object.fromEntries((db.pcs || []).map((pc) => [pc.id, pcWaitMinutes(pc, db.bookings || [], db.pakets || [], now)]))}
              stale={billingStale(db.settings?.pc_synced_at, now)}
              onSelectPc={(pcId) => router.push(`/booking?pc=${encodeURIComponent(pcId)}`)}
            />
          )}

          <div className="mt-10 px-4 flex flex-wrap justify-center gap-4 md:gap-8">
            <GameIcons isMobile={isMobile} />
          </div>
        </div>
      </section>

      {/* ── Terms & Conditions Modal ── */}
      <AnimatePresence>
        {showTcModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tc-modal-title"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          >
            <div className="absolute inset-0 bg-[#343b58]/40 dark:bg-black/70 backdrop-blur-sm cursor-pointer" onClick={() => setShowTcModal(false)} />

            <motion.div
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full max-w-2xl rounded-2xl bg-gc-panel border border-gc-line shadow-2xl overflow-hidden"
            >
              <div className="relative z-10 p-6 md:p-7 flex flex-col max-h-[82vh]">
                <div className="flex justify-between items-center border-b border-gc-line pb-4 mb-5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/gcnet/brand/logo-mark.svg"
                      alt=""
                      width={28}
                      height={28}
                      className="w-7 h-7 shrink-0"
                    />
                    <h2 id="tc-modal-title" className="text-lg sm:text-xl font-extrabold text-gc-ink tracking-tight">
                      Peraturan GC Net
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup peraturan"
                    onClick={() => setShowTcModal(false)}
                    className="text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition-colors p-1.5 rounded-lg"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto pr-2 custom-card-scrollbar text-sm text-gc-muted space-y-3">
                  {[
                    { icon: Clock, title: "Ketepatan Waktu", body: "Batas toleransi kedatangan adalah 5 menit. Jika lewat, durasi billing otomatis berjalan atau unit PC dialihkan ke antrean berikutnya." },
                    { icon: Crown, title: "Prioritas Antrean", body: "Booking online digunakan untuk mengantre PC. Pelanggan yang datang langsung tetap dilayani jika unit kosong. Booking jam atau PC tertentu tidak dijamin: kalau PC masih dipakai saat jamnya tiba, kamu menunggu sampai pemain itu selesai." },
                    { icon: UtensilsCrossed, title: "Makanan & Minuman", body: "Dilarang membawa makanan atau minuman dari luar yang berisiko mengotori meja dan perangkat PC. Snack dan minuman dingin tersedia di meja kasir." },
                    { icon: Ban, title: "Area Bebas Asap", body: "Seluruh ruangan PC ber-AC bebas asap rokok dan vape. Silakan gunakan area luar yang sudah disediakan." },
                    { icon: Banknote, title: "Kebijakan Refund", body: "Paket booking atau durasi billing yang sudah berjalan tidak dapat dibatalkan atau di-refund. Pastikan pilihan PC dan paket billing sudah sesuai sebelum bayar. Kalau PC yang dibooking belum bisa dipakai dan kamu tidak mau menunggu, uang kembali penuh." },
                    { icon: AlertTriangle, title: "Fair Play & Keamanan", body: "Dilarang menggunakan cheat, software berbahaya, atau membuka situs terlarang. Pelanggaran akan menyebabkan sesi dihentikan seketika." },
                    { icon: Sparkles, title: "Kebersihan Meja", body: "Harap menjaga kebersihan area meja dan membuang sampah pada tempatnya setelah selesai bermain." },
                    { icon: Monitor, title: "Instalasi Game", body: "Dilarang menginstal software tanpa izin. Jika membutuhkan update atau request game baru, hubungi operator yang bertugas." },
                  ].map((item) => (
                    <div key={item.title} className="p-4 bg-gc-soft/65 border border-gc-line rounded-xl">
                      <h3 className="text-gc-ink font-extrabold mb-1.5 flex items-center gap-2 text-sm">
                        <item.icon size={17} className="text-gc-accent shrink-0" />
                        <span>{item.title}</span>
                      </h3>
                      <p className="text-xs sm:text-sm leading-relaxed">{item.body}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-5 pt-4 border-t border-gc-line flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowTcModal(false)}
                    className="h-10 px-6 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm rounded-lg transition active:scale-[0.98]"
                  >
                    Saya Mengerti
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
