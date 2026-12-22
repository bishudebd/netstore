import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Link2,
  Upload,
  ExternalLink,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  formatFileSize,
  hasPdfMagicBytes,
  MAX_PDF_UPLOAD_BYTES,
  validateExternalPdfUrl,
  type ProductPdfSummary,
} from '../shared/pdfSource';
import type { User } from '../lib/firebase';

export async function buildAdminPdfHeaders(
  firebaseUser: User | null,
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'NETodayAdmin',
    ...(extra || {}),
  };
  if (firebaseUser) {
    try {
      const token = await firebaseUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Let server respond with appropriate auth status if token retrieval fails
    }
  }
  return headers;
}

export async function fetchAllAdminPdfs(
  firebaseUser: User | null
): Promise<Record<string, ProductPdfSummary>> {
  const headers = await buildAdminPdfHeaders(firebaseUser);
  const res = await fetch('/api/admin/products/pdfs', { headers });
  if (!res.ok) return {};
  const data = (await res.json()) as { ok?: boolean; pdfs?: Record<string, ProductPdfSummary> };
  return data.ok && data.pdfs ? data.pdfs : {};
}

export async function saveAdminPdfUrl(
  firebaseUser: User | null,
  productId: string,
  url: string,
  fileName?: string
): Promise<{ ok: boolean; pdf?: ProductPdfSummary; error?: string }> {
  const headers = await buildAdminPdfHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/pdf-url`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ url: url.trim(), fileName: fileName?.trim() || undefined }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    pdf?: ProductPdfSummary;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.pdf) {
    return { ok: false, error: data.error || 'Could not save PDF link.' };
  }
  return { ok: true, pdf: data.pdf };
}

export async function uploadAdminPdfFile(
  firebaseUser: User | null,
  productId: string,
  file: File
): Promise<{ ok: boolean; pdf?: ProductPdfSummary; error?: string }> {
  if (file.size === 0) return { ok: false, error: 'Selected file is empty.' };
  if (file.size > MAX_PDF_UPLOAD_BYTES) {
    return { ok: false, error: 'PDF must be 25 MB or smaller.' };
  }
  const headBuf = await file.slice(0, 8).arrayBuffer();
  if (!hasPdfMagicBytes(new Uint8Array(headBuf))) {
    return { ok: false, error: 'Selected file is not a valid PDF document.' };
  }

  const headers = await buildAdminPdfHeaders(firebaseUser, {
    'Content-Type': 'application/pdf',
    'X-File-Name': file.name,
  });
  const res = await fetch(
    `/api/admin/products/${encodeURIComponent(productId)}/pdf-upload?fileName=${encodeURIComponent(file.name)}`,
    {
      method: 'POST',
      headers,
      body: file,
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    pdf?: ProductPdfSummary;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.pdf) {
    return { ok: false, error: data.error || 'Could not upload PDF file.' };
  }
  return { ok: true, pdf: data.pdf };
}

export async function deleteAdminPdf(
  firebaseUser: User | null,
  productId: string
): Promise<{ ok: boolean; error?: string }> {
  const headers = await buildAdminPdfHeaders(firebaseUser);
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/pdf`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not remove attached PDF.' };
  }
  return { ok: true };
}

export async function requestAdminPdfPreviewUrl(
  firebaseUser: User | null,
  productId: string
): Promise<{ ok: boolean; downloadUrl?: string; error?: string }> {
  const headers = await buildAdminPdfHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(
    `/api/admin/products/${encodeURIComponent(productId)}/pdf/preview-token`,
    { method: 'POST', headers }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    downloadUrl?: string;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.downloadUrl) {
    return { ok: false, error: data.error || 'Could not generate preview link.' };
  }
  return { ok: true, downloadUrl: data.downloadUrl };
}

interface AdminPdfSourceModalProps {
  open: boolean;
  productId: string;
  productTitle: string;
  currentPdf: ProductPdfSummary | null;
  firebaseUser: User | null;
  onClose: () => void;
  onSaved: (pdf: ProductPdfSummary | null) => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminPdfSourceModal: React.FC<AdminPdfSourceModalProps> = ({
  open,
  productId,
  productTitle,
  currentPdf,
  firebaseUser,
  onClose,
  onSaved,
  notify,
}) => {
  const [mode, setMode] = useState<'upload' | 'url'>(currentPdf?.sourceType || 'upload');
  const [urlInput, setUrlInput] = useState(currentPdf?.externalUrl || '');
  const [customFileName, setCustomFileName] = useState(currentPdf?.fileName || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [previewHref, setPreviewHref] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(currentPdf?.sourceType || 'upload');
    setUrlInput(currentPdf?.externalUrl || '');
    setCustomFileName(currentPdf?.fileName || '');
    setSelectedFile(null);
    setInlineError('');
    setPreviewHref(null);
  }, [open, currentPdf, productId]);

