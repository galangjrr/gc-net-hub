/** Keterangan di halaman yang datanya dipegang GC Net Hub. */
export default function HubLockNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-gc-line bg-gc-soft px-3.5 py-2.5 text-xs sm:text-sm text-gc-ink">
      {children}
    </p>
  );
}
