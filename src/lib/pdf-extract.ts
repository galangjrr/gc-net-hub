const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB

export class PdfValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PdfValidationError";
    this.status = status;
  }
}

export async function extractPdfTextFromFile(file: File): Promise<{ text: string; numPages: number }> {
  if (!file) {
    throw new PdfValidationError("Berkas PDF tidak ditemukan.", 400);
  }

  const isPdfType =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");

  if (!isPdfType) {
    throw new PdfValidationError("Format berkas wajib PDF.", 400);
  }

  if (file.size <= 0 || file.size > MAX_PDF_BYTES) {
    throw new PdfValidationError("Ukuran PDF harus antara 1 byte sampai 25 MB.", 400);
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Validate PDF magic header (%PDF-)
  if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new PdfValidationError("Isi berkas bukan dokumen PDF yang valid.", 400);
  }

  // pdf-parse v2 exports { PDFParse } class; support v1 fallback defensively
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfModule = require("pdf-parse");

  if (typeof pdfModule === "function") {
    const legacy = await pdfModule(buffer);
    return {
      text: String(legacy?.text || ""),
      numPages: Number(legacy?.numpages || 1),
    };
  }

  if (typeof pdfModule?.PDFParse === "function") {
    const parser = new pdfModule.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return {
        text: String(result?.text || ""),
        numPages: Number(result?.total || 1),
      };
    } finally {
      await parser.destroy?.();
    }
  }

  throw new Error("Modul pdf-parse tidak kompatibel.");
}
