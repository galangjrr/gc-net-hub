"use client";

import Link from "next/link";
import { DANA_QR_URL, DanaBox } from "./dana-box";
import Script from "next/script";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { onlinePrice, type PayChannel } from "@/lib/paket";
import { Download, Check, CheckCircle2, ChevronLeft, Copy, Gamepad2, HelpCircle, Hourglass, Loader2, Mail, RotateCw, Smartphone, Wallet } from "lucide-react";
import GcIcon from "@/components/gc-icon";
import { isValidBookingId } from "@/lib/booking-id";

type BookingView = {
  id: string;
  player_name: string;
  status: "pending" | "active";
  payment_status: "paid" | "unpaid";
  proof_at?: string | null;
  proof_reason?: string | null;
  payment_method: "online" | "kasir" | "dana";
  paid_at?: string | null;
  booking_type: string | null;
  start_time: string | null;
  scheduled_at: string | null;
  pc_name: string;
  paket_name: string;
  price: number;
  /** What was actually paid online (channel-priced); null for cash and older bookings. */
  paid_amount: number | null;
  expires_at: number | null;
  queue_position: number | null;
  has_email?: boolean;
  invoice_sent?: boolean;
};

type Method = PayChannel;
type Charge = { method: Method; orderId: string; qrImageUrl: string | null; qrDownloadUrl: string | null; deeplinkUrl: string | null };

const CLIENT_KEY = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "";
const ONLINE_ENABLED = Boolean(CLIENT_KEY);
const IS_SANDBOX = process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION !== "true";
const DEFAULT_USE_CORE_API = IS_SANDBOX || process.env.NEXT_PUBLIC_MIDTRANS_USE_CORE_API === "true";
const SNAP_SRC = !IS_SANDBOX
  ? "https://app.midtrans.com/snap/snap.js"
  : "https://app.sandbox.midtrans.com/snap/snap.js";
type SnapApi = { pay: (token: string, opts: { onSuccess?: () => void; onPending?: () => void; onError?: () => void; onClose?: () => void }) => void };
const orderKey = (id: string) => `gc-order-${id}`;
const chargeCacheKey = (id: string, method: Method) => `gc-charge-${id}-${method}`;

function readCachedCharge(id: string, method: Method): Charge | null {
  try {
    const raw = sessionStorage.getItem(chargeCacheKey(id, method));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { charge?: Charge; expiresAt?: number };
    if (parsed.charge && (!parsed.expiresAt || parsed.expiresAt > Date.now() + 15_000)) {
      return parsed.charge;
    }
    sessionStorage.removeItem(chargeCacheKey(id, method));
    return null;
  } catch {
    return null;
  }
}

function saveCachedCharge(id: string, charge: Charge, expiresAt: number | null) {
  try {
    sessionStorage.setItem(chargeCacheKey(id, charge.method), JSON.stringify({ charge, expiresAt }));
  } catch { /* ignore private mode */ }
}
const RECENT_KEY = "gc-recent-bookings";
const RECENT_META_KEY = "gc-recent-bookings-v2";

function rememberBookingCode(code: string, pcName?: string, paketName?: string) {
  if (!isValidBookingId(code)) return;
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    const next = [code, ...prev.filter((c) => c !== code && isValidBookingId(c))].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));

    const rawMeta = localStorage.getItem(RECENT_META_KEY);
    const prevMeta: { code: string; pcName?: string; paketName?: string }[] = rawMeta ? JSON.parse(rawMeta) : [];
    const nextMeta = [
      { code, pcName, paketName },
      ...prevMeta.filter((m) => m && m.code !== code && isValidBookingId(m.code)),
    ].slice(0, 5);
    localStorage.setItem(RECENT_META_KEY, JSON.stringify(nextMeta));
  } catch { /* ignore private mode */ }
}

function forgetBookingCode(code: string) {
  try {
    sessionStorage.removeItem(orderKey(code));
    sessionStorage.removeItem(chargeCacheKey(code, "qris"));
    sessionStorage.removeItem(chargeCacheKey(code, "gopay"));
    const raw = localStorage.getItem(RECENT_KEY);
    if (raw) {
      const prev: string[] = JSON.parse(raw);
      localStorage.setItem(RECENT_KEY, JSON.stringify(prev.filter((c) => c !== code)));
    }
    const rawMeta = localStorage.getItem(RECENT_META_KEY);
    if (rawMeta) {
      const prevMeta: { code: string }[] = JSON.parse(rawMeta);
      localStorage.setItem(RECENT_META_KEY, JSON.stringify(prevMeta.filter((m) => m?.code !== code)));
    }
  } catch { /* ignore */ }
}

const METHODS: { key: Method; label: string; hint: string; iconSrc?: string }[] = [
  { key: "qris", label: "QRIS", hint: "DANA, OVO, LinkAja, m-banking", iconSrc: "/gcnet/icons/action/act-qris.svg" },
  { key: "gopay", label: "GoPay", hint: "Langsung buka aplikasi GoPay" },
];

function readOrder(id: string): string | null {
  try { return sessionStorage.getItem(orderKey(id)); } catch { return null; }
}
function saveOrder(id: string, orderId: string) {
  try { sessionStorage.setItem(orderKey(id), orderId); } catch { /* private mode */ }
}
function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function wibTime(msOrIso: number | string): string {
  return new Date(msOrIso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).replace(".", ":") + " WIB";
}
function wibDateTime(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).replace(".", ":") + " WIB";
}
function scheduleLabel(b: BookingView): string | null {
  const iso = b.scheduled_at || b.start_time;
  if (!iso || (b.booking_type !== "slot" && b.booking_type !== "scheduled")) return null;
  return wibTime(iso);
}

