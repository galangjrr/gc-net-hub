import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { extractPdfTextFromFile, PdfValidationError } from "@/lib/pdf-extract";
import { parseGBillingPdfText } from "@/lib/pricing-helper";

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json(
      { error: "Sesi admin diperlukan untuk membaca laporan PDF." },
      { status: 401 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Pilih berkas PDF laporan gBillingServer terlebih dahulu." }, { status: 400 });
    }

    const { text, numPages } = await extractPdfTextFromFile(file);
    const report = parseGBillingPdfText(text);

    if (report.months.length === 0) {
      return NextResponse.json(
        {
          error:
            "Format laporan gBillingServer tidak ditemukan di PDF ini. Mendukung Laporan Pendapatan Bulanan maupun Laporan Pendapatan Harian.",
          fallbackTotal: report.fallbackTotal,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      fileName: file.name,
      numPages,
      report,
    });
  } catch (error) {
    if (error instanceof PdfValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Pricing PDF Parse Error:", error);
    return NextResponse.json(
      { error: "Gagal membaca berkas PDF. Coba ekspor ulang dari gBillingServer." },
      { status: 500 }
    );
  }
}
