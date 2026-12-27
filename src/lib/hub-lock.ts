import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { hubActive } from "@/lib/booking-rules";

/** Respons penolak saat Hub yang memegang data, atau null bila web boleh mengubah. Gagal cek = tolak. */
export async function hubLockResponse(): Promise<NextResponse | null> {
  const { data, error } = await supabaseAdmin.from("settings").select("hub_synced_at").eq("id", 1).maybeSingle();
  if (error) {
    console.error("[hub-lock] cek gagal:", error.message);
    return NextResponse.json({ error: "Status Hub tidak bisa dicek. Coba lagi." }, { status: 503 });
  }
  if (!hubActive(data?.hub_synced_at)) return null;
  return NextResponse.json({ error: "Data ini dipegang GC Net Hub. Ubah di Hub, web ikut otomatis." }, { status: 409 });
}
