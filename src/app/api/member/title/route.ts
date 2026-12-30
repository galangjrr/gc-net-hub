/** POST /api/member/title  { title, show_name }  pasang gelar dan atur apakah nama terlihat di papan Raja PC */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getMemberUser } from "@/lib/auth";
import { allowRateLimit } from "@/lib/rate-limit";
import { saveMemberCard } from "@/lib/member-card-store";
import { TITLE_ID, type Progress } from "@/lib/progress";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) return refuse("Login member dulu.", 401);
    if (!(await allowRateLimit("member-title", user.id, 20, 60_000))) return refuse("Terlalu sering diganti. Tunggu sebentar ya.", 429);
    const body = await req.json().catch(() => null);
    const { title, show_name } = body ?? {};
    if (typeof title !== "string" || !TITLE_ID.test(title) || typeof show_name !== "boolean") return refuse("Pilihan gelar tidak valid.", 400);

    const { data, error } = await supabaseAdmin.from("members").select("progress").eq("id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    const titles = (data?.progress as Progress | null)?.titles ?? [];
    if (title && !titles.some((t) => t.id === title && t.have >= t.goal)) return refuse("Gelar itu belum terbuka.", 403);
    await saveMemberCard(user.id, { title, show_name });
    return NextResponse.json({ title, show_name });
  } catch (err) {
    console.error("[member/title]", err);
    return refuse("Gelar gagal disimpan. Coba lagi.", 500);
  }
}
