"use client";

import { useCallback, useEffect, useState } from "react";
import Script from "next/script";
import { CheckCircle2, CreditCard, Download, Loader2, X } from "lucide-react";
import { memberFetch } from "@/lib/member-fetch";
import { minutesLabel, nominalMinutes, TOPUP_MAX, TOPUP_MIN, type ShopOffer } from "@/lib/topup";
import { rupiah } from "@/lib/paket";

type Order = {
  order_id: string; label: string; minutes: number; price: number; days: number;
  status: string; created_at: string; expires_at: string; qr_url: string | null; qr_download: string | null; snap_token: string | null; snap_url: string | null;
};
type Shop = { state: "off" | "linking" | "ready"; hourly_rate: number; nominal_days: number; offers: ShopOffer[]; promo_held: boolean; orders: Order[]; pending: Order | null };

const SNAP_SRC = `https://app.${process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === "true" ? "" : "sandbox."}midtrans.com/snap/snap.js`;
type Snap = { pay: (token: string, on: Record<"onSuccess" | "onPending" | "onClose" | "onError", () => void>) => void };

const PRESETS = [10_000, 20_000, 50_000, 100_000];
/** "10 jam" tidak ditulis dua kali kalau nama paketnya sudah durasinya. */
const named = (o: { label: string; minutes: number }) => (o.label.toLowerCase() === minutesLabel(o.minutes) ? o.label : `${o.label} · ${minutesLabel(o.minutes)}`);
const active = (days: number) => (days ? `Aktif ${days} hari` : "Tidak hangus");
const clock = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(".", ":");
const primary = "min-h-12 w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm transition active:scale-[0.99] disabled:opacity-50 inline-flex items-center justify-center gap-2";

