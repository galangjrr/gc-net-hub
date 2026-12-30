"use client";

import { useState } from "react";
import { Check, Crown, Loader2, Monitor } from "lucide-react";
import { memberFetch } from "@/lib/member-fetch";
import { chosenTitle, nameShown, type Progress } from "@/lib/progress";
import { jam, STAR_HOURS, tierOf } from "@/lib/tier";

const box = "p-4 rounded-xl bg-gc-soft border border-gc-line";
const span = (m: number) => [Math.floor(m / 60) && `${Math.floor(m / 60)} jam`, m % 60 && `${m % 60} mnt`].filter(Boolean).join(" ");

function Bar({ have, goal, label }: { have: number; goal: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(have, goal)} className="mt-2 h-1.5 rounded-full bg-gc-line overflow-hidden">
      <div className={`h-full rounded-full ${have >= goal ? "bg-gc-prepay" : "bg-gc-accent"}`} style={{ width: `${Math.min(100, (have / goal) * 100)}%` }} />
    </div>
  );
}

const Waiting = () => (
  <p className={`${box} text-sm text-gc-muted`}>Belum ada data dari warnet. Bagian ini terisi setelah akunmu tersambung ke sistem warnet dan kamu mulai main.</p>
);

/** Misi untuk naik ke tier berikutnya. */
export function QuestList({ progress, secs }: { progress?: Progress | null; secs: number }) {
  if (!progress) return <Waiting />;
  const { quests, need, level } = progress;
  if (!quests.length) return <p className={`${box} text-sm text-gc-muted`}>Semua misi tier sudah selesai. Sekarang kamu dapat satu bintang tiap {STAR_HOURS} jam main.</p>;
  const done = quests.filter((q) => q.have >= q.goal).length;
  const t = tierOf(secs, level);
  return (
    <div className="space-y-3">
      <p className="text-sm text-gc-ink">
        <b>{Math.min(done, need)} dari {need} misi selesai</b> untuk naik ke {t.next}. {t.left ? `Jam main kurang ${jam(t.left)} lagi.` : "Jam main sudah cukup."}
      </p>
      <ul className="grid sm:grid-cols-2 gap-2.5">
        {quests.map((q) => (
          <li key={q.name} className={box}>
            <div className="flex items-start justify-between gap-3 text-sm">
              <span className="font-bold text-gc-ink">{q.name}</span>
              {q.have >= q.goal
                ? <span className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-gc-prepay"><Check size={14} aria-hidden="true" /> Selesai</span>
                : <span className="shrink-0 font-mono font-bold tabular-nums text-gc-muted">{q.have}/{q.goal}</span>}
            </div>
            <Bar have={q.have} goal={q.goal} label={q.name} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-gc-muted">Pilih {need} yang mana saja. Sesi di bawah 30 menit tidak dihitung.</p>
    </div>
  );
}

/** PC yang paling sering dipakai, dan perebutan Raja PC bulan ini. */
export function FavoritePcs({ progress }: { progress?: Progress | null }) {
  if (!progress) return <Waiting />;
  if (!progress.pcs.length) return <p className={`${box} text-sm text-gc-muted`}>Belum ada PC favorit. Muncul setelah kamu main 1 jam di satu PC.</p>;
  return (
    <div className="space-y-3">
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
        {progress.pcs.map((p) => (
          <section key={p.name} className={`${box} space-y-4`}>
            <div>
              <div className="flex items-center justify-between gap-3">
                <h4 className="flex items-center gap-2 text-base font-extrabold text-gc-ink"><Monitor size={16} className="text-gc-accent" aria-hidden="true" /> {p.name}</h4>
                {p.rank && <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-gc-prepay-fill text-gc-prepay">{p.rank}</span>}
              </div>
              <p className="mt-1 text-sm text-gc-muted tabular-nums">{jam(p.hours)} main{p.next && `, ${jam(p.goal - p.hours)} lagi jadi ${p.next}`}</p>
              {p.next && <Bar have={p.hours} goal={p.goal} label={`${p.name} menuju ${p.next}`} />}
            </div>
            <div>
              <h5 className="text-sm font-bold text-gc-ink">Perebutan Raja {p.name} bulan ini</h5>
              {p.king && <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gc-muted"><Crown size={13} className="text-gc-postpay" aria-hidden="true" /> Raja sekarang: {p.king}</p>}
              {p.month.length ? (
                <ol className="mt-2 space-y-1 text-sm">
                  {p.month.map((r) => (
                    <li key={r.place} className={`flex justify-between gap-3 ${r.me ? "font-bold text-gc-accent" : "text-gc-ink"}`}>
                      <span className="truncate">{r.place}. {r.name || "Member tersembunyi"}{r.me && " (kamu)"}</span>
                      <span className="shrink-0 tabular-nums">{span(r.minutes)}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-2 text-xs text-gc-muted">Belum ada yang main di sini bulan ini.</p>}
            </div>
          </section>
        ))}
      </div>
      <p className="text-xs text-gc-muted">Raja PC diganti tiap bulan, minimal 5 jam main. Ini gelar saja, antrean tetap berlaku dan siapa pun bisa memakai PC-nya.</p>
    </div>
  );
}

type Pick = { title: string; show_name: boolean };

/** Pilih gelar yang tampil di bawah nama, di web dan di PC warnet. */
export function TitlePicker({ card, onSaved }: { card: { progress?: Progress | null; title?: string | null; show_name?: boolean | null }; onSaved: (p: Pick) => void }) {
  const now: Pick = { title: chosenTitle(card)?.id ?? "", show_name: nameShown(card) };
  const [draft, setDraft] = useState<Partial<Pick>>({});
  const [state, setState] = useState<"" | "busy" | "saved">("");
  const [error, setError] = useState("");
  if (!card.progress) return <Waiting />;
  const value = { ...now, ...draft };
  const changed = value.title !== now.title || value.show_name !== now.show_name;

  const edit = (d: Partial<Pick>) => {
    setDraft({ ...draft, ...d });
    setState("");
    setError("");
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError("");
    try {
      const res = await memberFetch("/api/member/title", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error);
      onSaved(data);
      setDraft({});
      setState("saved");
    } catch (err) {
      setError((err instanceof Error && err.message) || "Gelar gagal disimpan. Coba lagi.");
      setState("");
    }
  };

  const option = (id: string, name: string, how: string, have = 1, goal = 1) => {
    const open = have >= goal;
    return (
      <label key={id} className={`flex items-center gap-3 min-h-14 px-4 py-2.5 rounded-xl border ${value.title === id ? "border-gc-accent bg-gc-soft" : "border-gc-line"} ${open ? "cursor-pointer" : "cursor-not-allowed"}`}>
        <input type="radio" name="gelar" checked={value.title === id} disabled={!open} onChange={() => edit({ title: id })} className="w-5 h-5 shrink-0 accent-gc-accent" />
        <span className="min-w-0">
          <span className={`block text-sm font-bold ${open ? "text-gc-ink" : "text-gc-muted"}`}>{name}</span>
          <span className="block text-xs text-gc-muted">{how}{!open && `, baru ${have}`}</span>
        </span>
      </label>
    );
  };
  return (
    <form onSubmit={save} className="space-y-3">
      <fieldset className="grid sm:grid-cols-2 gap-2">
        <legend className="mb-2 text-sm font-bold text-gc-ink">Gelar di bawah nama kamu</legend>
        {option("", "Tanpa gelar", "Cukup nama dan tier")}
        {card.progress.titles.map((t) => option(t.id, t.name, t.how, t.have, t.goal))}
      </fieldset>
      <label className="flex items-center gap-3 min-h-14 px-4 py-2.5 rounded-xl border border-gc-line cursor-pointer">
        <input type="checkbox" checked={value.show_name} onChange={(e) => edit({ show_name: e.target.checked })} className="w-5 h-5 shrink-0 accent-gc-accent" />
        <span>
          <span className="block text-sm font-bold text-gc-ink">Tampilkan namaku di papan Raja PC</span>
          <span className="block text-xs text-gc-muted">Kalau mati, member lain melihat &quot;Member tersembunyi&quot;</span>
        </span>
      </label>
      {error && <p role="alert" className="p-3 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-sm font-semibold">{error}</p>}
      <button type="submit" disabled={!changed || state === "busy"} className="min-h-12 w-full sm:w-auto px-6 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm transition disabled:opacity-60 inline-flex items-center justify-center gap-2">
        {state === "busy" ? <><Loader2 size={16} className="animate-spin" /> Menyimpan</> : state === "saved" && !changed ? <><Check size={16} /> Tersimpan</> : "Simpan gelar"}
      </button>
      <p role="status" className="sr-only">{state === "saved" ? "Gelar tersimpan" : ""}</p>
    </form>
  );
}
