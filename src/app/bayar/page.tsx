import type { Metadata } from "next";
import BayarClient from "./bayar-client";

export const metadata: Metadata = {
  title: "Bayar Booking",
  description: "Bayar booking PC GC Net secara online lewat QRIS atau GoPay Midtrans dan langsung kunci nomor antrean.",
};

export default function BayarPage() {
  return <BayarClient />;
}
