"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, X } from "lucide-react";
import { memberFetch } from "@/lib/member-fetch";
import { faceSrc, type CardLook } from "@/components/tier";

const SIZE = 256;

/** Potong tengah jadi persegi kecil di HP, jadi yang terkirim cuma puluhan KB. */
async function shrink(file: Blob): Promise<string> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL("image/jpeg", 0.85);
}

type Props = { look: CardLook; photoOk: boolean; hasGoogle: boolean; onSaved: (look: CardLook) => void; onClose: () => void };

/** Ganti gambar member: foto dari HP, foto Google, atau gambar kucing. */
export default function MemberPhoto({ look, photoOk, hasGoogle, onSaved, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => box.current?.close(), 900);
    return () => window.clearTimeout(id);
  }, [done]);

  const save = async (key: string, make: () => Promise<object> | object) => {
    setError("");
    setBusy(key);
    try {
      const body = await make();
      const res = await memberFetch("/api/member/photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) return setError(data?.error || "Foto gagal disimpan. Coba lagi.");
      onSaved(data);
      window.dispatchEvent(new CustomEvent("gc-member-face", { detail: faceSrc(data) }));
      setDone(true);
    } catch {
      setError("Koneksi terputus. Coba lagi.");
    } finally {
      setBusy("");
    }
  };
  const pick = (file?: File) => {
    if (!file) return;
    save("file", async () => ({ photo: await shrink(file).catch(() => "") }));
  };

  const off = !!busy || done;
  const button = "w-full min-h-12 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition";
  return (
    <dialog ref={box} aria-labelledby="photo-title" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current?.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-gc-line bg-gc-panel p-0 text-gc-ink shadow-xl backdrop:bg-gc-ink/45 dark:backdrop:bg-gc-bg/80 backdrop:backdrop-blur-sm">
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 id="photo-title" className="text-lg font-extrabold">Ubah foto</h3>
          <button type="button" aria-label="Tutup" onClick={() => box.current?.close()} className="w-11 h-11 -mr-2 grid place-items-center rounded-xl text-gc-muted hover:bg-gc-hover"><X size={20} /></button>
        </div>
        {error && <p role="alert" className="p-3 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-sm font-semibold">{error}</p>}

        {done ? (
          <p role="status" className={`${button} photo-saved bg-gc-prepay-fill text-gc-prepay`}><Check size={18} /> Tersimpan</p>
        ) : photoOk ? (
          <div className="space-y-2.5">
            <label className={`${button} bg-gc-accent text-gc-on-accent focus-within:ring-2 focus-within:ring-gc-accent focus-within:ring-offset-2 focus-within:ring-offset-gc-panel ${off ? "opacity-60" : "cursor-pointer hover:bg-gc-accent-hover"}`}>
              {busy === "file" ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />} {busy === "file" ? "Menyimpan..." : "Pilih foto"}
              <input type="file" accept="image/*" disabled={off} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {hasGoogle && (
              <button type="button" disabled={off} onClick={() => save("google", () => ({ google: true }))} className={`${button} bg-gc-soft border border-gc-line hover:bg-gc-hover disabled:opacity-60`}>
                {busy === "google" && <Loader2 size={18} className="animate-spin" />} Pakai foto Google
              </button>
            )}
          </div>
        ) : (
          <p className="p-3 rounded-xl bg-gc-soft text-sm text-gc-muted">Foto sendiri dimatikan admin untuk akun ini. Kamu tetap bisa pakai gambar kucing.</p>
        )}

        <div>
          <p className="mb-2 text-sm font-bold">Atau pilih kucing</p>
          <div className="flex gap-3">
            {[1, 2, 3, 4].map((n) => (
              <button key={n} type="button" disabled={off} aria-label={`Kucing ${n}`} aria-pressed={look.avatar_idx === n} onClick={() => save(`cat${n}`, () => ({ avatar: n }))}
                className="w-14 h-14 rounded-full border-[3px] border-transparent aria-pressed:border-gc-accent p-0.5 disabled:opacity-60">
                <img src={faceSrc({ avatar_idx: n })} alt="" className="w-full h-full rounded-full" />
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-gc-muted">Foto ini juga muncul di PC saat kamu login di warnet.</p>
      </div>
    </dialog>
  );
}
