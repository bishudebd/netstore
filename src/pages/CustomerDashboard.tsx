import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Download,
  Heart,
  User,
  LifeBuoy,
  LogOut,
  FileText,
  MailWarning,
  Sparkles,
  GraduationCap,
  Crown,
  Bell,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import { ProductCard } from '../components/ProductCard';
import { AppLink } from '../components/AppLink';
import { StudentExamDashboardPanel } from '../components/StudentExamDashboardPanel';
import {
  StudentMembershipsPanel,
  StudentNotificationsPanel,
  StudentPrivacyCard,
  StudentRecommendationsCard,
  StudentSavedQuestionsCard,
  StudentSupportPanel,
} from '../components/StudentCrmPanels';
import { fetchCustomerLibrary } from '../lib/productApi';
import { fetchMyOrders, recoverGuestOrder, fetchOrderInvoice } from '../lib/commerceApi';
import {
  fetchStudentSummary,
  updateCustomerCrmProfile,
  type StudentDashboardSummary,
} from '../lib/customerApi';
import type { DownloadAuditRecord, ManagedEntitlement } from '../shared/productCatalog';
import type { CommerceOrder, InvoiceRecord } from '../shared/commerce';
import { InvoiceModal } from '../components/InvoiceModal';

type Tab =
  | 'overview'
  | 'exams'
  | 'memberships'
  | 'notifications'
  | 'orders'
  | 'downloads'
  | 'wishlist'
  | 'profile'
  | 'support';

