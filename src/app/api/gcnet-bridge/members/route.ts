/**
 * POST /api/gcnet-bridge/members   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 *
 * 2-way Unified Member + Balance sync between GC Net Booking (Supabase) and gcnet-server (SQLite).
 * - Applies idempotent Hub ledger events (top-ups, login fees, session usage) to Supabase `members.balance`.
 * - Tracks `active_pc_id` per member for anti-double-spend while logged in at a bilik PC.
 * - Returns member directory (including Google email, phone, avatar_url, bilik_pass_hash) and
 *   new web-side ledger events (`source = 'web'`, `id > last_ledger_id`).
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseMemberSyncBody } from "@/lib/pc-bridge";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseMemberSyncBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Body member sync tidak valid." }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const ackedKeys: string[] = [];

  // 1. Apply local Hub ledger events idempotently (unique idem_key prevents double-apply on retry)
  for (const ev of parsed.local_events) {
    const { data: existing } = await supabaseAdmin
      .from("member_ledger")
      .select("id")
      .eq("idem_key", ev.idem_key)
      .maybeSingle();

    if (existing) {
      ackedKeys.push(ev.idem_key);
      continue;
    }

    const { data: member } = await supabaseAdmin
      .from("members")
      .select("id, balance")
      .eq("id", ev.supabase_id)
      .maybeSingle();

    if (!member) {
      // Member was deleted on web; ack so Hub stops retrying forever.
      ackedKeys.push(ev.idem_key);
      continue;
    }

    const { error: insErr } = await supabaseAdmin.from("member_ledger").insert({
      idem_key: ev.idem_key,
      member_id: ev.supabase_id,
      source: "hub",
      delta_rupiah: ev.delta_rupiah,
      delta_secs: ev.delta_secs,
      note: ev.note,
    });

    if (insErr) {
      // Duplicate key race (23505) means another request already applied it.
      if (insErr.code === "23505") {
        ackedKeys.push(ev.idem_key);
        continue;
      }
      console.error("[gcnet-bridge/members] ledger insert failed:", ev.idem_key, insErr.message);
      continue;
    }

    if (ev.delta_rupiah !== 0) {
      const nextBal = Math.max(0, Math.round((Number(member.balance) || 0) + ev.delta_rupiah));
      const { error: updErr } = await supabaseAdmin
        .from("members")
        .update({ balance: nextBal, updated_at: nowIso })
        .eq("id", ev.supabase_id);
      if (updErr) {
        console.error("[gcnet-bridge/members] balance update failed:", ev.supabase_id, updErr.message);
      }
    }

    ackedKeys.push(ev.idem_key);
  }

  // 2. Sync active bilik sessions (`active_pc_id`) for anti double-spend on web
  const { data: currentlyActive } = await supabaseAdmin
    .from("members")
    .select("id, active_pc_id")
    .not("active_pc_id", "is", null);

  const activeSet = new Set(Object.keys(parsed.active_members));
  for (const row of currentlyActive || []) {
    const uid = String(row.id).toLowerCase();
    if (!activeSet.has(uid)) {
      await supabaseAdmin.from("members").update({ active_pc_id: null }).eq("id", row.id);
    }
  }
  for (const [uid, pcId] of Object.entries(parsed.active_members)) {
    const existing = (currentlyActive || []).find((r) => String(r.id).toLowerCase() === uid);
    if (!existing || existing.active_pc_id !== pcId) {
      await supabaseAdmin.from("members").update({ active_pc_id: pcId }).eq("id", uid);
    }
  }

  // 3. Return full member directory + new web-side ledger events since last_ledger_id
  const [{ data: members, error: memErr }, { data: webEvents, error: evErr }] = await Promise.all([
    supabaseAdmin
      .from("members")
      .select("id, email, username, full_name, phone, avatar_url, balance, bilik_pass_hash, active_pc_id, updated_at")
      .order("username", { ascending: true })
      .limit(1000),
    supabaseAdmin
      .from("member_ledger")
      .select("id, idem_key, member_id, delta_rupiah, delta_secs, note")
      .eq("source", "web")
      .gt("id", parsed.last_ledger_id)
      .order("id", { ascending: true })
      .limit(200),
  ]);

  if (memErr || evErr) {
    console.error("[gcnet-bridge/members] query failed:", memErr?.message || evErr?.message);
    return NextResponse.json({ error: "Gagal mengambil data member." }, { status: 500 });
  }

  const eventsList = webEvents || [];
  const latestLedgerId =
    eventsList.length > 0 ? Number(eventsList[eventsList.length - 1].id) : parsed.last_ledger_id;

  return NextResponse.json({
    ok: true,
    acked_keys: ackedKeys,
    members: (members || []).map((m) => ({
      id: m.id,
      email: m.email || "",
      username: m.username || "",
      full_name: m.full_name || "",
      phone: m.phone || "",
      avatar_url: m.avatar_url || "",
      balance: Math.round(Number(m.balance) || 0),
      bilik_pass_hash: m.bilik_pass_hash || "",
      active_pc_id: m.active_pc_id || null,
    })),
    web_events: eventsList.map((e) => ({
      id: Number(e.id),
      idem_key: e.idem_key,
      member_id: e.member_id,
      delta_rupiah: Number(e.delta_rupiah) || 0,
      delta_secs: Number(e.delta_secs) || 0,
      note: e.note || "",
    })),
    latest_ledger_id: latestLedgerId,
  });
}
