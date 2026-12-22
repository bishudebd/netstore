import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Search,
  UserPlus,
  FileDown,
  ArrowLeft,
  ShieldAlert,
  Crown,
  RefreshCw,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  addAdminCustomerNote,
  createAdminCustomer,
  exportAdminCustomersCsv,
  fetchAdminCustomerAnalytics,
  fetchAdminCustomerDetail,
  fetchAdminCustomers,
  fetchAdminMembershipPlans,
  fetchAdminPrivacyRequests,
  manageAdminCustomerMembership,
  processAdminPrivacyRequest,
  updateAdminCustomerProfile,
  updateAdminCustomerStatus,
  type AdminCustomerListItem,
} from '../lib/customerApi';
import type {
  CustomerAccountStatus,
  CustomerAnalyticsSummary,
  MembershipPlanRecord,
  PrivacyRequestRecord,
} from '../shared/customerCrm';
import { useStore } from '../context/StoreContext';

type DetailTab =
  | 'overview'
  | 'profile'
  | 'orders'
  | 'payments'
  | 'library'
  | 'exams'
  | 'membership'
  | 'notifications'
  | 'tickets'
  | 'logins'
  | 'notes'
  | 'audit';

function statusBadge(status: string): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'suspended':
    case 'deactivated':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    case 'restricted':
    case 'deletion_requested':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    default:
      return 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
  }
}