export const CustomerDashboard: React.FC<{ initialTab?: Tab }> = ({ initialTab = 'overview' }) => {
  const {
    session,
    orders,
    entitlements,
    downloadLogs,
    wishlist,
    products,
    tickets,
    navigate,
    logout,
    requestSecureDownload,
    updateCustomerProfile,
    resendVerificationEmail,
    notify,
  } = useStore();

  const activeTab: Tab = initialTab;
  const setActiveTab = (tab: Tab) => navigate({ page: 'dashboard', tab });
  const [displayName, setDisplayName] = useState(session?.displayName || '');
  const [phone, setPhone] = useState(session?.phone || '');
  const [stateName, setStateName] = useState(session?.state || 'Tripura');
  const [targetExam, setTargetExam] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [summary, setSummary] = useState<StudentDashboardSummary | null>(null);
  const [serverEnts, setServerEnts] = useState<ManagedEntitlement[] | null>(null);
  const [serverLogs, setServerLogs] = useState<DownloadAuditRecord[] | null>(null);
  const [serverOrders, setServerOrders] = useState<CommerceOrder[]>([]);
  const [serverInvoices, setServerInvoices] = useState<InvoiceRecord[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [recOrderId, setRecOrderId] = useState('');
  const [recEmail, setRecEmail] = useState(session?.email || '');
  const [recMsg, setRecMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!session || IS_PRODUCTION_STORE) return;
    let active = true;
    const uid = session.isDemoSession ? 'demo-customer-01' : session.uid;
    void fetchCustomerLibrary(uid, session.email).then((res) => {
      if (!active || !res.ok) return;
      if (res.entitlements.length > 0) setServerEnts(res.entitlements);
      if (res.downloadLogs.length > 0) setServerLogs(res.downloadLogs);
    });
    void fetchMyOrders(uid, session.email).then((res) => {
      if (!active || !res.ok) return;
      setServerOrders(res.orders);
      setServerInvoices(res.invoices);
    });
    void fetchStudentSummary(uid, session.email).then((res) => {
      if (!active || !res.ok) return;
      setSummary(res);
      if (res.profile) {
        if (res.profile.fullName) setDisplayName(res.profile.fullName);
        if (res.profile.mobileNumber) setPhone(res.profile.mobileNumber);
        if (res.profile.stateName) setStateName(res.profile.stateName);
        setTargetExam(res.profile.targetExam || '');
        setPreferredLanguage(res.profile.preferredLanguage || 'English');
      }
    });
    return () => {
      active = false;
    };
  }, [session?.uid, session?.email, session?.isDemoSession]);

  if (!session) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-5">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Personal Library
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Sign in to access your editions
        </h1>
        <p className="text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
          View purchased e-books, download your purchased files, print order invoices, and manage support requests.
        </p>
        <AppLink
          to={{ page: 'login' }}
          className="inline-block bg-[#0B132B] px-7 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          Go to Sign In
        </AppLink>
      </div>
    );
  }

  const myOrders = session.isDemoSession
    ? orders.filter((o) => o.userId === session.uid || o.userId === 'demo-customer-01')
    : orders.filter((o) => o.userId === session.uid || o.userEmail === session.email);

  const fallbackEnts = session.isDemoSession
    ? entitlements.filter((e) => e.userId === session.uid || e.userId === 'demo-customer-01')
    : entitlements.filter((e) => e.userId === session.uid);

  const myEnts = (serverEnts && serverEnts.length > 0 ? serverEnts : fallbackEnts) as (typeof fallbackEnts[number] & Partial<ManagedEntitlement>)[];

  const fallbackLogs = downloadLogs.filter(
    (l) => l.userId === session.uid || (session.isDemoSession && l.userId === 'demo-customer-01')
  );
  const myLogs = serverLogs && serverLogs.length > 0 ? serverLogs : fallbackLogs;
  const myWishlist = products.filter((p) => wishlist.includes(p.id));
  const myTickets = tickets.filter((t) => t.userId === session.uid || t.userEmail === session.email);

  const viewInvoiceForOrder = (orderId: string) => {
    if(IS_PRODUCTION_STORE){void fetchOrderInvoice(orderId).then(r=>r.ok&&r.invoice?setActiveInvoice(r.invoice):notify(r.error||'Receipt not available yet.','error'));return;}
    const inv = serverInvoices.find((i) => i.orderId === orderId);
    if (inv) {
      setActiveInvoice(inv);
      return;
    }
    window.print();
  };

  const handleGuestRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecMsg(null);
    const res = await recoverGuestOrder(recOrderId.trim(), recEmail.trim());
    if (!res.ok || !res.order) {
      setRecMsg({ ok: false, text: res.error || 'No matching purchase found.' });
      return;
    }
    setRecMsg({
      ok: true,
      text: `Found ${res.order.id} (${res.order.status} / ${res.order.fulfillmentStatus}) — ${formatINR(res.order.totalPaise)}.`,
    });
    if (res.invoice) setActiveInvoice(res.invoice);
  };

  const navTabs: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Library Overview', icon: LayoutDashboard },
    { id: 'exams', label: 'Exams & Tests', icon: GraduationCap },
    { id: 'memberships', label: 'Memberships', icon: Crown },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'downloads', label: 'My Downloads', icon: Download },
    { id: 'orders', label: 'Orders & Invoices', icon: Package },
    { id: 'wishlist', label: 'Saved Wishlist', icon: Heart },
    { id: 'profile', label: 'Profile Settings', icon: User },
    { id: 'support', label: 'Support', icon: LifeBuoy },
  ];

  const effectiveUid = session.isDemoSession ? 'demo-customer-01' : session.uid;

  const handleRecNavigate = (url: string) => {
    if (url.startsWith('/dashboard/')) {
      const sub = url.replace('/dashboard/', '') as Tab;
      setActiveTab(sub);
    } else if (url.startsWith('/mock-test/')) {
      navigate({ page: 'mock-test', slug: url.replace('/mock-test/', '') });
    } else if (url.startsWith('/product/')) {
      navigate({ page: 'product', slug: url.replace('/product/', '') });
    } else {
      navigate({ page: 'products' });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {!session.emailVerified && (
        <div className="mb-8 flex flex-col items-start justify-between gap-3 border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 text-sm text-[#0B132B] sm:flex-row sm:items-center dark:text-[#FAF9F6]">
          <div className="flex items-center gap-2.5">
            <MailWarning className="h-4 w-4 shrink-0 text-[#8C6D14] dark:text-[#D4AF37]" />
            <span>Please verify your email address ({session.email}) before downloading paid editions.</span>
          </div>
          <button
            type="button"
            onClick={resendVerificationEmail}
            className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] whitespace-nowrap shrink-0"
          >
            Resend Email
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="border border-[#0B132B]/12 bg-white p-5 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
            <div className="border-b border-[#0B132B]/10 pb-4 dark:border-white/10">
              <p className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                {session.displayName}
              </p>
              <p className="truncate text-xs text-[#64748B] dark:text-[#94A3B8]">{session.email}</p>
              {session.isDemoSession && (
                <p className="mt-1.5 text-[11px] font-medium text-[#8C6D14] dark:text-[#D4AF37]">
                  Demonstration Library Session
                </p>
              )}
            </div>
            <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col subtle-scroll">
              {navTabs.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex min-h-[40px] items-center gap-2.5 px-3 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                        : 'text-[#64748B] hover:bg-[#FAF9F6] hover:text-[#0B132B] dark:text-[#B0BBD0] dark:hover:bg-[#162440] dark:hover:text-[#FAF9F6]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={logout}
                className="flex min-h-[40px] items-center gap-2.5 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </nav>
          </div>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {activeTab === 'overview' && (
            <>
              <div>
                <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
                  Personal Reading Room
                </p>
                <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  Welcome back, {session.displayName.split(' ')[0]}
                </h1>
                <p className="mt-1.5 text-sm text-[#64748B] dark:text-[#B0BBD0]">
                  Access your purchased editions, short-lived watermarked downloads, invoices, and support history.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  { label: 'Captured Purchases', value: myOrders.filter((o) => o.paymentStatus === 'captured').length },
                  { label: 'Active Downloads', value: myEnts.filter((e) => !e.revoked && e.downloadsUsed < e.downloadLimit).length },
                  { label: 'Completed Tests', value: summary?.stats?.completedTestsCount ?? 0 },
                  { label: 'Unread Alerts', value: summary?.stats?.unreadNotificationsCount ?? 0 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]"
                  >
                    <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">{stat.label}</p>
                    <p className="font-editorial mt-2 text-3xl font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {summary?.completion && (
                <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                        Profile Completion: {summary.completion.percent}%
                      </p>
                      {summary.completion.missingFields.length > 0 ? (
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          Missing: {summary.completion.missingFields.join(', ')}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                          Your learner profile is complete.
                        </p>
                      )}
                    </div>
                    {summary.activeMemberships && summary.activeMemberships.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 bg-[#D4AF37]/15 px-3 py-1 text-xs font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                        <Crown className="h-3.5 w-3.5" />
                        <span>{summary.activeMemberships[0].planName}</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-3 h-1.5 w-full bg-[#0B132B]/10 dark:bg-white/10">
                    <div
                      className="h-full bg-[#D4AF37] transition-all"
                      style={{ width: `${summary.completion.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {summary?.recommendations && summary.recommendations.length > 0 && (
                <StudentRecommendationsCard
                  recommendations={summary.recommendations}
                  onNavigatePath={handleRecNavigate}
                />
              )}

              {summary?.subjectPerformance && summary.subjectPerformance.length > 0 && (
                <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                  <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Subject Performance
                  </h2>
                  <div className="mt-4 space-y-3">
                    {summary.subjectPerformance.slice(0, 5).map((sp) => (
                      <div key={sp.subject} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{sp.subject}</span>
                          <span className="tabular-nums text-[#64748B]">
                            {sp.accuracyPercent}% ({sp.correct}/{sp.attempted} correct)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#0B132B]/10 dark:bg-white/10">
                          <div
                            className={`h-full ${sp.accuracyPercent < 50 ? 'bg-amber-600' : 'bg-emerald-600'}`}
                            style={{ width: `${sp.accuracyPercent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {summary?.upcomingExams && summary.upcomingExams.length > 0 && (
                <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                  <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Upcoming Scheduled Mock Tests
                  </h2>
                  <ul className="mt-3 divide-y divide-[#0B132B]/10 text-sm dark:divide-white/10">
                    {summary.upcomingExams.map((ex) => (
                      <li key={ex.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <span className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{ex.title}</span>
                        <span className="font-mono text-xs text-[#64748B]">
                          {ex.scheduleStart ? ex.scheduleStart.slice(0, 16).replace('T', ' ') : 'Available soon'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {myEnts.length > 0 && (
                <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      Ready to Read
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('downloads')}
                      className="text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      View all downloads
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-[#0B132B]/10 dark:divide-white/10">
                    {myEnts.slice(0, 3).map((ent) => (
                      <div key={ent.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                        <div>
                          <p className="font-editorial text-base font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                            {ent.productTitle}
                          </p>
                          <p className="text-xs text-[#64748B] tabular-nums">
                            {ent.fileFormat} · {ent.downloadsUsed}/{ent.downloadLimit} used
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={ent.revoked || ent.downloadsUsed >= ent.downloadLimit}
                          onClick={() => requestSecureDownload(ent)}
                          className="flex min-h-[38px] items-center justify-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-40 dark:bg-[#D4AF37] dark:text-[#0B132B] whitespace-nowrap shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download File</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  Orders &amp; Invoices
                </h2>
                {serverOrders.length === 0 && myOrders.length === 0 ? (
                  <p className="mt-4 text-sm text-[#64748B]">No orders recorded yet.</p>
                ) : (
                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                        <tr>
                          <th className="py-3 font-medium">Order / Invoice</th>
                          <th className="py-3 font-medium">Items</th>
                          <th className="py-3 font-medium">Status</th>
                          <th className="py-3 text-right font-medium">Total</th>
                          <th className="py-3 text-right font-medium">Invoice</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                        {(serverOrders.length > 0
                          ? serverOrders.map((o) => ({
                              id: o.id,
                              invoiceNumber: o.invoiceNumber,
                              count: o.items.length,
                              status: o.status,
                              fulfillment: o.fulfillmentStatus,
                              totalPaise: o.totalPaise,
                              refundedPaise: o.refundedPaise,
                            }))
                          : myOrders.map((o) => ({
                              id: o.id,
                              invoiceNumber: o.invoiceNumber,
                              count: o.items.length,
                              status: o.paymentStatus,
                              fulfillment: o.paymentStatus === 'captured' ? 'fulfilled' : 'pending',
                              totalPaise: o.totalPaise,
                              refundedPaise: 0,
                            }))
                        ).map((o) => (
                          <tr key={o.id}>
                            <td className="py-3.5 font-mono text-xs">
                              <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{o.id}</p>
                              <p className="text-[#64748B]">{o.invoiceNumber}</p>
                            </td>
                            <td className="py-3.5 text-[#0B132B] dark:text-[#E6DFCE]">{o.count} item(s)</td>
                            <td className="py-3.5 capitalize text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                              <span>{o.status.replace('_', ' ')}</span>
                              <span className="block text-[11px] text-[#64748B]">Access: {o.fulfillment}</span>
                            </td>
                            <td className="py-3.5 text-right font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                              <p>{formatINR(o.totalPaise)}</p>
                              {o.refundedPaise > 0 && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                  Refunded {formatINR(o.refundedPaise)}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => viewInvoiceForOrder(o.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>View Invoice</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <form
                onSubmit={handleGuestRecover}
                className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]"
              >
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Recover a Guest Purchase
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Checked out as a guest? Enter your Order ID (or Invoice Number) and purchase email to restore access and view your receipt.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    placeholder="Order ID or INV-ND-..."
                    value={recOrderId}
                    onChange={(e) => setRecOrderId(e.target.value)}
                    className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 font-mono text-xs dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Purchase email"
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                    className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <button
                    type="submit"
                    className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                  >
                    Recover Order
                  </button>
                </div>
                {recMsg && (
                  <p className={`text-xs ${recMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{recMsg.text}</p>
                )}
              </form>
            </div>
          )}

          {activeTab === 'downloads' && (
            <div className="space-y-6">
              <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  My Downloads
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Each download issues a short-lived signed URL (5–10 minutes) stamped with your order reference.
                </p>
                {myEnts.length === 0 ? (
                  <p className="mt-5 text-sm text-[#64748B]">No purchased editions unlocked yet.</p>
                ) : (
                  <div className="mt-5 divide-y divide-[#0B132B]/10 dark:divide-white/10">
                    {myEnts.map((ent) => {
                      const exhausted = ent.downloadsUsed >= ent.downloadLimit;
                      const prodMatch = products.find((p) => p.id === ent.productId);
                      const coverSrc = ent.productCoverImage || prodMatch?.coverImage;
                      const hasUpdate = Boolean(ent.updateAvailable && ent.currentVersion && ent.currentVersion !== ent.purchasedVersion);
                      return (
                        <div key={ent.id} className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center">
                          <div className="flex items-start gap-3.5 min-w-0">
                            {coverSrc ? (
                              <img src={coverSrc} alt={ent.productTitle} className="h-14 w-11 shrink-0 rounded object-cover border border-[#0B132B]/10" />
                            ) : (
                              <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded bg-[#071426] text-[10px] font-bold text-[#F9D978]">
                                {/^(ZIP)\b/i.test(ent.fileFormat)?'ZIP':'PDF'}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                                {ent.productTitle}
                              </p>
                              <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                                Order <span className="font-mono">{ent.orderId}</span> · Purchased {String(ent.createdAt).slice(0, 10)} · {ent.fileSize || ent.fileFormat}
                              </p>
                              <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                                v{ent.currentVersion || ent.version} · {ent.downloadsUsed}/{ent.downloadLimit} used · Expires {String(ent.expiresAt).slice(0, 10)}
                              </p>
                              {hasUpdate && (
                                <p className="mt-1 inline-flex items-center gap-1 bg-emerald-600/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <Sparkles className="h-3 w-3" />
                                  <span>Updated edition available (v{ent.currentVersion})</span>
                                </p>
                              )}
                              {ent.revoked && (
                                <p className="mt-1 text-xs font-medium text-rose-600">
                                  Access revoked ({ent.revokeReason || 'Refunded'})
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {myOrders.some((o) => o.id === ent.orderId) && (
                              <button
                                type="button"
                                onClick={() => viewInvoiceForOrder(ent.orderId)}
                                className="inline-flex min-h-[40px] items-center gap-1 border border-[#0B132B]/20 px-3 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>Invoice</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={ent.revoked || exhausted}
                              onClick={() => requestSecureDownload(ent)}
                              className="flex min-h-[40px] items-center justify-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:bg-slate-200 disabled:text-slate-500 dark:bg-[#D4AF37] dark:text-[#0B132B] dark:disabled:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>{ent.revoked ? 'Revoked' : exhausted ? 'Limit Reached' : 'Download File'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                <h3 className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Download History</h3>
                {myLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-[#64748B]">No download events recorded yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#0B132B]/8 text-xs dark:divide-white/10">
                    {myLogs.map((log) => (
                      <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                        <span className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{log.productTitle}</span>
                        <span className="font-mono text-[#64748B]">{log.watermarkRef} · {log.downloadedAt}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {activeTab === 'wishlist' && (
            <div className="space-y-5">
              <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Saved Wishlist
              </h2>
              {myWishlist.length === 0 ? (
                <p className="text-sm text-[#64748B]">Your wishlist is empty.</p>
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  {myWishlist.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="border border-[#0B132B]/10 bg-white p-7 space-y-6 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Profile Settings
                  </h2>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Email verification and mobile OTP verification are tracked separately.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 ${session.emailVerified ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                    {session.emailVerified ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                    <span>Email: {session.emailVerified ? 'Verified' : 'Unverified'}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 ${summary?.profile?.mobileVerified ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                    <span>Mobile: {summary?.profile?.mobileVerified ? 'Verified' : 'Unverified (SMS OTP not configured)'}</span>
                  </span>
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  updateCustomerProfile({ displayName, phone, state: stateName });
                  const crmRes = await updateCustomerCrmProfile(effectiveUid, session.email, {
                    fullName: displayName,
                    mobileNumber: phone,
                    stateName,
                    targetExam,
                    preferredLanguage,
                  });
                  if (crmRes.ok) {
                    notify('Learner profile and study preferences saved.', 'success');
                  }
                }}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              >
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Mobile Number (optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    State / UT
                  </label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Target Examination
                  </label>
                  <input
                    type="text"
                    value={targetExam}
                    onChange={(e) => setTargetExam(e.target.value)}
                    placeholder="e.g., TPSC TCS, Tripura TET, SSC CGL"
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
                    Preferred Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                  >
                    <option value="English">English</option>
                    <option value="Bengali">Bengali</option>
                    <option value="Kokborok">Kokborok</option>
                    <option value="Hindi">Hindi</option>
                  </select>
                </div>
                <div className="sm:col-span-2 pt-1">
                  <button
                    type="submit"
                    className="bg-[#0B132B] px-6 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                  >
                    Save Changes
                  </button>
                </div>
              </form>

              <StudentPrivacyCard userId={effectiveUid} userEmail={session.email} />
            </div>
          )}

          {activeTab === 'memberships' && (
            <StudentMembershipsPanel userId={effectiveUid} userEmail={session.email} />
          )}

          {activeTab === 'notifications' && (
            <StudentNotificationsPanel userId={effectiveUid} userEmail={session.email} />
          )}

          {activeTab === 'support' && (
            <StudentSupportPanel userId={effectiveUid} userEmail={session.email} />
          )}

          {activeTab === 'exams' && (
            <div className="space-y-6">
              <StudentExamDashboardPanel userId={effectiveUid} userEmail={session.email} />
              <StudentSavedQuestionsCard userId={effectiveUid} userEmail={session.email} />
            </div>
          )}
        </main>
      </div>
      {activeInvoice && <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />}
    </div>
  );
};
