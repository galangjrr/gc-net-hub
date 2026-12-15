"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, RotateCw, Sparkles } from "lucide-react";
import GcIcon from "@/components/gc-icon";
import type { DatabaseSchema, Paket } from "@/lib/db";
import { customPaketFor, CUSTOM_MIN_PRICE, CUSTOM_MAX_PRICE, PAKET_GROUPS, paketGroupOf as groupOf, groupPakets, durationLabel, rupiah, onlinePrice, type PaketGroup as Group } from "@/lib/paket";
import { pcWaitMinutes, billingStale, waitLabel } from "@/lib/booking-rules";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";

type Db = Pick<DatabaseSchema, "pcs" | "pakets" | "bookings"> & { syncedAt?: string | null };
const ONLINE_ENABLED = Boolean(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);
const DRAFT_KEY = "gc-booking-draft-v1";
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

/** Today at HH:MM local time, as ISO. */
function todayAt(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toISOString();
}

/** Local HH:MM N minutes from now (rounded up to nearest 5 minutes), null if crosses midnight. */
function hoursFromNowHHMM(offsetMinutes: number): string | null {
  const now = new Date();
  const target = new Date(now.getTime() + offsetMinutes * 60_000);
  const rem = target.getMinutes() % 5;
  if (rem > 0) target.setMinutes(target.getMinutes() + (5 - rem));
  if (target.getDate() !== now.getDate()) return null;
  return `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
}

export function CheckoutSkeleton() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10 animate-pulse" aria-busy="true" aria-label="Memuat halaman booking">
      <div className="h-4 w-24 bg-gc-soft rounded mb-3" />
      <div className="h-7 w-56 bg-gc-soft rounded mb-6" />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl bg-gc-panel border border-gc-line" />
        ))}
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
    const p = db?.pakets.find((x) => x.id === paketParam && !x.is_custom);
    return p ? { ...p, isCustom: false as const } : null;
  }, [paketParam, db]);

  const groups = useMemo(() => groupPakets(db?.pakets || []), [db]);

  const paketInUrl = db?.pakets.find((x) => x.id === paketParam);
  const group: Group = groupPick ?? (paketParam?.startsWith("custom-") ? "nominal" : paketInUrl ? groupOf(paketInUrl) : "jam");

  const isFixed = Boolean(selected && !selected.isCustom && selected.fixed_start_time);
  const startTime = isFixed ? (selected as Paket).fixed_start_time! : timeParam !== "now" ? timeParam : null;

  const pcOptions = useMemo(() => {
    if (!db) return [];
    return [...db.pcs]
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }))
      .map((pc) => ({ pc, wait: pcWaitMinutes(pc, db.bookings, db.pakets) }));
  }, [db]);
  const bookableWaits = pcOptions.map((o) => o.wait).filter((w): w is number => w !== null);
  const bestWait = bookableWaits.length ? Math.min(...bookableWaits) : null;
  const fastestPc = bestWait !== null ? pcOptions.find((o) => o.wait === bestWait) ?? null : null;
  const hasFasterPcs = bestWait !== null && bookableWaits.some((w) => w > bestWait);
  const stale = billingStale(db?.syncedAt);
  const pcParam = params.get("pc");
  const chosen = pcOptions.find((o) => o.pc.id === pcParam && o.wait !== null) ?? null;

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
    if (isFixed || timeParam === "now") return null;
    if (!/^\d{2}:\d{2}$/.test(timeParam)) return null;
    if (new Date(todayAt(timeParam)).getTime() < Date.now()) {
      return "Jam itu sudah lewat. Pilih jam yang belum lewat hari ini.";
    }
    return null;
  }, [isFixed, timeParam]);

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
      setPcError("Pilih unit PC dulu atau klik tombol Pilihkan PC tercepat.");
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
          scheduled_at: startTime ? todayAt(startTime) : null,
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
          <p className="text-sm text-gc-muted mt-1">Cek koneksi internet lu, lalu coba lagi.</p>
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

  const tabs = PAKET_GROUPS;
  const customValid = customInput !== "" && customPaketFor(Number(customInput));
  const quickTime1h = hoursFromNowHHMM(60);
  const quickTime2h = hoursFromNowHHMM(120);

  const renderPcButton = ({ pc, wait }: { pc: DatabaseSchema["pcs"][number]; wait: number | null }) => {
    const active = chosen?.pc.id === pc.id;
    const recommended = !startTime && !stale && hasFasterPcs && wait === bestWait;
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
        className={`relative text-left p-2.5 min-h-[64px] rounded-lg border transition disabled:opacity-45 disabled:cursor-not-allowed ${
          active
            ? "border-gc-accent bg-gc-accent/10 ring-1 ring-gc-accent"
            : "border-gc-line bg-gc-panel hover:border-gc-line-focus hover:bg-gc-hover/40"
        }`}
      >
        <span className="flex items-center gap-1.5 text-sm font-bold text-gc-ink">
          <GcIcon
            src="/gcnet/icons/nav/nav-komputer.svg"
            size={14}
            className={wait === 0 ? "text-gc-prepay" : wait === null ? "text-gc-red" : "text-gc-muted"}
          />
          <span className="truncate">{pc.name}</span>
        </span>
        <span className={`block text-[11px] mt-0.5 font-semibold ${wait === null ? "text-gc-red" : stale ? "text-gc-muted" : wait === 0 ? "text-gc-prepay" : "text-gc-postpay"}`}>
          {wait === null ? "Maintenance" : stale ? "Status tidak live" : waitLabel(wait)}
        </span>
        {recommended && (
          <span className="mt-1.5 inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-gc-accent text-gc-on-accent">
            Tercepat
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-2xl mx-auto px-4 pt-5 sm:pt-10 pb-44">
        <div>
          {/* Header + progress */}
          <div className="flex items-center justify-between gap-3 mb-5">
            {step === 1 ? (
              <Link href="/" className="min-h-[40px] px-2.5 -ml-2.5 rounded-lg text-sm font-semibold text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition inline-flex items-center gap-1.5">
                <ArrowLeft size={16} /> Beranda
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => router.back()}
                className="min-h-[40px] px-2.5 -ml-2.5 rounded-lg text-sm font-semibold text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={16} /> Ganti paket
              </button>
            )}
            <div className="inline-flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/gcnet/brand/logo-mark.svg" alt="GC Net" width={20} height={20} className="w-5 h-5" />
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-gc-muted tabular-nums">Langkah {step} dari 2</span>
            </div>
          </div>
          <div className="flex gap-1.5 mb-6" aria-hidden="true">
            <div className="h-1.5 flex-1 rounded-full bg-gc-accent" />
            <div className={`h-1.5 flex-1 rounded-full transition-colors ${step === 2 ? "bg-gc-accent" : "bg-gc-soft"}`} />
          </div>

          {step === 1 ? (
            <>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gc-ink">Mau main berapa lama?</h1>
              <p className="text-sm text-gc-muted mt-1 mb-5">Langkah berikutnya tinggal pilih PC kosong dan isi nama.</p>

              <div role="tablist" aria-label="Jenis paket" className="flex gap-1 p-1 rounded-lg bg-gc-soft border border-gc-line mb-4">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={group === t.key}
                    onClick={() => setGroup(t.key)}
                    className={`flex-1 min-h-[40px] rounded-md text-xs sm:text-sm font-bold transition ${
                      group === t.key ? "bg-gc-panel text-gc-ink shadow-xs border border-gc-line/70" : "text-gc-muted hover:text-gc-ink"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {groups[group].length === 0 ? (
                <div className="py-8 px-4 text-center border border-dashed border-gc-line bg-gc-panel rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/gcnet/images/empty/empty-select-pc.png" alt="" width={104} height={104} className="w-24 h-24 mx-auto mb-2 object-contain" />
                  <p className="text-sm text-gc-muted">Belum ada paket di kategori ini.</p>
                </div>
              ) : (
                <div role="radiogroup" aria-label="Pilih paket" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {groups[group].map((p) => {
                    const active = paketParam === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => pickPaket(p.id)}
                        className={`relative text-left p-3 sm:p-3.5 rounded-xl border transition ${
                          active ? "border-gc-accent bg-gc-accent/10 ring-1 ring-gc-accent" : "border-gc-line bg-gc-panel hover:border-gc-line-focus hover:bg-gc-hover/40"
                        }`}
                      >
                        {active && <Check size={14} className="absolute top-2.5 right-2.5 text-gc-accent" />}
                        <span className="block text-sm font-bold text-gc-ink pr-4">{group === "malam" ? p.name : durationLabel(p)}</span>
                        {(group === "malam" || p.name !== durationLabel(p)) && (
                          <span className="block text-[11px] text-gc-muted mt-0.5">{group === "malam" ? durationLabel(p) : p.name}</span>
                        )}
                        <span className={`block font-mono text-base font-extrabold tabular-nums mt-2 ${active ? "text-gc-accent" : "text-gc-ink"}`}>{rupiah(p.price)}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {group === "nominal" && (
                <div className="mt-3 p-3.5 rounded-xl border border-gc-line bg-gc-panel">
                  <label htmlFor="custom-nominal" className="block text-sm font-bold text-gc-ink">Punya uang pas sendiri?</label>
                  <p className="text-[11px] text-gc-muted mb-2.5">
                    Rp1.000 dapet 15 menit. Kelipatan Rp1.000, <span className="font-mono tabular-nums">{rupiah(CUSTOM_MIN_PRICE)}</span> sampai <span className="font-mono tabular-nums">{rupiah(CUSTOM_MAX_PRICE)}</span>.
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-gc-muted">Rp</span>
                    <input
                      id="custom-nominal"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="12000"
                      value={customInput}
                      onChange={(e) => onCustomChange(e.target.value)}
                      aria-invalid={Boolean(customErrorMsg)}
                      className="h-10 w-full sm:w-44 px-3 rounded-lg bg-gc-bg border border-gc-line text-gc-ink placeholder:text-gc-muted font-mono text-base sm:text-sm font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition"
                    />
                    {customValid && (
                      <span className="text-xs font-bold whitespace-nowrap px-2 py-1 rounded-md bg-gc-prepay-fill text-gc-prepay border border-gc-prepay/30">
                        {durationLabel(customValid)}
                      </span>
                    )}
                  </div>
                  {customErrorMsg && (
                    <p role="alert" className="text-xs font-semibold text-gc-red mt-1.5">{customErrorMsg}</p>
                  )}
                </div>
              )}

              {/* When to play */}
              {selected && (
                <fieldset className="mt-6">
                  <legend className="text-sm font-bold text-gc-ink mb-2">Kapan mainnya?</legend>
                  {isFixed ? (
                    <p className="text-sm text-gc-ink flex items-center gap-2 rounded-lg border border-gc-line bg-gc-panel px-3.5 py-2.5">
                      <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={15} className="text-gc-accent" />
                      <span>Paket ini mulai jam <span className="font-mono font-bold tabular-nums">{(selected as Paket).fixed_start_time}</span> WIB.</span>
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          aria-pressed={timeParam === "now"}
                          onClick={() => {
                            setFormError(null);
                            go({ time: null }, true);
                          }}
                          className={`min-h-[44px] px-4 rounded-lg border text-sm font-bold transition ${
                            timeParam === "now"
                              ? "border-gc-accent bg-gc-accent/10 text-gc-ink ring-1 ring-gc-accent"
                              : "border-gc-line bg-gc-panel text-gc-muted hover:text-gc-ink hover:border-gc-line-focus"
                          }`}
                        >
                          Sekarang, masuk antrean
                        </button>
                        <div className={`min-h-[44px] px-3 rounded-lg border flex items-center gap-2 transition ${
                          schedulePastError
                            ? "border-gc-red bg-gc-red-soft/50"
                            : timeParam !== "now"
                              ? "border-gc-accent bg-gc-accent/10 ring-1 ring-gc-accent"
                              : "border-gc-line bg-gc-panel hover:border-gc-line-focus"
                        }`}>
                          <label htmlFor="schedule-time" className="text-sm font-bold text-gc-muted whitespace-nowrap">Jam tertentu</label>
                          <input
                            id="schedule-time"
                            type="time"
                            value={scheduleTime}
                            onChange={(e) => {
                              setFormError(null);
                              setScheduleTime(e.target.value);
                              go({ time: e.target.value || null }, true);
                            }}
                            className="bg-transparent text-gc-ink font-mono text-base sm:text-sm font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-gc-marka rounded dark:[color-scheme:dark]"
                          />
                        </div>
                      </div>

                      {(quickTime1h || quickTime2h) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-gc-muted mr-1">Cepat:</span>
                          {quickTime1h && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                setScheduleTime(quickTime1h);
                                go({ time: quickTime1h }, true);
                              }}
                              className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold transition ${
                                timeParam === quickTime1h
                                  ? "border-gc-accent bg-gc-accent/10 text-gc-accent"
                                  : "border-gc-line bg-gc-panel text-gc-muted hover:text-gc-ink hover:border-gc-line-focus"
                              }`}
                            >
                              +1 jam ({quickTime1h})
                            </button>
                          )}
                          {quickTime2h && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                setScheduleTime(quickTime2h);
                                go({ time: quickTime2h }, true);
                              }}
                              className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold transition ${
                                timeParam === quickTime2h
                                  ? "border-gc-accent bg-gc-accent/10 text-gc-accent"
                                  : "border-gc-line bg-gc-panel text-gc-muted hover:text-gc-ink hover:border-gc-line-focus"
                              }`}
                            >
                              +2 jam ({quickTime2h})
                            </button>
                          )}
                        </div>
                      )}

                      {schedulePastError && (
                        <p role="alert" className="text-xs font-semibold text-gc-red">{schedulePastError}</p>
                      )}
                    </div>
                  )}
                </fieldset>
              )}
            </>
          ) : (
            selected && (
              <>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gc-ink">Pilih PC dan isi nama</h1>
                <p className="text-sm text-gc-muted mt-1 mb-5">Terus pilih cara bayar di bawah.</p>

                {/* Summary */}
                <div className="rounded-xl border border-gc-line bg-gc-panel p-4 mb-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-gc-ink">{selected.isCustom ? selected.name : durationLabel(selected)}</p>
                      <p className="text-[11px] text-gc-muted">{startTime ? `Mulai jam ${startTime} WIB hari ini` : "Main sekarang, ikut antrean"}</p>
                    </div>
                    <p className="font-mono text-lg font-extrabold tabular-nums text-gc-accent">{rupiah(selected.price)}</p>
                  </div>
                  <p className="mt-2 pt-2 border-t border-gc-line text-[11px] text-gc-muted">
                    Unit PC: <span className="font-bold text-gc-ink">{chosen ? chosen.pc.name : "belum dipilih"}</span>
                  </p>
                </div>

                {/* Pilih PC dengan shortcut tercepat + pengelompokan status */}
                <fieldset ref={pcSectionRef} className="mb-5">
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
                        className="min-h-[36px] px-3 rounded-lg bg-gc-accent/12 hover:bg-gc-accent/20 border border-gc-accent/35 text-gc-accent text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <Sparkles size={13} />
                        <span>Pilihkan PC tercepat ({fastestPc.pc.name})</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-gc-muted mb-3">
                    {startTime ? "Booking jam tertentu, PC dipakai mulai jam itu." : stale ? "Pilih PC yang lu mau." : hasFasterPcs ? "Yang bertanda Tercepat paling cepat kosong." : "Semua PC sama cepatnya, pilih yang lu suka."}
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
                    <div className="py-8 px-4 text-center border border-dashed border-gc-line bg-gc-panel rounded-xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/gcnet/images/empty/empty-no-pc.png" alt="" width={104} height={104} className="w-24 h-24 mx-auto mb-2 object-contain" />
                      <p className="text-sm text-gc-muted">Belum ada data PC.</p>
                    </div>
                  ) : (
                    <div role="radiogroup" aria-label="Pilih PC" className="space-y-4">
                      {freePcs.length > 0 && (
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-gc-prepay mb-2">
                            {stale ? `Unit Tersedia (${freePcs.length})` : `Kosong Sekarang (${freePcs.length})`}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {freePcs.map(renderPcButton)}
                          </div>
                        </div>
                      )}

                      {queuedPcs.length > 0 && (
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-gc-postpay mb-2">
                            Sedang Dipakai / Antre ({queuedPcs.length})
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {queuedPcs.map(renderPcButton)}
                          </div>
                        </div>
                      )}

                      {maintPcs.length > 0 && (
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-gc-muted mb-2">
                            Maintenance ({maintPcs.length})
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {maintPcs.map(renderPcButton)}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </fieldset>

                <div className="space-y-4">
                  <div>
                    <label htmlFor="nickname" className="block text-sm font-bold text-gc-ink mb-1.5">Nickname</label>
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
                      placeholder="Nama yang dipanggil operator kasir"
                      className={`h-11 w-full px-3 rounded-lg bg-gc-panel border text-gc-ink placeholder:text-gc-muted text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition ${
                        nicknameError ? "border-gc-red" : "border-gc-line"
                      }`}
                    />
                    {nicknameError && (
                      <p role="alert" className="text-xs font-semibold text-gc-red mt-1.5">{nicknameError}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="email" className="block text-sm font-bold text-gc-ink mb-1.5">
                      Email <span className="font-normal text-gc-muted">opsional, buat kirim bukti bayar</span>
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
                      className={`h-11 w-full px-3 rounded-lg bg-gc-panel border text-gc-ink placeholder:text-gc-muted text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition ${
                        emailError ? "border-gc-red" : "border-gc-line"
                      }`}
                    />
                    {emailError && (
                      <p role="alert" className="text-xs font-semibold text-gc-red mt-1.5">{emailError}</p>
                    )}
                  </div>
                </div>

                {/* Transparansi biaya layanan & batas waktu */}
                <ul className="mt-5 space-y-2.5 text-xs text-gc-muted rounded-xl border border-gc-line bg-gc-panel p-4">
                  <li className="flex gap-2.5">
                    <GcIcon src="/gcnet/icons/action/act-qris.svg" size={16} className="shrink-0 text-gc-accent mt-0.5" />
                    <span className="leading-relaxed">
                      <strong className="text-gc-ink">Bayar online</strong>{selected ? <>: QRIS <span className="font-mono font-bold tabular-nums text-gc-ink">{rupiah(onlinePrice(selected.price))}</span> (+0,7%), GoPay <span className="font-mono font-bold tabular-nums text-gc-ink">{rupiah(onlinePrice(selected.price, "gopay"))}</span> (+2%)</> : ""}. Batas bayar <strong className="text-gc-ink">15 menit</strong>, lunas langsung dapat nomor antrean.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={16} className="shrink-0 text-gc-postpay mt-0.5" />
                    <span className="leading-relaxed">
                      <strong className="text-gc-ink">Bayar di kasir</strong>: tanpa biaya layanan, nomor antrean keluar setelah diterima operator kasir (OP). Booking hangus jika <strong className="text-gc-ink">30 menit</strong> belum dibayar.
                    </span>
                  </li>
                </ul>
              </>
            )
          )}
        </div>

        {/* Action bar pinned to bottom */}
        <div className="fixed bottom-0 left-0 right-0 md:left-64 z-40 border-t border-gc-line bg-gc-panel/95 backdrop-blur">
          <div className="max-w-2xl mx-auto px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
            {formError && (
              <p role="alert" className="rounded-lg border border-gc-red/35 bg-gc-red-soft px-3 py-2 text-xs font-semibold text-gc-red">
                {formError}
              </p>
            )}
            {step === 1 ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-gc-muted uppercase font-bold tracking-wider">Total Tunai</p>
                  <p className="font-mono text-lg font-extrabold tabular-nums text-gc-ink truncate">{selected ? rupiah(selected.price) : "-"}</p>
                </div>
                <button
                  type="button"
                  onClick={continueToStep2}
                  disabled={!selected || Boolean(schedulePastError)}
                  className="min-h-[44px] px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center gap-2 transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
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
                    className="min-h-[44px] w-full sm:flex-1 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {submitting === "online" ? <Loader2 size={16} className="animate-spin" /> : <GcIcon src="/gcnet/icons/action/act-qris.svg" size={16} />}
                    <span>Bayar Sekarang {selected && <span className="font-mono tabular-nums">{rupiah(onlinePrice(selected.price))}</span>}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => submit("kasir")}
                  disabled={submitting !== null}
                  className={`min-h-[44px] w-full sm:flex-1 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50 ${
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
