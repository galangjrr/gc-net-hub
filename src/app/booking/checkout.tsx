"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, RotateCw, Sparkles } from "lucide-react";
import GcIcon from "@/components/gc-icon";
import type { DatabaseSchema, Paket } from "@/lib/db";
import { customPaketFor, BOOKING_MIN_PRICE, CUSTOM_MIN_PRICE, CUSTOM_MAX_PRICE, paketGroupOf as groupOf, groupPakets, durationLabel, rupiah, type PaketGroup as Group } from "@/lib/paket";
import { pcWaitMinutes, billingStale, waitLabel, inQueue, formatCompactWait } from "@/lib/booking-rules";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";

type Db = Pick<DatabaseSchema, "pcs" | "pakets" | "bookings"> & { syncedAt?: string | null };
const ONLINE_ENABLED = Boolean(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);
const DRAFT_KEY = "gc-booking-draft-v1";
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

const POPULAR_DURATIONS_MIN = new Set([120, 180]);

function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function ShopeeCornerCheck() {
  return (
    <span
      className="pointer-events-none absolute bottom-0 right-0 w-6 h-6 overflow-hidden animate-gc-check"
      aria-hidden="true"
    >
      <span className="absolute bottom-0 right-0 w-0 h-0 border-b-[24px] border-l-[24px] border-b-gc-accent border-l-transparent" />
      <Check size={10} strokeWidth={3.5} className="absolute bottom-[2px] right-[2px] text-gc-on-accent" />
    </span>
  );
}

/** Today or tomorrow at HH:MM local time, as ISO. */
function scheduleAtIso(hhmm: string, day: "today" | "tomorrow" = "today"): string {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  if (day === "tomorrow") d.setDate(d.getDate() + 1);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toISOString();
}

type FixedScheduleStatus = "active_now" | "upcoming_today" | "tomorrow";

type FixedScheduleInfo = {
  status: FixedScheduleStatus;
  startHHMM: string;
  endHHMM: string | null;
  minutesUntilStart: number | null;
  summaryText: string;
  titleText: string;
  detailText: string;
  scheduledAtIso: string;
};

function formatWaitDiff(mins: number): string {
  if (mins <= 1) return "1 menit lagi";
  if (mins < 60) return `${mins} menit lagi`;
  const h = Math.floor(mins / 60);
  const r = mins % 60;
  return r > 0 ? `${h} jam ${r} mnt lagi` : `${h} jam lagi`;
}

