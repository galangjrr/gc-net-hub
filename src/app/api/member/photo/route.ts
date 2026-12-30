/**
 * POST /api/member/photo   Authorization: Bearer <access_token>
 * { photo: <data URL> } | { google: true } | { avatar: 1..4 }
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getMemberUser } from "@/lib/auth";
import { allowRateLimit } from "@/lib/rate-limit";
import { cleanPhoto, googlePhotoUrl, PHOTO_MAX } from "@/lib/member-card";
import { memberPhoto, saveMemberCard } from "@/lib/member-card-store";

export const dynamic = "force-dynamic";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

async function googlePhoto(url: string): Promise<string | null> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res?.ok || Number(res.headers.get("content-length") ?? 0) > PHOTO_MAX) return null;
  const bytes = await res.arrayBuffer().catch(() => null);
  return bytes && cleanPhoto(`data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`);
}

export async function POST(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) return refuse("Login member dulu.", 401);
    if (Number(req.headers.get("content-length") ?? 0) > PHOTO_MAX + 1000) return refuse("Foto terlalu besar.", 413);
    if (!(await allowRateLimit("member-photo", user.id, 15, 10 * 60_000))) return refuse("Terlalu sering ganti foto. Tunggu 10 menit dulu ya.", 429);

    const body = await req.json().catch(() => null);
    const { data: member, error } = await supabaseAdmin.from("members").select("avatar_url, photo_ok").eq("id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!member) return refuse("Lengkapi data member dulu.", 404);

    if ([1, 2, 3, 4].includes(body?.avatar)) {
      await saveMemberCard(user.id, { avatar: body.avatar });
    } else {
      if (!member.photo_ok) return refuse("Foto sendiri sedang dimatikan admin untuk akun ini.", 403);
      let photo: string | null;
      if (body?.google === true) {
        const url = googlePhotoUrl(member.avatar_url);
        if (!url) return refuse("Akun ini belum punya foto Google.", 404);
        photo = await googlePhoto(url);
        if (!photo) return refuse("Foto Google gagal diambil. Coba lagi.", 502);
      } else {
        photo = cleanPhoto(body?.photo);
        if (!photo) return refuse("Kirim gambar JPG, PNG, atau WebP.", 415);
      }
      await saveMemberCard(user.id, { avatar: 0, photo });
    }
    const photo = await memberPhoto(user.id);
    return NextResponse.json({ avatar_idx: photo ? 0 : body.avatar, photo });
  } catch (err) {
    console.error("[member/photo]", err);
    return refuse("Foto gagal disimpan. Coba lagi.", 500);
  }
}
