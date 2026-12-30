import { supabaseAdmin } from "@/lib/supabase";
import { fetchMidtransOrderProof } from "@/lib/midtrans";
import { logActivity } from "@/lib/activity-log";

/** Tanya Midtrans, lalu titipkan paketnya ke Hub begitu lunas. Aman dipanggil berkali-kali. */
export async function syncTopup(orderId: string): Promise<{ paid: boolean; status: string }> {
  const { data: row, error } = await supabaseAdmin.from("member_topups").select("status").eq("order_id", orderId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { paid: false, status: "not_found" };
  if (row.status === "paid") return { paid: true, status: "settlement" };

  const proof = await fetchMidtransOrderProof(orderId);
  if (!proof.paid) return { paid: false, status: proof.transaction_status };

  const { data: result, error: failed } = await supabaseAdmin.rpc("accept_member_topup", { p_order: orderId, p_amount: proof.gross_amount });
  if (failed) throw new Error(failed.message);
  if (result === "already") return { paid: true, status: proof.transaction_status };

  const paid = result === "paid";
  if (!paid) console.error("[topup] PAID BUT NOT DELIVERED, needs manual refund:", orderId, result, proof.gross_amount);
  await logActivity(null, {
    actor: "QRIS",
    role: "system",
    action: paid ? "Top-up Member Lunas" : "Top-up Member Perlu Refund",
    target: orderId,
    details: `Nominal: Rp${(proof.gross_amount ?? 0).toLocaleString("id-ID")} | TxID: ${proof.transaction_id ?? "-"}${paid ? "" : ` | Sebab: ${result}`}`,
  }).catch(() => {});
  return { paid, status: paid ? proof.transaction_status : String(result) };
}
