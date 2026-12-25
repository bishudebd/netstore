/**
 * NETDigital — Phase 5 Typed Client API Helpers for Razorpay Checkout,
 * Invoices, Guest Recovery, Orders, Reconciliation, Refunds, Coupons,
 * Webhooks, Fulfillment Retry Queue & Real Revenue Analytics.
 */
import { auth } from './firebase';
import type {
  CommerceOrder,
  CommerceOrderItem,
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

export interface ServerQuoteResponse {
  ok: boolean;
  error?: string;
  items: CommerceOrderItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  taxRatePercent: number;
  totalPaise: number;
  appliedCoupon?: string;
}

export interface GatewaySecretsStatus {
  publicKeyId: string;
  keyIdConfigured: boolean;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  envMode: 'test' | 'live';
  webhookUrl: string;
  manualSetupCommands: string[];
}

function adminHeaders(actorEmail?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-requested-with': 'NETodayAdmin',
    ...(actorEmail ? { 'x-actor-email': actorEmail } : {}),
  };
}

async function paymentAdminHeaders(actorEmail?: string) {
  const token=await auth.currentUser?.getIdToken().catch(()=>undefined);
  return {...adminHeaders(actorEmail), ...(token?{Authorization:`Bearer ${token}`}:{})};
}
async function checkoutHeaders(): Promise<Record<string,string>> {
  const token=await auth.currentUser?.getIdToken().catch(()=>undefined);
  return {'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})};
}
function customerHeaders(userId?: string, email?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(userId ? { 'x-customer-uid': userId } : {}),
    ...(email ? { 'x-customer-email': email } : {}),
  };
}

async function readJson<T>(res: Response): Promise<T & { ok: boolean; error?: string }> {
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  return { ...data, ok: res.ok && data.ok !== false } as T & { ok: boolean; error?: string };
}

