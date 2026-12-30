/**
 * GET  /api/member/topup                          etalase untuk member ini dan top-up terakhirnya
 * POST /api/member/topup  { offer_id } | { amount }  buat QRIS untuk satu top-up
 * DELETE /api/member/topup  { order_id }            batalkan top-up yang belum dibayar
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getMemberUser } from "@/lib/auth";
import { hubActive } from "@/lib/booking-rules";
import { cancelPayment, chargeCore, coreApiOpen, createSnapTransaction, parseQrUrl, parseSnapUrl } from "@/lib/midtrans";
import { allowRateLimit } from "@/lib/rate-limit";
import { isTopupId, makeTopupId, normalizeShop, offersFor, topupItem, TOPUP_TTL_MIN } from "@/lib/topup";
import { syncTopup } from "@/lib/topup-store";

export const dynamic = "force-dynamic";

const COLS = "order_id, label, minutes, price, days, status, qr_url, created_at, expires_at";
type Row = { order_id: string; label: string; minutes: number; price: number; days: number; status: string; qr_url: string | null; created_at: string; expires_at: string };

function publicOrder(r: Row) {
  const qr = r.qr_url ? parseQrUrl(r.qr_url) : null;
  return {
    order_id: r.order_id,
    label: r.label,
    minutes: r.minutes,
    price: r.price,
    days: r.days,
    status: r.status,
    created_at: r.created_at,
    expires_at: r.expires_at,
    qr_url: qr ? r.qr_url : null,
    snap_token: r.qr_url ? parseSnapUrl(r.qr_url) : null,
    snap_url: r.qr_url && parseSnapUrl(r.qr_url) ? r.qr_url : null,
    qr_download: qr ? `/api/midtrans/qr?kind=${qr.kind}&tx=${qr.tx}&topup=${r.order_id}` : null,
  };
}

/** Top-up yang masih bisa dibayar. Sisa kurang dari 2 menit dianggap habis, supaya QR-nya tidak mati saat dipindai. */
async function openOrder(memberId: string): Promise<Row | null> {
  const { data, error } = await supabaseAdmin.from("member_topups").select(COLS)
    .eq("member_id", memberId).eq("status", "pending")
    .not("qr_url", "is", null).gt("expires_at", new Date(Date.now() + 120_000).toISOString())
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Row | null;
}

async function loadShop(memberId: string) {
  const [settings, member] = await Promise.all([
    supabaseAdmin.from("settings").select("member_shop, hub_synced_at").eq("id", 1).maybeSingle(),
    supabaseAdmin.from("members").select("username, email, hub_seen_at, promo_held").eq("id", memberId).maybeSingle(),
  ]);
  if (settings.error || member.error) throw new Error(settings.error?.message || member.error?.message);
  const shop = hubActive(settings.data?.hub_synced_at) ? normalizeShop(settings.data?.member_shop) : null;
  return { shop, member: member.data };
}

