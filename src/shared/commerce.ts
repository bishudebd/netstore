/**
 * NETDigital — Phase 5 Shared Commerce, Pricing, Coupon & Financial Types.
 * All monetary amounts are strictly integer PAISE to eliminate floating-point errors.
 * Pure TypeScript — safe for Node.js, Cloudflare Workers, and React bundles.
 */

/** Require an Indian mobile number, optionally prefixed with +91 or 91.
 * Permit spaces/hyphens used by autofill; persist the normalized +91 number.
 */
export function normalizeCheckoutPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32) return null;
  const compact = value.trim().replace(/[\s-]/g, '');
  const match = /^(?:\+91|91)?([6-9]\d{9})$/.exec(compact);
  return match ? '+91' + match[1] : null;
}

export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'partially_refunded'
  | 'refunded';

export type FulfillmentStatus =
  | 'pending'
  | 'processing'
  | 'fulfilled'
  | 'failed'
  | 'revoked';

export type PaymentMode = 'demo' | 'test' | 'live';

export interface CommerceOrderItem {
  itemId: string;
  itemType: 'product' | 'mock_test' | 'test_series';
  title: string;
  categoryId?: string;
  unitPricePaise: number;
  regularPricePaise: number;
  quantity: number;
}

export interface CommerceOrder {
  id: string;
  invoiceNumber: string;
  idempotencyKey?: string;
  userId: string;
  isGuest: boolean;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerState?: string;
  billingGstin?: string;
  items: CommerceOrderItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  taxRatePercent: number;
  totalPaise: number;
  refundedPaise: number;
  currency: 'INR';
  appliedCoupon?: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  paymentMethod?: string;
  paymentMode: PaymentMode;
  status: OrderStatus;
  fulfillmentStatus: FulfillmentStatus;
  termsAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string | null;
}

