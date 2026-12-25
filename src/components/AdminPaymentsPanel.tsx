import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  RefreshCw,
  Download,
  FileText,
  RotateCcw,
  Gift,
  Tag,
  Webhook,
  Activity,
  BarChart3,
  ScrollText,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Copy,
  X,
} from 'lucide-react';
import {
  createAdminCoupon,
  createComplimentaryGrant,
  exportAdminOrdersCsv,
  fetchAdminCoupons,
  fetchAdminFulfillmentJobs,
  fetchAdminGatewaySettings,
  fetchAdminOrders,
  fetchAdminRevenueAnalytics,
  fetchAdminWebhookEvents,
  fetchOrderInvoice,
  issueAdminRefund,
  reconcileAdminOrder,
  retryAdminFulfillmentJob,
  testAdminGatewayConnection,
  toggleAdminCoupon,
  updateAdminGatewaySettings,
  type GatewaySecretsStatus,
} from '../lib/commerceApi';
import type {
  CommerceOrder,
  CouponRedemptionRecord,
  FinancialAuditLogRecord,
  FulfillmentJobRecord,
  GatewaySettingsState,
  InvoiceRecord,
  ManagedCouponRecord,
  NotificationRecord,
  RefundRecord,
  RevenueAnalyticsSummary,
  WebhookEventRecord,
} from '../shared/commerce';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { InvoiceModal } from './InvoiceModal';

export type PaymentsPanelTab =
  | 'orders'
  | 'settings'
  | 'coupons'
  | 'webhooks'
  | 'fulfillment'
  | 'analytics'
  | 'audit';

function formatINRPaise(paise: number): string {
  const num = Number(paise || 0) / 100;
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'paid':
    case 'processed':
    case 'completed':
    case 'fulfilled':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'failed':
    case 'revoked':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    case 'refunded':
    case 'partially_refunded':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'duplicate':
    case 'ignored':
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    default:
      return 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
  }
}

