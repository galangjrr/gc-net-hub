/**
 * Payment invoice e-mail, sent once when a booking turns paid.
 * Supports Gmail SMTP (App Password) via nodemailer as primary zero-cost sender,
 * with automatic fallback to Resend REST API when RESEND_API_KEY is set.
 * Without credentials it logs and skips: e-mail is a receipt, never something a payment should fail over.
 */

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const rupiah = (n: number) => "Rp" + n.toLocaleString("id-ID");
const wib = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) + " WIB";

export type InvoiceData = {
  bookingId: string;
  playerName: string;
  pcName: string;
  paketName: string;
  amount: number;
  method: "online" | "kasir";
  paidAt: string;
  statusUrl: string;
};

export function buildInvoice(d: InvoiceData): { subject: string; html: string; text: string } {
  const rows: [string, string][] = [
    ["Kode booking", d.bookingId],
    ["Nickname", d.playerName],
    ["PC", d.pcName],
    ["Paket", d.paketName],
    ["Metode bayar", d.method === "online" ? "Online (QRIS / e-wallet)" : "Tunai di kasir"],
    ["Waktu lunas", wib(d.paidAt)],
  ];
  const subject = `Invoice GC Net ${d.bookingId}, ${rupiah(d.amount)} lunas`;
  const text = [
    "GC Net, bukti pembayaran booking",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    `Total: ${rupiah(d.amount)}`,
    `Cek posisi antrean: ${d.statusUrl}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#eeeff4;font-family:'Nunito',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#343b58">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fbfbfd;border:1px solid #d5d8e4;border-radius:16px;overflow:hidden">
<tr><td style="padding:22px 24px;background:#34548a;color:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td><div style="font-size:12px;letter-spacing:2px;color:#d7e6ff;font-weight:bold">GC NET · BOOKING & ARENA</div>
<div style="font-size:21px;font-weight:800;color:#ffffff;margin-top:4px">Bukti Pembayaran Lunas</div></td>
<td align="right" valign="middle"><span style="display:inline-block;background:#e6ebe6;color:#4e7a3f;font-size:11px;font-weight:800;letter-spacing:1px;padding:5px 10px;border-radius:999px">LUNAS</span></td>
</tr></table>
</td></tr>
<tr><td style="padding:18px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${rows.map(([k, v]) => `<tr><td style="padding:7px 0;font-size:13px;color:#565c78">${k}</td><td align="right" style="padding:7px 0;font-size:13px;color:#343b58;font-weight:bold">${escapeHtml(v)}</td></tr>`).join("")}
<tr><td style="padding:14px 0 0;border-top:1px solid #d5d8e4;font-size:14px;color:#343b58;font-weight:bold">Total Dibayar</td><td align="right" style="padding:14px 0 0;border-top:1px solid #d5d8e4;font-size:19px;color:#34548a;font-weight:800">${rupiah(d.amount)}</td></tr>
</table></td></tr>
<tr><td style="padding:6px 24px 24px"><a href="${escapeHtml(d.statusUrl)}" style="display:block;text-align:center;background:#34548a;color:#ffffff;font-weight:bold;font-size:14px;text-decoration:none;padding:12px 16px;border-radius:10px">Lihat Tiket & Posisi Antrean</a>
<p style="font-size:12px;color:#565c78;margin:14px 0 0;line-height:1.5">Tunjukkan kode booking ke operator kasir saat datang. Email ini dikirim otomatis, tidak perlu dibalas.</p></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html, text };
}

export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit && explicit.startsWith("https://")) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : "https://gcnethub.vercel.app";
}

/** Sends the invoice for a booking that just turned paid, then stamps invoice_sent_at. Never throws. */
export async function sendBookingInvoice(bookingId: string): Promise<void> {
  try {
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "");
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromEnv = process.env.INVOICE_FROM_EMAIL?.trim();
    const useSmtp = Boolean(smtpUser && smtpPass);
    const useResend = !useSmtp && Boolean(resendKey && fromEnv);

    const { supabaseAdmin } = await import("@/lib/supabase");

    const { data: b } = await supabaseAdmin
      .from("bookings")
      .select("id, player_name, payment_method, paid_at, paid_amount, customer_email, invoice_sent_at, pcs(name), pakets(name, price)")
      .eq("id", bookingId)
      .maybeSingle();
    if (!b?.customer_email || !b.paid_at || b.invoice_sent_at) return;
    if (!useSmtp && !useResend) {
      console.warn("[Invoice] SMTP_USER/SMTP_PASS atau RESEND_API_KEY belum diisi, invoice tidak dikirim:", bookingId);
      return;
    }

    // Claim the send first so a webhook and a status check racing each other send one e-mail.
    const { data: claimed } = await supabaseAdmin
      .from("bookings")
      .update({ invoice_sent_at: new Date().toISOString() })
      .eq("id", bookingId)
      .is("invoice_sent_at", null)
      .select("id");
    if (!claimed?.length) return;

    const pc = Array.isArray(b.pcs) ? b.pcs[0] : b.pcs;
    const paket = Array.isArray(b.pakets) ? b.pakets[0] : b.pakets;
    const price = Number(paket?.price) || 0;
    const { onlinePrice } = await import("@/lib/paket");
    const inv = buildInvoice({
      bookingId: b.id,
      playerName: b.player_name,
      pcName: pc?.name || "-",
      paketName: paket?.name || "-",
      amount: b.paid_amount ?? (b.payment_method === "online" ? onlinePrice(price) : price),
      method: b.payment_method === "online" ? "online" : "kasir",
      paidAt: b.paid_at,
      statusUrl: `${siteUrl()}/booking/${b.id}`,
    });

    if (useSmtp && smtpUser && smtpPass) {
      const nodemailer = (await import("nodemailer")).default;
      const smtpHost = process.env.SMTP_HOST?.trim();
      const smtpPort = Number(process.env.SMTP_PORT) || 465;
      const transporter = smtpHost
        ? nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: { user: smtpUser, pass: smtpPass },
          })
        : nodemailer.createTransport({
            service: "gmail",
            auth: { user: smtpUser, pass: smtpPass },
          });

      try {
        await transporter.sendMail({
          from: `"GC Net" <${smtpUser}>`,
          replyTo: smtpUser,
          to: b.customer_email,
          subject: inv.subject,
          html: inv.html,
          text: inv.text,
        });
      } catch (smtpErr) {
        console.error("[Invoice] SMTP error:", bookingId, smtpErr);
        await supabaseAdmin.from("bookings").update({ invoice_sent_at: null }).eq("id", bookingId);
      }
      return;
    }

    if (useResend && resendKey && fromEnv) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: fromEnv, to: [b.customer_email], subject: inv.subject, html: inv.html, text: inv.text }),
      });
      if (!res.ok) {
        console.error("[Invoice] Resend error:", res.status, await res.text().catch(() => ""));
        await supabaseAdmin.from("bookings").update({ invoice_sent_at: null }).eq("id", bookingId);
      }
    }
  } catch (err) {
    console.error("[Invoice] Gagal kirim invoice:", bookingId, err);
  }
}
