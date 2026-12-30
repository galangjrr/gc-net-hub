/** GET /api/gcnet-bridge/bookings/proof?id=GC...   header x-bridge-token. Latest DANA screenshot of one booking. */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bridgeTokenOk } from "@/lib/pc-bridge";
import { isValidBookingId } from "@/lib/booking-id";
import { sniffImage } from "@/lib/hub-bookings";
import { PROOF_BUCKET } from "@/lib/booking-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!bridgeTokenOk(req.headers.get("x-bridge-token"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!isValidBookingId(id)) return NextResponse.json({ error: "Kode booking tidak valid." }, { status: 400 });

  const { data: proof } = await supabaseAdmin.from("payment_proofs").select("path").eq("booking_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const file = proof ? (await supabaseAdmin.storage.from(PROOF_BUCKET).download(proof.path)).data : null;
  if (!file) return NextResponse.json({ error: "Screenshot tidak ada." }, { status: 404 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return NextResponse.json({ error: "Berkasnya bukan gambar." }, { status: 404 });
  return new Response(bytes, { headers: { "Content-Type": kind.mime, "Cache-Control": "private, no-store" } });
}