export const AdminPaymentsPanel: React.FC<{ initialTab?: PaymentsPanelTab }> = ({
  initialTab = 'settings',
}) => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';

  const [tab, setTab] = useState<PaymentsPanelTab>(initialTab);
  const [loading, setLoading] = useState(false);

  // Sync tab when parent sidebar switches between orders / coupons / payments
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Data state
  const [orders, setOrders] = useState<CommerceOrder[]>([]);
  const [orderError,setOrderError]=useState('');
  const [refundError,setRefundError]=useState('');
  const [ordersLimited,setOrdersLimited]=useState(false);
  const orderRequest=useRef(0);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<FinancialAuditLogRecord[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  const [settings, setSettings] = useState<GatewaySettingsState | null>(null);
  const [secretsStatus, setSecretsStatus] = useState<GatewaySecretsStatus | null>(null);
  const [lastTx, setLastTx] = useState<{
    orderId: string;
    amountPaise: number;
    paidAt?: string | null;
    mode: string;
  } | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [connTestMsg, setConnTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [coupons, setCoupons] = useState<ManagedCouponRecord[]>([]);
  const [redemptions, setRedemptions] = useState<CouponRedemptionRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEventRecord[]>([]);
  const [jobs, setJobs] = useState<FulfillmentJobRecord[]>([]);
  const [analytics, setAnalytics] = useState<RevenueAnalyticsSummary | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [refundTarget, setRefundTarget] = useState<CommerceOrder | null>(null);
  const [refundAmountRs, setRefundAmountRs] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRevoke, setRefundRevoke] = useState(true);

  const [reconcileTarget, setReconcileTarget] = useState<CommerceOrder | null>(null);
  const [reconcileReason, setReconcileReason] = useState('');

  const [showCompModal, setShowCompModal] = useState(false);
  const [compUserId, setCompUserId] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [compProductIds, setCompProductIds] = useState('');
  const [compReason, setCompReason] = useState('');

  // New coupon form
  const [cCode, setCCode] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cType, setCType] = useState<'percentage' | 'fixed'>('percentage');
  const [cValue, setCValue] = useState('10');
  const [cMinRs, setCMinRs] = useState('99');
  const [cMaxDiscRs, setCMaxDiscRs] = useState('');
  const [cMaxUses, setCMaxUses] = useState('200');
  const [cPerUser, setCPerUser] = useState('1');
  const [cExpiry, setCExpiry] = useState('');

  const loadAll = useCallback(async () => {
    const request=++orderRequest.current;
    setLoading(true);
    try {
      const ordRes=await fetchAdminOrders({ search: orderSearch, status: orderStatusFilter }, actorEmail).catch(()=>null);
      if(request!==orderRequest.current)return;
      if(ordRes?.ok){
        setOrders(ordRes.orders);
        setRefunds(ordRes.refunds);
        setAuditLogs(ordRes.auditLogs);
        setOrdersLimited(Boolean(ordRes.limited));
        setOrderError('');
        setRefundError(ordRes.refundError||'');
      }else{
        setOrders([]);
        setRefunds([]);
        setOrderError(ordRes?.error||'Could not load orders. Check your connection and refresh.');
      }
      // The live order ledger must not depend on unrelated, legacy admin requests.
      if(IS_PRODUCTION_STORE && tab==='orders')return;
      const [setRes, cpnRes, whRes, jobRes, anRes] = await Promise.all([
        fetchAdminGatewaySettings(actorEmail).catch(()=>null),
        fetchAdminCoupons(actorEmail).catch(()=>null),
        fetchAdminWebhookEvents(actorEmail).catch(()=>null),
        fetchAdminFulfillmentJobs(actorEmail).catch(()=>null),
        fetchAdminRevenueAnalytics({ from: dateFrom || undefined, to: dateTo || undefined }, actorEmail).catch(()=>null),
      ]);
      if(request!==orderRequest.current)return;
      if (setRes?.ok && setRes.settings) {
        setSettings(setRes.settings);
        setSecretsStatus(setRes.secretsStatus || null);
        setLastTx(setRes.lastSuccessfulTransaction || null);
        setNotifications(setRes.recentNotifications || []);
      }
      if (cpnRes?.ok) { setCoupons(cpnRes.coupons); setRedemptions(cpnRes.redemptions); }
      if (whRes?.ok) setWebhooks(whRes.events);
      if (jobRes?.ok) setJobs(jobRes.jobs);
      if (anRes?.ok && anRes.analytics) setAnalytics(anRes.analytics);
    } finally {
      if(request===orderRequest.current)setLoading(false);
    }
  }, [actorEmail, orderSearch, orderStatusFilter, dateFrom, dateTo, tab]);

  useEffect(() => {
    void loadAll();
    const timer=IS_PRODUCTION_STORE&&tab==='orders'?window.setInterval(()=>{if(!document.hidden)void loadAll();},30000):undefined;
    return ()=>{if(timer!==undefined)window.clearInterval(timer);orderRequest.current++;};
  }, [loadAll,tab]);

  const handleSaveSettings = async (patch: Partial<GatewaySettingsState>) => {
    const res = await updateAdminGatewaySettings(patch, actorEmail);
    if (!res.ok) {
      notify(res.error || 'Could not update gateway settings.', 'error');
      return;
    }
    if (res.settings) setSettings(res.settings);
    notify('Gateway settings updated.', 'success');
    void loadAll();
  };

  const handleTestConnection = async () => {
    setConnTestMsg(null);
    const res = await testAdminGatewayConnection(actorEmail);
    setConnTestMsg({ ok: res.ok, text: res.message || res.error || 'Check complete.' });
  };

  const handleExportCsv = async () => {
    const res = await exportAdminOrdersCsv(actorEmail);
    if (!res.ok || !res.csv) {
      notify(res.error || 'Export failed.', 'error');
      return;
    }
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'netdigital-orders.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Orders exported as CSV.', 'success');
  };

  const handleOpenInvoice = async (orderId: string) => {
    const res = await fetchOrderInvoice(orderId, { isAdmin: true, email: actorEmail });
    if (!res.ok || !res.invoice) {
      notify(res.error || 'Invoice not available yet for this order.', 'error');
      return;
    }
    setActiveInvoice(res.invoice);
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amountPaise = Math.round(Number(refundAmountRs || 0) * 100);
    const res = await issueAdminRefund(
      refundTarget.id,
      { amountPaise, reason: refundReason.trim(), revokeAccess: refundRevoke },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Refund failed.', 'error');
      return;
    }
    notify(`Refund of ${formatINRPaise(amountPaise)} recorded.`, 'success');
    setRefundTarget(null);
    setRefundReason('');
    setRefundAmountRs('');
    void loadAll();
  };

  const handleSubmitReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTarget) return;
    const res = await reconcileAdminOrder(reconcileTarget.id, reconcileReason.trim(), actorEmail);
    if (!res.ok) {
      notify(res.error || 'Order could not be reconciled.', 'error');
      return;
    }
    notify('Order verified and fulfillment checked.', 'success');
    setReconcileTarget(null);
    setReconcileReason('');
    void loadAll();
  };

  const handleSubmitComp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = compProductIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await createComplimentaryGrant(
      { userId: compUserId.trim(), userEmail: compEmail.trim(), productIds: ids, reason: compReason.trim() },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Complimentary grant failed.', 'error');
      return;
    }
    notify('Audited complimentary access granted.', 'success');
    setShowCompModal(false);
    setCompUserId('');
    setCompEmail('');
    setCompProductIds('');
    setCompReason('');
    void loadAll();
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const valNum = Number(cValue || 0);
    const res = await createAdminCoupon(
      {
        code: cCode.trim().toUpperCase(),
        description: cDesc.trim() || (cType === 'percentage' ? `${valNum}% off` : `Flat ₹${valNum} off`),
        type: cType,
        value: cType === 'fixed' ? Math.round(valNum * 100) : Math.round(valNum),
        minOrderPaise: Math.round(Number(cMinRs || 0) * 100),
        maxDiscountPaise: cMaxDiscRs ? Math.round(Number(cMaxDiscRs) * 100) : null,
        maxUses: Number(cMaxUses || 100),
        perCustomerLimit: Number(cPerUser || 1),
        expiresAt: cExpiry || null,
      },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Failed to create coupon.', 'error');
      return;
    }
    notify(`Coupon ${res.coupon?.code} created.`, 'success');
    setCCode('');
    setCDesc('');
    setCMaxDiscRs('');
    setCExpiry('');
    void loadAll();
  };

  const handleCopy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    notify('Copied to clipboard.', 'success');
  };

  const tabs: { id: PaymentsPanelTab; label: string; icon: typeof CreditCard }[] = [
    { id: 'orders', label: 'Orders & Refunds', icon: FileText },
    { id: 'settings', label: 'Gateway Settings', icon: CreditCard },
    { id: 'coupons', label: 'Coupons', icon: Tag },
    { id: 'webhooks', label: 'Webhooks', icon: Webhook },
    { id: 'fulfillment', label: 'Fulfillment Queue', icon: Activity },
    { id: 'analytics', label: 'Revenue Analytics', icon: BarChart3 },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
            Razorpay Commerce &amp; Delivery
          </p>
          <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Payments, Orders &amp; Fulfillment
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!IS_PRODUCTION_STORE&&(<button
            type="button"
            onClick={() => setShowCompModal(true)}
            className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/20 dark:bg-[#0E1833] dark:text-[#FAF9F6]"
          >
            <Gift className="h-3.5 w-3.5" />
            <span>Complimentary Grant</span>
          </button>)}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 bg-[#0B132B] px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-[#0B132B]/10 pb-0.5 subtle-scroll dark:border-white/10">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]'
                  : 'border-transparent text-[#64748B] hover:text-[#0B132B] dark:text-[#94A3B8] dark:hover:text-[#FAF9F6]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ORDERS & REFUNDS */}
      {tab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Search order ID, invoice, email, payment ID..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="w-72 border border-[#0B132B]/20 bg-white px-3 py-2 text-xs text-[#0B132B] dark:border-white/20 dark:bg-[#0E1833] dark:text-[#FAF9F6]"
              />
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="border border-[#0B132B]/20 bg-white px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0E1833]"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="processing">Authorized / Processing</option>
                <option value="cancelled">Cancelled</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
                <option value="partially_refunded">Partially Refunded</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/20 dark:bg-[#0E1833] dark:text-[#FAF9F6]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {orderError&&<p role="alert" className="border border-rose-300 p-3 text-sm text-rose-700 dark:text-rose-300">{orderError}</p>}
          {refundError&&<p role="status" className="text-xs text-amber-700">{refundError}</p>}
          {ordersLimited&&<p className="text-xs text-[#64748B]">Showing the latest 500 orders. Search and export apply to these records.</p>}
          {IS_PRODUCTION_STORE&&<p className="text-xs text-[#64748B]">Live orders refresh every 30 seconds. Payment changes and refunds are managed separately in Razorpay.</p>}
          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order / Invoice</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold">Fulfillment</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                      {orderError?'Order list unavailable. Refresh to retry.':loading?'Loading live orders…':orderSearch||orderStatusFilter!=='all'?'No orders match your filters.':'No orders recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono">
                        <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{o.id}</p>
                        <p className="text-[11px] text-[#64748B]">{o.invoiceNumber} · {o.paymentMode}</p>
                        <p className="text-[11px] text-[#64748B]">{new Date(o.createdAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</p>
                        <p className="mt-1 max-w-[240px] whitespace-normal font-sans text-[11px]">{o.items.map(i=>i.title).join(', ')}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{o.customerName}</p>
                        <p className="text-[11px] text-[#64748B]">{o.customerEmail}</p>
                        <p className="text-[11px] text-[#64748B]">{o.customerPhone}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(o.status)}`}>
                          {o.status.replace('_', ' ')}
                        </span>
                        {o.razorpayPaymentId && (
                          <p className="mt-0.5 font-mono text-[10px] text-[#64748B]">{o.razorpayPaymentId}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(o.fulfillmentStatus)}`}>
                          {o.fulfillmentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{formatINRPaise(o.totalPaise)}</p>
                        {o.refundedPaise > 0 && (
                          <p className="text-[10px] text-amber-700 dark:text-amber-400">
                            Ref: -{formatINRPaise(o.refundedPaise)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenInvoice(o.id)}
                            className="font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                          >
                            Invoice
                          </button>
                          {!IS_PRODUCTION_STORE&&(<button
                            type="button"
                            onClick={() => {
                              setReconcileTarget(o);
                              setReconcileReason('');
                            }}
                            className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                          >
                            Verify
                          </button>)}
                          {!IS_PRODUCTION_STORE && (o.status === 'paid' || o.status === 'partially_refunded') && o.totalPaise > o.refundedPaise && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget(o);
                                setRefundAmountRs(((o.totalPaise - o.refundedPaise) / 100).toFixed(2));
                                setRefundReason('');
                                setRefundRevoke(settings?.revokeAccessOnRefund ?? true);
                              }}
                              className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                            >
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {refunds.length > 0 && (
            <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-sm font-semibold">Refund Ledger ({refunds.length})</h3>
              <div className="divide-y divide-[#0B132B]/8 text-xs dark:divide-white/8">
                {refunds.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-mono font-semibold">{r.razorpayRefundId || r.id}</span> · Order {r.orderId}
                      <p className="text-[11px] text-[#64748B]">{r.reason} · by {r.initiatedByEmail}</p>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className={`px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(r.status)}`}>
                        {r.status}
                      </span>
                      <span className="font-semibold text-rose-600">-{formatINRPaise(r.amountPaise)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* GATEWAY SETTINGS */}
      {tab === 'settings' && settings && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="border border-[#0B132B]/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0B132B]/10 pb-4 dark:border-white/10">
                <div>
                  <h3 className="text-base font-semibold">Razorpay Gateway Status</h3>
                  <p className="text-xs text-[#64748B]">
                    Separate test and live configurations. Live payments are never activated automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveSettings({ enabled: !settings.enabled })}
                  className={`px-3.5 py-1.5 text-xs font-semibold ${
                    settings.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-[#0B132B] dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {settings.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="border border-[#0B132B]/10 p-4 space-y-2 dark:border-white/10">
                  <p className="text-xs font-semibold text-[#64748B]">Operating Mode</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveSettings({ mode: 'test' })}
                      className={`flex-1 py-2 text-xs font-semibold ${
                        settings.mode === 'test'
                          ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                          : 'border border-[#0B132B]/20 dark:border-white/20'
                      }`}
                    >
                      Test Mode
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveSettings({ mode: 'live' })}
                      className={`flex-1 py-2 text-xs font-semibold ${
                        settings.mode === 'live'
                          ? 'bg-emerald-700 text-white'
                          : 'border border-[#0B132B]/20 dark:border-white/20'
                      }`}
                    >
                      Live Mode
                    </button>
                  </div>
                </div>
                <div className="border border-[#0B132B]/10 p-4 space-y-1 dark:border-white/10">
                  <p className="text-xs font-semibold text-[#64748B]">Public Key ID</p>
                  <p className="font-mono text-xs font-semibold">{secretsStatus?.publicKeyId || 'Not configured'}</p>
                  <p className="text-[11px] text-[#64748B]">
                    Server Env Mode: <span className="font-semibold uppercase">{secretsStatus?.envMode || 'test'}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="flex items-center justify-between border border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
                  <span>RAZORPAY_KEY_SECRET</span>
                  <span className={secretsStatus?.keySecretConfigured ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>
                    {secretsStatus?.keySecretConfigured ? 'Configured (Masked)' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between border border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
                  <span>RAZORPAY_WEBHOOK_SECRET</span>
                  <span className={secretsStatus?.webhookSecretConfigured ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>
                    {secretsStatus?.webhookSecretConfigured ? 'Configured (Masked)' : 'Missing'}
                  </span>
                </div>
              </div>

              <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-4 space-y-2 dark:border-white/10 dark:bg-[#0B132B]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold">Webhook Endpoint URL</p>
                  {secretsStatus?.webhookUrl && (
                    <button
                      type="button"
                      onClick={() => handleCopy(secretsStatus.webhookUrl)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  )}
                </div>
                <p className="break-all font-mono text-xs">{secretsStatus?.webhookUrl}</p>
                <p className="text-[11px] text-[#64748B]">
                  Subscribe to: <span className="font-mono">payment.captured, payment.failed, order.paid, refund.processed, refund.failed</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleTestConnection()}
                  className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Test Connection</span>
                </button>
                {connTestMsg && (
                  <p className={`inline-flex items-center gap-1.5 text-xs ${connTestMsg.ok ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400'}`}>
                    {connTestMsg.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                    <span>{connTestMsg.text}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-base font-semibold">Invoice &amp; Merchant Details</h3>
              <p className="text-xs text-[#64748B]">
                Leave GSTIN blank if not registered. Receipts will never display invented tax IDs.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <label className="space-y-1">
                  <span className="font-medium">Merchant Display Name</span>
                  <input
                    type="text"
                    value={settings.merchantDisplayName}
                    onChange={(e) => setSettings({ ...settings, merchantDisplayName: e.target.value })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Support Email</span>
                  <input
                    type="email"
                    value={settings.merchantSupportEmail}
                    onChange={(e) => setSettings({ ...settings, merchantSupportEmail: e.target.value })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">GSTIN (Optional)</span>
                  <input
                    type="text"
                    placeholder="Leave empty if not applicable"
                    value={settings.merchantGstin}
                    onChange={(e) => setSettings({ ...settings, merchantGstin: e.target.value.toUpperCase() })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 font-mono dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">GST Rate (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={settings.gstRatePercent}
                    onChange={(e) => setSettings({ ...settings, gstRatePercent: Number(e.target.value || 0) })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-6 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settings.gstEnabled}
                    onChange={(e) => setSettings({ ...settings, gstEnabled: e.target.checked })}
                  />
                  <span>Charge GST on checkout</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settings.revokeAccessOnRefund}
                    onChange={(e) => setSettings({ ...settings, revokeAccessOnRefund: e.target.checked })}
                  />
                  <span>Revoke PDF &amp; exam access by default on refund</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveSettings(settings)}
                className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                Save Merchant Settings
              </button>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-5">
            <div className="border border-[#D4AF37]/40 bg-white p-6 space-y-3 dark:bg-[#0E1833]">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#8C6D14] dark:text-[#D4AF37]" />
                <h3 className="text-sm font-semibold">Manual Cloudflare Secret Setup</h3>
              </div>
              <p className="text-xs leading-relaxed text-[#64748B]">
                For security, API secrets can never be saved through this web panel or committed to GitHub. Set them directly in Cloudflare Workers:
              </p>
              <div className="space-y-2 bg-[#0B132B] p-4 font-mono text-[11px] text-[#FAF9F6]">
                {(secretsStatus?.manualSetupCommands || [
                  'npx wrangler secret put RAZORPAY_KEY_ID',
                  'npx wrangler secret put RAZORPAY_KEY_SECRET',
                  'npx wrangler secret put RAZORPAY_WEBHOOK_SECRET',
                ]).map((cmd) => (
                  <div key={cmd} className="flex items-center justify-between gap-2">
                    <span className="truncate">{cmd}</span>
                    <button type="button" onClick={() => handleCopy(cmd)} className="text-[#D4AF37] hover:underline shrink-0">
                      Copy
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-[#0B132B]/10 bg-white p-6 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-sm font-semibold">Last Successful Transaction</h3>
              {lastTx ? (
                <div className="font-mono text-xs space-y-1">
                  <p>{lastTx.orderId}</p>
                  <p className="font-semibold text-emerald-600">{formatINRPaise(lastTx.amountPaise)} ({lastTx.mode})</p>
                  <p className="text-[11px] text-[#64748B]">{lastTx.paidAt || '—'}</p>
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No paid transactions recorded yet.</p>
              )}
            </div>

            {notifications.length > 0 && (
              <div className="border border-[#0B132B]/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
                <h3 className="text-sm font-semibold">Recent Commerce Alerts</h3>
                <div className="divide-y divide-[#0B132B]/8 text-[11px] dark:divide-white/8">
                  {notifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-2">
                      <p className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{n.message}</p>
                      <p className="text-[#64748B]">{n.eventType.replace('_', ' ')} · {n.channel}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* COUPONS */}
      {tab === 'coupons' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateCoupon}
            className="grid grid-cols-1 gap-3 border border-[#0B132B]/10 bg-white p-5 sm:grid-cols-4 dark:border-white/10 dark:bg-[#0E1833]"
          >
            <input
              type="text"
              required
              placeholder="CODE (e.g. FEST20)"
              value={cCode}
              onChange={(e) => setCCode(e.target.value.toUpperCase())}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 font-mono text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="text"
              placeholder="Description"
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <select
              value={cType}
              onChange={(e) => setCType(e.target.value as 'percentage' | 'fixed')}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed Discount (₹)</option>
            </select>
            <input
              type="number"
              min={1}
              required
              placeholder={cType === 'percentage' ? 'Discount %' : 'Discount ₹'}
              value={cValue}
              onChange={(e) => setCValue(e.target.value)}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="number"
              min={0}
              placeholder="Min order ₹"
              value={cMinRs}
              onChange={(e) => setCMinRs(e.target.value)}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="number"
              min={0}
              placeholder="Max discount ₹ (opt)"
              value={cMaxDiscRs}
              onChange={(e) => setCMaxDiscRs(e.target.value)}
              className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                placeholder="Max uses"
                value={cMaxUses}
                onChange={(e) => setCMaxUses(e.target.value)}
                className="w-1/2 border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
              />
              <input
                type="number"
                min={1}
                placeholder="Per user"
                value={cPerUser}
                onChange={(e) => setCPerUser(e.target.value)}
                className="w-1/2 border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="date"
                value={cExpiry}
                onChange={(e) => setCExpiry(e.target.value)}
                className="min-w-0 flex-1 border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
              <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B] shrink-0">
                Create
              </button>
            </div>
          </form>

          <div className="divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-[#0E1833]">
            {coupons.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs">
                <div>
                  <p className="font-mono text-sm font-bold">{c.code}</p>
                  <p className="text-[#64748B]">
                    {c.description} · Min {formatINRPaise(c.minOrderPaise)}
                    {c.maxDiscountPaise ? ` · Cap ${formatINRPaise(c.maxDiscountPaise)}` : ''} · Used {c.usedCount}/{c.maxUses} · Limit {c.perCustomerLimit}/user
                    {c.expiresAt ? ` · Exp ${c.expiresAt.slice(0, 10)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleAdminCoupon(c.id, actorEmail).then(() => loadAll())}
                  className={`px-3 py-1 font-semibold ${
                    c.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {c.active ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>

          {redemptions.length > 0 && (
            <div className="border border-[#0B132B]/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-sm font-semibold">Recent Redemptions ({redemptions.length})</h3>
              <div className="divide-y divide-[#0B132B]/8 text-xs dark:divide-white/8">
                {redemptions.slice(0, 15).map((r) => (
                  <div key={r.id} className="flex justify-between py-2">
                    <span>
                      <span className="font-mono font-semibold">{r.couponCode}</span> · {r.userEmail} · {r.orderId}
                    </span>
                    <span className="font-semibold text-emerald-600">-{formatINRPaise(r.discountPaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* WEBHOOKS */}
      {tab === 'webhooks' && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Event Type</th>
                <th className="px-4 py-3 font-semibold">Event ID</th>
                <th className="px-4 py-3 font-semibold">Signature</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
              {webhooks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#64748B]">
                    No webhook events received yet.
                  </td>
                </tr>
              ) : (
                webhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{w.eventType}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{w.eventId}</td>
                    <td className="px-4 py-3">
                      <span className={w.signatureValid ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
                        {w.signatureValid ? 'Valid' : 'Invalid'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(w.processingStatus)}`}>
                        {w.processingStatus}
                      </span>
                      {w.errorMessage && <p className="mt-0.5 text-[10px] text-rose-600">{w.errorMessage}</p>}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-[#64748B]">{w.receivedAt.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* FULFILLMENT RETRY QUEUE */}
      {tab === 'fulfillment' && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <table className="w-full min-w-[650px] text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Job Type</th>
                <th className="px-4 py-3 font-semibold">Attempts</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#64748B]">
                    No fulfillment jobs logged yet.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{j.orderId}</td>
                    <td className="px-4 py-3">{j.jobType.replace('_', ' ')}</td>
                    <td className="px-4 py-3 tabular-nums">{j.attempts}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(j.status)}`}>
                        {j.status}
                      </span>
                      {j.lastError && <p className="mt-0.5 text-[10px] text-rose-600">{j.lastError}</p>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {j.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() =>
                            void retryAdminFulfillmentJob(j.id, actorEmail).then((r) => {
                              notify(r.ok ? 'Fulfillment retried.' : r.error || 'Retry failed.', r.ok ? 'success' : 'error');
                              void loadAll();
                            })
                          }
                          className="font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* REAL REVENUE ANALYTICS */}
      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="border border-[#0B132B]/20 bg-white px-3 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]"
            />
            <span className="text-xs text-[#64748B]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="border border-[#0B132B]/20 bg-white px-3 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]"
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs font-semibold text-[#8C6D14] hover:underline"
              >
                Clear dates
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Gross Captured Revenue', value: formatINRPaise(analytics.grossCapturedPaise) },
              { label: 'Discounts Applied', value: formatINRPaise(analytics.discountsPaise) },
              { label: 'Total Refunds', value: formatINRPaise(analytics.refundsPaise) },
              { label: 'Net Revenue (After Refunds)', value: formatINRPaise(analytics.netRevenueAfterRefundsPaise) },
              { label: 'Paid Orders', value: String(analytics.paidOrdersCount) },
              { label: 'Average Order Value', value: formatINRPaise(analytics.averageOrderValuePaise) },
              { label: 'Product Revenue', value: formatINRPaise(analytics.productRevenuePaise) },
              { label: 'Mock Test / Series Revenue', value: formatINRPaise(analytics.testSeriesRevenuePaise) },
            ].map((card) => (
              <div key={card.label} className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                <p className="text-xs text-[#64748B]">{card.label}</p>
                <p className="font-editorial mt-1.5 text-2xl font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="border border-amber-300/60 bg-amber-50/50 p-4 dark:border-amber-800/50 dark:bg-amber-950/20">
              <p className="font-semibold">Gateway Fees Status</p>
              <p className="mt-1 text-[#64748B] dark:text-[#B0BBD0]">{analytics.gatewayFeesStatus}</p>
            </div>
            <div className="border border-amber-300/60 bg-amber-50/50 p-4 dark:border-amber-800/50 dark:bg-amber-950/20">
              <p className="font-semibold">Bank Settlement Status</p>
              <p className="mt-1 text-[#64748B] dark:text-[#B0BBD0]">{analytics.settlementStatus}</p>
            </div>
          </div>

          {analytics.byProduct.length > 0 && (
            <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-sm font-semibold">Revenue by Item</h3>
              <div className="divide-y divide-[#0B132B]/8 text-xs dark:divide-white/8">
                {analytics.byProduct.map((p) => (
                  <div key={`${p.itemType}-${p.itemId}`} className="flex justify-between py-2">
                    <span>
                      <span className="font-medium">{p.title}</span>{' '}
                      <span className="text-[#64748B]">({p.itemType.replace('_', ' ')} · {p.orders} orders)</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatINRPaise(p.revenuePaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* FINANCIAL AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-[#0E1833]">
          {auditLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B]">No financial audit events logged yet.</p>
          ) : (
            auditLogs.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <div>
                  <p className="font-mono font-semibold">{a.action}</p>
                  <p className="text-[11px] text-[#64748B]">
                    {a.reason} {a.orderId ? `· Order ${a.orderId}` : ''} · by {a.actorEmail}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  {typeof a.amountPaise === 'number' && <p className="font-semibold">{formatINRPaise(a.amountPaise)}</p>}
                  <p className="text-[10px] text-[#64748B]">{a.createdAt.slice(0, 19).replace('T', ' ')}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODALS */}
      {activeInvoice && <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />}

      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/70 p-4">
          <form
            onSubmit={handleSubmitRefund}
            className="w-full max-w-md border border-[#D4AF37]/40 bg-white p-6 space-y-4 dark:bg-[#0E1833]"
          >
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-base font-semibold">
                <RotateCcw className="h-4 w-4 text-rose-600" />
                <span>Issue Refund</span>
              </h3>
              <button type="button" onClick={() => setRefundTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#64748B]">
              Order <span className="font-mono font-semibold">{refundTarget.id}</span> · Max refundable:{' '}
              {formatINRPaise(refundTarget.totalPaise - refundTarget.refundedPaise)}. Live refunds are blocked during testing.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Refund Amount (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={(refundTarget.totalPaise - refundTarget.refundedPaise) / 100}
                required
                value={refundAmountRs}
                onChange={(e) => setRefundAmountRs(e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">Audit Reason (min 5 chars)</span>
              <textarea
                required
                minLength={5}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={refundRevoke} onChange={(e) => setRefundRevoke(e.target.checked)} />
              <span>Revoke linked PDF &amp; mock test entitlements</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="border border-[#0B132B]/20 px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" className="bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
                Confirm Refund
              </button>
            </div>
          </form>
        </div>
      )}

      {reconcileTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/70 p-4">
          <form
            onSubmit={handleSubmitReconcile}
            className="w-full max-w-md border border-[#D4AF37]/40 bg-white p-6 space-y-4 dark:bg-[#0E1833]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Verify &amp; Reconcile Payment</h3>
              <button type="button" onClick={() => setReconcileTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#64748B]">
              Checks Razorpay capture status before retrying fulfillment for{' '}
              <span className="font-mono font-semibold">{reconcileTarget.id}</span>. Unrestricted manual &quot;Mark as Paid&quot; is disabled.
            </p>
            <textarea
              required
              minLength={5}
              placeholder="Audit reason for reconciliation..."
              value={reconcileReason}
              onChange={(e) => setReconcileReason(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReconcileTarget(null)} className="border border-[#0B132B]/20 px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
                Verify Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {showCompModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/70 p-4">
          <form
            onSubmit={handleSubmitComp}
            className="w-full max-w-md border border-[#D4AF37]/40 bg-white p-6 space-y-3 dark:bg-[#0E1833]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Complimentary Access Grant</h3>
              <button type="button" onClick={() => setShowCompModal(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              placeholder="User ID (e.g. demo-customer-01)"
              value={compUserId}
              onChange={(e) => setCompUserId(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="email"
              required
              placeholder="Recipient Email"
              value={compEmail}
              onChange={(e) => setCompEmail(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              required
              placeholder="Product / Mock Test IDs (comma-separated)"
              value={compProductIds}
              onChange={(e) => setCompProductIds(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <textarea
              required
              minLength={5}
              placeholder="Audit reason (min 5 chars)"
              value={compReason}
              onChange={(e) => setCompReason(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowCompModal(false)} className="border border-[#0B132B]/20 px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
                Grant Access
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