// ---------------------------------------------------------------------------
// Checkout & Payment Verification
// ---------------------------------------------------------------------------
export async function fetchCheckoutQuote(payload: {
  productIds: string[];
  couponCode?: string;
  customerEmail?: string;
}): Promise<{ ok: boolean; error?: string; quote?: ServerQuoteResponse }> {
  const res = await fetch('/api/checkout/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readJson<{ quote?: ServerQuoteResponse }>(res);
}

export async function createCheckoutOrder(payload: {
  productIds: string[];
  couponCode?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerState?: string;
  billingGstin?: string;
  userId?: string;
  isGuest?: boolean;
  idempotencyKey?: string;
  expectedTotalPaise?: number;
  acceptedTerms: true;
}): Promise<{
  ok: boolean;
  error?: string;
  deduplicated?: boolean;
  freeOrder?: boolean;
  orderId?: string;
  invoiceNumber?: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amountPaise?: number;
  currency?: string;
  mode?: 'demo' | 'test' | 'live' | 'free';
  paymentStatus?: string;
  quote?: ServerQuoteResponse;
  invoice?: InvoiceRecord;
}> {
  const res = await fetch('/api/checkout/create-order', {
    method: 'POST',
    headers: await checkoutHeaders(),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function verifyCheckoutPayment(payload: {
  orderId: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  demoOutcome?: 'success' | 'failed';
}): Promise<{
  ok: boolean;
  error?: string;
  alreadyVerified?: boolean;
  paymentStatus?: string;
  mode?: string;
  orderId?: string;
  invoiceNumber?: string;
  razorpayPaymentId?: string;
  invoice?: InvoiceRecord;
  pdfUnlocked?: number;
  examsUnlocked?: number;
}> {
  const res = await fetch('/api/checkout/verify-payment', {
    method: 'POST',
    headers: await checkoutHeaders(),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

// ---------------------------------------------------------------------------
// Customer Orders, Invoices & Guest Recovery
// ---------------------------------------------------------------------------
export async function fetchMyOrders(userId: string, email: string): Promise<{
  ok: boolean;
  error?: string;
  orders: CommerceOrder[];
  invoices: InvoiceRecord[];
  refunds: RefundRecord[];
}> {
  const res = await fetch('/api/orders/my', {
    headers: customerHeaders(userId, email),
  });
  const data = await readJson<{
    orders?: CommerceOrder[];
    invoices?: InvoiceRecord[];
    refunds?: RefundRecord[];
  }>(res);
  return {
    ok: data.ok,
    error: data.error,
    orders: data.orders || [],
    invoices: data.invoices || [],
    refunds: data.refunds || [],
  };
}

export async function fetchOrderInvoice(
  orderId: string,
  opts?: { userId?: string; email?: string; isAdmin?: boolean }
): Promise<{ ok: boolean; error?: string; invoice?: InvoiceRecord; orderStatus?: string }> {
  const headers = opts?.isAdmin ? await paymentAdminHeaders(opts.email) : {...customerHeaders(opts?.userId, opts?.email), ...await checkoutHeaders()};
  const prefix=opts?.isAdmin && /^ORD-[a-f0-9]{32}$/.test(orderId)?'/api/admin/orders':'/api/orders';
  const res = await fetch(`${prefix}/${encodeURIComponent(orderId)}/invoice`, { headers, cache:'no-store' });
  return readJson<{ invoice?: InvoiceRecord; orderStatus?: string }>(res);
}

export async function recoverGuestOrder(orderId: string, email: string): Promise<{
  ok: boolean;
  error?: string;
  order?: {
    id: string;
    invoiceNumber: string;
    status: string;
    fulfillmentStatus: string;
    totalPaise: number;
    items: CommerceOrderItem[];
    createdAt: string;
    paidAt?: string | null;
  };
  invoice?: InvoiceRecord | null;
}> {
  const res = await fetch('/api/orders/guest-recovery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, email }),
  });
  return readJson(res);
}

// ---------------------------------------------------------------------------
// Admin Gateway Settings
// ---------------------------------------------------------------------------
export async function fetchAdminGatewaySettings(actorEmail?: string): Promise<{
  ok: boolean;
  error?: string;
  settings?: GatewaySettingsState;
  secretsStatus?: GatewaySecretsStatus;
  lastSuccessfulTransaction?: { orderId: string; amountPaise: number; paidAt?: string | null; mode: string } | null;
  recentNotifications?: NotificationRecord[];
}> {
  const res = await fetch('/api/admin/payments/settings', { headers: await paymentAdminHeaders(actorEmail) });
  return readJson(res);
}

export async function updateAdminGatewaySettings(
  patch: Partial<GatewaySettingsState>,
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; settings?: GatewaySettingsState }> {
  const res = await fetch('/api/admin/payments/settings', {
    method: 'PUT',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(patch),
  });
  return readJson(res);
}

export async function testAdminGatewayConnection(actorEmail?: string): Promise<{
  ok: boolean;
  configured?: boolean;
  mode?: string;
  message?: string;
  error?: string;
}> {
  const res = await fetch('/api/admin/payments/test-connection', {
    method: 'POST',
    headers: await paymentAdminHeaders(actorEmail),
  });
  return readJson(res);
}

// ---------------------------------------------------------------------------
// Admin Orders, Reconciliation, Complimentary Access & Refunds
// ---------------------------------------------------------------------------
export async function fetchAdminOrders(
  params?: { search?: string; status?: string },
  actorEmail?: string
): Promise<{
  ok: boolean;
  error?: string;
  orders: CommerceOrder[];
  refunds: RefundRecord[];
  invoices: InvoiceRecord[];
  auditLogs: FinancialAuditLogRecord[];
  limited?: boolean;
  refundError?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.status) qs.set('status', params.status);
  const res = await fetch(`/api/admin/orders?${qs.toString()}`, { headers: await paymentAdminHeaders(actorEmail), cache: 'no-store' });
  const data = await readJson<{
    orders?: CommerceOrder[];
    refunds?: RefundRecord[];
    invoices?: InvoiceRecord[];
    auditLogs?: FinancialAuditLogRecord[];
    limited?: boolean;
    refundError?: string;
  }>(res);
  return {
    ok: data.ok,
    error: data.error,
    orders: data.orders || [],
    refunds: data.refunds || [],
    invoices: data.invoices || [],
    auditLogs: data.auditLogs || [],
    limited: data.limited,
    refundError: data.refundError,
  };
}

export async function exportAdminOrdersCsv(actorEmail?: string): Promise<{ ok: boolean; csv?: string; error?: string }> {
  const res = await fetch('/api/admin/orders/export', { headers: await paymentAdminHeaders(actorEmail), cache: 'no-store' });
  if (!res.ok) return { ok: false, error: 'Failed to export orders CSV.' };
  return { ok: true, csv: await res.text() };
}

export async function reconcileAdminOrder(
  orderId: string,
  reason: string,
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; reconciled?: boolean; order?: CommerceOrder }> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/reconcile`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify({ reason }),
  });
  return readJson(res);
}

export async function createComplimentaryGrant(
  payload: { userId: string; userEmail: string; productIds: string[]; reason: string },
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; order?: CommerceOrder }> {
  const res = await fetch('/api/admin/orders/complimentary-grant', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function issueAdminRefund(
  orderId: string,
  payload: { amountPaise: number; reason: string; revokeAccess: boolean },
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; refund?: RefundRecord; order?: CommerceOrder }> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

// ---------------------------------------------------------------------------
// Admin Coupons, Webhooks, Fulfillment Retry & Real Revenue Analytics
// ---------------------------------------------------------------------------
export async function fetchAdminCoupons(actorEmail?: string): Promise<{
  ok: boolean;
  error?: string;
  coupons: ManagedCouponRecord[];
  redemptions: CouponRedemptionRecord[];
}> {
  const res = await fetch('/api/admin/coupons', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ coupons?: ManagedCouponRecord[]; redemptions?: CouponRedemptionRecord[] }>(res);
  return {
    ok: data.ok,
    error: data.error,
    coupons: data.coupons || [],
    redemptions: data.redemptions || [],
  };
}

export async function createAdminCoupon(
  payload: {
    code: string;
    description: string;
    type: 'percentage' | 'fixed';
    value: number;
    minOrderPaise: number;
    maxDiscountPaise?: number | null;
    maxUses: number;
    perCustomerLimit: number;
    expiresAt?: string | null;
  },
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; coupon?: ManagedCouponRecord }> {
  const res = await fetch('/api/admin/coupons', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function toggleAdminCoupon(
  couponId: string,
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; coupon?: ManagedCouponRecord }> {
  const res = await fetch(`/api/admin/coupons/${encodeURIComponent(couponId)}/toggle`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
  });
  return readJson(res);
}

export async function fetchAdminWebhookEvents(actorEmail?: string): Promise<{
  ok: boolean;
  error?: string;
  events: WebhookEventRecord[];
}> {
  const res = await fetch('/api/admin/webhooks/events', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ events?: WebhookEventRecord[] }>(res);
  return { ok: data.ok, error: data.error, events: data.events || [] };
}

export async function fetchAdminFulfillmentJobs(actorEmail?: string): Promise<{
  ok: boolean;
  error?: string;
  jobs: FulfillmentJobRecord[];
}> {
  const res = await fetch('/api/admin/fulfillment/jobs', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ jobs?: FulfillmentJobRecord[] }>(res);
  return { ok: data.ok, error: data.error, jobs: data.jobs || [] };
}

export async function retryAdminFulfillmentJob(
  jobId: string,
  actorEmail?: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/admin/fulfillment/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
  });
  return readJson(res);
}

export async function fetchAdminRevenueAnalytics(
  params?: { from?: string; to?: string },
  actorEmail?: string
): Promise<{ ok: boolean; error?: string; analytics?: RevenueAnalyticsSummary }> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const res = await fetch(`/api/admin/revenue/analytics?${qs.toString()}`, { headers: adminHeaders(actorEmail) });
  return readJson(res);
}