function fmtINR(paise: number): string {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const AdminCustomersPanel: React.FC = () => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';

  const [view, setView] = useState<'list' | 'privacy'>('list');
  const [customers, setCustomers] = useState<AdminCustomerListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [analytics, setAnalytics] = useState<CustomerAnalyticsSummary | null>(null);
  const [plans, setPlans] = useState<MembershipPlanRecord[]>([]);
  const [privacyReqs, setPrivacyReqs] = useState<PrivacyRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Add Customer modal
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newExam, setNewExam] = useState('');

  // Customer Detail View
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof fetchAdminCustomerDetail>> | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [editName, setEditName] = useState('');
  const [editLang, setEditLang] = useState('English');
  const [editExam, setEditExam] = useState('');
  const [statusTarget, setStatusTarget] = useState<CustomerAccountStatus>('active');
  const [statusReason, setStatusReason] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantReason, setGrantReason] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, aRes, pRes, prRes] = await Promise.all([
        fetchAdminCustomers({ search, status: statusFilter }, actorEmail),
        fetchAdminCustomerAnalytics(undefined, actorEmail),
        fetchAdminMembershipPlans(actorEmail),
        fetchAdminPrivacyRequests(actorEmail),
      ]);
      if (cRes.ok) {
        setCustomers(cRes.customers);
        setTotal(cRes.total);
      }
      if (aRes.ok && aRes.analytics) setAnalytics(aRes.analytics);
      if (pRes.ok) setPlans(pRes.plans);
      if (prRes.ok) setPrivacyReqs(prRes.requests);
    } finally {
      setLoading(false);
    }
  }, [actorEmail, search, statusFilter]);

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetchAdminCustomerDetail(id, actorEmail);
    if (!res.ok || !res.customer) {
      notify(res.error || 'Could not load customer details.', 'error');
      return;
    }
    setDetail(res);
    setEditName(res.customer.fullName);
    setEditLang(res.customer.preferredLanguage || 'English');
    setEditExam(res.customer.targetExam || '');
    setStatusTarget(res.customer.accountStatus);
  }, [actorEmail, notify]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const handleExport = async () => {
    const res = await exportAdminCustomersCsv(actorEmail);
    if (!res.ok || !res.csv) {
      notify(res.error || 'Export failed.', 'error');
      return;
    }
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'netdigital-customers.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Exported customer directory CSV.', 'success');
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createAdminCustomer(
      { fullName: newName.trim(), email: newEmail.trim(), mobileNumber: newMobile.trim(), targetExam: newExam.trim() },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Failed to add customer.', 'error');
      return;
    }
    notify('Customer created (verification remains pending until owner confirms).', 'success');
    setShowAdd(false);
    setNewName('');
    setNewEmail('');
    setNewMobile('');
    setNewExam('');
    void loadList();
  };

  // CUSTOMER 12-TAB DETAIL VIEW
  if (selectedId && detail?.customer) {
    const c = detail.customer;
    const dTabs: Array<{ id: DetailTab; label: string }> = [
      { id: 'overview', label: 'Overview' },
      { id: 'profile', label: 'Profile' },
      { id: 'orders', label: 'Orders' },
      { id: 'payments', label: 'Payments' },
      { id: 'library', label: 'Digital Library' },
      { id: 'exams', label: 'Mock Tests' },
      { id: 'membership', label: 'Membership' },
      { id: 'notifications', label: 'Notifications' },
      { id: 'tickets', label: 'Support Tickets' },
      { id: 'logins', label: 'Login Activity' },
      { id: 'notes', label: 'Admin Notes' },
      { id: 'audit', label: 'Audit History' },
    ];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
          </button>
          <span className={`px-2.5 py-1 text-xs font-semibold capitalize ${statusBadge(c.accountStatus)}`}>
            {c.accountStatus.replace('_', ' ')}
          </span>
        </div>

        <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
          <h2 className="font-editorial text-2xl font-semibold">{c.fullName}</h2>
          <p className="text-xs text-[#64748B]">
            {c.email} ({c.emailVerified ? 'Email verified' : 'Email unverified'}) ·{' '}
            {c.mobileNumber || 'No mobile'} ({c.mobileVerified ? 'Mobile verified' : 'Mobile unverified'})
          </p>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-[#0B132B]/10 subtle-scroll dark:border-white/10">
          {dTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`border-b-2 px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                detailTab === t.id
                  ? 'border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]'
                  : 'border-transparent text-[#64748B] hover:text-[#0B132B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="border border-[#0B132B]/10 bg-white p-6 text-xs space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
          {detailTab === 'overview' && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="border border-[#0B132B]/10 p-4"><p className="text-[#64748B]">Profile Complete</p><p className="mt-1 text-xl font-bold">{detail.completion?.percent ?? 0}%</p></div>
              <div className="border border-[#0B132B]/10 p-4"><p className="text-[#64748B]">Orders</p><p className="mt-1 text-xl font-bold">{detail.orders?.length ?? 0}</p></div>
              <div className="border border-[#0B132B]/10 p-4"><p className="text-[#64748B]">Library PDFs</p><p className="mt-1 text-xl font-bold">{detail.entitlements?.length ?? 0}</p></div>
              <div className="border border-[#0B132B]/10 p-4"><p className="text-[#64748B]">Exam Attempts</p><p className="mt-1 text-xl font-bold">{detail.examAttempts?.length ?? 0}</p></div>
            </div>
          )}

          {detailTab === 'profile' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await updateAdminCustomerProfile(c.id, { fullName: editName, preferredLanguage: editLang, targetExam: editExam }, actorEmail);
                  notify(r.ok ? 'Permitted profile updated.' : r.error || 'Update failed.', r.ok ? 'success' : 'error');
                  if (r.ok) void loadDetail(c.id);
                }}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Full name" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
                <input value={editLang} onChange={(e) => setEditLang(e.target.value)} placeholder="Preferred language" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
                <input value={editExam} onChange={(e) => setEditExam(e.target.value)} placeholder="Target examination" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
                <button type="submit" className="bg-[#0B132B] px-4 py-2 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B] sm:w-fit">Save Profile</button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await updateAdminCustomerStatus(c.id, statusTarget, statusReason, actorEmail);
                  notify(r.ok ? `Account status updated to ${statusTarget}.` : r.error || 'Failed.', r.ok ? 'success' : 'error');
                  if (r.ok) {
                    setStatusReason('');
                    void loadDetail(c.id);
                    void loadList();
                  }
                }}
                className="border-t border-[#0B132B]/10 pt-5 space-y-3"
              >
                <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold"><ShieldAlert className="h-4 w-4 text-amber-600" /> Account Status Control</h3>
                <p className="text-[#64748B]">Suspension, restriction, or deactivation requires an audit reason and revokes active sessions. Financial records remain preserved.</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select value={statusTarget} onChange={(e) => setStatusTarget(e.target.value as CustomerAccountStatus)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]">
                    <option value="active">Active</option>
                    <option value="pending_verification">Pending Verification</option>
                    <option value="restricted">Restricted</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                  <input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} placeholder="Audit reason (required for suspend/restrict)" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 sm:col-span-2 dark:bg-[#0B132B]" />
                </div>
                <button type="submit" className="bg-amber-600 px-4 py-2 font-semibold text-white">Apply Status Change</button>
              </form>
            </div>
          )}

          {detailTab === 'orders' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.orders || []).length === 0 ? <p className="text-[#64748B]">No orders yet.</p> : (detail.orders || []).map((o) => (
                <div key={String(o.id)} className="flex justify-between py-2.5">
                  <span className="font-mono">{String(o.id)} · {String(o.status)}</span>
                  <span className="font-semibold">{fmtINR(Number(o.totalPaise || 0))}</span>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'payments' && (
            <p className="text-[#64748B]">Verified payment records are read-only and cannot be manually overwritten. Total orders: {detail.orders?.length ?? 0}.</p>
          )}

          {detailTab === 'library' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.entitlements || []).length === 0 ? <p className="text-[#64748B]">No unlocked PDFs yet.</p> : (detail.entitlements || []).map((e) => (
                <div key={String(e.id)} className="flex justify-between py-2">
                  <span>{String(e.productTitle || e.productId)}</span>
                  <span className={e.revoked ? 'text-rose-600 font-semibold' : 'text-emerald-600 font-semibold'}>{e.revoked ? 'Revoked' : 'Active'}</span>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'exams' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.examAttempts || []).length === 0 ? <p className="text-[#64748B]">No mock test attempts yet.</p> : (detail.examAttempts || []).map((a) => (
                <div key={String(a.id)} className="flex justify-between py-2">
                  <span>{String(a.testTitle || a.testId)} · {String(a.status)}</span>
                  <span className="font-semibold">Score: {String(a.totalScore ?? 0)}</span>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'membership' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await manageAdminCustomerMembership(c.id, { action: 'grant', planId: grantPlanId, reason: grantReason }, actorEmail);
                  notify(r.ok ? 'Complimentary membership granted.' : r.error || 'Failed.', r.ok ? 'success' : 'error');
                  if (r.ok) {
                    setGrantReason('');
                    void loadDetail(c.id);
                  }
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                <select required value={grantPlanId} onChange={(e) => setGrantPlanId(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]">
                  <option value="">Select membership plan...</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <input required minLength={5} value={grantReason} onChange={(e) => setGrantReason(e.target.value)} placeholder="Audit reason" className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
                <button type="submit" className="bg-[#0B132B] px-4 py-2 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Grant Membership</button>
              </form>
              <div className="divide-y divide-[#0B132B]/8">
                {(detail.memberships || []).map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold">{m.planName} ({m.status})</p>
                      <p className="text-[11px] text-[#64748B]">Expires {m.expiresAt.slice(0, 10)} · Source: {m.source}</p>
                    </div>
                    {m.status === 'active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await manageAdminCustomerMembership(c.id, { action: 'cancel', membershipId: m.id, reason: 'Cancelled by administrator' }, actorEmail);
                          void loadDetail(c.id);
                        }}
                        className="font-semibold text-rose-600 hover:underline"
                      >
                        Cancel (keeps permanent PDFs)
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {detailTab === 'notifications' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.notifications || []).length === 0 ? <p className="text-[#64748B]">No notifications.</p> : (detail.notifications || []).map((n) => (
                <div key={n.id} className="py-2"><p className="font-semibold">{n.title}</p><p className="text-[#64748B]">{n.message}</p></div>
              ))}
            </div>
          )}

          {detailTab === 'tickets' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.tickets || []).length === 0 ? <p className="text-[#64748B]">No support tickets.</p> : (detail.tickets || []).map((t) => (
                <div key={t.id} className="py-2"><p className="font-semibold">{t.id} — {t.subject} ({t.status})</p><p className="text-[#64748B]">{t.category.replace('_', ' ')}</p></div>
              ))}
            </div>
          )}

          {detailTab === 'logins' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.loginActivity || []).length === 0 ? <p className="text-[#64748B]">No login events logged.</p> : (detail.loginActivity || []).map((l) => (
                <div key={l.id} className="flex justify-between py-2">
                  <span>{l.outcome} · {l.ipSummary} {l.note ? `(${l.note})` : ''}</span>
                  <span className="text-[#64748B]">{l.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'notes' && (
            <div className="space-y-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await addAdminCustomerNote(c.id, noteInput, actorEmail);
                  if (r.ok) {
                    setNoteInput('');
                    void loadDetail(c.id);
                  }
                }}
                className="flex gap-2"
              >
                <input required value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="Private internal admin note..." className="flex-1 border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
                <button type="submit" className="bg-[#0B132B] px-4 py-2 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Add Note</button>
              </form>
              <div className="divide-y divide-[#0B132B]/8">
                {(detail.adminNotes || []).map((n) => (
                  <div key={n.id} className="py-2"><p>{n.note}</p><p className="text-[11px] text-[#64748B]">by {n.authorEmail} · {n.createdAt.slice(0, 16)}</p></div>
                ))}
              </div>
            </div>
          )}

          {detailTab === 'audit' && (
            <div className="divide-y divide-[#0B132B]/8">
              {(detail.auditHistory || []).length === 0 ? <p className="text-[#64748B]">No audit history yet.</p> : (detail.auditHistory || []).map((a) => (
                <div key={a.id} className="py-2">
                  <p className="font-mono font-semibold">{a.action}</p>
                  <p className="text-[#64748B]">{a.reason} · by {a.actorEmail} · {a.createdAt.slice(0, 19).replace('T', ' ')}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
            Customer &amp; Student CRM
          </p>
          <h2 className="font-editorial text-2xl font-semibold">Registered Customers ({total})</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setView(view === 'list' ? 'privacy' : 'list')} className="border border-[#0B132B]/20 bg-white px-3 py-2 text-xs font-semibold dark:border-white/20 dark:bg-[#0E1833]">
            {view === 'list' ? `Privacy Requests (${privacyReqs.filter((r) => r.status === 'pending').length})` : 'Back to Customers'}
          </button>
          <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 bg-white px-3 py-2 text-xs font-semibold dark:border-white/20 dark:bg-[#0E1833]">
            <FileDown className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 bg-[#0B132B] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">
            <UserPlus className="h-3.5 w-3.5" /> Add Customer
          </button>
          <button type="button" onClick={() => void loadList()} className="border border-[#0B132B]/20 p-2 dark:border-white/20">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {[
            { label: 'Registered', value: analytics.totalRegistered },
            { label: 'Verified Email', value: analytics.verifiedEmailCount },
            { label: 'Active Students', value: analytics.activeCustomers },
            { label: 'Premium Members', value: analytics.premiumMembers },
            { label: 'Repeat Buyers', value: analytics.repeatPurchasers },
            { label: 'Open Tickets', value: analytics.openSupportTickets },
          ].map((k) => (
            <div key={k.label} className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
              <p className="text-[11px] text-[#64748B]">{k.label}</p>
              <p className="font-editorial mt-1 text-2xl font-semibold tabular-nums">{k.value}</p>
            </div>
          ))}
        </div>
      )}

      {view === 'privacy' ? (
        <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
          <h3 className="text-sm font-semibold">Privacy &amp; Account Deletion Queue</h3>
          {privacyReqs.length === 0 ? (
            <p className="text-xs text-[#64748B]">No privacy or deletion requests pending.</p>
          ) : (
            <div className="divide-y divide-[#0B132B]/8 text-xs">
              {privacyReqs.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold">{r.requestType.replace('_', ' ')} — {r.userEmail}</p>
                    <p className="text-[#64748B]">{r.reason} · Status: {r.status} · Financial records retained</p>
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await processAdminPrivacyRequest(r.id, 'approve', 'Approved deletion and anonymized PII while retaining accounting records.', actorEmail);
                          notify('Request processed & PII anonymized.', 'success');
                          void loadList();
                        }}
                        className="bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await processAdminPrivacyRequest(r.id, 'reject', 'Rejected after administrative review.', actorEmail);
                          void loadList();
                        }}
                        className="border border-rose-300 px-3 py-1 font-semibold text-rose-600"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
              <input
                type="text"
                placeholder="Search name, email, mobile, ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-white py-2 pl-9 pr-3 text-xs dark:border-white/20 dark:bg-[#0E1833]"
              />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="pending_verification">Pending Verification</option>
              <option value="restricted">Restricted</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
              <option value="deletion_requested">Deletion Requested</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Verification</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Membership</th>
                  <th className="px-4 py-3 text-right font-semibold">Spent</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                      <Users className="mx-auto mb-2 h-6 w-6 opacity-50" />
                      No registered customer records yet. Register a test customer or click &quot;Add Customer&quot;.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{c.fullName}</p>
                        <p className="text-[11px] text-[#64748B]">{c.email}</p>
                      </td>
                      <td className="px-4 py-3 space-y-0.5 text-[11px]">
                        <p className={c.emailVerified ? 'text-emerald-600' : 'text-amber-700'}>
                          {c.emailVerified ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : null}
                          Email {c.emailVerified ? 'Verified' : 'Unverified'}
                        </p>
                        <p className="text-[#64748B]">Mobile {c.mobileVerified ? 'Verified' : 'Unverified'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadge(c.accountStatus)}`}>
                          {c.accountStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {c.activeMembership ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                            <Crown className="h-3 w-3" /> {c.activeMembership}
                          </span>
                        ) : (
                          <span className="text-[#64748B]">Standard</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtINR(c.totalSpentPaise)}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => setSelectedId(c.id)} className="font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/70 p-4">
          <form onSubmit={handleAddCustomer} className="w-full max-w-md border border-[#D4AF37]/40 bg-white p-6 space-y-3 dark:bg-[#0E1833]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Add Customer Account</h3>
              <button type="button" onClick={() => setShowAdd(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-[11px] text-[#64748B]">Email and mobile remain marked unverified until the owner completes verification.</p>
            <input required placeholder="Full name" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:bg-[#0B132B]" />
            <input type="email" required placeholder="Email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:bg-[#0B132B]" />
            <input placeholder="Mobile number (optional)" value={newMobile} onChange={(e) => setNewMobile(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:bg-[#0B132B]" />
            <input placeholder="Target exam (optional)" value={newExam} onChange={(e) => setNewExam(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:bg-[#0B132B]" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="border border-[#0B132B]/20 px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Create</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