  const handleFilePick = useCallback((file: File | null) => {
    setInlineError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_PDF_UPLOAD_BYTES) {
      setInlineError('Please choose a PDF file that is 25 MB or smaller.');
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setInlineError('Only .pdf files are accepted.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  }, []);

  if (!open) return null;

  const urlCheck = mode === 'url' && urlInput.trim() ? validateExternalPdfUrl(urlInput) : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError('');
    setBusy(true);
    try {
      if (mode === 'url') {
        const validation = validateExternalPdfUrl(urlInput);
        if (!validation.ok) {
          setInlineError(validation.error || 'Enter a valid https:// PDF URL.');
          return;
        }
        const res = await saveAdminPdfUrl(firebaseUser, productId, urlInput, customFileName);
        if (!res.ok || !res.pdf) {
          setInlineError(res.error || 'Failed to save PDF URL.');
          return;
        }
        notify(`PDF link attached to "${productTitle}".`, 'success');
        onSaved(res.pdf);
        onClose();
      } else {
        if (!selectedFile) {
          setInlineError('Select a PDF file to upload.');
          return;
        }
        const res = await uploadAdminPdfFile(firebaseUser, productId, selectedFile);
        if (!res.ok || !res.pdf) {
          setInlineError(res.error || 'Failed to upload PDF file.');
          return;
        }
        notify(`Uploaded "${res.pdf.fileName}" (${res.pdf.sizeLabel}).`, 'success');
        onSaved(res.pdf);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setInlineError('');
    try {
      const res = await deleteAdminPdf(firebaseUser, productId);
      if (!res.ok) {
        setInlineError(res.error || 'Could not remove PDF.');
        return;
      }
      notify(`PDF source removed from "${productTitle}".`, 'info');
      onSaved(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handlePreparePreview = async () => {
    setBusy(true);
    setInlineError('');
    try {
      const res = await requestAdminPdfPreviewUrl(firebaseUser, productId);
      if (!res.ok || !res.downloadUrl) {
        setInlineError(res.error || 'Could not generate preview link.');
        return;
      }
      setPreviewHref(res.downloadUrl);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-source-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#0B132B]/65 backdrop-blur-[2px]"
        onClick={() => !busy && onClose()}
      />
      <div className="relative z-10 w-full max-w-lg border border-[#0B132B]/15 bg-white shadow-2xl dark:border-white/15 dark:bg-[#0E1833]">
        <div className="flex items-start justify-between gap-4 border-b border-[#0B132B]/10 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
              Digital File Source
            </p>
            <h2
              id="pdf-source-modal-title"
              className="font-editorial truncate text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]"
            >
              {productTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {currentPdf && (
            <div className="border border-[#059669]/30 bg-[#059669]/5 p-3.5 text-xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669] mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      Currently Attached ({currentPdf.sourceType === 'url' ? 'HTTPS PDF Link' : 'Uploaded PDF'})
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#64748B] dark:text-[#B0BBD0]">
                      {currentPdf.displayLabel} · {currentPdf.sizeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRemove}
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!previewHref ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePreparePreview}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Generate 5-min Test Link</span>
                  </button>
                ) : (
                  <a
                    href={previewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-[#059669] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Verified PDF</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 border border-[#0B132B]/15 dark:border-white/15" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'upload'}
              onClick={() => {
                setMode('upload');
                setInlineError('');
              }}
              className={`flex min-h-[44px] items-center justify-center gap-2 px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'upload'
                  ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                  : 'bg-[#FAF9F6] text-[#64748B] hover:text-[#0B132B] dark:bg-[#0B132B]/40 dark:text-[#B0BBD0]'
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>Upload PDF File</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'url'}
              onClick={() => {
                setMode('url');
                setInlineError('');
              }}
              className={`flex min-h-[44px] items-center justify-center gap-2 px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'url'
                  ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                  : 'bg-[#FAF9F6] text-[#64748B] hover:text-[#0B132B] dark:bg-[#0B132B]/40 dark:text-[#B0BBD0]'
              }`}
            >
              <Link2 className="h-4 w-4" />
              <span>PDF URL Link</span>
            </button>
          </div>

          {mode === 'upload' ? (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0] || null;
                  handleFilePick(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center border border-dashed px-5 py-8 text-center transition-colors ${
                  dragActive
                    ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                    : 'border-[#0B132B]/25 bg-[#FAF9F6] hover:border-[#D4AF37] dark:border-white/25 dark:bg-[#0B132B]/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                />
                {selectedFile ? (
                  <>
                    <FileText className="h-8 w-8 text-[#059669]" strokeWidth={1.6} />
                    <p className="mt-2 text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6] break-all">
                      {selectedFile.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                      {formatFileSize(selectedFile.size)} · Click to choose a different file
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="h-7 w-7 text-[#8C6D14] dark:text-[#D4AF37]" strokeWidth={1.6} />
                    <p className="mt-2 text-sm font-medium text-[#0B132B] dark:text-[#FAF9F6]">
                      Click to browse or drop a PDF here
                    </p>
                    <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      Valid PDF files up to 25 MB. Stored privately and delivered via signed links.
                    </p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                  Direct HTTPS PDF URL
                </label>
                <input
                  type="url"
                  required
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setInlineError('');
                  }}
                  placeholder="https://example.com/study-guides/tripura-gk-500.pdf"
                  className="min-h-[44px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                />
                {urlCheck && !urlCheck.ok && (
                  <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{urlCheck.error}</p>
                )}
                {urlCheck && urlCheck.ok && (
                  <p className="mt-1 text-[11px] text-[#059669] dark:text-emerald-400">
                    Valid secure link ({urlCheck.host})
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                  Download Filename <span className="text-[#64748B] font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={customFileName}
                  onChange={(e) => setCustomFileName(e.target.value)}
                  placeholder="tripura-gk-500-mcqs.pdf"
                  className="min-h-[44px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Works with HTTPS links from Supabase Storage, Cloudflare R2, S3, CDN hosts, or Google Drive share links. Raw URLs stay hidden from public catalogue listings.
              </p>
            </div>
          )}

          {inlineError && (
            <div className="flex items-start gap-2 border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{inlineError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[44px] border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/20 dark:text-[#FAF9F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || (mode === 'upload' && !selectedFile) || (mode === 'url' && !urlInput.trim())}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{mode === 'upload' ? 'Upload & Attach PDF' : 'Save PDF Link'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
