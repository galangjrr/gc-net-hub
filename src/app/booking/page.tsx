import type { Metadata } from "next";
import { Suspense } from "react";
import { getDB } from "@/lib/db";
import BookingCheckout, { CheckoutSkeleton } from "./checkout";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Booking PC",
  description: "Pilih paket, bayar QRIS atau tunai ke admin, langsung dapet nomor antrean.",
};

export default async function BookingPage() {
  const raw = await getDB().catch(() => null);
  const initialDb = raw
    ? {
        pcs: raw.pcs || [],
        pakets: raw.pakets || [],
        bookings: raw.bookings || [],
        syncedAt: raw.settings?.pc_synced_at ?? null,
      }
    : null;

  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <BookingCheckout initialDb={initialDb} />
    </Suspense>
  );
}
