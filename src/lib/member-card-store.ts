import { supabaseAdmin } from "@/lib/supabase";

/** `ts` diisi hanya untuk kartu dari Hub. Bagian yang null tidak diubah. */
export async function saveMemberCard(id: string, card: { ts?: number; name?: string | null; avatar?: number | null; photo?: string | null; title?: string; show_name?: boolean }): Promise<number | null> {
  const base = { p_id: id, p_ts: card.ts ?? null, p_name: card.name ?? null, p_avatar: card.avatar ?? null, p_photo: card.photo ?? null };
  const extra = card.title === undefined ? {} : { p_title: card.title, p_show: card.show_name ?? null };
  let { data, error } = await supabaseAdmin.rpc("save_member_card", { ...base, ...extra });
  // Migrasi 025 belum dijalankan: kartu dari Hub tetap masuk tanpa gelarnya.
  if (error?.code === "PGRST202" && card.ts !== undefined) ({ data, error } = await supabaseAdmin.rpc("save_member_card", base));
  if (error) throw new Error(error.message);
  return data === null ? null : Number(data);
}

export async function memberPhoto(id: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from("member_photos").select("photo").eq("member_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.photo ?? "";
}
