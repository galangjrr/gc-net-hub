"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Paket } from "@/lib/db";
import { BOOKING_MIN_PRICE, durationLabel, groupPakets } from "@/lib/paket";

function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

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
                      <span className="px-1.5 py-0.5 rounded-md bg-gc-accent/12 border border-gc-accent/25 text-xs font-bold text-gc-accent">
                        {tag}
                      </span>
                    )}
                  </div>
                  {showDur && <span className="block text-xs text-gc-muted mt-0.5">{dur}</span>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-sm font-extrabold text-gc-ink tabular-nums">
                    {formatRp(p.price)}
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

  const groups = groupPakets(pakets.filter((p) => p.price >= BOOKING_MIN_PRICE));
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
              className={`h-11 sm:h-9 rounded-lg text-xs font-bold transition ${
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
