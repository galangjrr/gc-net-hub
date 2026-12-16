/**
 * GET /api/bookings/[id]/receipt
 * Renders an official GC Net Tokyo Light payment receipt & queue ticket (PNG) for paid bookings
 * so players can save an offline proof-of-payment card to their phone gallery before heading to the desk.
 */

import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { supabaseAdmin } from "@/lib/supabase";
import { rupiah } from "@/lib/paket";
import { isValidBookingId } from "@/lib/booking-id";

const BG = "#eeeff4";
const PANEL = "#fbfbfd";
const SOFT = "#e3e5ee";
const LINE = "#d5d8e4";
const INK = "#343b58";
const MUTED = "#565c78";
const ACCENT = "#34548a";
const PREPAY = "#4e7a3f";
const PREPAY_FILL = "#e6ebe6";

let cachedLogoDataUri: string | null | undefined;
function getLogoDataUri(): string | null {
  if (cachedLogoDataUri !== undefined) return cachedLogoDataUri;
  try {
    const filePath = path.join(process.cwd(), "public", "gcnet", "brand", "logo-mark-64.png");
    const buf = fs.readFileSync(filePath);
    cachedLogoDataUri = `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    cachedLogoDataUri = null;
  }
  return cachedLogoDataUri;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidBookingId(id)) {
    return NextResponse.json({ error: "Kode booking tidak valid." }, { status: 400 });
  }

  const { data: booking } = await supabaseAdmin
    .from("bookings")
    .select("id, player_name, status, payment_status, payment_method, paid_at, paid_amount, booking_type, scheduled_at, start_time, pcs(name), pakets(name, price)")
    .eq("id", id)
    .maybeSingle();

  if (!booking) {
    return NextResponse.json({ error: "Booking tidak ditemukan." }, { status: 404 });
  }
  if (booking.payment_status !== "paid") {
    return NextResponse.json({ error: "Bukti bayar hanya tersedia untuk booking yang sudah lunas." }, { status: 409 });
  }

  const pc = Array.isArray(booking.pcs) ? booking.pcs[0] : booking.pcs;
  const paket = Array.isArray(booking.pakets) ? booking.pakets[0] : booking.pakets;
  const basePrice = Number(paket?.price) || 0;
  const paidAmount = Number(booking.paid_amount ?? basePrice);
  const serviceFee = Math.max(0, paidAmount - basePrice);
  const logo = getLogoDataUri();

  const paidAtLabel = booking.paid_at
    ? new Date(booking.paid_at)
        .toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })
        .replace(".", ":") + " WIB"
    : "-";

  const isSlot = booking.booking_type === "slot" || booking.booking_type === "scheduled";
  const schedIso = booking.scheduled_at || booking.start_time;
  const schedLabel = isSlot && schedIso
    ? new Date(schedIso).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(".", ":") + " WIB"
    : null;

  const rows: [string, string][] = [
    ["Nickname", booking.player_name || "-"],
    ["Unit PC", pc?.name || "-"],
    ["Paket", paket?.name || "-"],
    ["Jadwal", schedLabel ? `Jam ${schedLabel}` : "Antrean Langsung"],
    ["Metode Bayar", booking.payment_method === "online" ? "Online (QRIS / E-Wallet)" : "Tunai di Kasir"],
    ["Waktu Lunas", paidAtLabel],
    ["Harga Paket", rupiah(basePrice)],
  ];
  if (serviceFee > 0) {
    rows.push(["Biaya Layanan", rupiah(serviceFee)]);
  }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: INK }}>
        {/* Header Brand */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: ACCENT, color: "#ffffff", padding: "28px 44px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
              <img src={logo} width={54} height={54} style={{ marginRight: 16, borderRadius: 12 }} />
            )}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: -0.5 }}>GC NET</div>
              <div style={{ display: "flex", fontSize: 18, color: "#d7e6ff" }}>Tiket & Bukti Pembayaran</div>
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 20, fontWeight: 800, letterSpacing: 2, background: PREPAY_FILL, color: PREPAY, borderRadius: 999, padding: "8px 20px" }}>
            LUNAS
          </div>
        </div>

        {/* Code Highlight */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "28px 40px 0", padding: "26px 32px", background: PANEL, border: `2px solid ${LINE}`, borderRadius: 20 }}>
          <div style={{ display: "flex", fontSize: 18, fontWeight: 700, letterSpacing: 2, color: MUTED, textTransform: "uppercase" }}>
            KODE BOOKING RESMI
          </div>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 800, color: ACCENT, letterSpacing: 4, lineHeight: 1.15, marginTop: 6 }}>
            {booking.id}
          </div>
          <div style={{ display: "flex", fontSize: 20, color: PREPAY, background: PREPAY_FILL, borderRadius: 10, padding: "6px 18px", fontWeight: 700, marginTop: 10 }}>
            {booking.status === "active" ? `Sedang main di ${pc?.name || "PC"}` : `Terdaftar di ${pc?.name || "PC"}`}
          </div>
        </div>

        {/* Detail Table */}
        <div style={{ display: "flex", flexDirection: "column", margin: "22px 40px 0", padding: "24px 32px", background: PANEL, border: `2px solid ${LINE}`, borderRadius: 20 }}>
          {rows.map(([label, value], i) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: i ? 12 : 0, paddingBottom: 12, borderBottom: `1px solid ${SOFT}` }}>
              <div style={{ display: "flex", fontSize: 20, color: MUTED, fontWeight: 600 }}>{label}</div>
              <div style={{ display: "flex", fontSize: 20, color: INK, fontWeight: 700 }}>{value}</div>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 18 }}>
            <div style={{ display: "flex", fontSize: 24, color: INK, fontWeight: 800 }}>Total Dibayar</div>
            <div style={{ display: "flex", fontSize: 34, color: ACCENT, fontWeight: 800 }}>{rupiah(paidAmount)}</div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: "auto", padding: "0 40px 28px" }}>
          <div style={{ display: "flex", fontSize: 19, color: INK, fontWeight: 700 }}>
            Tunjukkan bukti ini ke operator kasir saat datang
          </div>
          <div style={{ display: "flex", fontSize: 17, color: MUTED, marginTop: 6 }}>
            GC Net · gcnethub.vercel.app
          </div>
        </div>
      </div>
    ),
    {
      width: 720,
      height: 1080,
      headers: {
        "Content-Disposition": `attachment; filename="Bukti-Bayar-GCNet-${booking.id}.png"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
