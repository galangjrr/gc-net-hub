/**
 * POST /api/gcnet-bridge/ack   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 * Called by gcnet-server after executing (or failing) a remote command.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk, parseAckBody } from "@/lib/pc-bridge";

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = parseAckBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "Body ack tidak valid." }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("pc_commands")
    .update({
      status: parsed.status,
      result_message: parsed.message || (parsed.status === "done" ? "Berhasil dijalankan." : "Gagal dijalankan."),
      executed_at: new Date().toISOString(),
    })
    .eq("id", parsed.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[gcnet-bridge/ack] update failed:", error.message);
    return NextResponse.json({ error: "Gagal menyimpan status ack." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, updated: Boolean(data) });
}
