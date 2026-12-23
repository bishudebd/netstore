import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  History,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ALL_STAFF_ROLES,
  ALL_VERIFICATION_MODULES,
  ALL_VERIFICATION_PERMISSIONS,
  MODULE_LABELS,
  STATUS_LABELS_V7,
  VALID_WORKFLOW_TRANSITIONS,
  formatIstFromUtc,
  type AdminAuditLogEntry,
  type ContentRevisionRecord,
  type PublishingHistoryEntry,
  type PublishingJobRecord,
  type UnifiedVerificationStatus,
  type VerificationChecklistTemplate,
  type VerificationDashboardStats,
  type VerificationHistoryEntry,
  type VerificationModule,
  type VerificationPermission,
  type VerificationPolicyConfig,
  type VerificationPriority,
  type VerificationRequestRecord,
} from '../shared/verificationCentre';
import {
  cancelPublishingJob,
  createUnifiedVerificationRequest,
  exportVerificationCsv,
  fetchAuditLogs,
  fetchPublishingData,
  fetchVerificationChecklists,
  fetchVerificationDashboard,
  fetchVerificationPolicy,
  fetchVerificationRequestDetail,
  fetchVerificationRequests,
  restoreRevision,
  runBulkVerification,
  runDuePublications,
  saveRequestChecklistResults,
  saveVerificationChecklist,
  schedulePublication,
  transitionVerificationRequest,
  updateVerificationPermissions,
  updateVerificationPolicy,
} from '../lib/verificationApi';
import {
  CustomersPaymentsOffersWorkspace,
  ProductsAndPdfWorkspace,
  QuestionsAndMockTestsWorkspace,
  WebsiteDraftsWorkspace,
} from './AdminVerificationWorkspaces';
import { useStore } from '../context/StoreContext';

type CentreTab =
  | 'inbox'
  | 'products_pdf'
  | 'exams'
  | 'website'
  | 'commerce_customers'
  | 'checklists'
  | 'publishing'
  | 'policy'
  | 'audit';

function badgeStyle(status: string): string {
  switch (status) {
    case 'published':
    case 'approved':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'verified':
      return 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300';
    case 'scheduled':
      return 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
    case 'rejected':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    case 'correction_required':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    default:
      return 'bg-[#D4AF37]/15 text-[#8C6D14] dark:text-[#F9D978]';
  }
}

