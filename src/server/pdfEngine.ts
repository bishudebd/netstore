import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export interface PdfGenerationInput {
  title: string;
  subtitle?: string;
  category: string;
  version: string;
  orderId: string;
  watermarkRef: string;
  languageNote?: string;
  tableOfContents: string[];
  sections?: { heading: string; body: string }[];
  mcqs?: { q: string; options: string[]; answerIndex: number; explanation: string; source?: string }[];
  isSample?: boolean;
}

// Sanitize text for WinAnsi encoding in standard PDF fonts
function safePdfText(input: string): string {
  return input
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .trim();
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = safePdfText(text).split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export async function generateBrandedA4Pdf(input: PdfGenerationInput): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(safePdfText(input.title));
  pdfDoc.setAuthor('NEToday Digital Store — BorokFy Technologies');
  pdfDoc.setSubject(safePdfText(input.category));
  pdfDoc.setCreator('NEToday PDF Engine');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // A4 dimensions in points
  const A4_W = 595.28;
  const A4_H = 841.89;
  const MARGIN = 52;

  const royal = rgb(0.145, 0.388, 0.922); // #2563EB
  const navy = rgb(0.059, 0.09, 0.165); // #0F172A
  const emerald = rgb(0.063, 0.725, 0.506); // #10B981
  const slate = rgb(0.39, 0.45, 0.55);
  const lightBg = rgb(0.972, 0.98, 0.988);
  const hairline = rgb(0.88, 0.91, 0.94);

  const addWatermarkAndFooter = (page: ReturnType<typeof pdfDoc.addPage>, pageNum: number, totalPages: number) => {
    // Diagonal subtle watermark
    page.drawText(safePdfText(`LICENSED: ${input.watermarkRef}`), {
      x: 110,
      y: 260,
      size: 20,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
      opacity: 0.055,
      rotate: degrees(38),
    });

    // Footer rule
    page.drawLine({
      start: { x: MARGIN, y: 42 },
      end: { x: A4_W - MARGIN, y: 42 },
      thickness: 0.6,
      color: hairline,
    });
    page.drawText(
      safePdfText(`NEToday Digital Store | Order ${input.orderId} | ${input.watermarkRef}`),
      { x: MARGIN, y: 27, size: 8, font: fontRegular, color: slate }
    );
    const numText = `Page ${pageNum} of ${totalPages}`;
    page.drawText(numText, {
      x: A4_W - MARGIN - fontRegular.widthOfTextAtSize(numText, 8),
      y: 27,
      size: 8,
      font: fontBold,
      color: navy,
    });
  };

  // --- Page 1: Editorial Cover Page ---
  const cover = pdfDoc.addPage([A4_W, A4_H]);
  cover.drawRectangle({ x: 0, y: 0, width: A4_W, height: A4_H, color: lightBg });
  cover.drawRectangle({ x: 0, y: A4_H - 18, width: A4_W, height: 18, color: royal });
  cover.drawRectangle({ x: 0, y: 0, width: A4_W, height: 100, color: navy });

  cover.drawText('NETODAY DIGITAL STORE', {
    x: MARGIN,
    y: A4_H - 72,
    size: 11,
    font: fontBold,
    color: royal,
  });
  cover.drawText(safePdfText(input.category.toUpperCase()), {
    x: MARGIN,
    y: A4_H - 165,
    size: 10,
    font: fontBold,
    color: emerald,
  });

  let cy = A4_H - 210;
  for (const line of wrapText(input.title, 26)) {
    cover.drawText(line, { x: MARGIN, y: cy, size: 28, font: fontBold, color: navy });
    cy -= 36;
  }

  if (input.subtitle) {
    cy -= 12;
    for (const line of wrapText(input.subtitle, 68)) {
      cover.drawText(line, { x: MARGIN, y: cy, size: 12, font: fontRegular, color: slate });
      cy -= 19;
    }
  }

  // Metadata panel on cover
  cover.drawRectangle({
    x: MARGIN,
    y: 165,
    width: A4_W - MARGIN * 2,
    height: 118,
    color: rgb(1, 1, 1),
    borderColor: hairline,
    borderWidth: 1,
  });

  const metaRows = [
    ['Edition / Version', input.version],
    ['Order Reference', input.orderId],
    ['Licensed To', input.watermarkRef],
    ['Status', input.isSample ? 'Demonstration Sample Edition (Not for Final Exam Use)' : 'Verified Digital Edition'],
  ];
  let my = 258;
  for (const [label, value] of metaRows) {
    cover.drawText(safePdfText(label), { x: MARGIN + 18, y: my, size: 9, font: fontBold, color: slate });
    cover.drawText(safePdfText(value), { x: MARGIN + 150, y: my, size: 9.5, font: fontRegular, color: navy });
    my -= 24;
  }

  cover.drawText('BorokFy Technologies  |  https://store.netoday.in', {
    x: MARGIN,
    y: 56,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  cover.drawText(
    'Personal non-transferable license. Redistribution, resale, or public uploading is prohibited.',
    { x: MARGIN, y: 36, size: 8.5, font: fontRegular, color: rgb(0.75, 0.8, 0.88) }
  );

  // --- Page 2: Table of Contents & Copyright Notice ---
  const tocPage = pdfDoc.addPage([A4_W, A4_H]);
  let y = A4_H - 68;
  tocPage.drawText('Table of Contents', { x: MARGIN, y, size: 20, font: fontBold, color: navy });
  y -= 10;
  tocPage.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + 120, y }, thickness: 2, color: royal });
  y -= 32;

  input.tableOfContents.forEach((entry, idx) => {
    tocPage.drawText(safePdfText(entry), { x: MARGIN, y, size: 11.5, font: fontRegular, color: navy });
    const pgLabel = `${idx + 3}`;
    tocPage.drawText(pgLabel, {
      x: A4_W - MARGIN - fontBold.widthOfTextAtSize(pgLabel, 10),
      y,
      size: 10,
      font: fontBold,
      color: slate,
    });
    tocPage.drawLine({
      start: { x: MARGIN, y: y - 9 },
      end: { x: A4_W - MARGIN, y: y - 9 },
      thickness: 0.4,
      color: hairline,
    });
    y -= 30;
  });

  y -= 28;
  tocPage.drawText('Editorial & Licensing Notice', { x: MARGIN, y, size: 13, font: fontBold, color: navy });
  y -= 20;
  const notices = [
    `This A4 document was generated dynamically by the NEToday PDF Engine for Order ${input.orderId}.`,
    'Unicode Note: Standard built-in PDF fonts cover Latin scripts in preview mode. For Bengali, Hindi, and Kokborok production editions, configure a Noto Sans Unicode font file inside your storage pipeline.',
    'Copy Protection Disclosure: Personalized order references discourage unauthorized sharing, though no PDF protection mechanism can completely prevent copying and downloaded files cannot be remotely deleted.',
    'Copyright (c) BorokFy Technologies / NEToday Digital Store. All rights reserved.',
  ];
  for (const para of notices) {
    for (const line of wrapText(para, 82)) {
      tocPage.drawText(line, { x: MARGIN, y, size: 9.5, font: fontRegular, color: slate });
      y -= 14;
    }
    y -= 10;
  }

  // --- Content Pages (Sections + Optional MCQs) ---
  let contentPage = pdfDoc.addPage([A4_W, A4_H]);
  let py = A4_H - 68;

  const ensureSpace = (needed: number) => {
    if (py - needed < 72) {
      contentPage = pdfDoc.addPage([A4_W, A4_H]);
      py = A4_H - 68;
    }
  };

  const sections =
    input.sections && input.sections.length > 0
      ? input.sections
      : [
          {
            heading: 'Overview & Study Guide Structure',
            body: `This document demonstrates automated, watermarked digital delivery for "${input.title}". Before publishing paid materials live, editors verify factual accuracy, attach official source references, and upload the approved manuscript via the private storage adapter.`,
          },
          {
            heading: 'How to Use This Edition Effectively',
            body: '1. Review the Table of Contents and map each module to the official recruitment syllabus. 2. Maintain a separate revision log for unfamiliar definitions. 3. Schedule weekly timed reviews to consolidate retention before mock examinations.',
          },
        ];

  for (const sec of sections) {
    ensureSpace(64);
    contentPage.drawText(safePdfText(sec.heading), {
      x: MARGIN,
      y: py,
      size: 14,
      font: fontBold,
      color: navy,
    });
    py -= 20;
    for (const line of wrapText(sec.body, 86)) {
      ensureSpace(16);
      contentPage.drawText(line, { x: MARGIN, y: py, size: 10.5, font: fontRegular, color: rgb(0.18, 0.23, 0.31) });
      py -= 16;
    }
    py -= 16;
  }

  if (input.mcqs && input.mcqs.length > 0) {
    ensureSpace(80);
    contentPage.drawText('Practice Questions & Answer Key', {
      x: MARGIN,
      y: py,
      size: 15,
      font: fontBold,
      color: royal,
    });
    py -= 24;

    input.mcqs.forEach((mcq, idx) => {
      ensureSpace(110);
      for (const line of wrapText(`Q${idx + 1}. ${mcq.q}`, 82)) {
        contentPage.drawText(line, { x: MARGIN, y: py, size: 10.5, font: fontBold, color: navy });
        py -= 15;
      }
      const labels = ['A', 'B', 'C', 'D'];
      mcq.options.forEach((opt, oi) => {
        ensureSpace(15);
        contentPage.drawText(safePdfText(`   (${labels[oi] ?? oi + 1}) ${opt}`), {
          x: MARGIN,
          y: py,
          size: 9.8,
          font: fontRegular,
          color: rgb(0.22, 0.27, 0.36),
        });
        py -= 14;
      });
      ensureSpace(32);
      const ansLabel = labels[mcq.answerIndex] ?? String(mcq.answerIndex + 1);
      contentPage.drawText(safePdfText(`   Answer: ${ansLabel} - ${mcq.explanation}`), {
        x: MARGIN,
        y: py,
        size: 9,
        font: fontBold,
        color: emerald,
      });
      py -= 13;
      if (mcq.source) {
        contentPage.drawText(safePdfText(`   Source: ${mcq.source}`), {
          x: MARGIN,
          y: py,
          size: 8.5,
          font: fontRegular,
          color: slate,
        });
        py -= 13;
      }
      py -= 10;
    });
  }

  // Apply watermark & page numbers to pages 2..N
  const pages = pdfDoc.getPages();
  for (let i = 1; i < pages.length; i++) {
    addWatermarkAndFooter(pages[i], i + 1, pages.length);
  }

  return await pdfDoc.save();
}
