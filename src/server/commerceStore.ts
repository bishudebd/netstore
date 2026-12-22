/**
 * NETDigital — Phase 5 Persistent Commerce, Order, Invoice, Coupon, Refund,
 * Webhook Replay Ledger & Idempotent Multi-Product Fulfillment Store.
 * Stores financial ledger in private_uploads/commerce_state.json (never public).
 * Financial records are preserved permanently (never deleted via admin actions).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  CommerceOrder,
  CouponRedemptionRecord,
  FinancialAuditLogRecord,
  FulfillmentJobRecord,
  GatewaySettingsState,
  InvoiceRecord,
  ManagedCouponRecord,
  NotificationRecord,
  PaymentAttemptRecord,
  RefundRecord,
  WebhookEventRecord,
} from '../shared/commerce.ts';
import { grantEntitlementIdempotent, loadProductState, saveProductState } from './productStore.ts';
import { grantExamEntitlementIdempotent, loadExamState, saveExamState } from './examStore.ts';

const PRIVATE_DIR = path.resolve(process.cwd(), 'private_uploads');
const STORE_PATH = path.join(PRIVATE_DIR, 'commerce_state.json');

export interface CommerceState {
  settings: GatewaySettingsState;
  orders: CommerceOrder[];
  attempts: PaymentAttemptRecord[];
  webhooks: WebhookEventRecord[];
  coupons: ManagedCouponRecord[];
  redemptions: CouponRedemptionRecord[];
  invoices: InvoiceRecord[];
  refunds: RefundRecord[];
  fulfillmentJobs: FulfillmentJobRecord[];
  auditLogs: FinancialAuditLogRecord[];
  notifications: NotificationRecord[];
  guestRecoveryTokens: Record<string, { orderId: string; email: string; expiresAt: string }>;
  invoiceSeq: number;
}

function ensurePrivateDir(): void {
  if (!fs.existsSync(PRIVATE_DIR)) {
    fs.mkdirSync(PRIVATE_DIR, { recursive: true, mode: 0o700 });
  }
}

function buildInitialSeed(): CommerceState {
  const now = new Date().toISOString();
  const nextYear = new Date(Date.now() + 365 * 86_400_000).toISOString();
  return {
    settings: {
      enabled: true,
      mode: (process.env.RAZORPAY_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test',
      merchantDisplayName: 'NETDigital (BorokFy Technologies)',
      merchantSupportEmail: 'support@netoday.in',
      merchantGstin: '', // Strictly empty until valid merchant GSTIN is configured
      gstEnabled: false,
      gstRatePercent: 0,
      revokeAccessOnRefund: true,
    },
    orders: [],
    attempts: [],
    webhooks: [],
    coupons: [
      {
        id: 'cpn-netoday10',
        code: 'NETODAY10',
        description: '10% launch discount on orders of ₹99 or more.',
        type: 'percentage',
        value: 10,
        minOrderPaise: 9900,
        maxDiscountPaise: 5000,
        eligibleProductIds: [],
        eligibleCategoryIds: [],
        maxUses: 500,
        usedCount: 0,
        perCustomerLimit: 2,
        startsAt: null,
        expiresAt: nextYear,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cpn-tripura50',
        code: 'TRIPURA50',
        description: 'Flat ₹50 off on orders of ₹199 or more.',
        type: 'fixed',
        value: 5000,
        minOrderPaise: 19900,
        maxDiscountPaise: 5000,
        eligibleProductIds: [],
        eligibleCategoryIds: [],
        maxUses: 250,
        usedCount: 0,
        perCustomerLimit: 1,
        startsAt: null,
        expiresAt: nextYear,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    redemptions: [],
    invoices: [],
    refunds: [],
    fulfillmentJobs: [],
    auditLogs: [],
    notifications: [],
    guestRecoveryTokens: {},
    invoiceSeq: 1001,
  };
}

let cachedState: CommerceState | null = null;

export function loadCommerceState(): CommerceState {
  if (cachedState) return cachedState;
  ensurePrivateDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as CommerceState;
      if (parsed && Array.isArray(parsed.orders) && Array.isArray(parsed.coupons)) {
        cachedState = parsed;
        return cachedState;
      }
    } catch {
      // Fall through to clean initial seed
    }
  }
  const seeded = buildInitialSeed();
  saveCommerceState(seeded);
  return seeded;
}

export function saveCommerceState(state: CommerceState): void {
  ensurePrivateDir();
  cachedState = state;
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function nextInvoiceNumber(state: CommerceState): string {
  const seq = state.invoiceSeq || 1001;
  state.invoiceSeq = seq + 1;
  const yr = String(new Date().getFullYear()).slice(-2);
  return `INV-ND-${yr}-${String(seq).padStart(5, '0')}`;
}

export function recordFinancialAudit(
  state: CommerceState,
  entry: Omit<FinancialAuditLogRecord, 'id' | 'createdAt'>
): void {
  state.auditLogs.unshift({
    id: `faud-${crypto.randomBytes(5).toString('hex')}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (state.auditLogs.length > 500) state.auditLogs.length = 500;
}

export function recordNotification(
  state: CommerceState,
  entry: Omit<NotificationRecord, 'id' | 'createdAt'>
): void {
  state.notifications.unshift({
    id: `notif-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (state.notifications.length > 300) state.notifications.length = 300;
}

/**
 * Idempotent fulfillment pipeline executed ONLY after verified captured payment
 * (or validated zero-value free order). Unlocks BOTH PDF products AND mock tests/series,
 * records coupon redemption once, issues invoice, and logs recoverable jobs on failure.
 */
