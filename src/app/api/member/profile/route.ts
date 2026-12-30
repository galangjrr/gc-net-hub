import { NextResponse } from "next/server";
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { getMemberUser } from "@/lib/auth";
import { hashBilikPassword } from "@/lib/pc-bridge";
import { cleanName, googlePhotoUrl } from "@/lib/member-card";
import { memberPhoto, saveMemberCard } from "@/lib/member-card-store";

/** Hash password PC tidak pernah dikirim ke browser, cukup tahu sudah dibuat atau belum. */
function publicMember({ bilik_pass_hash, ...member }: Record<string, unknown>) {
  return { ...member, has_pc_password: Boolean(bilik_pass_hash) };
}

/**
 * GET /api/member/profile
 * Profil member yang sedang login (Authorization: Bearer <access_token>)
 */
export async function GET(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) {
      return NextResponse.json({ error: "Login member dulu" }, { status: 401 });
    }

    const { data: member, error } = await supabaseAdmin
      .from("members")
      .select("*")
      .eq("id", user.id)
      .single();

    if (error || !member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const googleUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
    if (googleUrl && googleUrl !== member.avatar_url && googlePhotoUrl(googleUrl)) {
      const { error: urlErr } = await supabaseAdmin.from("members").update({ avatar_url: googleUrl }).eq("id", user.id);
      if (!urlErr) member.avatar_url = googleUrl;
    }

    const photo = member.avatar_idx === 0 ? await memberPhoto(user.id) : "";
    return NextResponse.json({ member: { ...publicMember(member), photo } });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}

/**
 * POST /api/member/profile
 * Sinkronisasi/Pastikan profile member tersimpan saat register
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { username, phone, full_name } = body;

    if (!username) {
      return NextResponse.json({ error: "Username wajib diisi" }, { status: 400 });
    }

    // Signed in: edit your own row. Right after sign-up there is no session yet (email confirmation is on),
    // so an account whose email is still unconfirmed may create its row once; it can never overwrite one.
    let user = await getMemberUser(req);
    let insertOnly = false;
    if (!user) {
      const { data } = typeof body.id === "string" && body.id ? await supabaseAdmin.auth.admin.getUserById(body.id) : { data: null };
      const fresh = data?.user;
      if (!fresh || fresh.email_confirmed_at || fresh.email?.toLowerCase() !== String(body.email || "").trim().toLowerCase()) {
        return NextResponse.json({ error: "Login member dulu" }, { status: 401 });
      }
      user = fresh;
      insertOnly = true;
    }
    const id = user.id;
    const email = user.email || "";

    // Validasi format username (persiapan gc_user_id)
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      return NextResponse.json({ 
        error: "Username hanya boleh huruf, angka, dan underscore (3-20 karakter)" 
      }, { status: 400 });
    }

    const displayName = cleanName(full_name) || cleanUsername;
    const { data: before } = await supabaseAdmin.from("members").select("full_name").eq("id", id).maybeSingle();

    // Upsert profil member ke tabel members
    const row = {
      id,
      email: email.trim().toLowerCase(),
      username: cleanUsername,
      phone: phone ? String(phone).trim() : null,
      full_name: displayName,
      updated_at: new Date().toISOString()
    };
    const { data, error } = insertOnly
      ? await supabaseAdmin.from("members").insert(row).select().single()
      : await supabaseAdmin.from("members").upsert(row, { onConflict: "id" }).select().single();

    if (error) {
      console.error("[Member Profile] Upsert error:", error);
      if (error.code === "23505" || error.message?.toLowerCase().includes("unique")) {
        return NextResponse.json({ 
          error: "Username ini sudah dipakai pemain lain. Coba pakai nickname lain ya." 
        }, { status: 400 });
      }
      return NextResponse.json({ error: error.message || "Gagal menyimpan data member" }, { status: 500 });
    }

    // Nama baru ikut dikirim ke PC warnet.
    if (before && before.full_name !== displayName) await saveMemberCard(id, { name: displayName });
    const photo = data.avatar_idx === 0 ? await memberPhoto(id) : "";
    return NextResponse.json({ success: true, member: { ...publicMember(data), photo } });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/member/profile
 * Set/update password login bilik (hash kompatibel dengan gcnet-server untuk login offline di LAN)
 */
export async function PATCH(req: Request) {
  try {
    const user = await getMemberUser(req);
    if (!user) {
      return NextResponse.json({ error: "Login member dulu" }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    const rawPass = typeof body?.bilik_password === "string" ? body.bilik_password : "";
    if (rawPass.length < 4 || rawPass.length > 32) {
      return NextResponse.json(
        { error: "Password PC harus 4 sampai 32 karakter." },
        { status: 400 }
      );
    }

    const salt = `w${crypto.randomBytes(6).toString("hex")}`;
    const bilik_pass_hash = hashBilikPassword(salt, rawPass);

    const { error } = await supabaseAdmin
      .from("members")
      .update({ bilik_pass_hash, updated_at: new Date().toISOString() })
      .eq("id", user.id);

    if (error) {
      return NextResponse.json({ error: "Gagal menyimpan password PC." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
