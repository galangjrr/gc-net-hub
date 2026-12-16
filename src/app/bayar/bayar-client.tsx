"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  Wallet,
} from "lucide-react";
import GcIcon from "@/components/gc-icon";
import { onlinePrice } from "@/lib/paket";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";
import { BOOKING_ID_MAX_LEN, isValidBookingId } from "@/lib/booking-id";

type BookingPreview = {
  id: string;
  player_name: string;
  status: "pending" | "active";
  payment_status: "paid" | "unpaid";
  payment_method: "online" | "kasir";
  pc_name: string;
  paket_name: string;
  price: number;
  paid_amount: number | null;
  expires_at: number | null;
  queue_position: number | null;
};

type MemberBookingItem = {
  id: string;
  pc_name?: string;
  paket_name?: string;
  price?: number;
  status: string;
  payment_status: string;
};

type RecentEntry = { code: string; pcName?: string; paketName?: string };

const RECENT_KEY = "gc-recent-bookings";
const RECENT_META_KEY = "gc-recent-bookings-v2";

function readRecentEntries(): RecentEntry[] {
  try {
    const rawMeta = localStorage.getItem(RECENT_META_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta);
      if (Array.isArray(parsed)) {
        const valid = parsed
          .filter((x): x is RecentEntry => Boolean(x && isValidBookingId(x.code)))
          .slice(0, 5);
        if (valid.length > 0) return valid;
      }
    }
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => isValidBookingId(c)).slice(0, 5).map((code) => ({ code }))
      : [];
  } catch {
    return [];
  }
}

function formatExpiryLabel(expiresAt: number | null): string | null {
  if (!expiresAt) return null;
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return "Waktu bayar habis";
  const mins = Math.ceil(diffMs / 60_000);
  const wib = new Date(expiresAt)
    .toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })
    .replace(".", ":");
  return `Sisa ±${mins} mnt (sebelum ${wib} WIB)`;
}

