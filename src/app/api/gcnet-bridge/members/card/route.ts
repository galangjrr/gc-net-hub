/**
 * Kartu satu member antara web dan Hub.   header x-bridge-token: <GCNET_BRIDGE_TOKEN>
 * GET  ?id=<uuid>                                               kartu yang tersimpan di web
 * POST { id, card_ts, name, avatar, photo, title, show_name }    kartu dari Hub, diabaikan kalau web lebih baru
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk } from "@/lib/pc-bridge";
import { cleanName, cleanPhoto } from "@/lib/member-card";
import { memberPhoto, saveMemberCard } from "@/lib/member-card-store";
import { TITLE_ID } from "@/lib/progress";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) return refuse("Unauthorized", 401);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return refuse("Id tidak valid.", 400);
  try {
    const { data: m, error } = await supabaseAdmin.from("members").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!m) return refuse("Member tidak ditemukan.", 404);
    const photo = m.avatar_idx === 0 ? await memberPhoto(id) : "";
    return NextResponse.json({ id: m.id, card_ts: Number(m.card_ts), name: m.full_name || "", avatar: m.avatar_idx, photo, title: m.title ?? null, show_name: m.show_name ?? null });
  } catch (err) {
    console.error("[gcnet-bridge/members/card] baca gagal:", err);
    return refuse("Gagal membaca kartu member.", 500);
  }
}

export async function POST(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) return refuse("Unauthorized", 401);
  const body = await req.json().catch(() => null);
  const { id, card_ts: ts, avatar } = body ?? {};
  if (typeof id !== "string" || !UUID.test(id) || !Number.isSafeInteger(ts) || ts <= 0 || !Number.isInteger(avatar) || avatar < 0 || avatar > 4) {
    return refuse("Kartu member tidak valid.", 400);
  }
  const photo = avatar === 0 ? cleanPhoto(body.photo) : null;
  if (avatar === 0 && !photo) return refuse("Foto tidak valid.", 400);
  const extra = typeof body.title === "string" && TITLE_ID.test(body.title) && typeof body.show_name === "boolean" ? { title: body.title, show_name: body.show_name } : {};
  try {
    // Member yang sudah dihapus di web tetap dijawab ok, supaya Hub tidak mengirim ulang terus.
    return NextResponse.json({ ok: true, card_ts: await saveMemberCard(id, { ts, name: cleanName(body.name), avatar, photo, ...extra }) });
  } catch (err) {
    console.error("[gcnet-bridge/members/card] simpan gagal:", err);
    return refuse("Gagal menyimpan kartu member.", 500);
  }
}
