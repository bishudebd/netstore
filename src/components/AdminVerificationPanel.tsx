import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  Plus,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  createVerificationRequest,
  fetchVerifications,
  reviewVerificationRequest,
} from '../lib/adminApi';
import type {
  VerificationEntityType,
  VerificationRequest,
  VerificationStatus,
} from '../shared/siteBuilder';

const STATUS_LABELS: Record<VerificationStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  restored: 'Restored',
};

const ENTITY_LABELS: Record<VerificationEntityType, string> = {
  product: 'Product',
  mock_test: 'Mock Test',
  page: 'Page',
  media: 'Media',
  staff_role: 'Staff Role',
};

const STATUS_STYLES: Record<VerificationStatus, string> = {
  pending: 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#8C6D14] dark:text-[#F9D978]',
  approved: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  rejected: 'border-rose-600/30 bg-rose-600/10 text-rose-700 dark:text-rose-400',
  restored: 'border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400',
};

export const AdminVerificationPanel: React.FC<{
  onQueueChanged?: (pendingCount: number) => void;
}> = ({ onQueueChanged }) => {
  const { firebaseUser, session, notify } = useStore();
  const actorEmail = session?.email || firebaseUser?.email || 'bishudeb@netoday.in';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<VerificationRequest[]>([]);
  const [filter, setFilter] = useState<'all' | VerificationStatus>('all');
  const [error, setError] = useState<string | null>(null);

  // New verification request form
  const [showForm, setShowForm] = useState(false);
  const [entityType, setEntityType] = useState<VerificationEntityType>('product');
  const [entityId, setEntityId] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Per-row review note & active action state
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const syncItems = (next: VerificationRequest[]) => {
    setItems(next);
    const pendingCount = next.filter((i) => i.status === 'pending' || i.status === 'restored').length;
    onQueueChanged?.(pendingCount);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchVerifications(firebaseUser)
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          syncItems(res.items);
          setError(null);
        } else {
          setError(res.error || 'Could not load verification queue.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const counts = useMemo(() => {
    return {
      all: items.length,
      pending: items.filter((i) => i.status === 'pending').length,
      approved: items.filter((i) => i.status === 'approved').length,
      rejected: items.filter((i) => i.status === 'rejected').length,
      restored: items.filter((i) => i.status === 'restored').length,
    };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((i) => i.status === filter);
  }, [items, filter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !entityId.trim() || submitting) return;
    setSubmitting(true);
    const res = await createVerificationRequest(firebaseUser, {
      entityType,
      entityId: entityId.trim(),
      title: title.trim(),
      summary: summary.trim(),
      requestedBy: actorEmail,
    });
    setSubmitting(false);
    if (!res.ok) {
      notify(res.error || 'Could not submit verification request.', 'error');
      return;
    }
    if (res.items) syncItems(res.items);
    setEntityId('');
    setTitle('');
    setSummary('');
    setShowForm(false);
    notify('Verification request submitted and logged.', 'success');
  };

  const handleAction = async (id: string, status: VerificationStatus) => {
    setBusyId(id);
    const reviewNote = (notes[id] || '').trim();
    const res = await reviewVerificationRequest(firebaseUser, id, status, reviewNote, actorEmail);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error || 'Failed to update verification status.', 'error');
      return;
    }
    if (res.items) syncItems(res.items);
    setNotes((prev) => ({ ...prev, [id]: '' }));
    notify(`Verification item marked as ${STATUS_LABELS[status]}.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Verification Centre
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Review, approve, reject, or restore products, mock tests, pages, media, and staff role requests with full audit logging.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] transition-colors hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showForm ? 'Close Form' : 'New Request'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 border border-[#D4AF37]/40 bg-white p-5 dark:border-[#D4AF37]/30 dark:bg-[#0E1833]"
        >
          <h3 className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Submit Verification Request
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Entity Type
              </label>
              <select
                value={entityType}
                onChange={(e) => setEntityType(e.target.value as VerificationEntityType)}
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                {(Object.keys(ENTITY_LABELS) as VerificationEntityType[]).map((key) => (
                  <option key={key} value={key}>
                    {ENTITY_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Entity ID / Slug
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                placeholder="e.g. prod-tripura-gk-2026"
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Title
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief review title"
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Summary / Evidence Note
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Explain what needs verification before publishing or approving."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[40px] border border-[#0B132B]/20 px-4 text-xs font-semibold text-[#0B132B] dark:border-white/20 dark:text-[#FAF9F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Submit Request</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'pending', 'approved', 'rejected', 'restored'] as const).map((status) => {
          const active = filter === status;
          const label = status === 'all' ? 'All' : STATUS_LABELS[status];
          return (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`min-h-[40px] border px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#0B132B] bg-[#0B132B] text-[#FAF9F6] dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                  : 'border-[#0B132B]/15 bg-white text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:bg-[#0E1833] dark:text-[#E6DFCE]'
              }`}
            >
              {label} ({counts[status]})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Loading verification queue...</span>
        </div>
      ) : error ? (
        <div className="border border-rose-500/30 bg-rose-500/5 p-5 text-xs text-rose-700 dark:text-rose-400">
          {error}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="border border-[#0B132B]/10 bg-white p-10 text-center text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          No verification requests match this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const busy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="border border-[#0B132B]/10 bg-white p-5 space-y-4 dark:border-white/10 dark:bg-[#0E1833]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[item.status]}`}>
                        {STATUS_LABELS[item.status]}
                      </span>
                      <span className="border border-[#0B132B]/12 px-2 py-0.5 text-[11px] font-medium text-[#64748B] dark:border-white/15 dark:text-[#CBD5E1]">
                        {ENTITY_LABELS[item.entityType] || item.entityType}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {item.entityId}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      {item.title}
                    </h3>
                    {item.summary && (
                      <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
                        {item.summary}
                      </p>
                    )}
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Requested by <span className="font-medium text-[#0B132B] dark:text-[#E6DFCE]">{item.requestedBy}</span> ·{' '}
                      {new Date(item.createdAt).toLocaleString()}
                      {item.reviewedBy && item.reviewedAt && (
                        <>
                          {' '}· Last reviewed by <span className="font-medium">{item.reviewedBy}</span> ({new Date(item.reviewedAt).toLocaleString()})
                        </>
                      )}
                    </p>
                    {item.reviewNote && (
                      <p className="border-l-2 border-[#D4AF37] pl-3 text-xs italic text-[#0B132B]/80 dark:text-[#E6DFCE]/90">
                        Note: {item.reviewNote}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-[#0B132B]/8 pt-3 sm:flex-row sm:items-center dark:border-white/10">
                  <input
                    type="text"
                    maxLength={400}
                    value={notes[item.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Optional review note (saved in audit trail)"
                    aria-label={`Review note for ${item.title}`}
                    className="min-h-[40px] flex-1 border border-[#0B132B]/15 bg-[#FAF9F6] px-3 text-xs dark:border-white/15 dark:bg-[#0B132B]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || item.status === 'approved'}
                      onClick={() => handleAction(item.id, 'approved')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-emerald-600/40 bg-emerald-600/10 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-40 dark:text-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || item.status === 'rejected'}
                      onClick={() => handleAction(item.id, 'rejected')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-rose-600/40 bg-rose-600/10 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-600/20 disabled:opacity-40 dark:text-rose-400"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || item.status === 'pending'}
                      onClick={() => handleAction(item.id, 'restored')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-3.5 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] disabled:opacity-40 dark:border-white/20 dark:text-[#FAF9F6]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
