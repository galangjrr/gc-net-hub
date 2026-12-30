import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown, Cpu, Gamepad2, HardDrive, Headphones, Keyboard, Layers, Mouse, Zap } from "lucide-react";
import { getDB } from "@/lib/db";
import { formatCompactWait, pcWaitMinutes } from "@/lib/booking-rules";
import GcIcon from "@/components/gc-icon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Spesifikasi PC",
  description: "Daftar lengkap spesifikasi hardware, monitor, peripheral, dan status ketersediaan semua unit PC GC Net.",
};

export default async function SpecsPage() {
  const db = await getDB().catch(() => null);
  const pcs = db?.pcs || [];
  const bookings = db?.bookings || [];
  const pakets = db?.pakets || [];

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-gc-line">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
              <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={22} />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gc-ink">
                Spesifikasi PC
              </h1>
              <p className="text-sm text-gc-muted mt-0.5">
                Rincian komponen dan game di <span className="font-mono font-bold tabular-nums">{pcs.length}</span> unit PC
              </p>
            </div>
          </div>
          <Link
            href="/booking"
            className="h-12 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-sm font-bold inline-flex items-center gap-2 transition active:scale-[0.98]"
          >
            <GcIcon src="/gcnet/icons/action/act-add-time.svg" size={16} />
            <span>Booking PC</span>
            <ArrowRight size={15} />
          </Link>
        </header>

        {pcs.length === 0 ? (
          <div className="mt-8 rounded-xl border border-gc-line bg-gc-panel p-10 text-center flex flex-col items-center">
            <img
              src="/gcnet/images/empty/empty-no-pc.png"
              alt="Belum ada data PC"
              width={112}
              height={112}
              className="w-28 h-28 object-contain mb-3"
            />
            <p className="text-sm font-bold text-gc-ink">Data spesifikasi PC belum tersedia saat ini.</p>
            <p className="text-xs text-gc-muted mt-1">Silakan coba muat ulang beberapa saat lagi.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {pcs.map((pc) => {
              const s = pc.specs || {
                cpu: "-",
                gpu: "-",
                monitor: "-",
                keyboard: "-",
                mouse: "-",
                headset: "-",
                games: [],
              };
              const waitMin = pcWaitMinutes(pc, bookings, pakets);
              const isMaint = pc.status === "maintenance" || waitMin === null;
              const isFree = !isMaint && waitMin === 0;

              const more = (
                <>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 sm:gap-3 text-xs">
                    <SpecRow icon={<Layers size={14} />} label="Mainboard" value={s.mainboard || "-"} />
                    <SpecRow icon={<HardDrive size={14} />} label="Storage" value={s.storage || "-"} />
                    <SpecRow icon={<Keyboard size={14} />} label="Keyboard" value={s.keyboard || "-"} />
                    <SpecRow icon={<Mouse size={14} />} label="Mouse" value={s.mouse || "-"} />
                    <SpecRow icon={<Headphones size={14} />} label="Headset" value={s.headset || "-"} />
                  </dl>
                  {Array.isArray(s.games) && s.games.length > 0 && (
                    <div className="mt-3 sm:mt-4 pt-3 border-t border-gc-line">
                      <div className="text-xs font-bold text-gc-muted mb-2">Game terinstall</div>
                      <div className="flex flex-wrap gap-1.5">
                        {s.games.map((game) => (
                          <span key={game} className="px-2 py-0.5 rounded-md bg-gc-soft border border-gc-line text-xs font-semibold text-gc-ink">{game}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );

              return (
                <article
                  key={pc.id}
                  className="rounded-xl border border-gc-line bg-gc-panel hover:border-gc-line-focus p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div>
                    {/* PC Header */}
                    <div className="flex items-start justify-between gap-3 pb-4 border-b border-gc-line">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                          <GcIcon src="/gcnet/icons/nav/nav-komputer.svg" size={20} />
                        </div>
                        <div className="min-w-0">
                          <h2 className="font-mono text-base font-extrabold text-gc-ink truncate">
                            {pc.name}
                          </h2>
                          <p className="text-xs text-gc-muted sm:truncate mt-0.5">{s.monitor || "-"}</p>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-md border text-xs font-bold uppercase tracking-wider shrink-0 font-mono tabular-nums ${
                          isFree
                            ? "border-gc-prepay/30 bg-gc-prepay-fill text-gc-prepay"
                            : isMaint
                              ? "border-gc-red/30 bg-gc-red-soft text-gc-red"
                              : "border-gc-postpay/30 bg-gc-postpay-fill text-gc-postpay"
                        }`}
                      >
                        {isMaint ? "Maintenance" : isFree ? "Kosong" : `${formatCompactWait(waitMin)} lagi`}
                      </span>
                    </div>

                    <dl className="mt-3 sm:mt-4 grid grid-cols-1 sm:grid-cols-2 sm:gap-3 text-xs">
                      <SpecRow icon={<Cpu size={14} />} label="CPU" value={s.cpu} />
                      <SpecRow icon={<Gamepad2 size={14} />} label="GPU" value={s.gpu} />
                      <SpecRow icon={<Zap size={14} />} label="RAM" value={s.ram || "-"} />
                    </dl>
                    <details className="sm:hidden group">
                      <summary className="min-h-11 flex items-center justify-between text-sm font-bold text-gc-accent cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        Perangkat dan game
                        <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      {more}
                    </details>
                    <div className="hidden sm:block mt-3">{more}</div>
                  </div>

                  {/* Footer CTA */}
                  <div className="pt-3.5 border-t border-gc-line flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-gc-muted">
                      {isMaint ? "Lagi maintenance" : isFree ? "Siap dipakai" : "Bisa antre"}
                    </span>
                    {!isMaint && (
                      <Link
                        href={`/booking?pc=${encodeURIComponent(pc.id)}`}
                        className="h-11 sm:h-9 px-3.5 rounded-lg bg-gc-soft hover:bg-gc-accent hover:text-gc-on-accent border border-gc-line hover:border-gc-accent text-xs font-bold text-gc-ink inline-flex items-center gap-1.5 transition"
                      >
                        Pilih {pc.name} <ArrowRight size={13} />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function SpecRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 py-1.5 sm:rounded-lg sm:bg-gc-soft sm:border sm:border-gc-line sm:px-3 sm:py-2">
      <span className="text-gc-accent mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1 flex sm:block gap-3">
        <dt className="w-20 shrink-0 sm:w-auto text-xs font-semibold text-gc-muted">{label}</dt>
        <dd className="text-[13px] sm:text-xs font-semibold text-gc-ink sm:mt-0.5 break-words min-w-0">{value || "-"}</dd>
      </div>
    </div>
  );
}
