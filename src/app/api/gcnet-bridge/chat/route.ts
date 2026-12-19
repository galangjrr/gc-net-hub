import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseBridgeChatBody } from "@/lib/pc-bridge";

/**
 * GET /api/gcnet-bridge/chat
 * Menarik pesan obrolan member terbaru + jumlah pesan belum dibaca untuk panel Chat di Hub.
 */
export async function GET(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [msgRes, unreadRes] = await Promise.all([
      supabaseAdmin
        .from("chat_messages")
        .select("id, member_id, sender_id, sender_name, sender_role, message, created_at, is_read")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_role", "member")
        .eq("is_read", false),
    ]);

    if (msgRes.error) {
      if (msgRes.error.code === "PGRST205") {
        return NextResponse.json({ unread: 0, messages: [] });
      }
      return NextResponse.json({ error: msgRes.error.message }, { status: 500 });
    }

    const messages = (msgRes.data ?? []).slice().reverse();
    return NextResponse.json({
      unread: unreadRes.count ?? 0,
      messages,
    });
  } catch (err) {
    console.error("[gcnet-bridge/chat] GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/gcnet-bridge/chat
 * Balas pesan member atau tandai thread sebagai sudah dibaca dari GC Net Hub.
 */
export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = parseBridgeChatBody(body);
    if (!parsed) {
      return NextResponse.json({ error: "Payload chat tidak valid" }, { status: 400 });
    }

    if (parsed.action === "read") {
      const { error } = await supabaseAdmin
        .from("chat_messages")
        .update({ is_read: true })
        .eq("member_id", parsed.member_id)
        .eq("sender_role", "member")
        .eq("is_read", false);
      if (error && error.code !== "PGRST205") {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    // Tandai pesan member sebelumnya sudah dibaca saat kasir membalas.
    await supabaseAdmin
      .from("chat_messages")
      .update({ is_read: true })
      .eq("member_id", parsed.member_id)
      .eq("sender_role", "member")
      .eq("is_read", false);

    const { data, error } = await supabaseAdmin
      .from("chat_messages")
      .insert({
        member_id: parsed.member_id,
        sender_id: `op-${parsed.sender_name}`,
        sender_name: parsed.sender_name,
        sender_role: "operator",
        message: parsed.message,
        is_read: false,
      })
      .select("id, member_id, sender_id, sender_name, sender_role, message, created_at, is_read")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, message: data }, { status: 201 });
  } catch (err) {
    console.error("[gcnet-bridge/chat] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