export default function MemberTopup({ username, onClose, onPaid }: { username: string; onClose: () => void; onPaid: () => void }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"paket" | "nominal">("paket");
  const [amount, setAmount] = useState("20000");
  const [busy, setBusy] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [paid, setPaid] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await memberFetch("/api/member/topup");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setShop(data);
      if (!data.offers.length) setTab("nominal");
    } catch (e) {
      setError((e instanceof Error && e.message) || "Gagal memuat pilihan top-up.");
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state berubah setelah fetch selesai
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const check = useCallback(async (id: string) => {
    const res = await fetch("/api/midtrans/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: id }) }).catch(() => null);
    if (!res?.ok) return;
    if ((await res.json()).paid) { setPaid(true); onPaid(); }
  }, [onPaid]);

  const orderId = order?.order_id;
  useEffect(() => {
    if (!orderId || paid) return;
    const t = setInterval(() => { if (!document.hidden) check(orderId); }, 4000);
    const onVisible = () => { if (!document.hidden) check(orderId); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [orderId, paid, check]);

  const openSnap = (o: Order) => {
    if (!o.snap_token || !o.snap_url) return;
    const snap = (window as unknown as { snap?: Snap }).snap;
    // snap.js diblokir atau belum termuat: halaman bayar Midtrans tetap bisa dibuka langsung.
    if (!snap) return window.location.assign(o.snap_url);
    const recheck = () => { check(o.order_id); };
    snap.pay(o.snap_token, {
      onSuccess: recheck, onPending: recheck, onClose: recheck,
      onError: () => setError("Pembayaran gagal dibuka. Ganti pilihan lalu coba lagi."),
    });
  };

  const buy = async (key: string, body: { offer_id: number } | { amount: number }) => {
    setBusy(key);
    setError("");
    try {
      const res = await memberFetch("/api/member/topup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.pending) setShop((s) => s && { ...s, pending: data.pending });
      if (!res.ok) throw new Error(data.error);
      setOrder(data.order);
      openSnap(data.order);
    } catch (e) {
      setError((e instanceof Error && e.message) || "Gagal membuat QRIS. Coba lagi.");
    } finally {
      setBusy("");
    }
  };

  const resume = (o: Order) => {
    setError("");
    setOrder(o);
    openSnap(o);
  };

  const cancel = async (o: Order) => {
    setBusy("cancel");
    setError("");
    try {
      const res = await memberFetch("/api/member/topup", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: o.order_id }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.paid) {
        setOrder(o);
        setPaid(true);
        onPaid();
      } else {
        setOrder(null);
        await load();
      }
    } catch (e) {
      setError((e instanceof Error && e.message) || "Gagal membatalkan top-up. Coba lagi.");
    } finally {
      setBusy("");
    }
  };

  const nominal = Number(amount) || 0;
  const nominalOk = nominal >= TOPUP_MIN && nominal <= TOPUP_MAX && nominal % 1000 === 0;
  const cheaper = shop?.offers.some((o) => o.price * 60 < o.minutes * shop.hourly_rate);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="topup-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[70] bg-gc-ink/45 dark:bg-gc-bg/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <Script src={SNAP_SRC} data-client-key={process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY} strategy="afterInteractive" />
      <div className="bg-gc-panel border border-gc-line rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id="topup-title" className="text-lg font-extrabold text-gc-ink inline-flex items-center gap-2.5">
            <CreditCard size={20} className="text-gc-accent" /> {paid ? "Pembayaran diterima" : order ? "Bayar QRIS" : "Isi waktu main"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="w-11 h-11 -mr-2 flex items-center justify-center rounded-xl text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition">
            <X size={20} />
          </button>
        </div>

        {error && <p role="alert" className="mb-3 p-3 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-sm font-semibold">{error}</p>}

        {paid && order ? (
          <div role="status" className="text-center py-4">
            <CheckCircle2 size={44} className="mx-auto text-gc-prepay" />
            <p className="mt-3 text-base font-extrabold text-gc-ink">{named(order)}</p>
            <p className="mt-1.5 text-sm text-gc-muted">Masuk ke akun @{username} paling lama sekitar 1 menit selama sistem warnet menyala. Setelah itu kamu bisa login di PC.</p>
            <button type="button" onClick={onClose} className={`${primary} mt-5`}>Selesai</button>
          </div>
        ) : order ? (
          <div className="flex flex-col items-center">
            <p className="text-sm text-gc-muted">{named(order)} · {active(order.days)}</p>
            <p className="font-mono text-2xl font-extrabold tabular-nums text-gc-ink mt-1">{rupiah(order.price)}</p>
            {order.snap_token && <button type="button" onClick={() => openSnap(order)} className={`${primary} mt-4`}>Buka QRIS</button>}
            {order.qr_url && (
              <div className="bg-white p-3.5 rounded-xl border border-gc-line my-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={order.qr_url} alt="Kode QRIS" width={224} height={224} className="w-56 h-56" />
              </div>
            )}
            {order.qr_download && (
              <a href={order.qr_download} download={`QRIS-GCNet-${order.order_id}.png`} className={primary}><Download size={16} /> Unduh kartu QRIS</a>
            )}
            <p className="mt-3 text-xs text-gc-muted text-center leading-relaxed">Bayar dari HP ini? {order.qr_url ? "Unduh kartunya" : "Unduh atau screenshot QR-nya"}, buka e-wallet atau m-banking, lalu pilih Scan dari galeri.</p>
            <p role="status" className="mt-3 text-xs font-semibold text-gc-muted inline-flex items-center gap-2"><Loader2 size={13} className="animate-spin text-gc-accent" /> Menunggu pembayaran, bayar sebelum {clock(order.expires_at)} WIB</p>
            <button type="button" disabled={!!busy} onClick={() => cancel(order)} className="mt-2 min-h-11 px-4 text-sm font-bold text-gc-accent disabled:opacity-50 inline-flex items-center gap-2">
              {busy === "cancel" && <Loader2 size={14} className="animate-spin" />} Batalkan dan ganti pilihan
            </button>
          </div>
        ) : !shop ? (
          error
            ? <button type="button" onClick={load} className={primary}>Coba lagi</button>
            : <p role="status" className="py-12 text-sm text-gc-muted inline-flex w-full items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Memuat pilihan...</p>
        ) : shop.state !== "ready" ? (
          <div className="text-sm text-gc-muted space-y-3">
            <p className="p-4 rounded-xl bg-gc-soft border border-gc-line">
              {shop.state === "linking"
                ? "Akunmu sedang disambungkan ke sistem warnet. Tunggu sekitar 1 menit lalu coba lagi. Kalau tetap begini, hubungi admin."
                : `Top-up online sedang tidak tersedia. Isi lewat admin warnet dan sebutkan username @${username}.`}
            </p>
            {shop.state === "linking" && <button type="button" onClick={load} className={primary}>Coba lagi</button>}
          </div>
        ) : shop.pending ? (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-gc-soft border border-gc-line">
              <p className="text-sm font-extrabold text-gc-ink">Ada top-up yang belum dibayar</p>
              <p className="mt-1 flex justify-between gap-3 text-sm text-gc-muted"><span>{named(shop.pending)}</span><span className="font-mono font-bold tabular-nums text-gc-ink">{rupiah(shop.pending.price)}</span></p>
              <p className="mt-1 text-xs text-gc-muted">Bayar sebelum {clock(shop.pending.expires_at)} WIB</p>
            </div>
            <button type="button" disabled={!!busy} onClick={() => shop.pending && resume(shop.pending)} className={primary}>Lanjut bayar</button>
            <button type="button" disabled={!!busy} onClick={() => shop.pending && cancel(shop.pending)}
              className="min-h-12 w-full rounded-xl border border-gc-line bg-gc-bg text-gc-ink font-bold text-sm transition hover:bg-gc-hover disabled:opacity-50 inline-flex items-center justify-center gap-2">
              {busy === "cancel" && <Loader2 size={16} className="animate-spin" />} Batalkan dan buat baru
            </button>
          </div>
        ) : (
          <>
            {shop.offers.length > 0 && (
              <div className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-xl bg-gc-soft border border-gc-line">
                {(["paket", "nominal"] as const).map((t) => (
                  <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
                    className={`min-h-11 rounded-lg text-sm font-bold transition ${tab === t ? "bg-gc-accent text-gc-on-accent" : "text-gc-muted hover:text-gc-ink"}`}>
                    {t === "paket" ? "Pilih paket" : "Isi nominal"}
                  </button>
                ))}
              </div>
            )}

            {tab === "paket" ? (
              <div className="space-y-2.5">
                {shop.promo_held && <p className="text-xs text-gc-muted">Harga promo sedang ditahan karena skor perilaku akunmu rendah.</p>}
                {shop.offers.map((o) => (
                  <button key={o.id} type="button" disabled={!!busy} onClick={() => buy(`o${o.id}`, { offer_id: o.id })}
                    className="w-full flex items-center justify-between gap-3 p-4 rounded-xl border border-gc-line bg-gc-bg hover:border-gc-accent/60 hover:bg-gc-soft transition text-left disabled:opacity-50">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-extrabold text-gc-ink">
                        {o.label}
                        {o.tag && <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-gc-prepay-fill text-gc-prepay">{o.tag}</span>}
                      </span>
                      <span className="block mt-0.5 text-xs text-gc-muted">{o.label.toLowerCase() === minutesLabel(o.minutes) ? "" : `${minutesLabel(o.minutes)} · `}{active(o.days)}</span>
                    </span>
                    <span className="text-right shrink-0 font-mono tabular-nums">
                      {o.base > 0 && <s className="block text-xs text-gc-muted">{rupiah(o.base)}</s>}
                      <span className="text-sm font-extrabold text-gc-ink">{busy === `o${o.id}` ? <Loader2 size={16} className="animate-spin" /> : rupiah(o.price)}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); if (nominalOk) buy("nominal", { amount: nominal }); }}>
                <div className="grid grid-cols-2 gap-2.5">
                  {PRESETS.map((p) => (
                    <button key={p} type="button" aria-pressed={nominal === p} onClick={() => setAmount(String(p))}
                      className={`min-h-12 rounded-xl border font-mono text-sm font-bold tabular-nums transition ${nominal === p ? "border-gc-accent bg-gc-soft text-gc-accent" : "border-gc-line bg-gc-bg text-gc-ink"}`}>
                      {rupiah(p)}
                    </button>
                  ))}
                </div>
                <label htmlFor="topup-amount" className="block mt-4 mb-1.5 text-sm font-bold text-gc-ink">Nominal lain</label>
                <input id="topup-amount" inputMode="numeric" value={nominal ? nominal.toLocaleString("id-ID") : ""} aria-describedby="topup-hint"
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
                  className="w-full h-12 px-4 rounded-xl bg-gc-soft border border-gc-line text-gc-ink text-base font-mono tabular-nums focus:outline-none focus:border-gc-accent" />
                <p id="topup-hint" className="mt-2 text-xs text-gc-muted">
                  {nominalOk
                    ? `Jadi ${minutesLabel(nominalMinutes(nominal, shop.hourly_rate))} main. ${active(shop.nominal_days)}.`
                    : `Kelipatan Rp1.000, dari ${rupiah(TOPUP_MIN)} sampai ${rupiah(TOPUP_MAX)}.`}
                  {nominalOk && cheaper && " Beberapa paket lebih hemat dari isi nominal."}
                </p>
                <button type="submit" disabled={!nominalOk || !!busy} className={`${primary} mt-4`}>
                  {busy ? <Loader2 size={16} className="animate-spin" /> : `Bayar ${nominalOk ? rupiah(nominal) : ""}`}
                </button>
              </form>
            )}
            <p className="mt-4 text-xs text-gc-muted text-center">Bayar pakai QRIS, tanpa biaya tambahan. Bisa juga tunai ke admin.</p>
            {shop.orders.some((o) => o.status === "paid") && (
              <div className="mt-4 pt-3 border-t border-gc-line">
                <h3 className="text-xs font-bold text-gc-ink mb-1">Top-up terakhir</h3>
                {shop.orders.filter((o) => o.status === "paid").slice(0, 3).map((o) => (
                  <p key={o.order_id} className="flex justify-between gap-3 py-1 text-xs text-gc-muted">
                    <span>{new Date(o.created_at).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" })} · {o.label}</span>
                    <span className="font-mono tabular-nums">{rupiah(o.price)}</span>
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