export function fulfillPaidOrderIdempotent(
  state: CommerceState,
  order: CommerceOrder,
  opts: { paymentId?: string; method?: string; actorEmail?: string; reason?: string } = {}
): {
  invoice: InvoiceRecord;
  pdfUnlocked: number;
  examsUnlocked: number;
  failedJobs: number;
} {
  const now = new Date().toISOString();
  if (opts.paymentId) order.razorpayPaymentId = opts.paymentId;
  if (opts.method) order.paymentMethod = opts.method;
  if (order.status === 'pending' || order.status === 'processing' || order.status === 'failed') {
    order.status = 'paid';
    order.paidAt = order.paidAt || now;
  }
  order.updatedAt = now;
  order.fulfillmentStatus = 'processing';

  // 1. Idempotent coupon redemption
  if (order.appliedCoupon && order.discountPaise > 0) {
    const alreadyRedeemed = state.redemptions.some(
      (r) => r.orderId === order.id && r.couponCode.toUpperCase() === order.appliedCoupon!.toUpperCase()
    );
    if (!alreadyRedeemed) {
      const coupon = state.coupons.find(
        (c) => c.code.toUpperCase() === order.appliedCoupon!.toUpperCase()
      );
      if (coupon) {
        coupon.usedCount += 1;
        coupon.updatedAt = now;
      }
      state.redemptions.unshift({
        id: `cred-${crypto.randomBytes(4).toString('hex')}`,
        couponCode: order.appliedCoupon.toUpperCase(),
        orderId: order.id,
        userId: order.userId,
        userEmail: order.customerEmail,
        discountPaise: order.discountPaise,
        redeemedAt: now,
      });
    }
  }

  let pdfUnlocked = 0;
  let examsUnlocked = 0;
  let failedJobs = 0;

  // 2. Provision PDF product entitlements
  const examState = loadExamState();
  let examDirty = false;

  for (const item of order.items) {
    if (item.itemType === 'product') {
      try {
        const res = grantEntitlementIdempotent({
          userId: order.userId,
          userEmail: order.customerEmail,
          orderId: order.id,
          productId: item.itemId,
          invoiceNumber: order.invoiceNumber,
        });
        if (res) {
          pdfUnlocked += 1;
          upsertFulfillmentJob(state, order.id, 'grant_pdf', 'completed');
        } else {
          // Product might not exist in productStore (legacy catalog ID) — still mark recoverable warning
          upsertFulfillmentJob(state, order.id, 'grant_pdf', 'failed', `Product "${item.itemId}" not found in product store.`);
          failedJobs += 1;
        }
      } catch (err) {
        upsertFulfillmentJob(state, order.id, 'grant_pdf', 'failed', err instanceof Error ? err.message : 'PDF grant failed');
        failedJobs += 1;
      }
    } else {
      try {
        grantExamEntitlementIdempotent(examState, {
          orderId: order.id,
          userId: order.userId,
          userEmail: order.customerEmail,
          targetType: item.itemType === 'test_series' ? 'test_series' : 'mock_test',
          targetId: item.itemId,
          validityDays: 365,
        });
        examDirty = true;
        examsUnlocked += 1;
        upsertFulfillmentJob(state, order.id, 'grant_exam', 'completed');
      } catch (err) {
        upsertFulfillmentJob(state, order.id, 'grant_exam', 'failed', err instanceof Error ? err.message : 'Exam grant failed');
        failedJobs += 1;
      }
    }
  }

  if (examDirty) saveExamState(examState);

  // 3. Idempotent branded Invoice / Receipt (never invents GSTIN!)
  let invoice = state.invoices.find((inv) => inv.orderId === order.id);
  if (!invoice) {
    invoice = {
      id: `inv-${crypto.randomBytes(5).toString('hex')}`,
      invoiceNumber: order.invoiceNumber,
      orderId: order.id,
      userId: order.userId,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      merchantName: state.settings.merchantDisplayName,
      merchantLegalLine: 'Agartala, Tripura, India — Digital Education & Examination Platform',
      merchantSupportEmail: state.settings.merchantSupportEmail,
      merchantGstin: state.settings.merchantGstin.trim() ? state.settings.merchantGstin.trim() : null,
      subtotalPaise: order.subtotalPaise,
      discountPaise: order.discountPaise,
      taxPaise: order.taxPaise,
      taxRatePercent: order.taxRatePercent,
      totalPaise: order.totalPaise,
      currency: 'INR',
      paymentReference: order.razorpayPaymentId || (order.totalPaise === 0 ? 'FREE-ORDER' : order.razorpayOrderId),
      lineItems: order.items,
      status: 'issued',
      issuedAt: now,
    };
    state.invoices.unshift(invoice);
    upsertFulfillmentJob(state, order.id, 'issue_invoice', 'completed');
    recordNotification(state, {
      orderId: order.id,
      eventType: 'invoice_generated',
      recipientEmail: order.customerEmail,
      channel: 'in_app',
      message: `Invoice ${invoice.invoiceNumber} issued for order ${order.id}.`,
    });
  }

  // 4. Notification record (uses in-app fallback if email delivery is not configured)
  const emailConfigured = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
  recordNotification(state, {
    orderId: order.id,
    eventType: failedJobs > 0 ? 'fulfillment_failed' : 'access_granted',
    recipientEmail: order.customerEmail,
    channel: emailConfigured ? 'email_queued' : 'in_app',
    message:
      failedJobs > 0
        ? `Payment verified for ${order.id}, but ${failedJobs} fulfillment task(s) need admin retry.`
        : `Order ${order.id} verified. Unlocked ${pdfUnlocked} PDF(s) and ${examsUnlocked} exam item(s).`,
  });

  order.fulfillmentStatus = failedJobs > 0 ? 'failed' : 'fulfilled';
  order.updatedAt = new Date().toISOString();

  recordFinancialAudit(state, {
    orderId: order.id,
    actorEmail: opts.actorEmail || 'system',
    action: 'ORDER_FULFILLED',
    reason: opts.reason || `Verified payment (${order.paymentMode})`,
    amountPaise: order.totalPaise,
  });

  return { invoice, pdfUnlocked, examsUnlocked, failedJobs };
}