function getFixedScheduleInfo(fixedStart: string, fixedEnd?: string | null): FixedScheduleInfo {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = fixedStart.split(":").map(Number);
  const startMin = (sh || 0) * 60 + (sm || 0);
  const hasEnd = Boolean(fixedEnd && /^\d{2}:\d{2}$/.test(fixedEnd));
  const [eh, em] = hasEnd ? fixedEnd!.split(":").map(Number) : [0, 0];
  const endMin = hasEnd ? (eh || 0) * 60 + (em || 0) : (startMin + 360) % 1440;
  const crossesMidnight = endMin <= startMin;

  const isActiveNow = crossesMidnight
    ? nowMin >= startMin || nowMin < endMin
    : nowMin >= startMin && nowMin < endMin;

  if (isActiveNow) {
    return {
      status: "active_now",
      startHHMM: fixedStart,
      endHHMM: fixedEnd ?? null,
      minutesUntilStart: 0,
      summaryText: fixedEnd ? `Sekarang (s.d. ${fixedEnd} WIB)` : "Sekarang, langsung main",
      titleText: "Sudah masuk jamnya, bisa langsung main sekarang",
      detailText: fixedEnd
        ? `Paket ini aktif sejak ${fixedStart} WIB dan berlaku sampai ${fixedEnd} WIB.`
        : `Paket ini sudah aktif sejak ${fixedStart} WIB.`,
      scheduledAtIso: now.toISOString(),
    };
  }

  const isUpcomingToday = crossesMidnight
    ? nowMin >= endMin && nowMin < startMin
    : nowMin < startMin;

  if (isUpcomingToday) {
    const diff = Math.max(1, startMin - nowMin);
    const sched = new Date(now);
    sched.setHours(sh || 0, sm || 0, 0, 0);
    return {
      status: "upcoming_today",
      startHHMM: fixedStart,
      endHHMM: fixedEnd ?? null,
      minutesUntilStart: diff,
      summaryText: `Hari ini, ${fixedStart} WIB`,
      titleText: `Mulai hari ini jam ${fixedStart} WIB (${formatWaitDiff(diff)})`,
      detailText: fixedEnd
        ? `Masuk sesuai jadwal paket ${fixedStart} – ${fixedEnd} WIB.`
        : `Masuk sesuai jadwal mulai jam ${fixedStart} WIB.`,
      scheduledAtIso: sched.toISOString(),
    };
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(sh || 0, sm || 0, 0, 0);
  return {
    status: "tomorrow",
    startHHMM: fixedStart,
    endHHMM: fixedEnd ?? null,
    minutesUntilStart: 1440 - nowMin + startMin,
    summaryText: `Besok, ${fixedStart} WIB`,
    titleText: `Dijadwalkan untuk besok jam ${fixedStart} WIB`,
    detailText: fixedEnd
      ? `Jam paket hari ini (${fixedStart} – ${fixedEnd} WIB) sudah lewat, jadi otomatis masuk jadwal besok.`
      : `Jam paket hari ini sudah lewat, otomatis masuk jadwal besok jam ${fixedStart} WIB.`,
    scheduledAtIso: tomorrow.toISOString(),
  };
}

/** Local HH:MM N minutes from now (rounded up to nearest 5 minutes), including tomorrow if it crosses midnight. */
function hoursFromNowOption(offsetMinutes: number): { hhmm: string; day: "today" | "tomorrow" } {
  const now = new Date();
  const target = new Date(now.getTime() + offsetMinutes * 60_000);
  const rem = target.getMinutes() % 5;
  if (rem > 0) target.setMinutes(target.getMinutes() + (5 - rem));
  const day = target.getDate() !== now.getDate() ? "tomorrow" : "today";
  return {
    hhmm: `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`,
    day,
  };
}

export function CheckoutSkeleton() {
  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-3xl lg:max-w-[1100px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-10 pb-20 animate-pulse" aria-busy="true" aria-label="Memuat halaman booking">
        <div className="flex items-center justify-between mb-5">
          <div className="h-5 w-24 bg-gc-soft rounded" />
          <div className="h-6 w-36 bg-gc-soft rounded-full" />
        </div>
        <div className="h-1.5 w-full bg-gc-soft rounded-full mb-7" />
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:items-start">
          <div>
            <div className="h-7 w-60 bg-gc-soft rounded mb-2" />
            <div className="h-4 w-80 bg-gc-soft rounded mb-6" />
            <div className="h-12 w-full bg-gc-soft rounded-xl mb-4" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-24 rounded-xl bg-gc-panel border border-gc-line" />
              ))}
            </div>
          </div>
          <div className="hidden lg:block rounded-2xl bg-gc-panel border border-gc-line p-5 space-y-4">
            <div className="h-5 w-40 bg-gc-soft rounded" />
            <div className="h-20 w-full bg-gc-soft/70 rounded-xl" />
            <div className="h-12 w-full bg-gc-soft rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BookingCheckout({ initialDb = null }: { initialDb?: Db | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const step = params.get("step") === "2" ? 2 : 1;
  const paketParam = params.get("paket");
  const timeParam = params.get("time") || "now";
  const dayParam: "today" | "tomorrow" = params.get("day") === "tomorrow" ? "tomorrow" : "today";

  const [db, setDb] = useState<Db | null>(initialDb);
  const [loadError, setLoadError] = useState(false);
  const [groupPick, setGroup] = useState<Group | null>(null);
  const [customInput, setCustomInput] = useState(paketParam?.startsWith("custom-") ? paketParam.slice(7) : "");
  const [scheduleTime, setScheduleTime] = useState(timeParam !== "now" ? timeParam : "");
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitting, setSubmitting] = useState<"online" | "kasir" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pcError, setPcError] = useState<string | null>(null);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const pcSectionRef = useRef<HTMLFieldSetElement>(null);
  const nicknameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const load = async () => {
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setLoadError(false);
      setDb({ pcs: data.pcs || [], pakets: data.pakets || [], bookings: data.bookings || [], syncedAt: data.settings?.pc_synced_at ?? null });
    } catch {
      setLoadError(true);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() only sets state after its fetch resolves
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, []);

  // Restore saved draft from sessionStorage (survives "Ganti paket" and mobile tab reload)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { nickname?: string; email?: string };
        if (parsed.nickname) setNickname((prev) => prev || parsed.nickname || "");
        if (parsed.email) setEmail((prev) => prev || parsed.email || "");
      }
    } catch { /* ignore private mode */ }
  }, []);

  // Persist draft while typing
  useEffect(() => {
    try {
      if (nickname || email) {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ nickname, email }));
      }
    } catch { /* ignore private mode */ }
  }, [nickname, email]);

  // Logged-in members get their nickname and e-mail filled in.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      if (!u) return;
      setNickname((n) => n || u.user_metadata?.username || "");
      setEmail((e) => e || u.email || "");
    });
  }, []);

  const selected = useMemo(() => {
    if (!paketParam) return null;
    if (paketParam.startsWith("custom-")) {
      const c = customPaketFor(Number(paketParam.slice(7)));
      return c ? { id: paketParam, name: c.name, price: c.price, duration_minutes: c.duration_minutes, isCustom: true as const } : null;
    }
    const p = db?.pakets.find((x) => x.id === paketParam && !x.is_custom && x.price >= BOOKING_MIN_PRICE);
    return p ? { ...p, isCustom: false as const } : null;
  }, [paketParam, db]);

  const groups = useMemo(
    () => groupPakets((db?.pakets || []).filter((p) => p.price >= BOOKING_MIN_PRICE)),
    [db]
  );
  const paketInUrl = db?.pakets.find((x) => x.id === paketParam && x.price >= BOOKING_MIN_PRICE);
  const activeGroup: Group = groupPick ?? (paketParam?.startsWith("custom-") ? "nominal" : paketInUrl ? groupOf(paketInUrl) : "jam");

  const isFixed = Boolean(selected && !selected.isCustom && selected.fixed_start_time);
  const fixedSchedule = isFixed
    ? getFixedScheduleInfo((selected as Paket).fixed_start_time!, (selected as Paket).fixed_end_time)
    : null;
  const startTime = isFixed ? (selected as Paket).fixed_start_time! : timeParam !== "now" ? timeParam : null;

  const pcOptions = useMemo(() => {
    if (!db) return [];
    return [...db.pcs]
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }))
      .map((pc) => ({
        pc,
        wait: pcWaitMinutes(pc, db.bookings, db.pakets),
        queueCount: db.bookings.filter((b) => b.pc_id === pc.id && inQueue(b)).length,
      }));
  }, [db]);
  const bookableWaits = pcOptions.map((o) => o.wait).filter((w): w is number => w !== null);
  const bestWait = bookableWaits.length ? Math.min(...bookableWaits) : null;
  const fastestPc = bestWait !== null ? pcOptions.find((o) => o.wait === bestWait) ?? null : null;
  const hasFasterPcs = bestWait !== null && bookableWaits.some((w) => w > bestWait);
  const stale = billingStale(db?.syncedAt);
  const pcParam = params.get("pc");
  const chosen = pcOptions.find((o) => o.pc.id === pcParam && o.wait !== null) ?? null;

  const startTimeSummary = fixedSchedule
    ? fixedSchedule.summaryText
    : startTime
      ? `${dayParam === "tomorrow" ? "Besok" : "Hari ini"}, ${startTime} WIB`
      : chosen && !stale
        ? chosen.wait === 0
          ? chosen.queueCount > 0
            ? `Giliran ke-${chosen.queueCount + 1} (setelah ${chosen.queueCount} antre)`
            : "Langsung main"
          : chosen.wait !== null && chosen.wait > 0
            ? `Antre ±${formatCompactWait(chosen.wait)}${chosen.queueCount > 0 ? ` · Giliran ke-${chosen.queueCount + 1}` : ""}`
            : "Antre sekarang"
        : chosen && chosen.queueCount > 0
          ? `Giliran ke-${chosen.queueCount + 1} (setelah ${chosen.queueCount} antre)`
          : "Antre sekarang";

  const freePcs = useMemo(() => pcOptions.filter((o) => o.wait === 0), [pcOptions]);
  const queuedPcs = useMemo(() => pcOptions.filter((o) => o.wait !== null && o.wait > 0), [pcOptions]);
  const maintPcs = useMemo(() => pcOptions.filter((o) => o.wait === null), [pcOptions]);

  const go = (next: Record<string, string | null>, replace = false) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    const url = `/booking?${q.toString()}`;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  useEffect(() => {
    if (step === 2 && db && !selected) go({ step: null }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, db, selected]);

  const pickPaket = (id: string) => {
    setFormError(null);
    go({ paket: id }, true);
  };

  const onCustomChange = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 7);
    setCustomInput(digits);
    if (customPaketFor(Number(digits))) pickPaket(`custom-${digits}`);
    else if (paketParam?.startsWith("custom-")) go({ paket: null }, true);
  };

  const customErrorMsg = useMemo(() => {
    if (!customInput) return null;
    const n = Number(customInput);
    if (customPaketFor(n)) return null;
    if (n < CUSTOM_MIN_PRICE) return `Nominal minimal ${rupiah(CUSTOM_MIN_PRICE)}.`;
    if (n > CUSTOM_MAX_PRICE) return `Nominal maksimal ${rupiah(CUSTOM_MAX_PRICE)}.`;
    return "Nominal harus kelipatan Rp1.000.";
  }, [customInput]);

  const schedulePastError = useMemo(() => {
    if (isFixed || timeParam === "now" || dayParam === "tomorrow") return null;
    if (!/^\d{2}:\d{2}$/.test(timeParam)) return null;
    if (new Date(scheduleAtIso(timeParam, "today")).getTime() < Date.now()) {
      return "Jam itu sudah lewat untuk hari ini.";
    }
    return null;
  }, [isFixed, timeParam, dayParam]);

  const validateEmailValue = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.length > 254 || !EMAIL_RE.test(trimmed)) {
      return "Format email belum valid. Contoh: nama@gmail.com";
    }
    return null;
  };

  const continueToStep2 = () => {
    if (!selected) return setFormError("Pilih paket dulu.");
    if (!isFixed && timeParam !== "now") {
      if (!/^\d{2}:\d{2}$/.test(timeParam)) return setFormError("Pilih jam mainnya dulu.");
      if (schedulePastError) return setFormError(schedulePastError);
    }
    setFormError(null);
    go({ step: "2" });
  };

  const submit = async (method: "online" | "kasir") => {
    if (submittingRef.current) return;
    setFormError(null);
    setPcError(null);
    setNicknameError(null);
    setEmailError(null);

    if (!selected) return setFormError("Pilih paket dulu.");

    if (!chosen) {
      setPcError("Pilih unit PC dulu atau tekan tombol Pilihkan PC tercepat.");
      setFormError("Pilih unit PC dulu sebelum lanjut bayar.");
      pcSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const name = nickname.trim();
    if (!name) {
      setNicknameError("Isi nickname dulu biar operator kasir tahu ini booking siapa.");
      setFormError("Lengkapi nickname dulu sebelum lanjut bayar.");
      nicknameRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      nicknameRef.current?.focus();
      return;
    }

    const emailErr = validateEmailValue(email);
    if (emailErr) {
      setEmailTouched(true);
      setEmailError(emailErr);
      setFormError(emailErr);
      emailRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      emailRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(method);
    try {
      const res = await memberFetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pc_id: chosen.pc.id,
          paket_id: selected.isCustom ? null : selected.id,
          custom_price: selected.isCustom ? selected.price : null,
          player_name: name,
          customer_email: email.trim() || null,
          payment_method: method,
          booking_type: startTime ? "scheduled" : "queue",
          start_time: startTime,
          scheduled_at: fixedSchedule
            ? fixedSchedule.scheduledAtIso
            : startTime
              ? scheduleAtIso(startTime, dayParam)
              : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.id) {
        submittingRef.current = false;
        setSubmitting(null);
        return setFormError(data?.error || "Booking gagal disimpan. Coba lagi.");
      }
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      router.push(`/booking/${data.id}${method === "online" ? "?pay=1" : ""}`);
    } catch {
      submittingRef.current = false;
      setSubmitting(null);
      setFormError("Koneksi putus pas kirim booking. Cek internet lalu coba lagi.");
    }
  };

  if (loadError && !db) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 sm:py-16" role="alert">
        <div className="rounded-xl border border-gc-line bg-gc-panel p-6 sm:p-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gcnet/images/empty/empty-no-pc.png"
            alt=""
            width={112}
            height={112}
            className="w-28 h-28 mx-auto mb-3 object-contain"
          />
          <h1 className="text-base font-bold text-gc-ink">Data paket gagal dimuat</h1>
          <p className="text-sm text-gc-muted mt-1">Cek koneksi internet kamu, lalu coba lagi.</p>
          <button
            onClick={load}
            className="mt-5 min-h-[44px] px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-gc-ink text-sm font-bold inline-flex items-center gap-2 transition"
          >
            <RotateCw size={14} /> Coba lagi
          </button>
        </div>
      </div>
    );
  }
  if (!db) return <CheckoutSkeleton />;

  const customValid = customInput !== "" && customPaketFor(Number(customInput));
  const quickTime1h = hoursFromNowOption(60);
  const quickTime2h = hoursFromNowOption(120);

  const availabilityTone = !stale && freePcs.length > 0
    ? "free"
    : !stale && bestWait !== null
      ? "queue"
      : "neutral";

  const availabilityText = !stale && freePcs.length > 0
    ? `${freePcs.length} dari ${pcOptions.length} PC kosong`
    : !stale && bestWait !== null
      ? `Penuh · tercepat ${waitLabel(bestWait)}`
      : pcOptions.length > 0
        ? `${pcOptions.length} unit tersedia`
        : "Cek ketersediaan";

  const selectedLabel = selected
    ? selected.isCustom
      ? selected.name
      : groupOf(selected as Paket) === "malam"
        ? (selected as Paket).name
        : durationLabel(selected)
    : null;

  const variationTypes: { key: Group; label: string; sub: string; mobileSub: string }[] = [
    {
      key: "jam",
      label: "Per Jam",
      sub: groups.jam.length > 0 ? `Mulai ${formatRp(groups.jam[0].price)}` : "Durasi reguler",
      mobileSub: groups.jam.length > 0 ? `Mulai ${formatRp(groups.jam[0].price)}` : "Reguler",
    },
    {
      key: "nominal",
      label: "Uang Pas",
      sub: "Rp 1.000 = 15 mnt",
      mobileSub: "Bebas nominal",
    },
    {
      key: "malam",
      label: "Paket Malam",
      sub: "Malam & Pagi · Jam tetap",
      mobileSub: "Jam tetap",
    },
  ];

  const renderShopeeOptionCard = (p: Paket, groupKey: Group) => {
    const active = paketParam === p.id;
    const fixedInfo = groupKey === "malam" && p.fixed_start_time
      ? getFixedScheduleInfo(p.fixed_start_time, p.fixed_end_time)
      : null;
    const isBestSeller =
      (groupKey === "jam" && POPULAR_DURATIONS_MIN.has(p.duration_minutes || 0)) ||
      (groupKey === "nominal" && p.price === 5000);

    return (
      <button
        key={p.id}
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => pickPaket(p.id)}
        className={`group relative overflow-hidden text-left p-3 sm:p-3.5 rounded-xl border transition-all duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
          active
            ? "border-gc-accent bg-gc-accent/[0.08] ring-1 ring-gc-accent shadow-xs animate-gc-pop"
            : "border-gc-line bg-gc-bg/55 hover:bg-gc-panel hover:border-gc-accent/55 hover:-translate-y-0.5 hover:shadow-xs"
        }`}
      >
        <div className="flex items-start justify-between gap-1.5 min-h-[20px]">
          <span className={`text-sm font-bold text-gc-ink leading-snug ${isBestSeller || fixedInfo ? "pr-12" : ""}`}>
            {groupKey === "malam" ? p.name : durationLabel(p)}
          </span>
        </div>
        {fixedInfo?.status === "active_now" ? (
          <span className="absolute top-0 right-0 text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-bl-lg bg-gc-prepay text-white">
            Aktif
          </span>
        ) : fixedInfo?.status === "tomorrow" ? (
          <span className="absolute top-0 right-0 text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-bl-lg bg-gc-soft text-gc-muted">
            Besok
          </span>
        ) : isBestSeller ? (
          <span className="absolute top-0 right-0 text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-bl-lg bg-gc-accent/15 text-gc-accent">
            Terlaris
          </span>
        ) : null}

        {(groupKey === "malam" || p.name !== durationLabel(p)) && (
          <span className="block text-xs text-gc-muted mt-0.5 leading-snug pr-3">
            {groupKey === "malam" ? durationLabel(p) : p.name}
          </span>
        )}

        <span
          className={`block font-mono text-base sm:text-[17px] font-extrabold tabular-nums mt-2.5 pr-4 transition-colors ${
            active ? "text-gc-accent" : "text-gc-ink"
          }`}
        >
          {formatRp(p.price)}
        </span>

        {active && <ShopeeCornerCheck />}
      </button>
    );
  };

  const renderPcButton = ({ pc, wait, queueCount }: { pc: DatabaseSchema["pcs"][number]; wait: number | null; queueCount: number }) => {
    const active = chosen?.pc.id === pc.id;
    // PC kosong sudah punya label sendiri; penanda ini berguna saat semuanya terpakai.
    const recommended = !startTime && !stale && hasFasterPcs && wait !== 0 && wait === bestWait;
    return (
      <button
        key={pc.id}
        type="button"
        role="radio"
        aria-checked={active}
        disabled={wait === null}
        onClick={() => {
          setFormError(null);
          setPcError(null);
          go({ pc: pc.id }, true);
        }}
        className={`group relative text-left p-3 min-h-[70px] rounded-xl border transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka disabled:opacity-45 disabled:cursor-not-allowed ${
          active
            ? "border-gc-accent bg-gc-accent/[0.08] ring-1 ring-gc-accent shadow-xs"
            : "border-gc-line bg-gc-panel hover:border-gc-accent/50 hover:bg-gc-hover/40 hover:-translate-y-0.5 active:scale-[0.985]"
        }`}
      >
        {active && (
          <span className="absolute bottom-2.5 right-2.5 w-5 h-5 rounded-full bg-gc-accent text-gc-on-accent flex items-center justify-center">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        <span className="flex items-center gap-1.5 text-sm font-bold text-gc-ink">
          <GcIcon
            src="/gcnet/icons/nav/nav-komputer.svg"
            size={14}
            className={wait === 0 ? "text-gc-prepay shrink-0" : wait === null ? "text-gc-red shrink-0" : "text-gc-muted shrink-0"}
          />
          <span className="min-w-0 break-words">{pc.name}</span>
        </span>
        <span className={`block text-xs mt-1 font-semibold ${wait === null ? "text-gc-red" : stale ? "text-gc-muted" : wait === 0 ? "text-gc-prepay" : "text-gc-postpay"}`}>
          {wait === null ? "Maintenance" : stale ? "Status tidak live" : waitLabel(wait)}
        </span>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {recommended && (
            <span className="inline-block text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-gc-accent text-gc-on-accent">
              Tercepat
            </span>
          )}
          {queueCount > 0 && (
            <span className="inline-block text-xs font-bold px-1.5 py-0.5 rounded-md bg-gc-postpay-fill text-gc-postpay border border-gc-postpay/35">
              {queueCount} antre · giliran ke-{queueCount + 1}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-3xl lg:max-w-[1100px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-10 pb-36 lg:pb-14">
        {/* Top bar + Stepper */}
        <header className="mb-6 lg:mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            {step === 1 ? (
              <Link
                href="/"
                className="min-h-[40px] px-2.5 -ml-2.5 rounded-lg text-sm font-semibold text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
              >
                <ArrowLeft size={16} /> Beranda
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => router.back()}
                className="min-h-[40px] px-2.5 -ml-2.5 rounded-lg text-sm font-semibold text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
              >
                <ArrowLeft size={16} /> Ganti paket
              </button>
            )}

            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                  availabilityTone === "free"
                    ? "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/25"
                    : availabilityTone === "queue"
                      ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/25"
                      : "bg-gc-soft text-gc-muted border-gc-line"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    availabilityTone === "free"
                      ? "bg-gc-prepay"
                      : availabilityTone === "queue"
                        ? "bg-gc-postpay"
                        : "bg-gc-muted"
                  }`}
                />
                <span>{availabilityText}</span>
              </span>
            </div>
          </div>

          {/* 2-step indicator */}
          <div className="grid grid-cols-2 gap-3" aria-label="Tahap booking">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => { if (step === 2) router.back(); }}
              className={`text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka rounded-lg ${step === 2 ? "cursor-pointer" : "cursor-default"}`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-5 h-5 rounded-full text-xs font-mono font-bold flex items-center justify-center bg-gc-accent text-gc-on-accent">
                  {step === 2 ? <Check size={11} strokeWidth={3} /> : "1"}
                </span>
                <span className={`text-xs font-bold ${step === 1 ? "text-gc-ink" : "text-gc-muted group-hover:text-gc-ink"}`}>
                  Pilih Paket
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-gc-accent" />
            </button>

            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span
                  className={`w-5 h-5 rounded-full text-xs font-mono font-bold flex items-center justify-center transition-colors ${
                    step === 2 ? "bg-gc-accent text-gc-on-accent" : "bg-gc-soft text-gc-muted border border-gc-line"
                  }`}
                >
                  2
                </span>
                <span className={`text-xs font-bold ${step === 2 ? "text-gc-ink" : "text-gc-muted"}`}>
                  Pilih PC &amp; Bayar
                </span>
              </div>
              <div className={`h-1.5 rounded-full transition-colors ${step === 2 ? "bg-gc-accent" : "bg-gc-soft"}`} />
            </div>
          </div>
        </header>

        {/* Adaptive 2-column layout on laptop/16:9/ultrawide, single column on phone/tablet */}
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:items-start">
          <main className="min-w-0">
            {step === 1 ? (
              <>
                <div className="mb-5">
                  <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-gc-ink leading-tight">
                    Mau main berapa lama?
                  </h1>
                  <p className="text-sm text-gc-muted mt-1">
                    Pilih tipe paket dan nominal main, lalu lanjut pilih PC kosong.
                  </p>
                </div>

                {/* Single unified Shopee-style variation card */}
                <div className="rounded-2xl border border-gc-line bg-gc-panel shadow-xs divide-y divide-gc-line">
                  {/* Baris 1: Jenis Paket */}
                  <section aria-labelledby="var-type-label" className="p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h2 id="var-type-label" className="text-xs font-extrabold uppercase tracking-wider text-gc-muted">
                        1. Jenis Paket
                      </h2>
                      <span className="text-xs text-gc-muted">Pilih sesuai kebutuhan</span>
                    </div>
                    <div role="tablist" aria-label="Jenis paket" className="grid grid-cols-3 gap-2 sm:gap-2.5">
                      {variationTypes.map((vt) => {
                        const isActive = activeGroup === vt.key;
                        return (
                          <button
                            key={vt.key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => setGroup(vt.key)}
                            className={`relative overflow-hidden text-left p-2.5 sm:p-3.5 rounded-xl border transition-all duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
                              isActive
                                ? "border-gc-accent bg-gc-accent/[0.08] ring-1 ring-gc-accent shadow-xs animate-gc-pop"
                                : "border-gc-line bg-gc-bg/55 hover:bg-gc-panel hover:border-gc-accent/55"
                            }`}
                          >
                            <span className={`block text-xs sm:text-sm font-extrabold leading-tight ${isActive ? "text-gc-accent" : "text-gc-ink"}`}>
                              {vt.label}
                            </span>
                            <span className="hidden sm:block text-xs text-gc-muted mt-1 leading-snug pr-3">
                              {vt.sub}
                            </span>
                            <span className="sm:hidden block text-xs text-gc-muted mt-0.5 leading-tight pr-2">
                              {vt.mobileSub}
                            </span>
                            {isActive && <ShopeeCornerCheck />}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Baris 2: Pilih Durasi / Nominal */}
                  <section aria-labelledby="var-option-label" className="p-4 sm:p-5">
                    <div className="flex items-baseline justify-between gap-2 mb-3">
                      <h2 id="var-option-label" className="text-xs font-extrabold uppercase tracking-wider text-gc-muted">
                        {activeGroup === "jam"
                          ? "2. Pilih Durasi"
                          : activeGroup === "nominal"
                            ? "2. Pilih Nominal Uang Pas"
                            : "2. Pilih Paket Malam"}
                      </h2>
                      <span className="text-xs text-gc-muted">
                        {activeGroup === "nominal"
                          ? "Rp 1.000 = 15 menit"
                          : activeGroup === "malam"
                            ? "Jam mulai tetap"
                            : `${groups.jam.length} pilihan`}
                      </span>
                    </div>

                    <div key={activeGroup} className="animate-gc-reveal">
                      {groups[activeGroup].length === 0 ? (
                        <div className="py-8 px-4 text-center border border-dashed border-gc-line bg-gc-bg/60 rounded-xl">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/gcnet/images/empty/empty-select-pc.png" alt="" width={96} height={96} className="w-20 h-20 mx-auto mb-2 object-contain" />
                          <p className="text-sm text-gc-muted">Belum ada paket di kategori ini.</p>
                        </div>
                      ) : (
                        <div
                          role="radiogroup"
                          aria-label="Pilih paket"
                          className={
                            activeGroup === "malam"
                              ? "grid grid-cols-2 sm:grid-cols-3 gap-2.5"
                              : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-2.5"
                          }
                        >
                          {groups[activeGroup].map((p) => renderShopeeOptionCard(p, activeGroup))}
                        </div>
                      )}

                      {activeGroup === "nominal" && (
                        <div
                          className={`mt-4 p-3.5 sm:p-4 rounded-xl border transition-all duration-150 ${
                            paketParam?.startsWith("custom-")
                              ? "border-gc-accent bg-gc-accent/[0.06] ring-1 ring-gc-accent"
                              : "border-dashed border-gc-line-focus bg-gc-bg/60"
                          }`}
                        >
                          <label htmlFor="custom-nominal" className="block text-xs sm:text-sm font-bold text-gc-ink">
                            Atur sesuai nominal uang mu
                          </label>
                          <p className="text-xs text-gc-muted mt-0.5 mb-2.5">
                            Kelipatan Rp 1.000, mulai <span className="font-mono tabular-nums">{formatRp(CUSTOM_MIN_PRICE)}</span> sampai <span className="font-mono tabular-nums">{formatRp(CUSTOM_MAX_PRICE)}</span>.
                          </p>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                              <span className="text-sm font-bold text-gc-muted">Rp</span>
                              <input
                                id="custom-nominal"
                                inputMode="numeric"
                                autoComplete="off"
                                placeholder="12.000"
                                value={customInput ? Number(customInput).toLocaleString("id-ID") : ""}
                                onChange={(e) => onCustomChange(e.target.value)}
                                aria-invalid={Boolean(customErrorMsg)}
                                className="h-11 w-full sm:w-48 px-3 rounded-lg bg-gc-panel border border-gc-line text-gc-ink placeholder:text-gc-muted font-mono text-base sm:text-sm font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition"
                              />
                            </div>
                            {customValid && (
                              <span className="text-xs font-bold whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30 animate-gc-pop">
                                Dapet {durationLabel(customValid)}
                              </span>
                            )}
                          </div>
                          {customErrorMsg && (
                            <p role="alert" className="text-xs font-semibold text-gc-red mt-2">{customErrorMsg}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Baris 3: Waktu Mulai */}
                  {selected && (
                    <fieldset className="p-4 sm:p-5 animate-gc-reveal">
                      <legend className="text-xs font-extrabold uppercase tracking-wider text-gc-muted float-left w-full mb-3">
                        3. Kapan Mulai Main?
                      </legend>
                      <div className="clear-both">
                        {isFixed && fixedSchedule ? (
                          <div
                            className={`relative overflow-hidden rounded-xl border px-4 py-3 pr-8 ${
                              fixedSchedule.status === "active_now"
                                ? "border-gc-prepay/45 bg-gc-prepay-fill/75"
                                : fixedSchedule.status === "tomorrow"
                                  ? "border-gc-postpay/40 bg-gc-postpay-fill/75"
                                  : "border-gc-accent/45 bg-gc-accent/[0.07]"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <GcIcon
                                src="/gcnet/icons/badge/badge-clock.svg"
                                size={16}
                                className={`mt-0.5 shrink-0 ${
                                  fixedSchedule.status === "active_now"
                                    ? "text-gc-prepay"
                                    : fixedSchedule.status === "tomorrow"
                                      ? "text-gc-postpay"
                                      : "text-gc-accent"
                                }`}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-gc-ink leading-snug">
                                  {fixedSchedule.titleText}
                                </p>
                                <p className="text-xs text-gc-muted mt-0.5 leading-relaxed">
                                  {fixedSchedule.detailText}
                                </p>
                              </div>
                            </div>
                            <ShopeeCornerCheck />
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <button
                                type="button"
                                aria-pressed={timeParam === "now"}
                                onClick={() => {
                                  setFormError(null);
                                  go({ time: null, day: null }, true);
                                }}
                                className={`relative overflow-hidden min-h-[44px] px-4 pr-7 rounded-xl border text-sm font-bold transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
                                  timeParam === "now"
                                    ? "border-gc-accent bg-gc-accent/[0.08] text-gc-accent ring-1 ring-gc-accent"
                                    : "border-gc-line bg-gc-bg/55 text-gc-muted hover:text-gc-ink hover:border-gc-accent/50"
                                }`}
                              >
                                Antre Sekarang
                                {timeParam === "now" && <ShopeeCornerCheck />}
                              </button>
                              <div
                                className={`relative overflow-hidden min-h-[44px] px-3.5 pr-7 rounded-xl border flex items-center justify-between sm:justify-start gap-2.5 transition-all duration-150 ${
                                  schedulePastError
                                    ? "border-gc-red bg-gc-red-soft/50"
                                    : timeParam !== "now"
                                      ? "border-gc-accent bg-gc-accent/[0.08] ring-1 ring-gc-accent"
                                      : "border-gc-line bg-gc-bg/55 hover:border-gc-accent/50"
                                }`}
                              >
                                <label htmlFor="schedule-time" className="text-sm font-bold text-gc-muted whitespace-nowrap">
                                  Jadwalkan Jam
                                </label>
                                <input
                                  id="schedule-time"
                                  type="time"
                                  value={scheduleTime}
                                  onChange={(e) => {
                                    setFormError(null);
                                    const nextVal = e.target.value;
                                    setScheduleTime(nextVal);
                                    go({ time: nextVal || null, day: nextVal ? (dayParam === "tomorrow" ? "tomorrow" : null) : null }, true);
                                  }}
                                  className="bg-transparent text-gc-ink font-mono text-base sm:text-sm font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-gc-marka rounded dark:[color-scheme:dark]"
                                />
                                {timeParam !== "now" && !schedulePastError && <ShopeeCornerCheck />}
                              </div>
                            </div>

                            {timeParam !== "now" && (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-gc-muted">Hari:</span>
                                <div className="inline-flex p-0.5 rounded-lg bg-gc-soft border border-gc-line">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormError(null);
                                      go({ day: null }, true);
                                    }}
                                    className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                                      dayParam === "today"
                                        ? "bg-gc-panel text-gc-ink shadow-xs"
                                        : "text-gc-muted hover:text-gc-ink"
                                    }`}
                                  >
                                    Hari ini
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormError(null);
                                      go({ day: "tomorrow" }, true);
                                    }}
                                    className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                                      dayParam === "tomorrow"
                                        ? "bg-gc-accent text-gc-on-accent shadow-xs"
                                        : "text-gc-muted hover:text-gc-ink"
                                    }`}
                                  >
                                    Besok
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-gc-muted mr-1">Cepat:</span>
                              {[
                                { label: "+1 jam", opt: quickTime1h },
                                { label: "+2 jam", opt: quickTime2h },
                              ].map(({ label, opt }) => {
                                const active = timeParam === opt.hhmm && dayParam === opt.day;
                                return (
                                  <button
                                    key={label}
                                    type="button"
                                    onClick={() => {
                                      setFormError(null);
                                      setScheduleTime(opt.hhmm);
                                      go({ time: opt.hhmm, day: opt.day === "tomorrow" ? "tomorrow" : null }, true);
                                    }}
                                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold transition-all duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
                                      active
                                        ? "border-gc-accent bg-gc-accent/10 text-gc-accent"
                                        : "border-gc-line bg-gc-bg/60 text-gc-muted hover:text-gc-ink hover:border-gc-accent/50"
                                    }`}
                                  >
                                    {label} ({opt.hhmm}{opt.day === "tomorrow" ? " Besok" : ""})
                                  </button>
                                );
                              })}
                            </div>

                            {schedulePastError ? (
                              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gc-red/35 bg-gc-red-soft px-3 py-2">
                                <p className="text-xs font-semibold text-gc-red">{schedulePastError}</p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormError(null);
                                    go({ day: "tomorrow" }, true);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold transition active:scale-[0.96]"
                                >
                                  Pindah ke Besok
                                </button>
                              </div>
                            ) : timeParam !== "now" ? (
                              <p className="text-xs text-gc-postpay bg-gc-postpay-fill/75 border border-gc-postpay/30 rounded-lg px-3 py-2 leading-relaxed">
                                PC dan jam tidak dijamin. Kalau masih dipakai saat jamnya tiba, kamu menunggu sampai pemain itu selesai.
                              </p>
                            ) : (
                              <p className="text-xs text-gc-muted leading-relaxed">
                                Namamu dicatat di giliran berikutnya, atau langsung main kalau PC kosong.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </fieldset>
                  )}
                </div>
              </>
            ) : (
              selected && (
                <>
                  <div className="mb-5">
                    <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-gc-ink leading-tight">
                      Pilih PC dan isi nama
                    </h1>
                    <p className="text-sm text-gc-muted mt-1">
                      Pilih PC, isi nickname, lalu bayar.
                    </p>
                  </div>

                  {/* Mobile & tablet compact summary (desktop uses right sticky card) */}
                  <div className="lg:hidden rounded-xl border border-gc-line bg-gc-panel p-4 mb-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-gc-ink">{selectedLabel}</p>
                        <p className="text-xs text-gc-muted mt-0.5">
                          {startTimeSummary}
                        </p>
                      </div>
                      <p className="font-mono text-lg font-extrabold tabular-nums text-gc-accent">
                        {formatRp(selected.price)}
                      </p>
                    </div>
                    <p className="mt-2.5 pt-2.5 border-t border-gc-line text-xs text-gc-muted">
                      Unit PC: <span className="font-bold text-gc-ink">{chosen ? chosen.pc.name : "belum dipilih"}</span>
                    </p>
                  </div>

                  {/* Pilih PC */}
                  <fieldset ref={pcSectionRef} className="rounded-xl border border-gc-line bg-gc-panel p-4 sm:p-5 mb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <legend className="text-sm font-bold text-gc-ink">Pilih Unit PC</legend>
                      {fastestPc && !chosen && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setPcError(null);
                            go({ pc: fastestPc.pc.id }, true);
                            setTimeout(() => nicknameRef.current?.focus(), 60);
                          }}
                          className="min-h-11 w-full sm:w-auto sm:min-h-[36px] justify-center px-3 rounded-lg bg-gc-accent/12 hover:bg-gc-accent/20 border border-gc-accent/35 text-gc-accent text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-[0.98]"
                        >
                          <Sparkles size={13} />
                          <span>Pilihkan PC tercepat ({fastestPc.pc.name})</span>
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-gc-muted mb-4">
                      {startTime
                        ? "PC dan jam tidak dijamin. Kalau masih dipakai saat jamnya tiba, kamu menunggu sampai pemain itu selesai."
                        : stale
                          ? "Pilih unit PC yang kamu mau."
                          : hasFasterPcs
                            ? bestWait === 0 ? "PC yang kosong bisa langsung dipakai." : "Unit bertanda Tercepat paling cepat kosong."
                            : "Semua PC sama cepatnya, tinggal pilih favoritmu."}
                    </p>
                    {stale && !startTime && (
                      <p className="mb-3 flex items-center gap-2 rounded-lg border border-gc-postpay/35 bg-gc-postpay-fill px-3 py-2 text-xs font-semibold text-gc-postpay">
                        <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={14} className="shrink-0" />
                        <span>Sisa waktu PC lagi nggak live, bisa meleset. Pastikan ke operator kasir ya.</span>
                      </p>
                    )}
                    {pcError && (
                      <p role="alert" className="mb-3 rounded-lg border border-gc-red/35 bg-gc-red-soft px-3 py-2 text-xs font-semibold text-gc-red">
                        {pcError}
                      </p>
                    )}
                    {pcOptions.length === 0 ? (
                      <div className="py-8 px-4 text-center border border-dashed border-gc-line bg-gc-bg rounded-xl">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/gcnet/images/empty/empty-no-pc.png" alt="" width={104} height={104} className="w-24 h-24 mx-auto mb-2 object-contain" />
                        <p className="text-sm text-gc-muted">Belum ada data PC.</p>
                      </div>
                    ) : (
                      <div role="radiogroup" aria-label="Pilih PC" className="space-y-4">
                        {freePcs.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-gc-prepay mb-2">
                              {stale ? `Unit Tersedia (${freePcs.length})` : `Kosong Sekarang (${freePcs.length})`}
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-2.5">
                              {freePcs.map(renderPcButton)}
                            </div>
                          </div>
                        )}

                        {queuedPcs.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-gc-postpay mb-2">
                              Sedang Dipakai / Antre ({queuedPcs.length})
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-2.5">
                              {queuedPcs.map(renderPcButton)}
                            </div>
                          </div>
                        )}

                        {maintPcs.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-gc-muted mb-2">
                              Maintenance ({maintPcs.length})
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-2.5">
                              {maintPcs.map(renderPcButton)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </fieldset>

                  {/* Player data */}
                  <div className="rounded-xl border border-gc-line bg-gc-panel p-4 sm:p-5 mb-4">
                    <h2 className="text-sm font-bold text-gc-ink mb-3">Data Pemain</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="nickname" className="block text-xs font-bold text-gc-ink mb-1.5">
                          Nickname <span className="text-gc-red">*</span>
                        </label>
                        <input
                          id="nickname"
                          ref={nicknameRef}
                          maxLength={30}
                          autoComplete="nickname"
                          value={nickname}
                          onChange={(e) => {
                            setNickname(e.target.value);
                            if (nicknameError) setNicknameError(null);
                            if (formError) setFormError(null);
                          }}
                          aria-invalid={Boolean(nicknameError)}
                          placeholder="Nama yang dipanggil operator"
                          className={`h-11 w-full px-3 rounded-lg bg-gc-bg border text-gc-ink placeholder:text-gc-muted text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition ${
                            nicknameError ? "border-gc-red" : "border-gc-line"
                          }`}
                        />
                        {nicknameError && (
                          <p role="alert" className="text-xs font-semibold text-gc-red mt-1.5">{nicknameError}</p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="email" className="block text-xs font-bold text-gc-ink mb-1.5">
                          Email <span className="font-normal text-gc-muted">opsional, buat bukti bayar</span>
                        </label>
                        <input
                          id="email"
                          ref={emailRef}
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          maxLength={254}
                          value={email}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEmail(val);
                            if (emailTouched) setEmailError(validateEmailValue(val));
                            if (formError) setFormError(null);
                          }}
                          onBlur={() => {
                            setEmailTouched(true);
                            setEmailError(validateEmailValue(email));
                          }}
                          aria-invalid={Boolean(emailError)}
                          placeholder="nama@gmail.com"
                          className={`h-11 w-full px-3 rounded-lg bg-gc-bg border text-gc-ink placeholder:text-gc-muted text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition ${
                            emailError ? "border-gc-red" : "border-gc-line"
                          }`}
                        />
                        {emailError && (
                          <p role="alert" className="text-xs font-semibold text-gc-red mt-1.5">{emailError}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Cara bayar & batas waktu */}
                  <ul className="space-y-2.5 text-xs text-gc-muted rounded-xl border border-gc-line bg-gc-panel p-4">
                    <li className="flex gap-2.5">
                      <GcIcon src="/gcnet/icons/action/act-qris.svg" size={16} className="shrink-0 text-gc-accent mt-0.5" />
                      <span className="leading-relaxed">
                        <strong className="text-gc-ink">Bayar online</strong>{selected ? <>: QRIS <span className="font-mono font-bold tabular-nums text-gc-ink">{formatRp(selected.price)}</span>, tanpa biaya tambahan</> : ""}. Batas bayar <strong className="text-gc-ink">{startTime ? "5 menit" : "15 menit"}</strong>, lunas langsung {startTime ? "tercatat di jadwal" : "dapat nomor antrean"}.
                      </span>
                    </li>
                    <li className="flex gap-2.5">
                      <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={16} className="shrink-0 text-gc-postpay mt-0.5" />
                      <span className="leading-relaxed">
                        <strong className="text-gc-ink">Bayar di kasir</strong>: nomor antrean keluar setelah diterima operator kasir (OP). Booking hangus jika <strong className="text-gc-ink">30 menit</strong> belum dibayar.{startTime && " Jadwalnya baru tercatat setelah lunas."}
                      </span>
                    </li>
                    {startTime && (
                      <li className="flex gap-2.5">
                        <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={16} className="shrink-0 text-gc-accent mt-0.5" />
                        <span className="leading-relaxed">
                          <strong className="text-gc-ink">PC dan jam tidak dijamin</strong>: pemain yang sudah di warnet didahulukan. Kalau PC pilihanmu masih dipakai saat jamnya tiba, kamu menunggu sampai pemain itu selesai. Tidak mau menunggu? Uang kembali penuh.
                        </span>
                      </li>
                    )}
                  </ul>
                </>
              )
            )}
          </main>

          {/* Desktop sticky summary + CTA sidebar (laptop, 16:9, ultrawide) */}
          <aside className="hidden lg:block lg:sticky lg:top-8">
            <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-gc-line">
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/gcnet/brand/logo-mark.svg" alt="GC Net" width={20} height={20} className="w-5 h-5" />
                  <h2 className="text-sm font-extrabold text-gc-ink">Ringkasan Booking</h2>
                </div>
                {step === 2 && (
                  <button
                    type="button"
                    onClick={() => router.back()}
                    className="text-xs font-bold text-gc-accent hover:underline"
                  >
                    Ubah paket
                  </button>
                )}
              </div>

              {!selected ? (
                <div className="py-5 px-3 rounded-xl bg-gc-bg/70 border border-dashed border-gc-line text-center">
                  <p className="text-sm font-bold text-gc-ink">Belum ada paket dipilih</p>
                  <p className="text-xs text-gc-muted mt-1 leading-relaxed">
                    Pilih durasi main di sebelah kiri buat lihat total dan lanjut ke pemilihan PC.
                  </p>
                </div>
              ) : (
                <dl className="space-y-2.5 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-gc-muted">Paket</dt>
                    <dd className="font-bold text-gc-ink text-right">{selectedLabel}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-gc-muted">Waktu main</dt>
                    <dd className="font-semibold text-gc-ink text-right">
                      {startTimeSummary}
                    </dd>
                  </div>
                  {(step === 2 || chosen) && (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-gc-muted">Unit PC</dt>
                      <dd className={`font-semibold text-right ${chosen ? "text-gc-ink font-bold" : "text-gc-muted"}`}>
                        {chosen ? chosen.pc.name : "Belum dipilih"}
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              <div className="pt-3 border-t border-gc-line">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-gc-muted">Total</span>
                  <span
                    key={selected ? selected.id : "empty"}
                    className="font-mono text-2xl font-extrabold tabular-nums text-gc-ink animate-gc-bump"
                  >
                    {selected ? formatRp(selected.price) : "-"}
                  </span>
                </div>
              </div>

              {formError && (
                <p role="alert" className="rounded-xl border border-gc-red/35 bg-gc-red-soft px-3 py-2.5 text-xs font-semibold text-gc-red">
                  {formError}
                </p>
              )}

              {step === 1 ? (
                <button
                  type="button"
                  onClick={continueToStep2}
                  disabled={!selected || Boolean(schedulePastError)}
                  className="min-h-[48px] w-full px-5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
                >
                  <span>Lanjut Pilih PC</span>
                  <ArrowRight size={16} />
                </button>
              ) : (
                <div className="space-y-2.5">
                  {ONLINE_ENABLED && (
                    <button
                      type="button"
                      onClick={() => submit("online")}
                      disabled={submitting !== null}
                      className="min-h-[48px] w-full px-4 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
                    >
                      {submitting === "online" ? <Loader2 size={16} className="animate-spin" /> : <GcIcon src="/gcnet/icons/action/act-qris.svg" size={16} />}
                      <span>
                        Bayar Sekarang {selected && <span className="font-mono tabular-nums">{formatRp(selected.price)}</span>}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => submit("kasir")}
                    disabled={submitting !== null}
                    className={`min-h-[46px] w-full px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${
                      ONLINE_ENABLED
                        ? "border border-gc-line bg-gc-panel text-gc-ink hover:bg-gc-soft hover:border-gc-accent/40"
                        : "bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent"
                    }`}
                  >
                    {submitting === "kasir" ? <Loader2 size={16} className="animate-spin" /> : <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={16} />}
                    <span>Bayar di Kasir</span>
                  </button>
                </div>
              )}

              <p className="text-xs text-gc-muted leading-relaxed text-center">
                {ONLINE_ENABLED
                  ? "Lunas QRIS langsung masuk antrean otomatis tanpa menunggu kasir."
                  : "Nomor antrean aktif setelah konfirmasi pembayaran di kasir."}
              </p>
            </div>
          </aside>
        </div>

        {/* Sticky action bar for mobile & tablet only */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 md:left-64 z-40 border-t border-gc-line bg-gc-panel/95 backdrop-blur">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
            {formError && (
              <p role="alert" className="rounded-lg border border-gc-red/35 bg-gc-red-soft px-3 py-2 text-xs font-semibold text-gc-red">
                {formError}
              </p>
            )}
            {step === 1 ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-gc-muted uppercase font-bold tracking-wider">Total</p>
                  <p className="font-mono text-lg font-extrabold tabular-nums text-gc-ink truncate">
                    {selected ? formatRp(selected.price) : "-"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={continueToStep2}
                  disabled={!selected || Boolean(schedulePastError)}
                  className="min-h-[44px] px-5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center gap-2 transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Lanjut <ArrowRight size={16} />
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                {ONLINE_ENABLED && (
                  <button
                    type="button"
                    onClick={() => submit("online")}
                    disabled={submitting !== null}
                    className="min-h-[44px] w-full sm:flex-1 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {submitting === "online" ? <Loader2 size={16} className="animate-spin" /> : <GcIcon src="/gcnet/icons/action/act-qris.svg" size={16} />}
                    <span>Bayar Sekarang {selected && <span className="font-mono tabular-nums">{formatRp(selected.price)}</span>}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => submit("kasir")}
                  disabled={submitting !== null}
                  className={`min-h-[44px] w-full sm:flex-1 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50 ${
                    ONLINE_ENABLED
                      ? "border border-gc-line bg-gc-panel text-gc-ink hover:bg-gc-soft hover:border-gc-line-focus"
                      : "bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent"
                  }`}
                >
                  {submitting === "kasir" ? <Loader2 size={16} className="animate-spin" /> : <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={16} />}
                  Bayar di Kasir
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
