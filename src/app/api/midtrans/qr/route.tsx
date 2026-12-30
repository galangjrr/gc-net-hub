/**
 * GET /api/midtrans/qr?kind=qris&tx=<uuid>&booking=GC1234   or  &topup=TU...
 * A GC Net branded payment card (PNG) around the Midtrans QR, styled with the official
 * Tokyo Light palette and GC Net cat logo, sent as a download so a player paying
 * from the same phone can save it and pick it from the gallery in DANA / OVO / m-banking.
 * Only a UUID is accepted; the Midtrans URL is rebuilt server-side (no open proxy). Amount and paket
 * come from the DB, never the query string.
 */

import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { qrImageUrl } from "@/lib/midtrans";
import { supabaseAdmin } from "@/lib/supabase";
import { rupiah } from "@/lib/paket";
import { unpaidExpiresAt } from "@/lib/booking-rules";
import { isValidBookingId } from "@/lib/booking-id";
import { isTopupId } from "@/lib/topup";

const BG = "#eeeff4";
const PANEL = "#fbfbfd";
const SOFT = "#e3e5ee";
const LINE = "#d5d8e4";
const INK = "#343b58";
const MUTED = "#565c78";
const ACCENT = "#34548a";
const POSTPAY = "#c58a1a";
const POSTPAY_FILL = "#f4ede1";

const STEPS = [
  "Buka DANA, OVO, GoPay, LinkAja, atau m-banking",
  "Pilih Scan, lalu ambil gambar ini dari galeri",
  "Balik ke web GC Net, lunas otomatis",
];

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

type Bill = { id: string; name: string; price: number; expiresAt: number | null };

async function loadBill(bookingId: string, topupId: string): Promise<Bill | null> {
  if (isTopupId(topupId)) {
    const { data } = await supabaseAdmin.from("member_topups").select("order_id, label, price, expires_at").eq("order_id", topupId).maybeSingle();
    return data && { id: data.order_id, name: `Top-up ${data.label}`, price: data.price, expiresAt: Date.parse(data.expires_at) };
  }
  const { data: booking } = await supabaseAdmin
    .from("bookings")
    .select("id, created_at, scheduled_at, status, payment_status, payment_method, booking_type, pakets(name, price)")
    .eq("id", bookingId)
    .maybeSingle();
  if (!booking) return null;
  const paket = Array.isArray(booking.pakets) ? booking.pakets[0] : booking.pakets;
  return { id: booking.id, name: paket?.name ?? "Paket Billing", price: Number(paket?.price) || 0, expiresAt: unpaidExpiresAt(booking) };
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const url = qrImageUrl(params.get("kind") || "", params.get("tx") || "");
  const bookingId = params.get("booking") || "";
  const topupId = params.get("topup") || "";
  if (!url || (!isValidBookingId(bookingId) && !isTopupId(topupId))) return NextResponse.json({ error: "QR tidak valid." }, { status: 400 });

  const [qrRes, bill] = await Promise.all([
    fetch(url, { cache: "no-store" }).catch(() => null),
    loadBill(bookingId, topupId),
  ]);
  if (!bill) return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
  if (!qrRes?.ok || !qrRes.headers.get("content-type")?.startsWith("image/")) {
    return NextResponse.json({ error: "QR sudah tidak tersedia. Buat pembayaran baru." }, { status: 502 });
  }

  const qr = `data:image/png;base64,${Buffer.from(await qrRes.arrayBuffer()).toString("base64")}`;
  const logo = getLogoDataUri();
  const { expiresAt } = bill;
  const deadline = expiresAt
    ? new Date(expiresAt).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(".", ":")
    : null;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: INK }}>
        {/* Header Brand Tokyo Light */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: ACCENT, color: "#ffffff", padding: "26px 44px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
              <img src={logo} width={52} height={52} style={{ marginRight: 16, borderRadius: 12 }} />
            )}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: -0.5 }}>GC NET</div>
              <div style={{ display: "flex", fontSize: 18, color: "#d7e6ff" }}>Booking & Arena</div>
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 22, fontWeight: 800, letterSpacing: 3, background: "rgba(255,255,255,0.16)", border: "2px solid rgba(255,255,255,0.45)", borderRadius: 10, padding: "6px 16px" }}>
            QRIS
          </div>
        </div>

        {/* Summary Card */}
        <div style={{ display: "flex", flexDirection: "column", margin: "28px 40px 0", padding: "26px 32px", background: PANEL, border: `2px solid ${LINE}`, borderRadius: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", fontSize: 20, color: MUTED, fontWeight: 700 }}>Total bayar</div>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 800, color: ACCENT, background: SOFT, padding: "4px 14px", borderRadius: 8 }}>
              {bill.id}
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, color: ACCENT, letterSpacing: -1.5, lineHeight: 1.15, marginTop: 6 }}>
            {rupiah(bill.price)}
          </div>
          <div style={{ display: "flex", fontSize: 22, color: MUTED, marginTop: 4 }}>
            {bill.name}
          </div>
        </div>

        {/* Pure White QR Box */}
        <div style={{ display: "flex", justifyContent: "center", marginTop: 28 }}>
          <div style={{ display: "flex", background: "#ffffff", borderRadius: 24, padding: 24, border: `4px solid ${ACCENT}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
            <img src={qr} width={420} height={420} />
          </div>
        </div>

        {deadline && (
          <div style={{ display: "flex", justifyContent: "center", marginTop: 22 }}>
            <div style={{ display: "flex", fontSize: 22, color: POSTPAY, background: POSTPAY_FILL, border: `2px solid ${POSTPAY}`, borderRadius: 12, padding: "8px 20px", fontWeight: 700 }}>
              {`Bayar sebelum ${deadline} WIB`}
            </div>
          </div>
        )}

        {/* Steps */}
        <div style={{ display: "flex", flexDirection: "column", margin: "24px 40px 0", padding: "22px 26px", background: PANEL, border: `2px solid ${LINE}`, borderRadius: 18 }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ display: "flex", alignItems: "center", marginTop: i ? 14 : 0 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 38, height: 38, borderRadius: 19, background: ACCENT, color: "#ffffff", fontSize: 20, fontWeight: 800, marginRight: 16 }}>
                {String(i + 1)}
              </div>
              <div style={{ display: "flex", fontSize: 22, color: INK, fontWeight: 600 }}>{s}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginTop: "auto", padding: "0 0 26px", fontSize: 19, color: MUTED, fontWeight: 600 }}>
          GC Net · gcnethub.vercel.app
        </div>
      </div>
    ),
    {
      width: 720,
      height: 1240,
      headers: {
        "Content-Disposition": `attachment; filename="QRIS-GCNet-${bill.id}.png"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