function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export default function BayarClient() {
  const router = useRouter();
  const [codeInput, setCodeInput] = useState("");
  const [lookupState, setLookupState] = useState<"idle" | "loading" | "found" | "notfound" | "error">("idle");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [preview, setPreview] = useState<BookingPreview | null>(null);
  const [recentEntries, setRecentEntries] = useState<RecentEntry[]>([]);
  const [memberUnpaid, setMemberUnpaid] = useState<MemberBookingItem[]>([]);
  const [loadingMember, setLoadingMember] = useState(true);

  useEffect(() => {
    setRecentEntries(readRecentEntries());

    let mounted = true;
    async function loadMemberUnpaid() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) {
          if (mounted) setLoadingMember(false);
          return;
        }
        const res = await memberFetch("/api/member/bookings", { cache: "no-store" }, session.access_token);
        if (res.ok) {
          const data = await res.json();
          const list: MemberBookingItem[] = Array.isArray(data) ? data : Array.isArray(data?.bookings) ? data.bookings : [];
          if (mounted) {
            setMemberUnpaid(list.filter((b) => b.payment_status === "unpaid" && b.status === "pending" && isValidBookingId(b.id)));
          }
        }
      } catch {
        // Silent fallback: member lookup is optional convenience
      } finally {
        if (mounted) setLoadingMember(false);
      }
    }
    loadMemberUnpaid();
    return () => {
      mounted = false;
    };
  }, []);

  const searchBooking = async (rawCode: string) => {
    const normalized = rawCode.trim().toUpperCase();
    setCodeInput(normalized);
    setLookupError(null);

    if (!isValidBookingId(normalized)) {
      setPreview(null);
      setLookupState("error");
      setLookupError("Format kode booking tidak valid. Contoh: GC7K9M2P4X atau kode lama GC1234.");
      return;
    }

    setLookupState("loading");
    try {
      const res = await fetch(`/api/bookings/${normalized}`, { cache: "no-store" });
      if (res.status === 410) {
        setPreview(null);
        setLookupState("notfound");
        setLookupError(`Waktu bayar booking ${normalized} sudah habis. Silakan buat booking baru.`);
        return;
      }
      if (res.status === 404 || res.status === 400) {
        setPreview(null);
        setLookupState("notfound");
        setLookupError(`Booking ${normalized} tidak ditemukan. Cek ulang kodenya ya.`);
        return;
      }
      if (!res.ok) throw new Error("server_error");
      const data: BookingPreview = await res.json();
      setPreview(data);
      setLookupState("found");
    } catch {
      setPreview(null);
      setLookupState("error");
      setLookupError("Gagal memeriksa kode booking. Cek koneksi lalu coba lagi.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    searchBooking(codeInput);
  };

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-3xl lg:max-w-[1100px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-10 pb-14">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-gc-line">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/gcnet/brand/logo-mark.svg"
              alt="GC Net"
              width={36}
              height={36}
              className="w-9 h-9 mt-0.5 shrink-0"
            />
            <div>
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-gc-ink leading-tight">
                Bayar Booking
              </h1>
              <p className="text-sm text-gc-muted mt-1">
                Masukkan kode booking untuk bayar via QRIS atau GoPay
              </p>
            </div>
          </div>
        </header>

        <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:items-start">
          {/* Left Column: Lookup Form + Preview + Member Pending */}
          <main className="min-w-0 space-y-5">
            <section
              aria-labelledby="lookup-heading"
              className="rounded-2xl border border-gc-line bg-gc-panel p-5 sm:p-6 shadow-xs"
            >
              <h2 id="lookup-heading" className="text-base font-bold text-gc-ink">
                Cari Kode Booking
              </h2>

              <form onSubmit={handleSubmit} className="mt-3.5 flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <GcIcon
                    src="/gcnet/icons/ui/ui-search.svg"
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none"
                  />
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="GC7K9M2P4X"
                    maxLength={BOOKING_ID_MAX_LEN}
                    autoCapitalize="characters"
                    autoComplete="off"
                    aria-label="Masukkan kode booking"
                    className="w-full h-11 pl-9 pr-3 rounded-lg bg-gc-bg border border-gc-line text-base sm:text-sm font-mono font-bold tracking-wider tabular-nums text-gc-ink placeholder:text-gc-muted placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus-visible:border-gc-accent transition"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupState === "loading" || !codeInput.trim()}
                  className="h-11 px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
                >
                  {lookupState === "loading" ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Mencari...
                    </>
                  ) : (
                    <>
                      Cek Tagihan
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>

              {/* Recent codes from this browser */}
              {recentEntries.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gc-line">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gc-muted mb-2">
                    Terakhir dibuka di perangkat ini
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {recentEntries.map((entry) => (
                      <button
                        key={entry.code}
                        type="button"
                        onClick={() => searchBooking(entry.code)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-gc-line bg-gc-bg hover:bg-gc-soft hover:border-gc-line-focus text-left transition inline-flex items-center gap-2"
                      >
                        <span className="font-mono tabular-nums text-xs font-extrabold text-gc-ink">{entry.code}</span>
                        {entry.pcName && (
                          <span className="text-[11px] font-semibold text-gc-muted">{entry.pcName}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Error / Not Found State */}
              {(lookupState === "error" || lookupState === "notfound") && lookupError && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-gc-red/35 bg-gc-red-soft p-3.5 text-sm text-gc-red"
                >
                  <p className="font-semibold">{lookupError}</p>
                  {lookupState === "notfound" && (
                    <Link
                      href="/booking"
                      className="inline-flex items-center gap-1.5 mt-2 text-xs font-bold text-gc-accent hover:underline"
                    >
                      Buat booking baru sekarang <ArrowRight size={13} />
                    </Link>
                  )}
                </div>
              )}

              {/* Loading Skeleton */}
              {lookupState === "loading" && (
                <div className="mt-4 rounded-xl border border-gc-line bg-gc-bg p-4 animate-pulse space-y-3">
                  <div className="h-4 w-32 bg-gc-soft rounded" />
                  <div className="h-6 w-48 bg-gc-soft rounded" />
                  <div className="h-10 w-full bg-gc-soft rounded-lg" />
                </div>
              )}

              {/* Found Preview Card */}
              {lookupState === "found" && preview && (
                <div className="mt-4 rounded-xl border border-gc-accent/45 bg-gc-bg p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-lg font-extrabold tracking-wider tabular-nums text-gc-ink">
                        {preview.id}
                      </span>
                      <p className="text-xs text-gc-muted mt-0.5">
                        {preview.player_name} · {preview.pc_name}
                      </p>
                    </div>
                    {preview.payment_status === "paid" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gc-prepay/35 bg-gc-prepay-fill text-[11px] font-bold uppercase tracking-wider text-gc-prepay">
                        <CheckCircle2 size={12} /> Lunas
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gc-postpay/35 bg-gc-postpay-fill text-[11px] font-bold uppercase tracking-wider text-gc-postpay">
                        <GcIcon src="/gcnet/icons/badge/badge-clock.svg" size={12} /> Belum Bayar
                      </span>
                    )}
                  </div>

                  <dl className="mt-3 pt-3 border-t border-gc-line grid grid-cols-2 gap-y-2 text-sm">
                    <dt className="text-gc-muted">Paket</dt>
                    <dd className="text-right font-bold text-gc-ink truncate">{preview.paket_name}</dd>
                    <dt className="text-gc-muted">Harga Tunai</dt>
                    <dd className="text-right font-mono font-bold tabular-nums text-gc-ink">
                      {formatRp(preview.price)}
                    </dd>
                    {preview.payment_status === "unpaid" && (
                      <>
                        <dt className="text-gc-muted">Estimasi QRIS</dt>
                        <dd className="text-right font-mono font-extrabold tabular-nums text-gc-accent">
                          {formatRp(onlinePrice(preview.price, "qris"))}
                        </dd>
                        {formatExpiryLabel(preview.expires_at) && (
                          <>
                            <dt className="text-gc-muted">Batas Bayar</dt>
                            <dd className="text-right font-mono text-xs font-bold tabular-nums text-gc-postpay self-center">
                              {formatExpiryLabel(preview.expires_at)}
                            </dd>
                          </>
                        )}
                      </>
                    )}
                  </dl>

                  <button
                    type="button"
                    onClick={() => router.push(`/booking/${preview.id}`)}
                    className="mt-4 w-full h-11 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <CreditCard size={16} />
                    {preview.payment_status === "paid" ? "Lihat Tiket & Antrean" : "Lanjut Bayar Sekarang"}
                  </button>
                </div>
              )}
            </section>

            {/* Unpaid Bookings for Signed-in Member */}
            {!loadingMember && memberUnpaid.length > 0 && (
              <section
                aria-labelledby="member-unpaid-heading"
                className="rounded-2xl border border-gc-line bg-gc-panel p-5 sm:p-6 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="member-unpaid-heading" className="text-base font-bold text-gc-ink">
                    Tagihan Aktif Akun Lu
                  </h2>
                  <span className="px-2 py-0.5 rounded-md bg-gc-postpay-fill border border-gc-postpay/35 font-mono tabular-nums text-[11px] font-bold text-gc-postpay">
                    {memberUnpaid.length} Menunggu
                  </span>
                </div>
                <div className="mt-3 space-y-2.5">
                  {memberUnpaid.map((b) => (
                    <Link
                      key={b.id}
                      href={`/booking/${b.id}`}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-gc-line bg-gc-bg hover:bg-gc-soft hover:border-gc-accent/50 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-sm font-extrabold text-gc-ink">{b.id}</span>
                          {typeof b.price === "number" && b.price > 0 && (
                            <span className="font-mono tabular-nums text-xs font-bold text-gc-accent">{formatRp(b.price)}</span>
                          )}
                        </div>
                        <div className="text-xs text-gc-muted truncate mt-0.5">
                          {b.pc_name || "PC"} · {b.paket_name || "Paket Booking"}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gc-accent shrink-0">
                        Bayar <ArrowRight size={14} />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </main>

          {/* Right Column: Midtrans Channel Transparency & Empty/New Booking CTA */}
          <aside className="mt-5 lg:mt-0 lg:sticky lg:top-8 space-y-4">
            <section
              aria-labelledby="channel-heading"
              className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs"
            >
              <div className="flex items-center gap-2 text-gc-accent">
                <GcIcon src="/gcnet/icons/action/act-qris.svg" size={18} />
                <h2 id="channel-heading" className="text-base font-bold text-gc-ink">
                  Metode Bayar
                </h2>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="p-3.5 rounded-lg border border-gc-line bg-gc-bg flex items-start gap-3">
                  <span className="w-9 h-9 rounded-lg bg-gc-accent/10 border border-gc-accent/25 flex items-center justify-center shrink-0 text-gc-accent">
                    <GcIcon src="/gcnet/icons/action/act-qris.svg" size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gc-ink">QRIS</span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-gc-accent">Biaya 0,7%</span>
                    </div>
                    <p className="text-xs text-gc-muted mt-0.5">
                      DANA, OVO, GoPay, LinkAja, atau m-banking
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-gc-line bg-gc-bg flex items-start gap-3">
                  <span className="w-9 h-9 rounded-lg bg-gc-accent/10 border border-gc-accent/25 flex items-center justify-center shrink-0 text-gc-accent">
                    <Wallet size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gc-ink">GoPay</span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-gc-muted">Biaya 2%</span>
                    </div>
                    <p className="text-xs text-gc-muted mt-0.5">
                      Langsung buka aplikasi GoPay
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-gc-line bg-gc-bg flex items-start gap-3">
                  <span className="w-9 h-9 rounded-lg bg-gc-postpay-fill border border-gc-postpay/30 flex items-center justify-center shrink-0 text-gc-postpay">
                    <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gc-ink">Tunai Kasir</span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-gc-prepay">Tanpa biaya</span>
                    </div>
                    <p className="text-xs text-gc-muted mt-0.5">
                      Tunjukkan kode booking ke operator kasir di meja depan
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-gc-ink">Belum punya kode?</p>
                <p className="text-xs text-gc-muted mt-0.5">Pilih paket dan PC dulu</p>
              </div>
              <Link
                href="/booking"
                className="h-10 px-4 rounded-lg border border-gc-line bg-gc-bg hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 shrink-0 transition"
              >
                <GcIcon src="/gcnet/icons/action/act-add-time.svg" size={15} className="text-gc-accent" /> Booking PC
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
