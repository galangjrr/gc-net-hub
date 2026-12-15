"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Paket } from "@/lib/db";
import { durationLabel, groupPakets, rupiah } from "@/lib/paket";
import GcIcon from "@/components/gc-icon";

type Category = {
  id: "reguler" | "nominal" | "spesial";
  title: string;
  subtitle: string;
  items: Paket[];
};

function badgeFor(p: Paket, id: Category["id"]): string | null {
  if (id === "reguler") {
    if (p.duration_minutes === 180) return "Populer";
    if (p.duration_minutes === 300) return "Push Rank";
    if (p.duration_minutes === 600) return "Marathon";
  }
  if (id === "spesial" && /malam|begadang/i.test(p.name)) return "Hemat";
  return null;
}

function CategoryColumn({ category }: { category: Category }) {
  return (
    <div className="rounded-2xl border border-gc-line bg-gc-panel p-4 sm:p-5 flex flex-col shadow-2xs">
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-gc-line">
        <h3 className="text-base font-extrabold text-gc-ink tracking-tight">{category.title}</h3>
        <span className="font-mono text-xs font-bold text-gc-muted tabular-nums shrink-0">
          {category.items.length} paket
        </span>
      </div>

      {category.items.length === 0 ? (
        <p className="text-xs text-gc-muted py-6 text-center">Belum ada paket di kategori ini.</p>
      ) : (
        <div className="divide-y divide-gc-line">
          {category.items.map((p) => {
            const tag = badgeFor(p, category.id);
            const dur = durationLabel(p);
            const showDur = dur && dur.trim().toLowerCase() !== p.name.trim().toLowerCase();
            return (
              <Link
                key={p.id}
                href={`/booking?paket=${encodeURIComponent(p.id)}`}
                className="group flex items-center justify-between gap-3 py-2.5 px-2.5 -mx-2.5 rounded-xl hover:bg-gc-soft/80 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-gc-ink group-hover:text-gc-accent transition-colors truncate">
                      {p.name}
                    </span>
                    {tag && (
                      <span className="px-1.5 py-0.5 rounded-md bg-gc-accent/12 border border-gc-accent/25 text-[11px] font-bold text-gc-accent">
                        {tag}
                      </span>
                    )}
                  </div>
                  {showDur && <span className="block text-xs text-gc-muted mt-0.5">{dur}</span>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-sm font-extrabold text-gc-ink tabular-nums">
                    {rupiah(p.price)}
                  </span>
                  <ArrowUpRight
                    size={14}
                    className="text-gc-muted group-hover:text-gc-accent transition-colors"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Clean, scannable tariff board: 3 columns on desktop, 1-tap tabs on mobile. */
export default function PriceList({ pakets }: { pakets: Paket[]; isMobile?: boolean }) {
  const [activeTab, setActiveTab] = useState<Category["id"]>("reguler");

  const groups = groupPakets(pakets);
  const isRamadan = new Intl.DateTimeFormat("en-US-u-ca-islamic", { month: "numeric" }).format(new Date()) === "9";
  const categories: Category[] = [
    {
      id: "reguler",
      title: "Jam Reguler",
      subtitle: "Tarif standar per jam main",
      items: groups.jam,
    },
    {
      id: "nominal",
      title: "Uang Pas",
      subtitle: "Paket nominal populer plus bonus",
      items: groups.nominal,
    },
    {
      id: "spesial",
      title: "Spesial & Malam",
      subtitle: "Sesi jam tertentu paling hemat",
      items: groups.malam.filter((p) => isRamadan || !/sahur|ngabuburit/i.test(p.name)),
    },
  ];

  const activeCategory = categories.find((c) => c.id === activeTab) || categories[0];

  return (
    <div className="space-y-5">
      {/* Custom Nominal Callout */}
      <div className="rounded-2xl border border-gc-line bg-gc-panel px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center shrink-0 text-gc-accent">
            <GcIcon src="/gcnet/icons/badge/badge-money.svg" size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-gc-accent">Nominal Bebas</h3>
            <p className="text-xs sm:text-sm text-gc-muted mt-0.5">
              Tarif <strong className="text-gc-ink font-mono">Rp1.000 per 15 menit</strong> mulai Rp3.000
            </p>
          </div>
        </div>
        <Link
          href="/booking?paket=custom-5000"
          className="h-9 px-3.5 rounded-lg border border-gc-line bg-gc-soft/75 hover:bg-gc-hover hover:border-gc-line-focus text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 transition shrink-0"
        >
          Atur Nominal <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>

      {/* Mobile Tabs (< lg) */}
      <div className="lg:hidden space-y-4">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-gc-soft border border-gc-line" role="tablist" aria-label="Kategori paket tarif">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeTab === cat.id}
              onClick={() => setActiveTab(cat.id)}
              className={`h-9 rounded-lg text-xs font-bold transition ${
                activeTab === cat.id
                  ? "bg-gc-accent text-gc-on-accent shadow-2xs"
                  : "text-gc-muted hover:text-gc-ink hover:bg-gc-panel/60"
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>
        <CategoryColumn category={activeCategory} />
      </div>

      {/* Desktop 3-Column Scannable Grid (>= lg) */}
      <div className="hidden lg:grid lg:grid-cols-3 gap-4 items-start">
        {categories.map((cat) => (
          <CategoryColumn key={cat.id} category={cat} />
        ))}
      </div>
    </div>
  );
}
