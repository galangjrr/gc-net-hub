"use client";

import Link from "next/link";
import { useState } from "react";
import { Moon } from "lucide-react";
import type { Paket } from "@/lib/db";
import { optionsForDuration, cheaperFixedPaket, fixedWindowMinutes, durationLabel, BOOKING_MIN_PRICE } from "@/lib/paket";

const MIN = 60;
const MAX = 600;
const QUICK = [
  { label: "1 jam", mins: 60 },
  { label: "2 jam", mins: 120 },
  { label: "3 jam", mins: 180 },
  { label: "5 jam", mins: 300 },
  { label: "Begadang", mins: 360 },
];

function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

/** "Mau main berapa lama?" slider: pick a duration, see the price and the paket that fits best. */
export default function DurationCalc({ pakets }: { pakets: Paket[] }) {
  const [mins, setMins] = useState(180);
  const eligiblePakets = pakets.filter((p) => p.price >= BOOKING_MIN_PRICE);
  const options = optionsForDuration(eligiblePakets, mins);
  const best = options[0];
  const fixed = best && mins >= 300 ? cheaperFixedPaket(eligiblePakets, mins, best.price) : null;
  const fill = ((mins - MIN) / (MAX - MIN)) * 100;

  return (
    <div className="w-full rounded-2xl bg-gc-panel border border-gc-line shadow-xs p-5 sm:p-6 lg:p-7 grid gap-6 lg:gap-8 md:grid-cols-[1.1fr_1fr] items-center">
      <div className="flex flex-col gap-3 min-w-0">
        <label htmlFor="durasi-main" className="text-xs sm:text-sm font-bold text-gc-muted">
          Mau main berapa lama?
        </label>
        <output htmlFor="durasi-main" aria-live="polite" className="text-3xl sm:text-4xl font-extrabold text-gc-ink tracking-tight leading-none">
          {durationLabel({ duration_minutes: mins })}
        </output>
        <input
          id="durasi-main"
          type="range"
          min={MIN}
          max={MAX}
          step={15}
          value={mins}
          onChange={(e) => setMins(Number(e.target.value))}
          aria-valuetext={durationLabel({ duration_minutes: mins })}
          className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[var(--gc-accent)]"
          style={{ background: `linear-gradient(90deg, var(--gc-accent) ${fill}%, var(--gc-line) ${fill}%)` }}
        />
        <div className="relative h-4 mx-2 text-xs font-mono text-gc-muted" aria-hidden="true">
          {[[60, "1j"], [180, "3j"], [300, "5j"], [420, "7j"], [600, "10j"]].map(([m, label]) => (
            <span key={label} className="absolute -translate-x-1/2" style={{ left: `${((Number(m) - MIN) / (MAX - MIN)) * 100}%` }}>{label}</span>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilihan cepat durasi">
          {QUICK.map((q) => (
            <button
              key={q.mins}
              type="button"
              onClick={() => setMins(q.mins)}
              aria-pressed={mins === q.mins}
              className={`h-10 sm:h-8 px-3 rounded-lg border text-sm sm:text-xs font-bold transition ${
                mins === q.mins
                  ? "border-gc-accent bg-gc-accent text-gc-on-accent"
                  : "border-gc-line bg-gc-soft/75 text-gc-ink hover:border-gc-line-focus hover:bg-gc-hover"
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
        <div className="pt-3 mt-1 border-t border-gc-line">
          <div className="text-xs font-bold text-gc-muted">Mulai dari</div>
          <div className="text-3xl sm:text-4xl font-mono font-extrabold text-gc-accent tabular-nums tracking-tight">
            {best ? formatRp(best.price) : "-"}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 min-w-0">
        <h3 className="text-xs sm:text-sm font-bold text-gc-muted">Pilihan buat durasi ini</h3>
        {options.length === 0 ? (
          <p className="text-sm text-gc-muted py-6 text-center border border-dashed border-gc-line rounded-xl">
            Belum ada paket buat durasi ini. Tanya operator ya.
          </p>
        ) : (
          options.map((o, i) => (
            <Link
              key={o.id}
              href={`/booking?paket=${encodeURIComponent(o.id)}`}
              className={`grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 p-3.5 rounded-xl border transition ${
                i === 0
                  ? "border-gc-accent bg-gc-accent/10 hover:bg-gc-accent/15"
                  : "border-gc-line bg-gc-soft/55 hover:border-gc-line-focus hover:bg-gc-soft"
              }`}
            >
              <span className="text-sm font-extrabold text-gc-ink min-w-0">
                {o.title}
                {i === 0 && (
                  <span className="ml-1.5 align-[1px] text-xs font-mono font-bold uppercase tracking-wider bg-gc-accent text-gc-on-accent rounded px-1.5 py-0.5">
                    paling pas
                  </span>
                )}
              </span>
              <span className="text-sm font-mono font-extrabold text-gc-ink tabular-nums">{formatRp(o.price)}</span>
              <span className="col-span-2 text-xs text-gc-muted">
                {o.isCustom ? "Bayar pas sesuai durasi, Rp 1.000 per 15 menit." : o.extraMinutes > 0 ? `Bonus ${durationLabel({ duration_minutes: o.extraMinutes })} dari yang kamu pilih.` : `Setara ${formatRp(Math.round((o.price * 60) / mins))}/jam.`}
              </span>
            </Link>
          ))
        )}
        {fixed && (
          <Link
            href={`/booking?paket=${encodeURIComponent(fixed.id)}`}
            className="flex gap-2.5 items-start p-3 rounded-xl border border-gc-postpay/40 bg-gc-postpay-fill hover:border-gc-postpay transition"
          >
            <Moon size={16} className="text-gc-postpay shrink-0 mt-0.5" aria-hidden="true" />
            <span className="text-xs text-gc-ink leading-relaxed">
              Lebih hemat kalau main di jam tertentu: <strong>{fixed.name}</strong> {fixed.fixed_start_time} - {fixed.fixed_end_time} WIB cuma <strong className="font-mono">{formatRp(fixed.price)}</strong> buat {durationLabel({ duration_minutes: fixedWindowMinutes(fixed) })}.
            </span>
          </Link>
        )}
      </div>
    </div>
  );
}
