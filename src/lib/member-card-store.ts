import { supabaseAdmin } from "@/lib/supabase";

/** `ts` diisi hanya untuk kartu dari Hub. Bagian yang null tidak diubah. */
export async function saveMemberCard(id: string, card: { ts?: number; name?: string | null; avatar?: number | null; photo?: string | null }): Promise<number | null> {
  const { data, error } = await supabaseAdmin.rpc("save_member_card", {
    p_id: id, p_ts: card.ts ?? null, p_name: card.name ?? null, p_avatar: card.avatar ?? null, p_photo: card.photo ?? null,
  });
  if (error) throw new Error(error.message);
  return data === null ? null : Number(data);
}

export async function memberPhoto(id: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from("member_photos").select("photo").eq("member_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.photo ?? "";
}
