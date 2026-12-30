"use client";

import { useState } from "react";
import { Hourglass, Loader2, Upload } from "lucide-react";
import { PROOF_MAX_BYTES } from "@/lib/hub-bookings";

export const DANA_QR_URL = process.env.NEXT_PUBLIC_DANA_QR_URL || "";

/** Static DANA QR: the player pays, sends the screenshot, and the admin checks it from the Hub. */
export function DanaBox({ id, price, checking, rejected, onSent }: {
  id: string;
  /** Already formatted, e.g. "Rp 14.000". */
  price: string;
  checking: boolean;
  rejected: string | null;
  onSent: () => Promise<unknown>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (checking) {
    return (
      <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs flex gap-3" role="status">
        <Hourglass size={18} className="shrink-0 mt-0.5 text-gc-postpay" />
        <div>
          <h2 className="text-sm font-extrabold text-gc-ink">Bukti bayar sedang dicek</h2>
          <p className="mt-1 text-sm text-gc-muted leading-relaxed">Admin mencocokkan dulu dengan uang yang masuk di DANA. Halaman ini berubah sendiri begitu diterima, jangan bayar dua kali.</p>
        </div>
      </div>
    );
  }

  const send = async () => {
    if (!file) return setError("Pilih screenshot bukti bayarnya dulu.");
    if (file.size > PROOF_MAX_BYTES) return setError("Gambar maksimal 4 MB.");
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/bookings/${id}/proof`, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data?.error || "Bukti gagal dikirim. Coba lagi.");
      setFile(null);
      await onSent();
    } catch {
      setError("Koneksi putus. Coba kirim lagi.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gc-line bg-gc-panel p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-gc-ink">Bayar ke QR DANA</h2>
        <span className="text-[11px] font-bold text-gc-postpay bg-gc-postpay-fill border border-gc-postpay/30 px-2 py-0.5 rounded-md">Dicek admin</span>
      </div>
      {rejected && (
        <p role="alert" className="text-sm rounded-lg px-3 py-2 border bg-gc-red-soft border-gc-red/30 text-gc-red">
          Bukti sebelumnya ditolak: {rejected}. Kirim screenshot yang benar.
        </p>
      )}
      <div className="flex flex-col items-center">
        <div className="bg-white p-3.5 rounded-xl border border-gc-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={DANA_QR_URL} alt="QR DANA GC Net" width={208} height={208} className="w-52 h-52 object-contain" />
        </div>
        <p className="mt-3 font-mono text-lg font-extrabold tabular-nums text-gc-ink">{price}</p>
        <p className="mt-1 text-xs text-gc-muted text-center leading-relaxed">Scan QR ini, ketik jumlah yang pas, lalu kirim screenshot halaman berhasilnya.</p>
      </div>
      <label className="min-h-[46px] w-full rounded-xl border border-dashed border-gc-line bg-gc-bg hover:bg-gc-soft px-3 text-sm font-bold text-gc-ink flex items-center justify-center gap-2 cursor-pointer transition focus-within:ring-2 focus-within:ring-gc-marka">
        <Upload size={16} className="shrink-0" />
        <span className="truncate">{file ? file.name : "Pilih screenshot"}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }}
        />
      </label>
      {error && <p role="alert" className="text-xs font-semibold text-gc-red">{error}</p>}
      <button
        type="button"
        onClick={send}
        disabled={sending || !file}
        className="min-h-[46px] w-full rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition active:scale-[0.985]"
      >
        {sending && <Loader2 size={16} className="animate-spin" />}
        {sending ? "Mengirim..." : "Kirim bukti bayar"}
      </button>
    </div>
  );
}