export const AdminVerificationCentre: React.FC<{
  onQueueChanged?: (pendingCount: number) => void;
}> = ({ onQueueChanged }) => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';

  const [tab, setTab] = useState<CentreTab>('inbox');
  const [stats, setStats] = useState<VerificationDashboardStats | null>(null);
  const [requests, setRequests] = useState<VerificationRequestRecord[]>([]);
  const [moduleFilter, setModuleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [reviewerFilter, setReviewerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkAssignee, setBulkAssignee] = useState('');

  // Detail modal
  const [detail, setDetail] = useState<{
    item: VerificationRequestRecord;
    history: VerificationHistoryEntry[];
    checklists: VerificationChecklistTemplate[];
    revisions: ContentRevisionRecord[];
    missingMandatory: string[];
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [scheduleIst, setScheduleIst] = useState('');

  // Sub-tab data
  const [checklists, setChecklists] = useState<VerificationChecklistTemplate[]>([]);
  const [newChkModule, setNewChkModule] = useState<VerificationModule>('product');
  const [newChkName, setNewChkName] = useState('');
  const [newChkItems, setNewChkItems] = useState('');

  const [jobs, setJobs] = useState<PublishingJobRecord[]>([]);
  const [pubHistory, setPubHistory] = useState<PublishingHistoryEntry[]>([]);

  const [policy, setPolicy] = useState<VerificationPolicyConfig | null>(null);
  const [permMatrix, setPermMatrix] = useState<Record<string, VerificationPermission[]>>({});

  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [auditModule, setAuditModule] = useState('all');

  const [showCreate, setShowCreate] = useState(false);
  const [cModule, setCModule] = useState<VerificationModule>('product');
  const [cRecordId, setCRecordId] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cSummary, setCSummary] = useState('');
  const [cPriority, setCPriority] = useState<VerificationPriority>('normal');

  const loadInbox = useCallback(async () => {
    const [dRes, rRes] = await Promise.all([
      fetchVerificationDashboard(actorEmail),
      fetchVerificationRequests(
        { module: moduleFilter, status: statusFilter, priority: priorityFilter, reviewer: reviewerFilter, search },
        actorEmail
      ),
    ]);
    if (dRes.ok && dRes.stats) {
      setStats(dRes.stats);
      onQueueChanged?.(dRes.stats.totalPendingReviews + dRes.stats.correctionRequiredCount);
    }
    if (rRes.ok) setRequests(rRes.items);
  }, [actorEmail, moduleFilter, statusFilter, priorityFilter, reviewerFilter, search, onQueueChanged]);

  const loadExtras = useCallback(async () => {
    if (tab === 'checklists') {
      const res = await fetchVerificationChecklists(actorEmail);
      if (res.ok) setChecklists(res.checklists || []);
    } else if (tab === 'publishing') {
      const res = await fetchPublishingData(actorEmail);
      if (res.ok) {
        setJobs(res.jobs);
        setPubHistory(res.history);
      }
    } else if (tab === 'policy') {
      const res = await fetchVerificationPolicy(actorEmail);
      if (res.ok) {
        if (res.policy) setPolicy(res.policy);
        if (res.permissionMatrix) setPermMatrix(res.permissionMatrix);
      }
    } else if (tab === 'audit') {
      const res = await fetchAuditLogs({ module: auditModule }, actorEmail);
      if (res.ok) setAuditLogs(res.logs || []);
    }
  }, [tab, actorEmail, auditModule]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  const openDetail = async (id: string) => {
    const res = await fetchVerificationRequestDetail(id, actorEmail);
    if (res.ok && res.item) {
      setDetail({
        item: res.item,
        history: res.history || [],
        checklists: res.checklists || [],
        revisions: res.revisions || [],
        missingMandatory: res.missingMandatory || [],
      });
      setActionReason('');
    }
  };

  const quickSubmit = async (module: VerificationModule, recordId: string, title: string) => {
    const res = await createUnifiedVerificationRequest({ module, recordId, title, summary: `Submitted from ${MODULE_LABELS[module]} workspace.` }, actorEmail);
    if (!res.ok) {
      notify(res.error || 'Could not submit to verification queue.', 'error');
      return;
    }
    notify(`"${title}" submitted to Verification Centre.`, 'success');
    setTab('inbox');
    void loadInbox();
  };

  const handleTransition = async (toStatus: UnifiedVerificationStatus) => {
    if (!detail) return;
    const res = await transitionVerificationRequest(
      detail.item.id,
      { toStatus, reason: actionReason.trim(), versionLock: detail.item.versionLock },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Transition blocked.', 'error');
      return;
    }
    notify(`Moved to ${STATUS_LABELS_V7[toStatus]}.`, 'success');
    await openDetail(detail.item.id);
    void loadInbox();
  };

  const toggleCheckItem = async (checklistId: string, itemId: string, currentPassed: boolean) => {
    if (!detail) return;
    const res = await saveRequestChecklistResults(
      detail.item.id,
      [{ checklistId, itemId, passed: !currentPassed }],
      actorEmail
    );
    if (res.ok) await openDetail(detail.item.id);
  };

  const handleBulk = async (action: 'assign_reviewer' | 'approve' | 'reject' | 'correction_required') => {
    if (selectedIds.length === 0) return;
    const res = await runBulkVerification(
      { ids: selectedIds, action, reason: bulkReason.trim(), assignedReviewer: bulkAssignee.trim() },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Bulk action failed.', 'error');
      return;
    }
    const okCount = res.succeeded?.length || 0;
    const failCount = res.failed?.length || 0;
    notify(
      `Bulk ${action}: ${okCount} updated, ${failCount} skipped${failCount > 0 ? ` (${res.failed?.[0]?.error})` : ''}.`,
      failCount > 0 ? 'info' : 'success'
    );
    setSelectedIds([]);
    void loadInbox();
  };

  const handleExport = async () => {
    const res = await exportVerificationCsv(actorEmail);
    if (!res.ok || !res.csv) {
      notify(res.error || 'Export failed.', 'error');
      return;
    }
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netdigital-verification-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Verification report exported.', 'success');
  };

  const kpis = [
    { label: 'Pending Reviews', val: stats?.totalPendingReviews ?? 0 },
    { label: 'Under Review', val: stats?.underReviewCount ?? 0 },
    { label: 'Verified', val: stats?.verifiedCount ?? 0 },
    { label: 'Approved', val: stats?.approvedCount ?? 0 },
    { label: 'Correction Req.', val: stats?.correctionRequiredCount ?? 0 },
    { label: 'Rejected', val: stats?.rejectedCount ?? 0 },
    { label: 'Published', val: stats?.publishedCount ?? 0 },
    { label: 'Scheduled', val: stats?.scheduledPublicationsCount ?? 0 },
    { label: 'Overdue', val: stats?.overdueReviewsCount ?? 0 },
  ];

  const tabs: Array<{ id: CentreTab; label: string }> = [
    { id: 'inbox', label: 'Review Inbox' },
    { id: 'products_pdf', label: 'Products & PDFs' },
    { id: 'exams', label: 'Questions & Tests' },
    { id: 'website', label: 'Website Drafts' },
    { id: 'commerce_customers', label: 'Customers, Payments & Offers' },
    { id: 'checklists', label: 'Checklists' },
    { id: 'publishing', label: 'Publishing & Schedule' },
    { id: 'policy', label: 'Permissions & Policy' },
    { id: 'audit', label: 'Audit Logs' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/12 bg-white p-5 dark:border-white/12 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 text-[#D4AF37]" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C6D14] dark:text-[#D4AF37]">
              Centralized Governance · Asia/Kolkata
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Super Admin Verification Centre
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Draft → Pending Review → Under Review → Verified → Approved → Published · Server-enforced state machine &amp; immutable audit trail.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadInbox()}
            className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
          >
            <FileDown className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 bg-[#0B132B] px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            <Plus className="h-3.5 w-3.5" /> New Request
          </button>
        </div>
      </div>

      {/* Live Database KPIs */}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
        {kpis.map((k) => (
          <div key={k.label} className="border border-[#0B132B]/10 bg-white p-3 dark:border-white/10 dark:bg-[#0E1833]">
            <p className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">{k.label}</p>
            <p className={`font-editorial mt-1 text-2xl font-semibold tabular-nums ${k.label === 'Overdue' && k.val > 0 ? 'text-rose-600' : 'text-[#0B132B] dark:text-[#FAF9F6]'}`}>
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#0B132B]/10 pb-2 dark:border-white/10">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'text-[#64748B] hover:bg-[#0B132B]/5 hover:text-[#0B132B] dark:text-[#B0BBD0] dark:hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showCreate && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await createUnifiedVerificationRequest(
              { module: cModule, recordId: cRecordId.trim(), title: cTitle.trim(), summary: cSummary.trim(), priority: cPriority },
              actorEmail
            );
            if (!res.ok) return notify(res.error || 'Could not create request.', 'error');
            notify('Verification request submitted.', 'success');
            setShowCreate(false);
            setCRecordId('');
            setCTitle('');
            setCSummary('');
            void loadInbox();
          }}
          className="grid grid-cols-1 gap-3 border border-[#D4AF37]/40 bg-white p-5 sm:grid-cols-4 dark:bg-[#0E1833]"
        >
          <select value={cModule} onChange={(e) => setCModule(e.target.value as VerificationModule)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]">
            {ALL_VERIFICATION_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
          </select>
          <input required value={cRecordId} onChange={(e) => setCRecordId(e.target.value)} placeholder="Record ID (e.g. prod-...)" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]" />
          <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Review title" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]" />
          <select value={cPriority} onChange={(e) => setCPriority(e.target.value as VerificationPriority)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]">
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
          </select>
          <input value={cSummary} onChange={(e) => setCSummary(e.target.value)} placeholder="Summary / notes for reviewer" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs sm:col-span-3 dark:border-white/20 dark:bg-[#0B132B]" />
          <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Submit Request</button>
        </form>
      )}

      {/* TAB: INBOX */}
      {tab === 'inbox' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title / ID..." className="border border-[#0B132B]/20 bg-white px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]" />
            <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-2.5 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]">
              <option value="all">All modules</option>
              {ALL_VERIFICATION_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-2.5 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]">
              <option value="all">All statuses</option>
              {Object.entries(STATUS_LABELS_V7).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-2.5 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]">
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
            </select>
            <input value={reviewerFilter} onChange={(e) => setReviewerFilter(e.target.value)} placeholder="Filter reviewer..." className="border border-[#0B132B]/20 bg-white px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]" />
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-3 text-xs">
              <span className="font-semibold">{selectedIds.length} selected</span>
              <input value={bulkAssignee} onChange={(e) => setBulkAssignee(e.target.value)} placeholder="Reviewer email" className="border border-[#0B132B]/20 bg-white px-2 py-1 dark:bg-[#0B132B]" />
              <button type="button" onClick={() => handleBulk('assign_reviewer')} className="border border-[#0B132B]/25 bg-white px-2.5 py-1 font-semibold dark:bg-[#0B132B]">Assign</button>
              <input value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} placeholder="Reason (required for reject/correction)" className="min-w-[200px] border border-[#0B132B]/20 bg-white px-2 py-1 dark:bg-[#0B132B]" />
              <button type="button" onClick={() => handleBulk('correction_required')} className="bg-amber-700 px-2.5 py-1 font-semibold text-white">Req. Correction</button>
              <button type="button" onClick={() => handleBulk('reject')} className="bg-rose-700 px-2.5 py-1 font-semibold text-white">Reject</button>
              <button type="button" onClick={() => handleBulk('approve')} className="bg-emerald-700 px-2.5 py-1 font-semibold text-white">Approve Eligible</button>
            </div>
          )}

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
                <tr>
                  <th className="px-3 py-3 w-8"><input type="checkbox" checked={requests.length > 0 && selectedIds.length === requests.length} onChange={(e) => setSelectedIds(e.target.checked ? requests.map((r) => r.id) : [])} /></th>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Module</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reviewer</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#64748B]">
                      No verification requests yet. Use the module tabs above or &ldquo;New Request&rdquo; to submit items for review.
                    </td>
                  </tr>
                ) : (
                  requests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF9F6] dark:hover:bg-white/5">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)))
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{r.title}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{r.id} · {r.recordId} · {r.revisionId}</p>
                      </td>
                      <td className="px-4 py-3">{MODULE_LABELS[r.module]}</td>
                      <td className="px-4 py-3 capitalize font-medium">{r.priority}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 text-[11px] font-semibold ${badgeStyle(r.status)}`}>{STATUS_LABELS_V7[r.status]}</span></td>
                      <td className="px-4 py-3 text-[#64748B]">{r.assignedReviewer || 'Unassigned'}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => void openDetail(r.id)} className="font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                          Review
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'products_pdf' && <ProductsAndPdfWorkspace onSubmitForReview={quickSubmit} />}
      {tab === 'exams' && <QuestionsAndMockTestsWorkspace onSubmitForReview={quickSubmit} />}
      {tab === 'website' && <WebsiteDraftsWorkspace onSubmitForReview={quickSubmit} />}
      {tab === 'commerce_customers' && <CustomersPaymentsOffersWorkspace />}

      {/* TAB: CHECKLISTS */}
      {tab === 'checklists' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const items = newChkItems
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((label) => ({ label, isMandatory: true }));
              const res = await saveVerificationChecklist(
                { module: newChkModule, name: newChkName.trim(), description: 'Custom checklist template', enabled: true, items },
                actorEmail
              );
              if (!res.ok) return notify(res.error || 'Could not save checklist.', 'error');
              notify('Checklist template created.', 'success');
              setNewChkName('');
              setNewChkItems('');
              void loadExtras();
            }}
            className="grid grid-cols-1 gap-3 border border-[#0B132B]/10 bg-white p-5 sm:grid-cols-3 dark:border-white/10 dark:bg-[#0E1833]"
          >
            <select value={newChkModule} onChange={(e) => setNewChkModule(e.target.value as VerificationModule)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              {ALL_VERIFICATION_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </select>
            <input required value={newChkName} onChange={(e) => setNewChkName(e.target.value)} placeholder="Checklist template name" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs sm:col-span-2 dark:border-white/20 dark:bg-[#0B132B]" />
            <textarea required rows={3} value={newChkItems} onChange={(e) => setNewChkItems(e.target.value)} placeholder="One mandatory check item per line..." className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs sm:col-span-3 dark:border-white/20 dark:bg-[#0B132B]" />
            <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Create Template</button>
          </form>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {checklists.map((chk) => (
              <div key={chk.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-[#8C6D14] dark:text-[#D4AF37]">{MODULE_LABELS[chk.module]}</p>
                    <h3 className="font-editorial text-lg font-semibold">{chk.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveVerificationChecklist({ ...chk, enabled: !chk.enabled }, actorEmail);
                      void loadExtras();
                    }}
                    className={`px-2 py-0.5 text-[11px] font-semibold ${chk.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                  >
                    {chk.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <ul className="space-y-1 text-xs text-[#64748B] dark:text-[#B0BBD0]">
                  {chk.items.map((it) => (
                    <li key={it.id}>
                      <ClipboardCheck className="mr-1 inline h-3 w-3 text-[#D4AF37]" />
                      {it.label} {it.isMandatory && <span className="font-semibold text-rose-600">*</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: PUBLISHING */}
      {tab === 'publishing' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
            <div>
              <h3 className="font-editorial text-lg font-semibold">Publishing Control Centre (Asia/Kolkata)</h3>
              <p className="text-xs text-[#64748B]">Idempotent cron-compatible scheduler revalidates approval status &amp; revision immediately prior to publication.</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await runDuePublications(actorEmail);
                if (res.ok) notify(`Scheduler ran: ${res.published} published, ${res.invalidated} invalidated, ${res.failed} failed.`, 'success');
                void loadExtras();
                void loadInbox();
              }}
              className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              <Play className="h-3.5 w-3.5" /> Run Due Jobs
            </button>
          </div>
          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <tr><th className="px-4 py-2.5">Title</th><th className="px-4 py-2.5">IST Schedule</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {jobs.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-[#64748B]">No scheduled publishing jobs.</td></tr>
                ) : (
                  jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="px-4 py-2.5 font-medium">{j.title}</td>
                      <td className="px-4 py-2.5 font-mono">{formatIstFromUtc(j.scheduledForUtc)}</td>
                      <td className="px-4 py-2.5 capitalize">{j.status}</td>
                      <td className="px-4 py-2.5 text-right">
                        {j.status === 'scheduled' && (
                          <button type="button" onClick={async () => { await cancelPublishingJob(j.id, 'Cancelled from dashboard', actorEmail); void loadExtras(); }} className="text-rose-600 font-semibold hover:underline">
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <h4 className="text-sm font-semibold">Recent Publication History</h4>
            <ul className="mt-2 divide-y divide-[#0B132B]/8 text-xs dark:divide-white/8">
              {pubHistory.slice(0, 12).map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span><strong>{h.action}</strong> · {h.module} ({h.recordId}) — {h.note}</span>
                  <span className="font-mono text-[#64748B]">{h.actorEmail} · {h.createdAt.slice(0, 16).replace('T', ' ')}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* TAB: POLICY & PERMISSIONS */}
      {tab === 'policy' && policy && (
        <div className="space-y-5">
          <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="font-editorial text-lg font-semibold">Verification Policy</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
              {([
                ['allowSelfVerifyAndApprove', 'Allow same Super Admin to verify and approve'],
                ['requireIndependentReviewerForSensitive', 'Require independent reviewer for sensitive content'],
                ['requireChecklistBeforeApprove', 'Block approval when mandatory checklist items are incomplete'],
                ['requireHumanReviewForEducationalContent', 'Require human review for educational content'],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between border border-[#0B132B]/10 bg-[#FAF9F6] px-4 py-3 dark:border-white/10 dark:bg-[#0B132B]">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(policy[key])}
                    onChange={async () => {
                      const next = { ...policy, [key]: !policy[key] };
                      const res = await updateVerificationPolicy({ [key]: next[key] }, actorEmail);
                      if (res.ok && res.policy) { setPolicy(res.policy); notify('Policy updated.', 'success'); }
                    }}
                    className="h-4 w-4 accent-[#0B132B] dark:accent-[#D4AF37]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
              <p className="text-sm font-semibold">Role Permissions Matrix (Server-Enforced)</p>
              <button
                type="button"
                onClick={async () => {
                  const res = await updateVerificationPermissions(permMatrix, actorEmail);
                  if (res.ok) notify('Staff permissions saved & audited.', 'success');
                  else notify(res.error || 'Could not save.', 'error');
                }}
                className="bg-[#0B132B] px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                Save Permissions
              </button>
            </div>
            <table className="w-full min-w-[780px] text-left text-[11px]">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <tr>
                  <th className="px-3 py-2">Permission</th>
                  {ALL_STAFF_ROLES.map((r) => (
                    <th key={r} className="px-2 py-2 text-center capitalize">
                      {r === 'super_admin' && <Lock className="mr-0.5 inline h-3 w-3 text-[#D4AF37]" />}
                      {r.replace('_', ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {ALL_VERIFICATION_PERMISSIONS.map((perm) => (
                  <tr key={perm}>
                    <td className="px-3 py-2 font-medium capitalize">{perm.replace(/_/g, ' ')}</td>
                    {ALL_STAFF_ROLES.map((role) => {
                      const checked = role === 'super_admin' || (permMatrix[role] || []).includes(perm);
                      return (
                        <td key={role} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={role === 'super_admin'}
                            checked={checked}
                            onChange={() => {
                              setPermMatrix((prev) => {
                                const set = new Set(prev[role] || []);
                                if (set.has(perm)) set.delete(perm);
                                else set.add(perm);
                                return { ...prev, [role]: Array.from(set) };
                              });
                            }}
                            className="h-3.5 w-3.5 accent-[#0B132B] dark:accent-[#D4AF37]"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#64748B]">Immutable append-only audit trail. Editing or deleting audit entries is disabled.</p>
            <select value={auditModule} onChange={(e) => setAuditModule(e.target.value)} className="border border-[#0B132B]/20 bg-white px-3 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]">
              <option value="all">All modules</option>
              {ALL_VERIFICATION_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <tr><th className="px-4 py-2.5">Timestamp</th><th className="px-4 py-2.5">Actor / Role</th><th className="px-4 py-2.5">Module / Action</th><th className="px-4 py-2.5">Transition</th><th className="px-4 py-2.5">Reason</th></tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">No verification audit entries recorded yet.</td></tr>
                ) : (
                  auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B]">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                      <td className="px-4 py-2.5">{l.actorEmail}<div className="text-[10px] capitalize text-[#64748B]">{l.actorRole.replace('_', ' ')}</div></td>
                      <td className="px-4 py-2.5"><span className="font-semibold">{l.action}</span><div className="font-mono text-[10px] text-[#64748B]">{l.module} · {l.recordId}</div></td>
                      <td className="px-4 py-2.5 text-[11px]">{l.previousStatus ? `${l.previousStatus} → ` : ''}{l.newStatus || '—'}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{l.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto border border-[#0B132B]/20 bg-white p-6 space-y-5 dark:border-white/20 dark:bg-[#0E1833]">
            <div className="flex items-start justify-between gap-3 border-b border-[#0B132B]/10 pb-3 dark:border-white/10">
              <div>
                <p className="text-[11px] font-mono text-[#8C6D14] dark:text-[#D4AF37]">
                  {detail.item.id} · {MODULE_LABELS[detail.item.module]} · rev {detail.item.revisionId}
                </p>
                <h3 className="font-editorial text-2xl font-semibold">{detail.item.title}</h3>
                <span className={`mt-1 inline-block px-2 py-0.5 text-[11px] font-semibold ${badgeStyle(detail.item.status)}`}>
                  {STATUS_LABELS_V7[detail.item.status]}
                </span>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1 hover:opacity-70"><X className="h-5 w-5" /></button>
            </div>

            {detail.checklists.map((list) => (
              <div key={list.id} className="space-y-2 border border-[#0B132B]/10 bg-[#FAF9F6] p-4 dark:border-white/10 dark:bg-[#0B132B]">
                <p className="text-xs font-semibold">{list.name}</p>
                {list.items.map((it) => {
                  const res = detail.item.checklistResults.find(
                    (x) => x.checklistId === list.id && x.itemId === it.id && x.revisionId === detail.item.revisionId
                  );
                  return (
                    <label key={it.id} className="flex cursor-pointer items-start gap-2 text-xs">
                      <input type="checkbox" checked={Boolean(res?.passed)} onChange={() => void toggleCheckItem(list.id, it.id, Boolean(res?.passed))} className="mt-0.5 h-3.5 w-3.5 accent-[#0B132B] dark:accent-[#D4AF37]" />
                      <span>
                        {it.label} {it.isMandatory && <strong className="text-rose-600">*</strong>}
                      </span>
                    </label>
                  );
                })}
              </div>
            ))}

            <div className="space-y-3 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
              <textarea rows={2} value={actionReason} onChange={(e) => setActionReason(e.target.value)} placeholder="Reviewer notes / reason (required for Reject or Correction Required)..." className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]" />
              <div className="flex flex-wrap gap-2">
                {(VALID_WORKFLOW_TRANSITIONS[detail.item.status] || []).map((target) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => void handleTransition(target)}
                    className={`px-3 py-1.5 text-xs font-semibold ${
                      target === 'rejected'
                        ? 'bg-rose-700 text-white'
                        : target === 'correction_required'
                          ? 'bg-amber-700 text-white'
                          : target === 'published' || target === 'approved'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]'
                    }`}
                  >
                    → {STATUS_LABELS_V7[target]}
                  </button>
                ))}
              </div>
              {detail.item.status === 'approved' && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <CalendarClock className="h-4 w-4 text-[#8C6D14]" />
                  <input type="datetime-local" value={scheduleIst} onChange={(e) => setScheduleIst(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0B132B]" />
                  <button
                    type="button"
                    disabled={!scheduleIst}
                    onClick={async () => {
                      const res = await schedulePublication(detail.item.id, scheduleIst, actorEmail);
                      if (!res.ok) return notify(res.error || 'Could not schedule.', 'error');
                      notify('Scheduled in Asia/Kolkata timezone.', 'success');
                      await openDetail(detail.item.id);
                      void loadInbox();
                    }}
                    className="border border-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#8C6D14] disabled:opacity-40 dark:text-[#D4AF37]"
                  >
                    Schedule (IST)
                  </button>
                </div>
              )}
            </div>

            {detail.revisions.length > 0 && (
              <div className="border-t border-[#0B132B]/10 pt-3 dark:border-white/10">
                <p className="flex items-center gap-1.5 text-xs font-semibold"><History className="h-3.5 w-3.5" /> Revisions ({detail.revisions.length})</p>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {detail.revisions.map((rev) => (
                    <li key={rev.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]">
                      <span>#{rev.revisionNumber} — {rev.label} ({rev.authorEmail})</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await restoreRevision(rev.id, actorEmail);
                          if (res.ok) { notify('Revision restored — re-review required before publishing.', 'success'); await openDetail(detail.item.id); }
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="border-t border-[#0B132B]/10 pt-3 dark:border-white/10">
              <p className="text-xs font-semibold">Transition History</p>
              <ul className="mt-2 space-y-1 text-[11px] text-[#64748B]">
                {detail.history.map((h) => (
                  <li key={h.id}>
                    <CheckCircle2 className="mr-1 inline h-3 w-3 text-[#D4AF37]" />
                    <strong>{h.action}</strong> ({h.previousStatus || 'new'} → {h.newStatus}) by {h.actorEmail} · {h.createdAt.slice(0, 16).replace('T', ' ')}
                    {h.reason ? ` — “${h.reason}”` : ''}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
