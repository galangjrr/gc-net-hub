/**
 * Admin-only endpoint for GC Hub Mobile to enqueue remote PC commands for gcnet-server
 * and check their execution status.
 */
import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { logActivity } from "@/lib/activity-log";
import { commandExpiredBeforeIso, parseCreateCommandBody } from "@/lib/pc-bridge";

const ACTION_LABELS: Record<string, string> = {
  unlock: "Buka PC",
  add_time: "Tambah Waktu",
  stop: "Hentikan Sesi",
  lock: "Kunci PC",
};

export async function GET(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  await supabaseAdmin
    .from("pc_commands")
    .update({
      status: "expired",
      result_message: "Server billing tidak merespons dalam 5 menit.",
      executed_at: new Date(now).toISOString(),
    })
    .eq("status", "pending")
    .lt("created_at", commandExpiredBeforeIso(now));

  const { searchParams } = new URL(req.url);
  const idParam = searchParams.get("id");
  if (idParam) {
    const id = Number(idParam);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return NextResponse.json({ error: "ID perintah tidak valid." }, { status: 400 });
    }
    const { data, error } = await supabaseAdmin
      .from("pc_commands")
      .select("id, pc_id, action, minutes, price, note, status, result_message, created_at, executed_at")
      .eq("id", id)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Gagal memuat status perintah." }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Perintah tidak ditemukan." }, { status: 404 });
    return NextResponse.json({ ok: true, command: data });
  }

  const pcId = (searchParams.get("pc_id") || "").trim().toLowerCase();
  const limitRaw = Number(searchParams.get("limit") || "5");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 20) : 5;

  let query = supabaseAdmin
    .from("pc_commands")
    .select("id, pc_id, action, minutes, price, note, status, result_message, created_at, executed_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (pcId) {
    query = query.eq("pc_id", pcId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Gagal memuat riwayat perintah." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, commands: data || [] });
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseCreateCommandBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Parameter perintah PC tidak valid." }, { status: 400 });
  }

  const { data: pc, error: pcErr } = await supabaseAdmin
    .from("pcs")
    .select("id, name, status")
    .eq("id", parsed.pc_id)
    .maybeSingle();

  if (pcErr || !pc) {
    return NextResponse.json({ error: "PC tidak ditemukan." }, { status: 404 });
  }

  if (pc.status === "maintenance" && parsed.action === "unlock") {
    return NextResponse.json(
      { error: `${pc.name} sedang Maintenance. Aktifkan dulu sebelum dibuka.` },
      { status: 409 }
    );
  }

  const note =
    parsed.note ||
    (parsed.action === "unlock" || parsed.action === "add_time"
      ? `${parsed.minutes} menit (Remote)`
      : "Remote Mobile");

  const { data: created, error } = await supabaseAdmin
    .from("pc_commands")
    .insert({
      pc_id: parsed.pc_id,
      action: parsed.action,
      minutes: parsed.minutes,
      price: parsed.price,
      note,
      status: "pending",
      created_by: "operator",
    })
    .select("id, pc_id, action, minutes, price, note, status, result_message, created_at, executed_at")
    .single();

  if (error || !created) {
    console.error("[pc-commands] insert failed:", error?.message);
    return NextResponse.json({ error: "Gagal mengirim perintah ke server billing." }, { status: 500 });
  }

  await logActivity(req, {
    action: `Remote ${ACTION_LABELS[parsed.action] || parsed.action}`,
    target: pc.name,
    details:
      parsed.minutes > 0
        ? `${parsed.minutes}m · Rp${parsed.price.toLocaleString("id-ID")} · ${note}`
        : note,
  });

  return NextResponse.json({ ok: true, command: created }, { status: 201 });
}