export async function GET(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) return NextResponse.json({ error: "Login member dulu." }, { status: 401 });
    if (!(await allowRateLimit("topup-view", user.id, 30, 60_000))) {
      return NextResponse.json({ error: "Terlalu sering dibuka. Tunggu sebentar." }, { status: 429 });
    }
    const recent = () => supabaseAdmin.from("member_topups").select(COLS).eq("member_id", user.id).neq("status", "failed").order("created_at", { ascending: false }).limit(5);
    const first = await recent();
    if (first.error) throw new Error(first.error.message);
    // Halaman ditutup sebelum pembayaran terbaca: cek ulang di sini.
    const waiting = (first.data as Row[]).filter((r) => r.status === "pending" && Date.now() - Date.parse(r.created_at) < 24 * 3600_000);
    const results = await Promise.all(waiting.map((r) => syncTopup(r.order_id).catch(() => ({ paid: false }))));
    const rows = results.some((r) => r.paid) ? (await recent()).data : first.data;

    const [{ shop, member }, pending] = await Promise.all([loadShop(user.id), openOrder(user.id)]);
    return NextResponse.json({
      pending: pending ? publicOrder(pending) : null,
      state: !shop ? "off" : member?.hub_seen_at ? "ready" : "linking",
      hourly_rate: shop?.hourly_rate ?? 0,
      nominal_days: shop?.nominal_days ?? 0,
      offers: shop ? offersFor(shop, Boolean(member?.promo_held)) : [],
      promo_held: Boolean(member?.promo_held),
      orders: ((rows ?? []) as Row[]).map(publicOrder),
    });
  } catch (err) {
    console.error("[member/topup] GET:", err);
    return NextResponse.json({ error: "Gagal memuat pilihan top-up." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) return NextResponse.json({ error: "Login member dulu." }, { status: 401 });
    if (!(await allowRateLimit("topup-create", user.id, 8, 60_000))) {
      return NextResponse.json({ error: "Terlalu banyak permintaan. Tunggu sebentar ya." }, { status: 429 });
    }
    const body = await req.json().catch(() => null);
    const { shop, member } = await loadShop(user.id);
    if (!shop) return NextResponse.json({ error: "Top-up online sedang tidak tersedia. Isi lewat admin warnet." }, { status: 503 });
    if (!member?.hub_seen_at) return NextResponse.json({ error: "Akunmu belum tersambung ke warnet. Coba lagi sebentar." }, { status: 409 });
    const item = body && typeof body === "object" ? topupItem(body, shop, Boolean(member.promo_held)) : null;
    if (!item) return NextResponse.json({ error: "Paket atau nominal tidak tersedia. Muat ulang lalu pilih lagi." }, { status: 400 });

    // Satu top-up terbuka per member, supaya tidak terbayar dua kali. Belanja yang sama persis memakai QR yang masih berlaku.
    const open = await openOrder(user.id);
    if (open) {
      const same = open.label === item.label && open.price === item.price && open.minutes === item.minutes && open.days === item.days;
      return same
        ? NextResponse.json({ order: publicOrder(open) })
        : NextResponse.json({ error: "Masih ada top-up yang belum dibayar. Lanjutkan atau batalkan dulu.", pending: publicOrder(open) }, { status: 409 });
    }

    const order_id = makeTopupId();
    const { error } = await supabaseAdmin.from("member_topups").insert({
      order_id, member_id: user.id, ...item, expires_at: new Date(Date.now() + TOPUP_TTL_MIN * 60_000).toISOString(),
    });
    if (error) throw new Error(error.message);

    // qr_url berisi gambar QR (Core API) atau halaman bayar Snap, tergantung jalur yang dibuka Midtrans.
    let qrUrl: string | null = null;
    try {
      const order = {
        orderId: order_id, amount: item.price, itemId: "topup", itemName: `Top-up ${item.label}`,
        customerName: member.username || "Member", customerEmail: member.email, expiryMinutes: TOPUP_TTL_MIN,
      };
      qrUrl = coreApiOpen()
        ? (await chargeCore(order)).qrImageUrl
        : (await createSnapTransaction({ ...order, finishUrl: `${new URL(req.url).origin}/member` })).redirect_url;
    } catch (err) {
      console.error("[member/topup] charge:", err);
    }
    const { data: row, error: saveErr } = await supabaseAdmin.from("member_topups")
      .update(qrUrl ? { qr_url: qrUrl } : { status: "failed" }).eq("order_id", order_id).select(COLS).single();
    if (saveErr) throw new Error(saveErr.message);
    if (!qrUrl) return NextResponse.json({ error: "QRIS gagal dibuat. Uangmu belum terpotong, coba lagi." }, { status: 502 });
    return NextResponse.json({ order: publicOrder(row as Row) });
  } catch (err) {
    console.error("[member/topup] POST:", err);
    return NextResponse.json({ error: "Gagal membuat top-up. Coba lagi." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) return NextResponse.json({ error: "Login member dulu." }, { status: 401 });
    if (!(await allowRateLimit("topup-cancel", user.id, 10, 60_000))) {
      return NextResponse.json({ error: "Terlalu banyak permintaan. Tunggu sebentar ya." }, { status: 429 });
    }
    const order_id = (await req.json().catch(() => null))?.order_id;
    if (!isTopupId(order_id)) return NextResponse.json({ error: "Top-up tidak valid." }, { status: 400 });
    const { data: row, error } = await supabaseAdmin.from("member_topups").select(COLS).eq("order_id", order_id).eq("member_id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return NextResponse.json({ error: "Top-up tidak ditemukan." }, { status: 404 });

    // Bisa jadi baru saja dibayar.
    if ((await syncTopup(order_id)).paid) return NextResponse.json({ paid: true });
    if (row.status === "pending") {
      if (!(await cancelPayment(order_id, row.qr_url ? parseSnapUrl(row.qr_url) : null))) {
        if ((await syncTopup(order_id)).paid) return NextResponse.json({ paid: true });
        return NextResponse.json({ error: "Belum bisa dibatalkan. Coba lagi, atau tunggu sampai QR-nya habis." }, { status: 502 });
      }
      // "failed" tetap bisa jadi "paid": uang yang telanjur masuk tidak pernah hilang.
      const { error: saveErr } = await supabaseAdmin.from("member_topups").update({ status: "failed" }).eq("order_id", order_id).eq("status", "pending");
      if (saveErr) throw new Error(saveErr.message);
    }
    return NextResponse.json({ cancelled: true });
  } catch (err) {
    console.error("[member/topup] DELETE:", err);
    return NextResponse.json({ error: "Gagal membatalkan top-up. Coba lagi." }, { status: 500 });
  }
}
