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

export function hasZipMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

/** Link imports never store the source URL in the product or expose it to buyers.
 * Trusted file providers may be fetched by the Worker; other hosts are fetched
 * only by the admin's browser with CORS and no credentials.
 */
export type PdfImportProvider = 'drive' | 'dropbox' | 'netoday';
export type PdfImportSource = { ok: true; url: string; fileName: string; provider: PdfImportProvider | null } | {ok:false; error:string};

function publicImportUrl(raw: string): URL | null {
  const valid = validateExternalPdfUrl(raw);
  if (!valid.ok || !valid.normalizedUrl) return null;
  const u = new URL(valid.normalizedUrl);
  // Require a public DNS name; block IP literals and non-standard ports.
  if (u.port || !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname) ||
      u.hostname.includes(':') || u.hostname.endsWith('.') || u.hostname.endsWith('.test') ||
      u.hostname.endsWith('.example') || u.hostname.endsWith('.invalid')) return null;
  u.hash = '';
  return u;
}

/** Allowlist every Worker fetch and redirect, independent of the input URL. */
export function isTrustedPdfImportTarget(raw:string, provider:PdfImportProvider): boolean {
  const u=publicImportUrl(raw);
  if(!u)return false;
  const h=u.hostname;
  if(provider==='drive') return ['drive.google.com','drive.usercontent.google.com'].includes(h);
  if(provider==='dropbox') return ['www.dropbox.com','dropbox.com','dl.dropbox.com','dl.dropboxusercontent.com'].includes(h) || h.endsWith('.dropboxusercontent.com');
  return ['netoday.in','www.netoday.in'].includes(h) && /\.pdf$/i.test(u.pathname);
}

export function resolvePdfImportSource(raw:string):PdfImportSource {
  const validated=validateExternalPdfUrl(raw);
  const u=publicImportUrl(raw);
  if(!u) return {ok:false,error:validated.error||'Use a public HTTPS PDF link without credentials or a custom port.'};
  let provider:PdfImportProvider|null=null;
  if(u.hostname==='drive.google.com'||u.hostname==='drive.usercontent.google.com'){
    const id=u.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1] || u.searchParams.get('id');
    if(!id||!/^[a-zA-Z0-9_-]{10,200}$/.test(id)) return {ok:false,error:'Use a Google Drive file sharing link for the PDF.'};
    const direct=new URL('https://drive.usercontent.google.com/download');
    direct.searchParams.set('id',id);direct.searchParams.set('export','download');
    const resourceKey=u.searchParams.get('resourcekey');
    if(resourceKey && /^[a-zA-Z0-9_-]{1,250}$/.test(resourceKey)) direct.searchParams.set('resourcekey',resourceKey);
    return {ok:true,url:direct.toString(),fileName:'drive-document.pdf',provider:'drive'};
  }
  if(isTrustedPdfImportTarget(u.toString(),'dropbox')){
    provider='dropbox';
    if(['www.dropbox.com','dropbox.com'].includes(u.hostname)){
      if(!/^\/(?:s\/|scl\/fi\/)/.test(u.pathname)) return {ok:false,error:'Use a Dropbox file sharing link, not a folder link.'};
      u.searchParams.delete('raw');u.searchParams.set('dl','1');
    }
  }else if(isTrustedPdfImportTarget(u.toString(),'netoday')) provider='netoday';
  return {ok:true,url:u.toString(),fileName:validated.suggestedFileName||'edition.pdf',provider};
}

export class PdfImportError extends Error {
  constructor(message:string,public status:number=400){super(message);this.name='PdfImportError';}
}

/** Enforce the existing 25 MB limit even when Content-Length is missing. */
export async function readVerifiedPdfBytes(response: Pick<Response,'body'|'headers'>, format: 'pdf' | 'zip' = 'pdf'):Promise<Uint8Array<ArrayBuffer>> {
  const contentType=response.headers.get('Content-Type')||'';
  if(/(?:text\/html|application\/json|text\/plain)/i.test(contentType)){
    await response.body?.cancel().catch(()=>{});
    throw new PdfImportError('This link returned a web page, not a PDF. Use a downloadable public PDF link.',415);
  }
  const length=Number(response.headers.get('Content-Length')||0);
  if(length>MAX_PDF_UPLOAD_BYTES){await response.body?.cancel().catch(()=>{});throw new PdfImportError('File must be 25 MB or smaller.',413);}
  if(!response.body)throw new PdfImportError('PDF file is empty.');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];
  let size=0;
  try {
    while(true){
      const part=await reader.read();if(part.done)break;
      size+=part.value.byteLength;
      if(size>MAX_PDF_UPLOAD_BYTES){await reader.cancel().catch(()=>{});throw new PdfImportError('File must be 25 MB or smaller.',413);}
      chunks.push(part.value);
    }
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  if(format === 'zip' ? !hasZipMagicBytes(bytes) : !hasPdfMagicBytes(bytes))throw new PdfImportError(format === 'zip' ? 'The source is not a valid ZIP archive.' : 'The source is not a valid PDF document.',415);
  return bytes;
}