function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function StatusSkeleton() {
  return (
    <div className="min-h-[100dvh] bg-gc-bg">
      <div className="max-w-3xl lg:max-w-[1100px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-10 pb-14 animate-pulse" aria-busy="true" aria-label="Memuat status booking">
        <div className="flex items-center justify-between mb-6">
          <div className="h-5 w-28 bg-gc-soft rounded" />
          <div className="h-5 w-24 bg-gc-soft rounded" />
        </div>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_420px] lg:gap-8 lg:items-start">
          <div className="space-y-4">
            <div className="h-24 rounded-2xl bg-gc-panel border border-gc-line" />
            <div className="h-56 rounded-2xl bg-gc-panel border border-gc-line" />
          </div>
          <div className="mt-5 lg:mt-0 h-80 rounded-2xl bg-gc-panel border border-gc-line" />
        </div>
      </div>
    </div>
  );
}

export default function BookingStatus() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();

  const isDebugMode = IS_SANDBOX && params.get("debug") === "1";
  const cameFromPayNow = useRef(Boolean(params.get("pay")));

  const [booking, setBooking] = useState<BookingView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "expired" | "notfound" | "error">("loading");
  const [now, setNow] = useState(() => Date.now());
  const [charge, setCharge] = useState<Charge | null>(null);
  const [charging, setCharging] = useState<Method | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [snapReady, setSnapReady] = useState(false);
  const [snapOrder, setSnapOrder] = useState<{ channel: Method; orderId: string; token: string } | null>(null);
  const [snapOpening, setSnapOpening] = useState<Method | null>(null);
  const [useCoreApi, setUseCoreApi] = useState(DEFAULT_USE_CORE_API);
  const [showOnlineForKasir, setShowOnlineForKasir] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cleared = useRef(false);
  const autoQrisStarted = useRef(false);

  const load = useCallback(async (): Promise<BookingView | null> => {
    try {
      const res = await fetch(`/api/bookings/${id}`, { cache: "no-store" });
      if (res.status === 410) {
        setState("expired");
        return null;
      }
      if (res.status === 404 || res.status === 400) {
        setState("notfound");
        return null;
      }
      if (!res.ok) throw new Error();
      const loaded: BookingView = await res.json();
      setBooking(loaded);
      rememberBookingCode(loaded.id, loaded.pc_name, loaded.paket_name);
      setState("ready");
      return loaded;
    } catch {
      setState((s) => (s === "ready" ? s : "error"));
      return null;
    }
  }, [id]);

  const checkPaid = useCallback(async (orderId: string | null, manual = false) => {
    let networkError = false;
    if (orderId) {
      try {
        const res = await fetch("/api/midtrans/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: orderId }),
        });
        if (!res.ok) networkError = true;
      } catch {
        networkError = true;
      }
    }
    const latest = await load();
    if (manual) {
      const checkedClock = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "Asia/Jakarta",
      }).replace(/\./g, ":");
      if (networkError && !latest) {
        setCheckFeedback({
          tone: "error",
          text: "Gagal mengecek status. Cek koneksi internet lalu coba lagi.",
        });
      } else if (latest && latest.payment_status === "paid") {
        setCheckFeedback(null);
      } else {
        setCheckFeedback({
          tone: "info",
          text: `Terakhir dicek ${checkedClock} WIB — pembayaran belum masuk. Tunggu 10 sampai 30 detik jika baru transfer.`,
        });
      }
    }
  }, [load]);

  // First load; a settled order may be remembered from before (refresh / app return).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- checkPaid only sets state after its fetches resolve
    checkPaid(readOrder(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Drop ?pay from the URL cleanly after reading intent.
  useEffect(() => {
    if (!cleared.current && params.get("pay")) {
      cleared.current = true;
      router.replace(`/booking/${id}`, { scroll: false });
    }
  }, [params, id, router]);

  // Back from GoPay / e-wallet app: tab visible again, check immediately.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && booking?.payment_status === "unpaid") checkPaid(readOrder(id));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [booking?.payment_status, checkPaid, id]);

  // Live: countdown each second, booking reload every 15s.
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); clearInterval(tick); };
  }, [load]);

  // While a QR/charge is open, poll settlement every 4s so the page flips to "Lunas" on its own.
  const pollOrderId = charge?.orderId ?? snapOrder?.orderId ?? null;
  useEffect(() => {
    if (!pollOrderId || booking?.payment_status !== "unpaid") return;
    const t = setInterval(async () => {
      setChecking(true);
      await checkPaid(pollOrderId, false);
      setChecking(false);
    }, 4000);
    return () => clearInterval(t);
  }, [pollOrderId, booking?.payment_status, checkPaid]);

  const openSnap = useCallback((order: { orderId: string; token: string }) => {
    const snap = (window as unknown as { snap?: SnapApi }).snap;
    if (!snap) return setNotice("Halaman pembayaran belum siap. Tunggu sebentar lalu coba lagi.");
    snap.pay(order.token, {
      onSuccess: () => checkPaid(order.orderId),
      onPending: () => checkPaid(order.orderId),
      onError: () => setNotice("Pembayaran gagal. Coba lagi, atau bayar tunai ke operator kasir."),
      onClose: () => checkPaid(order.orderId),
    });
  }, [checkPaid]);

  const startSnap = useCallback(async (channel: Method) => {
    if (snapOrder?.channel === channel) return openSnap(snapOrder);
    setNotice(null);
    setCheckFeedback(null);
    setSnapOpening(channel);
    try {
      const res = await fetch("/api/midtrans/snap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: id, channel }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.order_id) {
        setNotice(data?.error || "Pembayaran gagal dibuka. Coba lagi, atau bayar tunai ke operator kasir.");
        if (res.status === 409 || res.status === 410) load();
        return;
      }
      const order = { channel, orderId: data.order_id as string, token: data.token as string };
      saveOrder(id, order.orderId);
      setSnapOrder(order);
      openSnap(order);
    } catch {
      setNotice("Koneksi putus pas buka pembayaran. Coba lagi.");
    } finally {
      setSnapOpening(null);
    }
  }, [id, load, openSnap, snapOrder]);

  const startCharge = useCallback(async (method: Method) => {
    setNotice(null);
    setCheckFeedback(null);
    const cached = readCachedCharge(id, method);
    if (cached) {
      saveOrder(id, cached.orderId);
      setCharge(cached);
      if (method === "gopay" && cached.deeplinkUrl) window.location.href = cached.deeplinkUrl;
      return;
    }
    setCharging(method);
    try {
      const res = await fetch("/api/midtrans/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: id, method }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.order_id) {
        setCharging(null);
        setNotice(data?.error || "Pembayaran gagal dibuka. Coba lagi, atau bayar tunai ke operator kasir.");
        if (res.status === 409 || res.status === 410) load();
        return;
      }
      const nextCharge: Charge = { method, orderId: data.order_id, qrImageUrl: data.qrImageUrl ?? null, qrDownloadUrl: data.qrDownloadUrl ?? null, deeplinkUrl: data.deeplinkUrl ?? null };
      saveOrder(id, data.order_id);
      saveCachedCharge(id, nextCharge, booking?.expires_at ?? null);
      setCharge(nextCharge);
      setCharging(null);
      if (method === "gopay" && data.deeplinkUrl) window.location.href = data.deeplinkUrl;
    } catch {
      setCharging(null);
      setNotice("Koneksi putus pas buka pembayaran. Coba lagi.");
    }
  }, [id, load, booking?.expires_at]);

  // Auto-open QRIS directly when player clicked "Bayar Sekarang" (Core API mode), removing the redundant extra click.
  useEffect(() => {
    if (autoQrisStarted.current) return;
    if (!booking || booking.payment_status !== "unpaid") return;
    const msRemaining = booking.expires_at ? booking.expires_at - Date.now() : 0;
    if (msRemaining <= 0) return;
    if (!ONLINE_ENABLED || !useCoreApi || charge || charging) return;
    if (cameFromPayNow.current || booking.payment_method === "online") {
      autoQrisStarted.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kicks off initial QRIS fetch once
      void startCharge("qris");
    }
  }, [booking, useCoreApi, charge, charging, startCharge]);

  const cancelBooking = async () => {
    setCancelling(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/bookings/${id}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelling(false);
        setConfirmCancel(false);
        setNotice(data?.error || "Booking gagal dibatalkan. Coba lagi.");
        if (res.status === 409) void load();
        return;
      }
      forgetBookingCode(id);
      router.replace("/booking");
    } catch {
      setCancelling(false);
      setNotice("Koneksi putus pas membatalkan booking. Coba lagi.");
    }
  };

  const copyCode = async () => {
    setCopyError(false);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(id);
      } else {
        const ta = document.createElement("textarea");
        ta.value = id;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
    }
  };

  if (state === "loading") return <StatusSkeleton />;
  if (state === "expired") {
    return (
      <div className="min-h-[100dvh] bg-gc-bg text-gc-ink flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-xl border border-gc-line bg-gc-panel p-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gcnet/images/empty/empty-select-pc.png"
            alt=""
            width={112}
            height={112}
            className="w-28 h-28 mx-auto mb-3 object-contain"
          />
          <h1 className="text-base font-bold text-gc-ink">
            Waktu bayar <span className="font-mono tabular-nums">{id}</span> sudah habis
          </h1>
          <p className="text-sm text-gc-muted mt-1.5">Booking ini otomatis hangus karena melewati batas waktu bayar. Silakan buat booking baru.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link href="/bayar" className="min-h-[44px] px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-gc-ink text-sm font-bold inline-flex items-center transition">Cek kode lain</Link>
            <Link href="/booking" className="min-h-[44px] px-4 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center transition">Booking ulang</Link>
          </div>
        </div>
      </div>
    );
  }
  if (state === "notfound") {
    return (
      <div className="min-h-[100dvh] bg-gc-bg text-gc-ink flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-xl border border-gc-line bg-gc-panel p-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gcnet/images/empty/empty-select-pc.png"
            alt=""
            width={112}
            height={112}
            className="w-28 h-28 mx-auto mb-3 object-contain"
          />
          <h1 className="text-base font-bold text-gc-ink">
            Booking <span className="font-mono tabular-nums">{id}</span> nggak ketemu
          </h1>
          <p className="text-sm text-gc-muted mt-1.5">Kodenya salah, atau booking sudah hangus dan dibersihkan.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link href="/bayar" className="min-h-[44px] px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-gc-ink text-sm font-bold inline-flex items-center transition">Cek kode lain</Link>
            <Link href="/booking" className="min-h-[44px] px-4 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center transition">Booking ulang</Link>
          </div>
        </div>
      </div>
    );
  }
  if (state === "error" || !booking) {
    return (
      <div className="min-h-[100dvh] bg-gc-bg text-gc-ink flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-xl border border-gc-line bg-gc-panel p-6 text-center" role="alert">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gcnet/images/empty/empty-no-pc.png"
            alt=""
            width={112}
            height={112}
            className="w-28 h-28 mx-auto mb-3 object-contain"
          />
          <h1 className="text-base font-bold text-gc-ink">Status booking gagal dimuat</h1>
          <p className="text-sm text-gc-muted mt-1.5">Booking lu aman. Cek koneksi lalu coba lagi.</p>
          <button onClick={load} className="mt-5 min-h-[44px] px-4 rounded-lg bg-gc-panel hover:bg-gc-soft border border-gc-line hover:border-gc-line-focus text-gc-ink text-sm font-bold inline-flex items-center gap-2 transition">
            <RotateCw size={14} /> Coba lagi
          </button>
        </div>
      </div>
    );
  }

  const unpaid = booking.payment_status === "unpaid";
  const msLeft = booking.expires_at ? booking.expires_at - now : 0;
  // The admin is looking at a DANA screenshot: no clock, no second payment.
  const checkingProof = unpaid && Boolean(booking.proof_at);
  const expired = unpaid && !checkingProof && msLeft <= 0;
  const sched = scheduleLabel(booking);
  const totalPaid = booking.paid_amount ?? booking.price;
  const serviceFee = !unpaid ? Math.max(0, totalPaid - booking.price) : 0;
  const isKasirPrimary = unpaid && !expired && booking.payment_method === "kasir" && !cameFromPayNow.current;
  const showPaymentAside = unpaid && !expired;

  const renderOnlinePaymentBox = () => {
    if (!ONLINE_ENABLED) return null;

    if (!useCoreApi) {
      return (
        <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs">
          <Script src={SNAP_SRC} data-client-key={CLIENT_KEY} strategy="afterInteractive" onReady={() => setSnapReady(true)} />
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <GcIcon src="/gcnet/icons/action/act-qris.svg" size={17} className="text-gc-accent" />
              <h2 className="text-sm font-extrabold text-gc-ink">Bayar Online</h2>
            </div>
            <span className="text-[11px] font-bold text-gc-prepay bg-gc-prepay-fill border border-gc-prepay/30 px-2 py-0.5 rounded-md">Otomatis lunas</span>
          </div>

          <div className="space-y-2.5">
            {METHODS.map((m) => {
              const channelTotal = onlinePrice(booking.price, m.key);
              const fee = Math.max(0, channelTotal - booking.price);
              return (
                <button
                  key={m.key}
                  onClick={() => startSnap(m.key)}
                  disabled={!snapReady || snapOpening !== null}
                  className={`w-full flex items-center gap-3 p-3.5 rounded-xl border transition text-left disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka ${snapOrder?.channel === m.key ? "border-gc-accent bg-gc-accent/[0.08] ring-1 ring-gc-accent" : "border-gc-line bg-gc-bg hover:border-gc-accent/50 hover:bg-gc-soft"}`}
                >
                  <span className="w-10 h-10 rounded-lg bg-gc-accent/10 border border-gc-accent/25 flex items-center justify-center shrink-0 text-gc-accent">
                    {snapOpening === m.key || !snapReady ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : m.iconSrc ? (
                      <GcIcon src={m.iconSrc} size={18} />
                    ) : (
                      <Wallet size={17} />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-gc-ink">{snapOrder?.channel === m.key ? `Lanjut bayar ${m.label}` : m.label}</span>
                    <span className="block text-xs text-gc-muted">{m.hint}</span>
                  </span>
                  <span className="ml-auto text-right shrink-0">
                    <span className="block font-mono text-sm font-extrabold tabular-nums text-gc-ink">{formatRp(channelTotal)}</span>
                    {fee > 0 && <span className="block font-mono tabular-nums text-[11px] text-gc-muted">+{formatRp(fee)} biaya</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {snapOrder && (
            <div className="mt-4 pt-3.5 border-t border-gc-line space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-gc-muted inline-flex items-center gap-2">
                  {checking ? <Loader2 size={13} className="animate-spin text-gc-accent" /> : <span className="h-2 w-2 rounded-full bg-gc-prepay" />}
                  Menunggu pembayaran masuk
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    setChecking(true);
                    await checkPaid(snapOrder.orderId, true);
                    setChecking(false);
                  }}
                  disabled={checking}
                  className="min-h-[40px] px-3.5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                >
                  <RotateCw size={13} className={checking ? "animate-spin" : ""} /> Cek status
                </button>
              </div>
              {checkFeedback && (
                <p
                  role={checkFeedback.tone === "error" ? "alert" : "status"}
                  className={`text-xs rounded-lg px-3 py-2 border ${
                    checkFeedback.tone === "error"
                      ? "bg-gc-red-soft border-gc-red/30 text-gc-red font-semibold"
                      : "bg-gc-soft border-gc-line text-gc-muted"
                  }`}
                >
                  {checkFeedback.text}
                </p>
              )}
              <PaymentHelpDisclosure bookingId={booking.id} />
            </div>
          )}

          {!isKasirPrimary && (
            <p className="mt-4 pt-3.5 border-t border-gc-line text-xs text-gc-muted flex gap-2">
              <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={15} className="shrink-0 text-gc-postpay mt-0.5" />
              <span>
                Atau bayar tunai <span className="font-mono font-bold tabular-nums text-gc-ink">{formatRp(booking.price)}</span> di meja kasir dengan menunjukkan kode <span className="font-mono font-bold tabular-nums text-gc-ink">{booking.id}</span>.
              </span>
            </p>
          )}
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs">
        {!charge ? (
          charging === "qris" && (cameFromPayNow.current || booking.payment_method === "online") ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 size={24} className="animate-spin text-gc-accent" />
              <div>
                <p className="text-sm font-bold text-gc-ink">Menyiapkan kode QRIS...</p>
                <p className="text-xs text-gc-muted mt-0.5">Sebentar ya, kode bayar sedang dibuat.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2">
                  <GcIcon src="/gcnet/icons/action/act-qris.svg" size={17} className="text-gc-accent" />
                  <h2 className="text-sm font-extrabold text-gc-ink">Bayar Online</h2>
                </div>
                <span className="text-[11px] font-bold text-gc-prepay bg-gc-prepay-fill border border-gc-prepay/30 px-2 py-0.5 rounded-md">Otomatis lunas</span>
              </div>
              <div className="space-y-2.5">
                {METHODS.map((m) => {
                  const channelTotal = onlinePrice(booking.price, m.key);
                  const fee = Math.max(0, channelTotal - booking.price);
                  return (
                    <button
                      key={m.key}
                      onClick={() => startCharge(m.key)}
                      disabled={charging !== null}
                      className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-gc-line bg-gc-bg hover:border-gc-accent/50 hover:bg-gc-soft transition text-left disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
                    >
                      <span className="w-10 h-10 rounded-lg bg-gc-accent/10 border border-gc-accent/25 flex items-center justify-center shrink-0 text-gc-accent">
                        {charging === m.key ? (
                          <Loader2 size={17} className="animate-spin" />
                        ) : m.iconSrc ? (
                          <GcIcon src={m.iconSrc} size={18} />
                        ) : (
                          <Wallet size={17} />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-gc-ink">{m.label}</span>
                        <span className="block text-xs text-gc-muted">{m.hint}</span>
                      </span>
                      <span className="ml-auto text-right shrink-0">
                        <span className="block font-mono text-sm font-extrabold tabular-nums text-gc-ink">{formatRp(channelTotal)}</span>
                        {fee > 0 && <span className="block font-mono tabular-nums text-[11px] text-gc-muted">+{formatRp(fee)} biaya</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-gc-line">
              <button
                type="button"
                onClick={() => {
                  const alt: Method = charge.method === "qris" ? "gopay" : "qris";
                  setCharge(null);
                  setNotice(null);
                  setCheckFeedback(null);
                  void startCharge(alt);
                }}
                disabled={charging !== null}
                className="min-h-[36px] text-xs font-bold text-gc-accent hover:bg-gc-soft inline-flex items-center gap-1 rounded-md px-2 py-1 -ml-2 transition"
              >
                <Wallet size={13} /> {charge.method === "qris" ? "Ganti ke GoPay" : "Ganti ke QRIS"}
              </button>
              {booking.expires_at && (
                <span className="font-mono text-xs font-bold tabular-nums text-gc-postpay bg-gc-postpay-fill border border-gc-postpay/30 px-2.5 py-1 rounded-md inline-flex items-center gap-1">
                  <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={13} /> Sebelum {wibTime(booking.expires_at)}
                </span>
              )}
            </div>

            {charge.qrImageUrl && (
              <div className="flex flex-col items-center">
                <div className="w-full rounded-xl border border-gc-line bg-gc-bg p-4 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-2 pb-3 mb-3 border-b border-gc-line">
                    <div className="inline-flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/gcnet/brand/logo-mark.svg" alt="GC Net" width={22} height={22} className="w-[22px] h-[22px]" />
                      <span className="text-xs font-bold text-gc-ink">GC Net {charge.method.toUpperCase()}</span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-gc-accent">{booking.id}</span>
                  </div>
                  <div className="bg-white p-3.5 rounded-xl border border-gc-line shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={charge.qrImageUrl} alt={`QR ${charge.method}`} width={208} height={208} className="w-48 h-48 sm:w-52 sm:h-52" />
                  </div>
                  <p className="mt-3 font-mono text-lg font-extrabold tabular-nums text-gc-ink">
                    {formatRp(onlinePrice(booking.price, charge.method))}
                  </p>
                </div>
                {charge.qrDownloadUrl && (
                  <a
                    href={charge.qrDownloadUrl}
                    download={`QRIS-GCNet-${booking.id}.png`}
                    className="mt-4 min-h-[46px] w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985]"
                  >
                    <Download size={16} /> Unduh Kartu QRIS
                  </a>
                )}
                <p className="mt-3 text-xs text-gc-muted text-center leading-relaxed">
                  {charge.method === "qris"
                    ? "Bayar dari HP ini? Unduh kartu QRIS, buka DANA, OVO, GoPay, atau m-banking, lalu pilih Scan dari galeri."
                    : `Scan QR menggunakan aplikasi ${charge.method.toUpperCase()}.`}
                </p>
              </div>
            )}

            {charge.deeplinkUrl && (
              <a
                href={charge.deeplinkUrl}
                className="mt-3 min-h-[46px] w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985]"
              >
                <Smartphone size={16} /> Buka aplikasi GoPay
              </a>
            )}

            {!charge.qrImageUrl && !charge.deeplinkUrl && (
              <p className="text-sm text-gc-muted">Lanjutkan pembayaran di aplikasi {charge.method.toUpperCase()}.</p>
            )}

            {isDebugMode && (
              <div className="mt-4 p-3 rounded-lg border border-gc-postpay/35 bg-gc-postpay-fill text-xs text-gc-postpay space-y-1.5">
                <p className="font-bold">Testing Sandbox Midtrans</p>
                <p>
                  Salin URL gambar QR di atas lalu tempel di{" "}
                  <a
                    href="https://simulator.sandbox.midtrans.com/qris/index"
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-bold text-gc-ink"
                  >
                    Midtrans QRIS Simulator
                  </a>{" "}
                  untuk simulasi bayar lunas.
                </p>
              </div>
            )}

            <div className="mt-4 pt-3.5 border-t border-gc-line space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-gc-muted inline-flex items-center gap-2">
                  {checking ? <Loader2 size={13} className="animate-spin text-gc-accent" /> : <span className="h-2 w-2 rounded-full bg-gc-prepay" />}
                  Menunggu pembayaran masuk...
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    setChecking(true);
                    await checkPaid(charge.orderId, true);
                    setChecking(false);
                  }}
                  disabled={checking}
                  className="min-h-[40px] px-3.5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                >
                  <RotateCw size={13} className={checking ? "animate-spin" : ""} /> Cek status
                </button>
              </div>
              {checkFeedback && (
                <p
                  role={checkFeedback.tone === "error" ? "alert" : "status"}
                  className={`text-xs rounded-lg px-3 py-2 border ${
                    checkFeedback.tone === "error"
                      ? "bg-gc-red-soft border-gc-red/30 text-gc-red font-semibold"
                      : "bg-gc-soft border-gc-line text-gc-muted"
                  }`}
                >
                  {checkFeedback.text}
                </p>
              )}
              <PaymentHelpDisclosure bookingId={booking.id} />
            </div>
          </div>
        )}

        {!isKasirPrimary && (
          <p className="mt-4 pt-3.5 border-t border-gc-line text-xs text-gc-muted flex gap-2">
            <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={15} className="shrink-0 text-gc-postpay mt-0.5" />
            <span>
              Atau bayar tunai <span className="font-mono font-bold tabular-nums text-gc-ink">{formatRp(booking.price)}</span> di meja kasir dengan menunjukkan kode <span className="font-mono font-bold tabular-nums text-gc-ink">{booking.id}</span>.
            </span>
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className={`${showPaymentAside ? "max-w-3xl lg:max-w-[1100px]" : "max-w-2xl"} mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-10 pb-14`}>
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <Link
            href="/bayar"
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-semibold text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition rounded-lg px-2.5 py-2 -ml-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
          >
            <ChevronLeft size={16} /> Cek kode lain
          </Link>
          <div className="flex items-center gap-2">
            {isDebugMode && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-md border border-gc-postpay/35 bg-gc-postpay-fill text-[11px] font-bold uppercase tracking-wider text-gc-postpay">
                Mode Sandbox
              </span>
            )}
            <Link
              href="/booking"
              className="min-h-[38px] px-3 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft text-xs font-bold text-gc-ink inline-flex items-center transition"
            >
              Booking lagi
            </Link>
          </div>
        </header>

        <div className={showPaymentAside ? "lg:grid lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_420px] lg:gap-8 lg:items-start" : ""}>
          {/* Left / Main column: Booking Code + Status & Receipt Details + Cancel */}
          <main className="min-w-0 space-y-5">
            {/* Booking code banner */}
            <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="text-center sm:text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">Kode Booking</p>
                <button
                  onClick={copyCode}
                  className="mt-1 inline-flex items-center gap-2.5 font-mono text-3xl sm:text-4xl font-extrabold tracking-wider tabular-nums text-gc-ink hover:text-gc-accent transition rounded-lg py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka"
                  aria-label={`Salin kode booking ${id}`}
                >
                  <span>{id}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gc-line bg-gc-bg text-xs font-sans font-bold tracking-normal text-gc-muted">
                    {copied ? (
                      <>
                        <Check size={13} className="text-gc-prepay" />
                        <span className="text-gc-prepay">Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} />
                        <span>Salin</span>
                      </>
                    )}
                  </span>
                </button>
                {copyError && <p className="text-xs text-gc-muted mt-1">Gagal salin otomatis. Tahan kode di atas untuk menyalin manual.</p>}
              </div>

              {unpaid && !expired && !checkingProof && (
                <div className="text-center sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-gc-line">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gc-muted">Batas Bayar</p>
                  <p className="font-mono text-xl font-extrabold tabular-nums text-gc-postpay mt-0.5">
                    {clock(msLeft)}
                  </p>
                </div>
              )}
            </div>

            {/* Status & Official Receipt Card */}
            <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 sm:p-6 shadow-xs" aria-live="polite">
              {booking.status === "active" ? (
                <StatusLine icon={<Gamepad2 size={18} />} tone="green" title={`Lagi main di ${booking.pc_name}`} sub="Selamat main, GG." />
              ) : !unpaid ? (
                <StatusLine
                  icon={<CheckCircle2 size={18} />}
                  tone="green"
                  title="Pembayaran Lunas"
                  sub={sched
                    ? `Jadwal main jam ${sched} di ${booking.pc_name}. Tunjukkan bukti ini ke operator kasir saat datang.`
                    : booking.queue_position
                      ? `Antrean ke-${booking.queue_position} di ${booking.pc_name}. Tunjukkan bukti ini ke operator kasir saat giliran tiba.`
                      : `Masuk antrean ${booking.pc_name}. Tunjukkan bukti ini ke operator kasir saat datang.`}
                />
              ) : expired ? (
                <div className="space-y-4">
                  <StatusLine icon={<GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={18} />} tone="red" title="Waktu bayar habis" sub="Booking ini hangus karena melewati batas waktu." />
                  <Link
                    href="/booking"
                    className="min-h-[46px] w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center transition active:scale-[0.985]"
                  >
                    Booking Ulang
                  </Link>
                </div>
              ) : checkingProof ? (
                <StatusLine icon={<Hourglass size={18} />} tone="amber" title="Bukti bayar sedang dicek" sub="Masuk antrean begitu admin menerimanya." />
              ) : (
                <StatusLine
                  icon={<Hourglass size={18} />}
                  tone="amber"
                  title={`Menunggu bayar, sisa ${clock(msLeft)}`}
                  sub={isKasirPrimary ? "Datang ke meja kasir untuk konfirmasi tunai dan masuk antrean" : "Scan QRIS di samping atau bawah, antrean keluar otomatis setelah lunas"}
                  monoTitle
                />
              )}

              <dl className="mt-5 pt-4 border-t border-gc-line grid grid-cols-2 gap-y-3 text-sm">
                <dt className="text-gc-muted">Nickname</dt>
                <dd className="text-right font-bold text-gc-ink truncate">{booking.player_name}</dd>

                <dt className="text-gc-muted">Unit PC</dt>
                <dd className="text-right font-bold text-gc-ink">{booking.pc_name}</dd>

                <dt className="text-gc-muted">Paket</dt>
                <dd className="text-right font-bold text-gc-ink truncate">{booking.paket_name}</dd>

                {sched && (
                  <>
                    <dt className="text-gc-muted">Jadwal Main</dt>
                    <dd className="text-right font-mono font-bold tabular-nums text-gc-ink">{sched}</dd>
                  </>
                )}

                {!unpaid && (
                  <>
                    <dt className="text-gc-muted">Metode Bayar</dt>
                    <dd className="text-right font-bold text-gc-ink">
                      {booking.payment_method === "online" ? "Online (QRIS / E-Wallet)" : booking.payment_method === "dana" ? "QR DANA" : "Tunai di Kasir"}
                    </dd>

                    {booking.paid_at && (
                      <>
                        <dt className="text-gc-muted">Waktu Lunas</dt>
                        <dd className="text-right font-mono font-semibold tabular-nums text-gc-ink text-xs self-center">
                          {wibDateTime(booking.paid_at)}
                        </dd>
                      </>
                    )}

                    {serviceFee > 0 && (
                      <>
                        <dt className="text-gc-muted">Harga Paket</dt>
                        <dd className="text-right font-mono font-semibold tabular-nums text-gc-ink">
                          {formatRp(booking.price)}
                        </dd>
                        <dt className="text-gc-muted">Biaya Layanan</dt>
                        <dd className="text-right font-mono font-semibold tabular-nums text-gc-muted">
                          +{formatRp(serviceFee)}
                        </dd>
                      </>
                    )}
                  </>
                )}

                <dt className="text-gc-ink font-bold pt-3 border-t border-gc-line">
                  {unpaid ? "Harga Paket" : "Total Dibayar"}
                </dt>
                <dd className="text-right font-mono text-lg font-extrabold tabular-nums text-gc-accent pt-3 border-t border-gc-line">
                  {formatRp(totalPaid)}
                </dd>
              </dl>

              {/* Official Receipt Download & Email Confirmation for Paid Bookings */}
              {!unpaid && (
                <div className="mt-5 pt-4 border-t border-gc-line space-y-3">
                  <a
                    href={`/api/bookings/${booking.id}/receipt`}
                    download={`Bukti-Bayar-GCNet-${booking.id}.png`}
                    className="min-h-[46px] w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.985]"
                  >
                    <Download size={16} /> Simpan Bukti Bayar
                  </a>

                  {booking.invoice_sent && (
                    <p className="text-xs text-gc-muted flex items-center justify-center gap-1.5 text-center">
                      <Mail size={13} className="text-gc-prepay shrink-0" />
                      <span>Salinan invoice sudah dikirim ke email lu.</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            {notice && (
              <p role="alert" className="rounded-xl border border-gc-postpay/35 bg-gc-postpay-fill p-3.5 text-sm font-semibold text-gc-postpay">
                {notice}
              </p>
            )}

            {/* Inline Cancel for Unpaid Pending Booking (shown below details on desktop, after payment on mobile via order) */}
            {unpaid && !expired && !checkingProof && booking.status === "pending" && (
              <div className="hidden lg:block">
                {!confirmCancel ? (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="min-h-[44px] w-full rounded-xl border border-gc-line bg-gc-panel hover:bg-gc-red-soft hover:border-gc-red/35 hover:text-gc-red text-xs font-bold text-gc-muted transition"
                  >
                    Salah pilih PC atau paket? Batalkan booking ini
                  </button>
                ) : (
                  <div className="rounded-xl border border-gc-red/35 bg-gc-red-soft p-4 space-y-3" role="alert">
                    <p className="text-xs font-bold text-gc-red">
                      Yakin batalkan booking <span className="font-mono">{booking.id}</span>? Slot PC akan langsung dilepas dan lu bisa booking ulang.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={cancelBooking}
                        className="min-h-[40px] flex-1 rounded-lg bg-gc-red text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition"
                      >
                        {cancelling && <Loader2 size={13} className="animate-spin" />}
                        {cancelling ? "Membatalkan..." : "Ya, Batalkan"}
                      </button>
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => setConfirmCancel(false)}
                        className="min-h-[40px] px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft text-xs font-bold text-gc-ink transition"
                      >
                        Tidak
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>

          {/* Right column: Payment Action Panel (QRIS / GoPay / Kasir) */}
          {showPaymentAside && (
            <aside className="mt-5 lg:mt-0 lg:sticky lg:top-8 space-y-4">
              {checkingProof && <DanaBox id={booking.id} price={formatRp(booking.price)} checking rejected={null} onSent={load} />}

              {/* Debug-only Sandbox Switcher (?debug=1) */}
              {ONLINE_ENABLED && isDebugMode && !checkingProof && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-gc-postpay/35 bg-gc-postpay-fill">
                  <span className="text-xs font-bold text-gc-postpay">Mode Uji Sandbox</span>
                  <div className="inline-flex rounded-lg bg-gc-panel p-0.5 border border-gc-line">
                    <button
                      type="button"
                      onClick={() => { setUseCoreApi(true); setNotice(null); }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${useCoreApi ? "bg-gc-accent text-gc-on-accent" : "text-gc-muted hover:text-gc-ink"}`}
                    >
                      Core API
                    </button>
                    <button
                      type="button"
                      onClick={() => { setUseCoreApi(false); setCharge(null); setNotice(null); }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${!useCoreApi ? "bg-gc-accent text-gc-on-accent" : "text-gc-muted hover:text-gc-ink"}`}
                    >
                      Snap Popup
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Kasir Card when player chose "Bayar di Kasir" */}
              {isKasirPrimary && !checkingProof && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={18} className="text-gc-postpay" />
                        <h2 className="text-sm font-extrabold text-gc-ink">Bayar Tunai di Kasir</h2>
                      </div>
                      <span className="text-[11px] font-bold text-gc-postpay bg-gc-postpay-fill border border-gc-postpay/30 px-2 py-0.5 rounded-md">
                        Tanpa biaya admin
                      </span>
                    </div>
                    <p className="text-sm text-gc-muted leading-relaxed">
                      Datang ke meja operator kasir, sebutkan kode <strong className="font-mono text-gc-ink">{booking.id}</strong>, lalu bayar tunai{" "}
                      <strong className="font-mono tabular-nums text-gc-ink">{formatRp(booking.price)}</strong> sebelum waktu habis untuk masuk antrean.
                    </p>
                  </div>

                  {ONLINE_ENABLED && (
                    <div className="rounded-2xl border border-gc-line bg-gc-panel/70 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowOnlineForKasir((v) => !v)}
                        aria-expanded={showOnlineForKasir}
                        className="w-full min-h-[44px] px-4 py-3 text-xs font-bold text-gc-accent hover:bg-gc-soft flex items-center justify-between transition"
                      >
                        <span>Mau ganti bayar online biar langsung dapat antrean?</span>
                        <span className="text-gc-muted">{showOnlineForKasir ? "Tutup" : "Buka"}</span>
                      </button>
                      {showOnlineForKasir && <div className="p-3 pt-0">{renderOnlinePaymentBox()}</div>}
                    </div>
                  )}
                </div>
              )}

              {/* Online Payment Panel when player chose online */}
              {!isKasirPrimary && !checkingProof && ONLINE_ENABLED && renderOnlinePaymentBox()}

              {!ONLINE_ENABLED && !isKasirPrimary && !checkingProof && (
                <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 text-sm text-gc-muted flex gap-2.5 shadow-xs">
                  <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={16} className="shrink-0 text-gc-postpay mt-0.5" />
                  <span>
                    Datang ke operator kasir, tunjukkan kode <span className="font-mono font-bold tabular-nums text-gc-ink">{booking.id}</span>, dan bayar tunai untuk dapat nomor antrean.
                  </span>
                </div>
              )}

              {DANA_QR_URL && !checkingProof && (
                <DanaBox id={booking.id} price={formatRp(booking.price)} checking={false} rejected={booking.proof_reason ?? null} onSent={load} />
              )}

              {/* Mobile & tablet cancel button placed neatly after payment box */}
              {booking.status === "pending" && !checkingProof && (
                <div className="lg:hidden">
                  {!confirmCancel ? (
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(true)}
                      className="min-h-[44px] w-full rounded-xl border border-gc-line bg-gc-panel hover:bg-gc-red-soft hover:border-gc-red/35 hover:text-gc-red text-xs font-bold text-gc-muted transition"
                    >
                      Salah pilih PC atau paket? Batalkan booking ini
                    </button>
                  ) : (
                    <div className="rounded-xl border border-gc-red/35 bg-gc-red-soft p-4 space-y-3" role="alert">
                      <p className="text-xs font-bold text-gc-red">
                        Yakin batalkan booking <span className="font-mono">{booking.id}</span>? Slot PC akan langsung dilepas dan lu bisa booking ulang.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={cancelBooking}
                          className="min-h-[40px] flex-1 rounded-lg bg-gc-red text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition"
                        >
                          {cancelling && <Loader2 size={13} className="animate-spin" />}
                          {cancelling ? "Membatalkan..." : "Ya, Batalkan"}
                        </button>
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={() => setConfirmCancel(false)}
                          className="min-h-[40px] px-4 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft text-xs font-bold text-gc-ink transition"
                        >
                          Tidak
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>

        <footer className="mt-10 pt-5 border-t border-gc-line/70 flex flex-wrap justify-center gap-6 text-sm font-semibold">
          <Link href="/" className="min-h-[44px] inline-flex items-center text-gc-muted hover:text-gc-ink transition px-1">Beranda</Link>
          <Link href="/booking" className="min-h-[44px] inline-flex items-center text-gc-muted hover:text-gc-ink transition px-1">Booking lagi</Link>
          <Link href="/bayar" className="min-h-[44px] inline-flex items-center text-gc-muted hover:text-gc-ink transition px-1">Cek kode lain</Link>
        </footer>
      </div>
    </div>
  );
}

function PaymentHelpDisclosure({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-xs font-semibold text-gc-muted hover:text-gc-ink inline-flex items-center gap-1.5 transition py-1"
      >
        <HelpCircle size={13} className="text-gc-accent" />
        <span>Sudah bayar tapi status belum berubah?</span>
      </button>
      {open && (
        <div className="mt-2 rounded-lg border border-gc-line bg-gc-bg p-3 text-xs text-gc-muted space-y-1.5 leading-relaxed">
          <p>1. Verifikasi QRIS atau GoPay biasanya masuk otomatis dalam 10 sampai 30 detik.</p>
          <p>2. Klik tombol <strong className="text-gc-ink">Cek status</strong> di atas untuk menyinkronkan ulang.</p>
          <p>3. Jika saldo sudah terpotong lebih dari 1 menit, simpan screenshot bukti transfer dan tunjukkan kode <strong className="font-mono text-gc-ink">{bookingId}</strong> ke operator kasir agar langsung dibantu.</p>
        </div>
      )}
    </div>
  );
}

function StatusLine({ icon, tone, title, sub, monoTitle = false }: { icon: React.ReactNode; tone: "green" | "amber" | "red"; title: string; sub: string; monoTitle?: boolean }) {
  const toneClass =
    tone === "green"
      ? { text: "text-gc-prepay", badge: "bg-gc-prepay-fill border-gc-prepay/30 text-gc-prepay" }
      : tone === "amber"
        ? { text: "text-gc-postpay", badge: "bg-gc-postpay-fill border-gc-postpay/30 text-gc-postpay" }
        : { text: "text-gc-red", badge: "bg-gc-red-soft border-gc-red/30 text-gc-red" };
  return (
    <div className="flex gap-3 items-start">
      <span className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${toneClass.badge}`}>{icon}</span>
      <div>
        <p className={`text-base font-bold ${toneClass.text} ${monoTitle ? "font-mono tabular-nums" : ""}`}>{title}</p>
        <p className="text-sm text-gc-muted mt-0.5">{sub}</p>
      </div>
    </div>
  );
}