function upsertFulfillmentJob(
  state: CommerceState,
  orderId: string,
  jobType: FulfillmentJobRecord['jobType'],
  status: FulfillmentJobRecord['status'],
  lastError?: string
): void {
  const now = new Date().toISOString();
  const existing = state.fulfillmentJobs.find((j) => j.orderId === orderId && j.jobType === jobType);
  if (existing) {
    existing.status = status;
    existing.attempts += 1;
    existing.lastError = lastError;
    existing.updatedAt = now;
    return;
  }
  state.fulfillmentJobs.unshift({
    id: `fjob-${crypto.randomBytes(4).toString('hex')}`,
    orderId,
    jobType,
    status,
    attempts: 1,
    lastError,
    createdAt: now,
    updatedAt: now,
  });
}

/** Revokes product & exam entitlements linked to a refunded order according to refund policy. */
export function revokeEntitlementsForOrder(orderId: string, reason: string): { pdfRevoked: number; examRevoked: number } {
  let pdfRevoked = 0;
  let examRevoked = 0;
  const now = new Date().toISOString();

  const pState = loadProductState();
  for (const e of pState.entitlements) {
    if (e.orderId === orderId && !e.revoked) {
      e.revoked = true;
      e.revokeReason = reason;
      pdfRevoked += 1;
    }
  }
  if (pdfRevoked > 0) saveProductState(pState);

  const eState = loadExamState();
  for (const e of eState.entitlements) {
    if (e.orderId === orderId && !e.revoked) {
      e.revoked = true;
      e.revokeReason = reason;
      examRevoked += 1;
    }
  }
  if (examRevoked > 0) saveExamState(eState);

  // Preserve invoice & financial record — never delete!
  void now;
  return { pdfRevoked, examRevoked };
}