export interface PaymentAttemptRecord {
  id: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  amountPaise: number;
  currency: 'INR';
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'cancelled';
  method?: string;
  failureReason?: string;
  mode: PaymentMode;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEventRecord {
  id: string;
  eventId: string;
  eventType: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  signatureValid: boolean;
  processingStatus: 'processed' | 'duplicate' | 'ignored' | 'failed';
  errorMessage?: string;
  payloadSummary: Record<string, unknown>;
  receivedAt: string;
  processedAt?: string;
}

export interface ManagedCouponRecord {
  id: string;
  code: string;
  description: string;
  type: 'percentage' | 'fixed';
  value: number; // percentage 1..100 or fixed integer paise
  minOrderPaise: number;
  maxDiscountPaise?: number | null;
  eligibleProductIds: string[];
  eligibleCategoryIds: string[];
  maxUses: number;
  usedCount: number;
  perCustomerLimit: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CouponRedemptionRecord {
  id: string;
  couponCode: string;
  orderId: string;
  userId: string;
  userEmail: string;
  discountPaise: number;
  redeemedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  orderId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  merchantName: string;
  merchantLegalLine: string;
  merchantSupportEmail: string;
  merchantGstin?: string | null; // Strictly null unless valid merchant GSTIN is configured!
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  taxRatePercent: number;
  totalPaise: number;
  currency: 'INR';
  paymentReference?: string;
  lineItems: CommerceOrderItem[];
  status: 'issued' | 'partially_refunded' | 'refunded';
  issuedAt: string;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  razorpayPaymentId?: string;
  razorpayRefundId?: string;
  amountPaise: number;
  reason: string;
  status: 'requested' | 'processed' | 'failed';
  revokeAccess: boolean;
  initiatedByEmail: string;
  mode: PaymentMode;
  createdAt: string;
  updatedAt: string;
}

export interface FulfillmentJobRecord {
  id: string;
  orderId: string;
  jobType: 'grant_pdf' | 'grant_exam' | 'issue_invoice' | 'send_email';
  status: 'pending' | 'completed' | 'failed';
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAuditLogRecord {
  id: string;
  orderId?: string;
  actorEmail: string;
  action: string;
  reason: string;
  amountPaise?: number;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  orderId?: string;
  eventType:
    | 'order_created'
    | 'payment_success'
    | 'payment_failed'
    | 'access_granted'
    | 'invoice_generated'
    | 'refund_initiated'
    | 'refund_completed'
    | 'fulfillment_failed';
  recipientEmail: string;
  channel: 'in_app' | 'email_queued' | 'email_sent';
  message: string;
  createdAt: string;
}

export interface GatewaySettingsState {
  enabled: boolean;
  mode: 'test' | 'live';
  merchantDisplayName: string;
  merchantSupportEmail: string;
  merchantGstin: string; // Empty unless explicitly configured by merchant
  gstEnabled: boolean;
  gstRatePercent: number;
  revokeAccessOnRefund: boolean;
}

export interface RevenueAnalyticsSummary {
  grossCapturedPaise: number;
  discountsPaise: number;
  refundsPaise: number;
  netRevenueAfterRefundsPaise: number;
  paidOrdersCount: number;
  failedPaymentsCount: number;
  pendingPaymentsCount: number;
  averageOrderValuePaise: number;
  productRevenuePaise: number;
  testSeriesRevenuePaise: number;
  gatewayFeesStatus: string;
  settlementStatus: string;
  byProduct: Array<{ itemId: string; title: string; itemType: string; orders: number; revenuePaise: number }>;
  daily: Array<{ date: string; grossPaise: number; refundsPaise: number; orders: number }>;
  monthly: Array<{ month: string; grossPaise: number; refundsPaise: number; orders: number }>;
  yearly: Array<{ year: string; grossPaise: number; refundsPaise: number; orders: number }>;
}

/**
 * Pure integer-paise server quote calculator.
 * Never allows negative payable amounts. Validates coupon eligibility, dates, min order,
 * max discount cap, global usage limits, and per-customer limits.
 */
export function computeServerQuote(input: {
  items: CommerceOrderItem[];
  coupon?: ManagedCouponRecord | null;
  couponCodeRequested?: string;
  customerEmail?: string;
  redemptions?: CouponRedemptionRecord[];
  gstEnabled?: boolean;
  gstRatePercent?: number;
  nowMs?: number;
}): {
  ok: boolean;
  error?: string;
  items: CommerceOrderItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  taxRatePercent: number;
  totalPaise: number;
  appliedCoupon?: string;
} {
  const nowMs = input.nowMs ?? Date.now();
  const subtotalPaise = input.items.reduce(
    (sum, it) => sum + Math.max(0, Math.round(it.unitPricePaise)) * Math.max(1, it.quantity),
    0
  );

  let discountPaise = 0;
  let appliedCoupon: string | undefined;

  if (input.couponCodeRequested && input.couponCodeRequested.trim()) {
    const code = input.couponCodeRequested.trim().toUpperCase();
    const c = input.coupon;
    if (!c || c.code.toUpperCase() !== code || !c.active) {
      return {
        ok: false,
        error: `Coupon "${code}" is invalid or inactive.`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }
    if (c.startsAt && nowMs < Date.parse(c.startsAt)) {
      return {
        ok: false,
        error: `Coupon "${code}" is not active yet.`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }
    if (c.expiresAt && nowMs > Date.parse(c.expiresAt)) {
      return {
        ok: false,
        error: `Coupon "${code}" has expired.`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }
    if (c.usedCount >= c.maxUses) {
      return {
        ok: false,
        error: `Coupon "${code}" has reached its maximum usage limit.`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }
    if (input.customerEmail && input.redemptions) {
      const emailNorm = input.customerEmail.trim().toLowerCase();
      const myUses = input.redemptions.filter(
        (r) => r.couponCode.toUpperCase() === code && r.userEmail.toLowerCase() === emailNorm
      ).length;
      if (myUses >= c.perCustomerLimit) {
        return {
          ok: false,
          error: `You have already used coupon "${code}" the maximum allowed time(s).`,
          items: input.items,
          subtotalPaise,
          discountPaise: 0,
          taxPaise: 0,
          taxRatePercent: 0,
          totalPaise: subtotalPaise,
        };
      }
    }

    // Eligible subtotal check (product/category restrictions)
    const eligibleItems = input.items.filter((it) => {
      if (c.eligibleProductIds.length > 0 && !c.eligibleProductIds.includes(it.itemId)) return false;
      if (c.eligibleCategoryIds.length > 0 && (!it.categoryId || !c.eligibleCategoryIds.includes(it.categoryId))) {
        return false;
      }
      return true;
    });
    const eligibleSubtotal = eligibleItems.reduce((s, it) => s + it.unitPricePaise * it.quantity, 0);
    if (eligibleSubtotal === 0) {
      return {
        ok: false,
        error: `Coupon "${code}" is not eligible for the items in your cart.`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }
    if (subtotalPaise < c.minOrderPaise) {
      return {
        ok: false,
        error: `Minimum order of ₹${(c.minOrderPaise / 100).toFixed(0)} required for coupon "${code}".`,
        items: input.items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: subtotalPaise,
      };
    }

    if (c.type === 'percentage') {
      const pct = Math.max(0, Math.min(100, c.value));
      discountPaise = Math.round((eligibleSubtotal * pct) / 100);
      if (c.maxDiscountPaise !== undefined && c.maxDiscountPaise !== null && c.maxDiscountPaise >= 0) {
        discountPaise = Math.min(discountPaise, c.maxDiscountPaise);
      }
    } else {
      discountPaise = Math.max(0, Math.round(c.value));
    }

    // Never allow discount > eligibleSubtotal or negative payable total!
    discountPaise = Math.min(discountPaise, subtotalPaise);
    appliedCoupon = c.code.toUpperCase();
  }

  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
  const taxRatePercent = input.gstEnabled ? Math.max(0, Math.min(28, Number(input.gstRatePercent || 0))) : 0;
  const taxPaise = taxRatePercent > 0 ? Math.round((taxablePaise * taxRatePercent) / 100) : 0;
  const totalPaise = Math.max(0, taxablePaise + taxPaise);

  return {
    ok: true,
    items: input.items,
    subtotalPaise,
    discountPaise,
    taxPaise,
    taxRatePercent,
    totalPaise,
    appliedCoupon,
  };
}

export function formatPaiseINR(paise: number): string {
  return `₹${(paise / 100).toFixed(paise % 100 === 0 ? 0 : 2)}`;
}

export function computeRevenueAnalytics(
  orders: CommerceOrder[],
  refunds: RefundRecord[]
): RevenueAnalyticsSummary {
  const paidStatuses = new Set(['paid', 'partially_refunded', 'refunded']);
  const paidOrders = orders.filter((o) => paidStatuses.has(o.status));
  const failedCount = orders.filter((o) => o.status === 'failed').length;
  const pendingCount = orders.filter((o) => o.status === 'pending' || o.status === 'processing').length;

  const grossCapturedPaise = paidOrders.reduce((s, o) => s + o.totalPaise, 0);
  const discountsPaise = paidOrders.reduce((s, o) => s + o.discountPaise, 0);
  const processedRefunds = refunds.filter((r) => r.status === 'processed');
  const refundsPaise = processedRefunds.reduce((s, r) => s + r.amountPaise, 0);
  const netRevenueAfterRefundsPaise = Math.max(0, grossCapturedPaise - refundsPaise);
  const averageOrderValuePaise = paidOrders.length > 0 ? Math.round(grossCapturedPaise / paidOrders.length) : 0;

  let productRevenuePaise = 0;
  let testSeriesRevenuePaise = 0;
  const byProdMap = new Map<string, { itemId: string; title: string; itemType: string; orders: number; revenuePaise: number }>();
  const dailyMap = new Map<string, { date: string; grossPaise: number; refundsPaise: number; orders: number }>();
  const monthlyMap = new Map<string, { month: string; grossPaise: number; refundsPaise: number; orders: number }>();
  const yearlyMap = new Map<string, { year: string; grossPaise: number; refundsPaise: number; orders: number }>();

  for (const o of paidOrders) {
    const dt = (o.paidAt || o.createdAt).slice(0, 10);
    const mo = dt.slice(0, 7);
    const yr = dt.slice(0, 4);

    const d = dailyMap.get(dt) || { date: dt, grossPaise: 0, refundsPaise: 0, orders: 0 };
    d.grossPaise += o.totalPaise; d.orders += 1; dailyMap.set(dt, d);

    const m = monthlyMap.get(mo) || { month: mo, grossPaise: 0, refundsPaise: 0, orders: 0 };
    m.grossPaise += o.totalPaise; m.orders += 1; monthlyMap.set(mo, m);

    const y = yearlyMap.get(yr) || { year: yr, grossPaise: 0, refundsPaise: 0, orders: 0 };
    y.grossPaise += o.totalPaise; y.orders += 1; yearlyMap.set(yr, y);

    for (const it of o.items) {
      const lineTotal = it.unitPricePaise * it.quantity;
      if (it.itemType === 'product') productRevenuePaise += lineTotal;
      else testSeriesRevenuePaise += lineTotal;
      const bp = byProdMap.get(it.itemId) || { itemId: it.itemId, title: it.title, itemType: it.itemType, orders: 0, revenuePaise: 0 };
      bp.orders += 1;
      bp.revenuePaise += lineTotal;
      byProdMap.set(it.itemId, bp);
    }
  }

  for (const r of processedRefunds) {
    const dt = r.createdAt.slice(0, 10);
    const mo = dt.slice(0, 7);
    const yr = dt.slice(0, 4);
    const d = dailyMap.get(dt) || { date: dt, grossPaise: 0, refundsPaise: 0, orders: 0 };
    d.refundsPaise += r.amountPaise; dailyMap.set(dt, d);
    const m = monthlyMap.get(mo) || { month: mo, grossPaise: 0, refundsPaise: 0, orders: 0 };
    m.refundsPaise += r.amountPaise; monthlyMap.set(mo, m);
    const y = yearlyMap.get(yr) || { year: yr, grossPaise: 0, refundsPaise: 0, orders: 0 };
    y.refundsPaise += r.amountPaise; yearlyMap.set(yr, y);
  }

  return {
    grossCapturedPaise,
    discountsPaise,
    refundsPaise,
    netRevenueAfterRefundsPaise,
    paidOrdersCount: paidOrders.length,
    failedPaymentsCount: failedCount,
    pendingPaymentsCount: pendingCount,
    averageOrderValuePaise,
    productRevenuePaise,
    testSeriesRevenuePaise,
    gatewayFeesStatus: 'Not synced (connect Razorpay Settlements API for actual fees)',
    settlementStatus: 'Bank settlements tracked separately from gross captured revenue',
    byProduct: Array.from(byProdMap.values()).sort((a, b) => b.revenuePaise - a.revenuePaise),
    daily: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31),
    monthly: Array.from(monthlyMap.values()).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12),
    yearly: Array.from(yearlyMap.values()).sort((a, b) => b.year.localeCompare(a.year)),
  };
}
