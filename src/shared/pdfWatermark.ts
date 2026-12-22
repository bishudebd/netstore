/**
 * Runtime-compatible PDF watermarking helper using pdf-lib.
 * Works identically on Node.js Express and Cloudflare Workers (pure Uint8Array).
 *
 * Note: Practical watermarking deters casual redistribution by stamping the
 * customer order reference and masked email onto downloaded pages. It does not
 * make downloaded PDF files completely impossible to copy or redistribute.
 */
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const MAX_WATERMARK_BYTES = 12 * 1024 * 1024; // Avoid excessive Worker memory on very large files

export interface PdfWatermarkOptions {
  watermarkRef: string;
  orderId?: string;
  editionVersion?: string;
  /** Keep max stamped pages bounded for fast response times on huge books */
  maxPages?: number;
}

export async function applyOrderWatermarkToPdf(
  sourceBytes: Uint8Array,
  opts: PdfWatermarkOptions
): Promise<{ bytes: Uint8Array; watermarked: boolean }> {
  if (!opts.watermarkRef || sourceBytes.byteLength === 0 || sourceBytes.byteLength > MAX_WATERMARK_BYTES) {
    return { bytes: sourceBytes, watermarked: false };
  }

  try {
    const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const limit = Math.min(pages.length, opts.maxPages ?? 60);
    const footerText = `Licensed to ${opts.watermarkRef}${opts.editionVersion ? ` · v${opts.editionVersion}` : ''} · NETDigital (shop.netoday.in)`;
    const safeFooter = footerText.replace(/[^\x20-\x7E]/g, ' ').slice(0, 140);
    const diagText = (opts.orderId ? `${opts.orderId} · ` : '') + 'NETDigital Licensed Copy';
    const safeDiag = diagText.replace(/[^\x20-\x7E]/g, ' ').slice(0, 64);

    for (let i = 0; i < limit; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();
      if (width < 120 || height < 120) continue;

      // Subtle footer license stamp
      page.drawText(safeFooter, {
        x: 24,
        y: 12,
        size: 7,
        font,
        color: rgb(0.32, 0.36, 0.44),
        opacity: 0.72,
      });

      // Light diagonal deterrent watermark
      page.drawText(safeDiag, {
        x: Math.max(24, width * 0.18),
        y: Math.max(80, height * 0.42),
        size: 16,
        font,
        color: rgb(0.42, 0.46, 0.54),
        opacity: 0.1,
        rotate: degrees(32),
      });
    }

    const out = await doc.save({ useObjectStreams: false });
    return { bytes: out, watermarked: true };
  } catch {
    // Gracefully serve original PDF if encrypted or non-standard structure
    return { bytes: sourceBytes, watermarked: false };
  }
}
