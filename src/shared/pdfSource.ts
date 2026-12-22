/**
 * Shared PDF source validation & formatting utilities.
 * Keeps external URL validation strict across browser preview, Express server,
 * and Cloudflare Worker (blocks javascript:, data:, file:, loopback & private hosts).
 */

export type PdfSourceType = 'url' | 'upload';

export interface ProductPdfSummary {
  productId: string;
  sourceType: PdfSourceType;
  fileName: string;
  sizeBytes: number;
  sizeLabel: string;
  /** Safe masked display host or filename — raw paid URLs are never exposed publicly */
  displayLabel: string;
  /** Only returned to authenticated admin endpoints */
  externalUrl?: string;
  uploadedAt: string;
  sha256?: string;
}

const PRIVATE_IPV4_RE = /^(10\.|127\.|169\.254\.|192\.168\.|0\.|172\.(1[6-9]|2\d|3[0-1])\.)/;
const IPV6_LOOPBACK_OR_PRIVATE_RE = /^(\[::1\]|::1|\[?fc|\[?fd|\[?fe80)/i;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'External PDF';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizePdfFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() || 'edition.pdf';
  const cleaned = base
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  if (!cleaned) return 'edition.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export function sanitizeProductId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export interface PdfUrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  host?: string;
  suggestedFileName?: string;
  error?: string;
}

/**
 * Validates that an admin-supplied PDF link is a safe external HTTPS URL.
 * Rejects dangerous schemes (javascript:, data:, file:, ftp:) and loopback/private/metadata hosts.
 */
export function validateExternalPdfUrl(raw: string): PdfUrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a PDF URL link.' };
  }
  if (trimmed.length > 2000) {
    return { ok: false, error: 'PDF URL is too long (max 2000 characters).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid URL starting with https://.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only secure https:// PDF links are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    PRIVATE_IPV4_RE.test(host) ||
    IPV6_LOOPBACK_OR_PRIVATE_RE.test(host)
  ) {
    return { ok: false, error: 'Private, local, or internal network URLs are not allowed.' };
  }

  const rawSegment = parsed.pathname.split('/').filter(Boolean).pop() || '';
  const decodedSegment = (() => {
    try {
      return decodeURIComponent(rawSegment);
    } catch {
      return rawSegment;
    }
  })();

  const suggestedFileName = decodedSegment.toLowerCase().endsWith('.pdf')
    ? sanitizePdfFileName(decodedSegment)
    : `${host.replace(/^www\./, '')}-document.pdf`;

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    host,
    suggestedFileName,
  };
}

/**
 * Checks raw bytes for the PDF file signature (`%PDF-`).
 */
export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) return false;
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d    // -
  );
}

/**
 * Extracts a short, non-sensitive display label for a PDF URL (host + tail filename).
 */
export function maskExternalPdfUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const tail = u.pathname.split('/').filter(Boolean).pop() || 'pdf';
    const shortTail = tail.length > 28 ? `${tail.slice(0, 16)}…${tail.slice(-8)}` : tail;
    return `${u.hostname.replace(/^www\./, '')}/${shortTail}`;
  } catch {
    return 'External HTTPS PDF';
  }
}

export const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
