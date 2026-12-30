"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  RotateCw,
  Search,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import { rupiah } from "@/lib/paket";
import GcIcon from "@/components/gc-icon";

type BookingPaymentRow = {
  id: string;
  player_name: string;
  pc_name: string;
  paket_name: string;
  paket_price: number;
  status: "pending" | "active";
  payment_status: "paid" | "unpaid";
  payment_method: "online" | "kasir";
  paid_at: string | null;
  paid_amount: number | null;
  created_at: string;
  midtrans_order_id: string | null;
  midtrans_channel: string | null;
  midtrans_tx_id: string | null;
};

type ProofLogRow = {
  id: string;
  booking_id: string;
  order_id: string | null;
  channel: string | null;
  amount_text: string | null;
  transaction_id: string | null;
  settled_at: string | null;
  recorded_at: string;
};

type PaymentsResponse = {
  isSandbox: boolean;
  summary: {
    onlineTotal: number;
    onlineCount: number;
    cashTotal: number;
    cashCount: number;
    unpaidTotal: number;
    unpaidCount: number;
  };
  bookings: BookingPaymentRow[];
  proofs: ProofLogRow[];
};

type LiveProofResult = {
  found: boolean;
  order_id: string;
  transaction_id: string | null;
  transaction_status: string;
  fraud_status: string | null;
  payment_type: string | null;
  acquirer: string | null;
  gross_amount: number | null;
  transaction_time: string | null;
  settlement_time: string | null;
  paid: boolean;
};

function formatChannelLabel(paymentType: string | null, acquirer?: string | null): string {
  const t = (paymentType || "").toLowerCase();
  const a = (acquirer || "").toLowerCase();
  if (t === "qris") {
    if (a.includes("shopee")) return "QRIS ShopeePay";
    if (a.includes("gopay")) return "QRIS GoPay";
    if (a.includes("dana")) return "QRIS DANA";
    if (a.includes("ovo")) return "QRIS OVO";
    return "QRIS";
  }
  if (t === "gopay") return "GoPay";
  if (t === "shopeepay") return "ShopeePay";
  if (t === "dana") return "DANA";
  if (t === "ovo") return "OVO";
  if (t === "bank_transfer" || t === "echannel") {
    return acquirer ? `Bank ${acquirer.toUpperCase()}` : "Transfer Bank";
  }
  return paymentType ? paymentType.toUpperCase() : "-";
}

