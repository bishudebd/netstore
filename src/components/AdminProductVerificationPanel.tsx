import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import {
  fetchProductVerifications,
  updateProductVerification,
  type EnrichedVerificationItem,
} from '../lib/productApi';
import { requestAdminPdfPreviewUrl } from './AdminPdfSourcePanel';
import type {
  ProductVerificationChecklist,
  VerificationWorkflowStatus,
} from '../shared/productCatalog';

const CHECKLIST_LABELS: { key: keyof ProductVerificationChecklist; label: string }[] = [
  { key: 'descriptionReviewed', label: 'Product description & syllabus claims reviewed' },
  { key: 'pricingVerified', label: 'Regular price & sale discount verified' },
  { key: 'fileIntegrityVerified', label: 'PDF file integrity / format verified' },
  { key: 'contentFactChecked', label: 'Educational content manually fact-checked' },
  { key: 'sampleChecked', label: 'Free sample PDF preview checked' },
];

export const AdminProductVerificationPanel: React.FC = () => {
  const { firebaseUser, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<EnrichedVerificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | VerificationWorkflowStatus>('pending_review');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [checklists, setChecklists] = useState<Record<string, ProductVerificationChecklist>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await fetchProductVerifications(firebaseUser);
    if (res.ok) {
      setItems(res.items);
      const nextNotes: Record<string, string> = {};
      const nextChecks: Record<string, ProductVerificationChecklist> = {};
      for (const item of res.items) {
        nextNotes[item.productId] = item.reviewerNotes || '';
        nextChecks[item.productId] = { ...item.checklist };
      }
      setNotes(nextNotes);
      setChecklists(nextChecks);
    } else {
      notify(res.error || "Could not load product verification.", "error");
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [firebaseUser]);

  const toggleCheck = (productId: string, key: keyof ProductVerificationChecklist) => {
    setChecklists((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || {
          descriptionReviewed: false,
          pricingVerified: false,
          fileIntegrityVerified: false,
          contentFactChecked: false,
          sampleChecked: false,
        }),
        [key]: !prev[productId]?.[key],
      },
    }));
  };

  const applyStatus = async (item: EnrichedVerificationItem, status: VerificationWorkflowStatus) => {
    setBusyId(item.productId);
    const res = await updateProductVerification(firebaseUser, item.productId, {
      status,
      reviewerNotes: notes[item.productId] || '',
      checklist: checklists[item.productId] || item.checklist,
    });
    setBusyId(null);
    if (!res.ok) {
      notify(res.error || 'Verification update failed.', 'error');
      return;
    }
    notify(`"${item.productTitle}" marked ${status.replace('_', ' ')}.`, 'success');
    await Promise.all([load(), refreshSiteConfig()]);
  };

  const previewPdf = async (productId: string) => {
    const res = await requestAdminPdfPreviewUrl(firebaseUser, productId);
    if (!res.ok || !res.downloadUrl) {
      notify(res.error || 'Could not generate preview link.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = res.downloadUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const visible = filter === 'all' ? items : items.filter((i) => i.status === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h3 className="font-editorial text-lg font-bold">Product Verification Centre</h3>
            <p className="text-xs text-[#64748B]">
              Draft → Pending Review → Verified → Published. Educational content is never marked factually verified automatically upon PDF upload.
            </p>
          </div>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
        >
          <option value="all">All Products ({items.length})</option>
          <option value="pending_review">Pending Review</option>
          <option value="verified">Verified</option>
          <option value="published">Published</option>
          <option value="correction_required">Correction Required</option>
          <option value="rejected">Rejected</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-8 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading product verification checklist...</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="border border-[#0B132B]/10 bg-white p-8 text-center text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          No products in this verification stage.
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((item) => {
            const chk = checklists[item.productId] || item.checklist;
            const busy = busyId === item.productId;
            return (
              <div key={item.productId} className="space-y-3 border border-[#0B132B]/10 bg-white p-5 text-xs dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-editorial text-base font-bold text-[#0B132B] dark:text-[#FAF9F6]">
                      {item.productTitle}
                    </p>
                    <p className="text-[#64748B]">
                      v{item.version} · {item.productIsFree ? 'FREE' : formatINR(item.productPricePaise)} ·{' '}
                      {item.hasPdfAttached ? `PDF (${item.fileSize})` : 'No PDF uploaded'} · Status:{' '}
                      <strong className="capitalize">{item.status.replace('_', ' ')}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => previewPdf(item.productId)}
                    className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-3 py-1.5 font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Preview PDF</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CHECKLIST_LABELS.map(({ key, label }) => (
                    <label key={key} className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(chk[key])}
                        onChange={() => toggleCheck(item.productId, key)}
                        className="mt-0.5"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={notes[item.productId] || ''}
                  onChange={(e) => setNotes((p) => ({ ...p, [item.productId]: e.target.value }))}
                  placeholder="Reviewer notes, source verification comments, or correction instructions..."
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => applyStatus(item, 'verified')}
                    className="inline-flex items-center gap-1 bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>Approve (Verified)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => applyStatus(item, 'published')}
                    className="inline-flex items-center gap-1 bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Verify &amp; Publish</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => applyStatus(item, 'correction_required')}
                    className="inline-flex items-center gap-1 border border-amber-500/50 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Correction Required</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => applyStatus(item, 'rejected')}
                    className="inline-flex items-center gap-1 border border-rose-500/50 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                </div>

                {item.history.length > 0 && (
                  <div className="border-t border-[#0B132B]/10 pt-2 text-[10px] text-[#64748B] dark:border-white/10">
                    Latest: <strong>{item.history[0].status.replace('_', ' ')}</strong> by {item.history[0].actorEmail} — {item.history[0].notes}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