export default function AdminPembayaranPage() {
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "online" | "kasir" | "unpaid">("all");

  const [orderInput, setOrderInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [liveProof, setLiveProof] = useState<LiveProofResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch("/api/admin/payments", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: PaymentsResponse = await res.json();
      setData(json);
    } catch {
      setLoadError("Gagal memuat data pembayaran operasional. Coba muat ulang.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const verifyOrderLive = async (rawOrderId: string) => {
    const target = rawOrderId.trim();
    if (!target) return;
    setOrderInput(target);
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: target }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLiveProof(null);
        setVerifyError(json?.error || "Gagal mengecek transaksi ke Midtrans.");
        return;
      }
      setLiveProof(json.proof);
      if (json.sync?.paid) {
        loadPayments();
      }
    } catch {
      setLiveProof(null);
      setVerifyError("Koneksi terputus saat menghubungi server Midtrans.");
    } finally {
      setVerifying(false);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(text);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const midtransDashboardUrl = data?.isSandbox
    ? "https://dashboard.sandbox.midtrans.com/beta/transactions"
    : "https://dashboard.midtrans.com/beta/transactions";

  const filteredBookings = (data?.bookings || []).filter((b) => {
    if (filter === "online") return b.payment_status === "paid" && b.payment_method === "online";
    if (filter === "kasir") return b.payment_status === "paid" && b.payment_method !== "online";
    if (filter === "unpaid") return b.payment_status !== "paid";
    return true;
  });

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pt-16 md:pt-8 space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-gc-line">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-gc-accent/12 border border-gc-accent/25 text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/action/act-qris.svg" size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gc-ink">
                  Bukti Pembayaran
                </h1>
                {data?.isSandbox && (
                  <span className="px-2 py-0.5 rounded-md border border-gc-postpay/35 bg-gc-postpay-fill text-[11px] font-bold uppercase tracking-wider text-gc-postpay">
                    Sandbox
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-gc-muted mt-0.5">
                Pantau pemasukan QRIS, e-wallet, transfer bank, dan tunai ke admin
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <a
              href={midtransDashboardUrl}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3.5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 transition"
            >
              Portal Merchant <ExternalLink size={13} />
            </a>
            <button
              type="button"
              onClick={loadPayments}
              className="h-9 px-3.5 rounded-lg border border-gc-line bg-gc-panel hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 transition"
            >
              <RotateCw size={13} /> Refresh
            </button>
          </div>
        </header>

        {/* Loading Skeleton */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-gc-panel border border-gc-line" />
            ))}
          </div>
        )}

        {/* Load Error */}
        {loadError && !loading && (
          <div role="alert" className="rounded-xl border border-gc-red/35 bg-gc-red-soft p-4 flex items-center justify-between gap-3">
            <p className="text-sm text-gc-red font-semibold">{loadError}</p>
            <button
              type="button"
              onClick={loadPayments}
              className="h-9 px-3.5 rounded-lg bg-gc-panel border border-gc-line hover:bg-gc-soft text-xs font-bold text-gc-ink transition"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {data && !loading && (
          <>
            {/* Summary Cards: Saldo Midtrans vs Uang Laci Kasir vs Belum Bayar */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-gc-accent/35 bg-gc-panel p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">Non Tunai</span>
                  <Wallet size={17} className="text-gc-accent" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-gc-accent tabular-nums">
                  {rupiah(data.summary.onlineTotal)}
                </div>
                <p className="mt-1 text-xs text-gc-muted font-mono tabular-nums">
                  {data.summary.onlineCount} <span className="font-sans">transaksi QRIS, e-wallet, dan bank</span>
                </p>
              </div>

              <div className="rounded-xl border border-gc-line bg-gc-panel p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">Tunai ke Admin</span>
                  <Banknote size={17} className="text-gc-prepay" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-gc-ink tabular-nums">
                  {rupiah(data.summary.cashTotal)}
                </div>
                <p className="mt-1 text-xs text-gc-muted font-mono tabular-nums">
                  {data.summary.cashCount} <span className="font-sans">transaksi di laci OP</span>
                </p>
              </div>

              <div className="rounded-xl border border-gc-line bg-gc-panel p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">Belum Bayar</span>
                  <Clock size={17} className="text-gc-postpay" />
                </div>
                <div className="mt-2 font-mono text-2xl font-extrabold text-gc-postpay tabular-nums">
                  {rupiah(data.summary.unpaidTotal)}
                </div>
                <p className="mt-1 text-xs text-gc-muted font-mono tabular-nums">
                  {data.summary.unpaidCount} <span className="font-sans">booking menunggu bayar</span>
                </p>
              </div>
            </div>

            {/* Live Midtrans Proof Checker */}
            <section className="rounded-xl border border-gc-line bg-gc-panel p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-gc-ink flex items-center gap-2">
                    <ShieldCheck size={17} className="text-gc-accent" />
                    Cek Bukti Transaksi
                  </h2>
                  <p className="text-xs text-gc-muted mt-0.5">
                    Masukkan kode order untuk tarik channel, nominal, dan waktu lunas
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  verifyOrderLive(orderInput);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none" />
                  <input
                    type="text"
                    value={orderInput}
                    onChange={(e) => setOrderInput(e.target.value)}
                    placeholder="GC5751-mxn210h4"
                    aria-label="Order ID Midtrans"
                    className="tactical-input pl-9 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifying || !orderInput.trim()}
                  className="h-10 px-5 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
                >
                  {verifying ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
                  Cek Bukti
                </button>
              </form>

              {verifyError && (
                <div role="alert" className="p-3 rounded-lg border border-gc-red/35 bg-gc-red-soft text-xs text-gc-red font-semibold">
                  {verifyError}
                </div>
              )}

              {liveProof && (
                <div className={`rounded-xl border p-4 ${liveProof.paid ? "border-gc-prepay/40 bg-gc-prepay-fill" : "border-gc-line bg-gc-soft/60"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-gc-line">
                    <div className="flex items-center gap-2">
                      {liveProof.paid ? (
                        <CheckCircle2 size={18} className="text-gc-prepay" />
                      ) : (
                        <XCircle size={18} className="text-gc-postpay" />
                      )}
                      <span className="font-mono tabular-nums text-sm font-extrabold text-gc-ink">{liveProof.order_id}</span>
                      <button
                        type="button"
                        onClick={() => copyText(liveProof.order_id)}
                        className="p-1 rounded hover:bg-gc-hover text-gc-muted hover:text-gc-ink transition"
                        aria-label="Salin Order ID"
                      >
                        {copiedId === liveProof.order_id ? <Check size={13} className="text-gc-prepay" /> : <Copy size={13} />}
                      </button>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider border ${
                        liveProof.paid
                          ? "border-gc-prepay/40 bg-gc-panel text-gc-prepay"
                          : "border-gc-postpay/40 bg-gc-postpay-fill text-gc-postpay"
                      }`}
                    >
                      {liveProof.found ? liveProof.transaction_status.toUpperCase() : "TIDAK DITEMUKAN"}
                    </span>
                  </div>

                  {liveProof.found ? (
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <dt className="text-gc-muted font-semibold">Nominal Masuk</dt>
                        <dd className="font-mono tabular-nums text-sm font-extrabold text-gc-ink mt-0.5">
                          {liveProof.gross_amount !== null ? rupiah(liveProof.gross_amount) : "-"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-gc-muted font-semibold">Metode Bayar</dt>
                        <dd className="font-bold text-gc-ink mt-0.5">
                          {formatChannelLabel(liveProof.payment_type, liveProof.acquirer)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-gc-muted font-semibold">Waktu Settlement</dt>
                        <dd className="font-mono tabular-nums text-gc-ink mt-0.5">{liveProof.settlement_time || liveProof.transaction_time || "-"}</dd>
                      </div>
                      <div>
                        <dt className="text-gc-muted font-semibold">Transaction ID</dt>
                        <dd className="font-mono tabular-nums text-gc-muted truncate mt-0.5" title={liveProof.transaction_id || "-"}>
                          {liveProof.transaction_id || "-"}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-xs text-gc-muted">
                      Order ID ini tidak ditemukan di server Midtrans ({data.isSandbox ? "Sandbox" : "Production"}). Pastikan Order ID benar.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Active Bookings Payment Table */}
            <section className="rounded-xl border border-gc-line bg-gc-panel overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-gc-line flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm sm:text-base font-extrabold text-gc-ink">Daftar Pembayaran Booking Aktif</h2>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", `Semua ${data.bookings.length}`],
                      ["online", `Non Tunai ${data.summary.onlineCount}`],
                      ["kasir", `Tunai ${data.summary.cashCount}`],
                      ["unpaid", `Belum Bayar ${data.summary.unpaidCount}`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`h-8 px-3 rounded-lg text-xs font-bold font-mono tabular-nums transition ${
                        filter === key
                          ? "bg-gc-accent text-gc-on-accent"
                          : "bg-gc-soft border border-gc-line text-gc-muted hover:text-gc-ink hover:bg-gc-hover"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBookings.length === 0 ? (
                <div className="p-10 text-center flex flex-col items-center gap-2.5">
                  <img
                    src="/gcnet/images/empty/empty-select-pc.png"
                    alt="Belum ada booking"
                    width={88}
                    height={88}
                    className="w-[88px] h-[88px] object-contain"
                  />
                  <p className="text-sm font-bold text-gc-ink">
                    Belum ada booking pada filter pembayaran ini
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto custom-card-scrollbar">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gc-soft text-gc-muted uppercase tracking-wider text-[11px] border-b border-gc-line">
                      <tr>
                        <th scope="col" className="py-3 px-4 font-bold">Kode &amp; Pemain</th>
                        <th scope="col" className="py-3 px-4 font-bold">PC &amp; Paket</th>
                        <th scope="col" className="py-3 px-4 font-bold">Status Bayar</th>
                        <th scope="col" className="py-3 px-4 font-bold">Nominal</th>
                        <th scope="col" className="py-3 px-4 font-bold">Kode Transaksi</th>
                        <th scope="col" className="py-3 px-4 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gc-line">
                      {filteredBookings.map((b) => (
                        <tr key={b.id} className="hover:bg-gc-soft/50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-mono tabular-nums font-extrabold text-gc-ink">{b.id}</div>
                            <div className="text-gc-muted mt-0.5">{b.player_name}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-gc-ink">{b.pc_name}</div>
                            <div className="text-gc-muted mt-0.5">{b.paket_name}</div>
                          </td>
                          <td className="py-3 px-4">
                            {b.payment_status === "paid" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gc-prepay/35 bg-gc-prepay-fill text-gc-prepay font-bold text-[11px]">
                                <CheckCircle2 size={11} />
                                {b.payment_method === "online" ? (b.midtrans_channel ? `Lunas ${b.midtrans_channel}` : "Lunas Online") : "Lunas Tunai"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-gc-postpay/35 bg-gc-postpay-fill text-gc-postpay font-bold text-[11px]">
                                <Clock size={11} /> Belum Bayar
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-gc-ink tabular-nums">
                            {rupiah(b.paid_amount ?? b.paket_price)}
                            {b.paid_amount && b.paid_amount > b.paket_price && (
                              <span className="block text-[11px] text-gc-muted font-sans font-normal">
                                Paket {rupiah(b.paket_price)} + fee
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {b.midtrans_order_id ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono tabular-nums text-gc-ink">{b.midtrans_order_id}</span>
                                <button
                                  type="button"
                                  onClick={() => copyText(b.midtrans_order_id!)}
                                  className="p-1 rounded hover:bg-gc-hover text-gc-muted hover:text-gc-ink transition"
                                  aria-label="Salin Order ID"
                                >
                                  {copiedId === b.midtrans_order_id ? <Check size={12} className="text-gc-prepay" /> : <Copy size={12} />}
                                </button>
                              </div>
                            ) : (
                              <span className="text-gc-muted">-</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {b.midtrans_order_id && (
                                <button
                                  type="button"
                                  onClick={() => verifyOrderLive(b.midtrans_order_id!)}
                                  className="h-8 px-2.5 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent hover:border-gc-accent text-xs font-bold text-gc-ink transition"
                                >
                                  Cek Bukti
                                </button>
                              )}
                              <Link
                                href="/data-booking"
                                className="h-8 px-2.5 rounded-lg bg-gc-panel border border-gc-line hover:bg-gc-soft hover:border-gc-line-focus text-xs font-bold text-gc-muted hover:text-gc-ink inline-flex items-center transition"
                              >
                                Antrean
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Settlement Audit Trail (Persists even after booking completes) */}
            <section className="rounded-xl border border-gc-line bg-gc-panel overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-gc-line">
                <h2 className="text-sm sm:text-base font-extrabold text-gc-ink">Riwayat Pembayaran Online</h2>
              </div>

              {data.proofs.length === 0 ? (
                <div className="p-8 text-center flex flex-col items-center gap-2">
                  <img
                    src="/gcnet/images/empty/empty-select-pc.png"
                    alt="Belum ada riwayat bukti"
                    width={84}
                    height={84}
                    className="w-[84px] h-[84px] object-contain"
                  />
                  <p className="text-xs text-gc-muted max-w-md">
                    Belum ada riwayat bukti settlement baru yang tercatat. Transaksi online berikutnya akan otomatis muncul di sini.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gc-line">
                  {data.proofs.map((p) => (
                    <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-gc-soft/50 transition-colors">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono tabular-nums text-xs font-extrabold text-gc-accent">{p.booking_id}</span>
                          {p.order_id && <span className="font-mono tabular-nums text-xs font-semibold text-gc-ink">{p.order_id}</span>}
                          {p.channel && (
                            <span className="px-1.5 py-0.5 rounded bg-gc-soft border border-gc-line text-[11px] font-bold text-gc-muted uppercase">
                              {p.channel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gc-muted font-mono tabular-nums">
                          {p.amount_text || "-"} · Settled: {p.settled_at || new Date(p.recorded_at).toLocaleString("id-ID")}
                        </p>
                      </div>
                      {p.order_id && (
                        <button
                          type="button"
                          onClick={() => verifyOrderLive(p.order_id!)}
                          className="h-8 px-3 rounded-lg border border-gc-line bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent hover:border-gc-accent text-xs font-bold text-gc-ink transition shrink-0"
                        >
                          Verifikasi Live
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
