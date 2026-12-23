/**
 * NETDigital — Phase 5 Razorpay Payment, Raw-Body Webhook, Orders, Coupons,
 * Invoices, Refunds, Guest Recovery, Manual Reconciliation & Revenue Analytics APIs.
 * All monetary amounts are integer paise. Live payments are NEVER auto-activated.
 */
import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  normalizeCheckoutPhone,
  computeRevenueAnalytics,
  computeServerQuote,
  type CommerceOrder,
  type CommerceOrderItem,
  type ManagedCouponRecord,
  type OrderStatus,
  type RefundRecord,
} from '../shared/commerce.ts';
import { SERVER_CATALOG } from './pricing.ts';
import { loadProductState } from './productStore.ts';
import { loadExamState } from './examStore.ts';
import {
  fulfillPaidOrderIdempotent,
  loadCommerceState,
  nextInvoiceNumber,
  recordFinancialAudit,
  recordNotification,
  revokeEntitlementsForOrder,
  saveCommerceState,
} from './commerceStore.ts';

export interface Phase5RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, maxRequests: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  maskEmail: (email: string) => string;
  storeMode: string;
  appUrl: string;
}

function getRazorpayEnv() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const mode: 'test' | 'live' = (process.env.RAZORPAY_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
  return { keyId, keySecret, webhookSecret, mode };
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a.trim().toLowerCase(), 'hex');
    const bb = Buffer.from(b.trim().toLowerCase(), 'hex');
    if (ba.length === 0 || ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function getActorEmail(req: Request): string {
  const hdr = req.headers['x-actor-email'];
  if (typeof hdr === 'string' && hdr.includes('@') && hdr.length < 160) {
    return hdr.trim().toLowerCase();
  }
  return 'bishudeb@netoday.in';
}

function getCustomerIdentity(req: Request): { userId: string; email: string } | null {
  const uid = typeof req.headers['x-customer-uid'] === 'string' ? req.headers['x-customer-uid'].trim() : '';
  const email = typeof req.headers['x-customer-email'] === 'string' ? req.headers['x-customer-email'].trim().toLowerCase() : '';
  const qUid = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
  const qEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  const finalUid = uid || qUid;
  const finalEmail = email || qEmail;
  if (!finalUid && !finalEmail) return null;
  return { userId: finalUid || `email:${finalEmail}`, email: finalEmail };
}

function escapeCsv(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Resolves authoritative server prices from live productStore, SERVER_CATALOG fallback,
 * and Phase 4 mock tests / test series. NEVER trusts browser-supplied prices!
 */
function resolveAuthoritativeItems(rawIds: string[]): { ok: true; items: CommerceOrderItem[] } | { ok: false; error: string } {
  const pState = loadProductState();
  const eState = loadExamState();
  const items: CommerceOrderItem[] = [];
  const seen = new Set<string>();

  for (const id of rawIds) {
    const cleanId = String(id || '').trim();
    if (!cleanId || seen.has(cleanId)) continue;
    seen.add(cleanId);

    const liveProd = pState.products.find((p) => !p.deletedAt && (p.id === cleanId || p.slug === cleanId));
    if (liveProd) {
      if (liveProd.status !== 'published') {
        return { ok: false, error: `Product "${liveProd.title}" is not currently available for purchase.` };
      }
      const price = liveProd.isFree ? 0 : Math.max(0, liveProd.discountedPricePaise ?? liveProd.regularPricePaise);
      items.push({
        itemId: liveProd.id,
        itemType: 'product',
        title: liveProd.title,
        categoryId: liveProd.categoryId,
        unitPricePaise: price,
        regularPricePaise: liveProd.regularPricePaise,
        quantity: 1,
      });
      continue;
    }

    const legacyProd = SERVER_CATALOG.find((p) => p.id === cleanId || p.slug === cleanId);
    if (legacyProd) {
      items.push({
        itemId: legacyProd.id,
        itemType: 'product',
        title: legacyProd.title,
        categoryId: legacyProd.category,
        unitPricePaise: legacyProd.isFree ? 0 : legacyProd.discountedPricePaise,
        regularPricePaise: legacyProd.regularPricePaise,
        quantity: 1,
      });
      continue;
    }

    const series = eState.series.find((s) => !s.deletedAt && (s.id === cleanId || s.slug === cleanId));
    if (series) {
      items.push({
        itemId: series.id,
        itemType: 'test_series',
        title: series.title,
        categoryId: series.examCategoryId,
        unitPricePaise: series.accessType === 'free' ? 0 : series.pricePaise,
        regularPricePaise: series.regularPricePaise || series.pricePaise,
        quantity: 1,
      });
      continue;
    }

    const mockTest = eState.tests.find((t) => !t.deletedAt && (t.id === cleanId || t.slug === cleanId));
    if (mockTest) {
      items.push({
        itemId: mockTest.id,
        itemType: 'mock_test',
        title: mockTest.title,
        categoryId: mockTest.examCategoryId,
        unitPricePaise: mockTest.isFree ? 0 : mockTest.pricePaise,
        regularPricePaise: mockTest.pricePaise,
        quantity: 1,
      });
      continue;
    }

    return { ok: false, error: `Unknown or unavailable item ID: "${cleanId}".` };
  }

  if (items.length === 0) {
    return { ok: false, error: 'Cart is empty or contains no valid items.' };
  }
  return { ok: true, items };
}

/**
 * Raw-body webhook endpoint — MUST be mounted BEFORE `express.json()`!
 * Supports payment.captured, payment.failed, order.paid, refund.processed, refund.failed.
 */
export function registerPhase5RawWebhookRoute(app: Express, deps: Phase5RouteDeps): void {
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '512kb' }),
    (req: Request, res: Response) => {
      const { webhookSecret } = getRazorpayEnv();
      const signature = req.headers['x-razorpay-signature'];
      const eventIdHdr = String(req.headers['x-razorpay-event-id'] || '').trim();

      if (!webhookSecret) {
        return res.status(503).json({
          ok: false,
          error: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.',
        });
      }
      if (typeof signature !== 'string' || !Buffer.isBuffer(req.body)) {
        return res.status(400).json({ ok: false, error: 'Missing webhook signature or raw body.' });
      }

      const expectedSig = crypto
        .createHmac('sha256', webhookSecret)
        .update(req.body)
        .digest('hex');

      const state = loadCommerceState();
      const now = new Date().toISOString();

      if (!safeEqualHex(signature, expectedSig)) {
        state.webhooks.unshift({
          id: `wh-${crypto.randomBytes(4).toString('hex')}`,
          eventId: eventIdHdr || `invalid-${Date.now()}`,
          eventType: 'signature_invalid',
          signatureValid: false,
          processingStatus: 'failed',
          errorMessage: 'Invalid HMAC-SHA256 webhook signature.',
          payloadSummary: { ip: deps.getClientIp(req) },
          receivedAt: now,
          processedAt: now,
        });
        saveCommerceState(state);
        return res.status(401).json({ ok: false, error: 'Invalid webhook signature.' });
      }

      let payload: Record<string, any>;
      try {
        payload = JSON.parse(req.body.toString('utf8'));
      } catch {
        return res.status(400).json({ ok: false, error: 'Malformed JSON webhook body.' });
      }

      const eventType = String(payload?.event || 'unknown');
      const paymentEntity = payload?.payload?.payment?.entity;
      const orderEntity = payload?.payload?.order?.entity;
      const refundEntity = payload?.payload?.refund?.entity;
      const rzpOrderId = paymentEntity?.order_id || orderEntity?.id || refundEntity?.payment_id || '';
      const rzpPaymentId = paymentEntity?.id || refundEntity?.payment_id || '';
      const derivedEventId = eventIdHdr || crypto.createHash('sha256').update(req.body).digest('hex').slice(0, 32);

      // Strict duplicate / replay protection
      if (state.webhooks.some((w) => w.eventId === derivedEventId && w.signatureValid)) {
        state.webhooks.unshift({
          id: `wh-${crypto.randomBytes(4).toString('hex')}`,
          eventId: `${derivedEventId}:dup:${Date.now()}`,
          eventType,
          razorpayOrderId: rzpOrderId || undefined,
          razorpayPaymentId: rzpPaymentId || undefined,
          signatureValid: true,
          processingStatus: 'duplicate',
          payloadSummary: { originalEventId: derivedEventId },
          receivedAt: now,
          processedAt: now,
        });
        saveCommerceState(state);
        return res.status(200).json({ ok: true, duplicate: true, eventType });
      }

      let processingStatus: 'processed' | 'ignored' | 'failed' = 'ignored';
      let errorMessage: string | undefined;

      try {
        if (eventType === 'payment.captured' || eventType === 'order.paid') {
          const order = state.orders.find((o) => o.razorpayOrderId === (paymentEntity?.order_id || orderEntity?.id));
          if (order) {
            const amount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? order.totalPaise);
            if (amount !== order.totalPaise) {
              processingStatus = 'failed';
              errorMessage = `Amount mismatch: expected ${order.totalPaise}, got ${amount}.`;
            } else {
              fulfillPaidOrderIdempotent(state, order, {
                paymentId: paymentEntity?.id,
                method: paymentEntity?.method || 'razorpay',
                actorEmail: 'razorpay-webhook',
                reason: `Webhook ${eventType}`,
              });
              processingStatus = 'processed';
            }
          }
        } else if (eventType === 'payment.failed') {
          const order = state.orders.find((o) => o.razorpayOrderId === paymentEntity?.order_id);
          // Out-of-order guard: NEVER downgrade an already-paid order to failed!
          if (order && order.status === 'pending') {
            order.status = 'failed';
            order.updatedAt = now;
            recordNotification(state, {
              orderId: order.id,
              eventType: 'payment_failed',
              recipientEmail: order.customerEmail,
              channel: 'in_app',
              message: `Payment failed for order ${order.id}.`,
            });
            processingStatus = 'processed';
          }
        } else if (eventType === 'refund.processed' || eventType === 'refund.failed') {
          const rzpRefundId = refundEntity?.id;
          const r = state.refunds.find(
            (rf) => (rzpRefundId && rf.razorpayRefundId === rzpRefundId) || (rzpPaymentId && rf.razorpayPaymentId === rzpPaymentId)
          );
          if (r) {
            r.status = eventType === 'refund.processed' ? 'processed' : 'failed';
            r.updatedAt = now;
            if (eventType === 'refund.processed') {
              const order = state.orders.find((o) => o.id === r.orderId);
              if (order) {
                const totalRef = state.refunds
                  .filter((x) => x.orderId === order.id && x.status === 'processed')
                  .reduce((s, x) => s + x.amountPaise, 0);
                order.refundedPaise = Math.min(order.totalPaise, totalRef);
                order.status = order.refundedPaise >= order.totalPaise ? 'refunded' : 'partially_refunded';
                order.updatedAt = now;
                if (r.revokeAccess) {
                  revokeEntitlementsForOrder(order.id, `Refund processed (${r.id})`);
                  order.fulfillmentStatus = 'revoked';
                }
                const inv = state.invoices.find((i) => i.orderId === order.id);
                if (inv) inv.status = order.status === 'refunded' ? 'refunded' : 'partially_refunded';
              }
            }
            processingStatus = 'processed';
          }
        }
      } catch (err) {
        processingStatus = 'failed';
        errorMessage = err instanceof Error ? err.message : 'Webhook handler exception';
      }

      state.webhooks.unshift({
        id: `wh-${crypto.randomBytes(4).toString('hex')}`,
        eventId: derivedEventId,
        eventType,
        razorpayOrderId: rzpOrderId || undefined,
        razorpayPaymentId: rzpPaymentId || undefined,
        signatureValid: true,
        processingStatus,
        errorMessage,
        payloadSummary: { amount: paymentEntity?.amount ?? orderEntity?.amount_paid ?? refundEntity?.amount ?? null },
        receivedAt: now,
        processedAt: now,
      });
      if (state.webhooks.length > 300) state.webhooks.length = 300;
      saveCommerceState(state);

      return res.status(200).json({ ok: true, eventType, processingStatus });
    }
  );
}

export function registerPhase5Routes(app: Express, deps: Phase5RouteDeps): void {
  // ---------------------------------------------------------------------------
  // 1. SERVER-VALIDATED QUOTE & ORDER CREATION (integer paise, idempotent)
  // ---------------------------------------------------------------------------
  const quoteSchema = z.object({
    productIds: z.array(z.string().min(1).max(120)).min(1).max(20),
    couponCode: z.string().max(40).optional(),
    customerEmail: z.string().email().max(160).optional(),
  });

  app.post('/api/checkout/quote', (req: Request, res: Response) => {
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid cart payload.' });

    const resolved = resolveAuthoritativeItems(parsed.data.productIds);
    if (!resolved.ok) return res.status(400).json({ ok: false, error: resolved.error });

    const state = loadCommerceState();
    const couponCode = parsed.data.couponCode?.trim().toUpperCase();
    const coupon = couponCode
      ? state.coupons.find((c) => c.code.toUpperCase() === couponCode) || null
      : null;

    const quote = computeServerQuote({
      items: resolved.items,
      coupon,
      couponCodeRequested: couponCode,
      customerEmail: parsed.data.customerEmail,
      redemptions: state.redemptions,
      gstEnabled: state.settings.gstEnabled,
      gstRatePercent: state.settings.gstRatePercent,
    });
    if (!quote.ok) return res.status(400).json({ ok: false, error: quote.error, quote });
    return res.json({ ok: true, quote });
  });

  const createOrderSchema = z.object({
    productIds: z.array(z.string().min(1).max(120)).min(1).max(20),
    couponCode: z.string().max(40).optional(),
    customerName: z.string().min(2).max(120),
    customerEmail: z.string().email().max(160),
    customerPhone: z.string().max(32).refine((value) => normalizeCheckoutPhone(value) !== null, "Valid 10-digit Indian mobile number required").transform((value) => normalizeCheckoutPhone(value)!),
    customerState: z.string().max(80).optional(),
    billingGstin: z.string().max(20).optional(),
    userId: z.string().max(120).optional(),
    isGuest: z.boolean().optional(),
    idempotencyKey: z.string().max(100).optional(),
    acceptedTerms: z.literal(true),
  });

  app.post('/api/checkout/create-order', async (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`order:${deps.getClientIp(req)}`, 25, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many order attempts. Please wait a minute.' });
    }
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please complete full name, email, mobile number, and accept terms.' });
    }

    const state = loadCommerceState();
    if (!state.settings.enabled) {
      return res.status(503).json({ ok: false, error: 'Payment gateway is temporarily disabled by the administrator.' });
    }

    // Idempotency protection: avoid duplicate accidental orders
    const idemKey = parsed.data.idempotencyKey?.trim();
    if (idemKey) {
      const existing = state.orders.find((o) => o.idempotencyKey === idemKey);
      if (existing) {
        return res.json({
          ok: true,
          deduplicated: true,
          freeOrder: existing.totalPaise === 0,
          orderId: existing.id,
          invoiceNumber: existing.invoiceNumber,
          razorpayOrderId: existing.razorpayOrderId,
          amountPaise: existing.totalPaise,
          currency: 'INR',
          mode: existing.paymentMode,
          status: existing.status,
        });
      }
    }

    const resolved = resolveAuthoritativeItems(parsed.data.productIds);
    if (!resolved.ok) return res.status(400).json({ ok: false, error: resolved.error });

    const couponCode = parsed.data.couponCode?.trim().toUpperCase();
    const coupon = couponCode
      ? state.coupons.find((c) => c.code.toUpperCase() === couponCode) || null
      : null;

    const quote = computeServerQuote({
      items: resolved.items,
      coupon,
      couponCodeRequested: couponCode,
      customerEmail: parsed.data.customerEmail,
      redemptions: state.redemptions,
      gstEnabled: state.settings.gstEnabled,
      gstRatePercent: state.settings.gstRatePercent,
    });
    if (!quote.ok) return res.status(400).json({ ok: false, error: quote.error });

    const now = new Date().toISOString();
    const seq = Math.floor(1000 + Math.random() * 8999);
    const orderId = `ORD-ND-${new Date().getFullYear()}-${seq}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const invoiceNumber = nextInvoiceNumber(state);
    const emailNorm = parsed.data.customerEmail.trim().toLowerCase();
    const userId = parsed.data.userId?.trim() || `guest:${emailNorm}`;
    const { keyId, keySecret, mode: envMode } = getRazorpayEnv();

    // Free zero-value order — separate validated workflow (bypasses Razorpay)
    if (quote.totalPaise === 0) {
      const freeOrder: CommerceOrder = {
        id: orderId,
        invoiceNumber,
        idempotencyKey: idemKey,
        userId,
        isGuest: Boolean(parsed.data.isGuest || !parsed.data.userId),
        customerName: parsed.data.customerName.trim(),
        customerEmail: emailNorm,
        customerPhone: parsed.data.customerPhone.trim(),
        customerState: parsed.data.customerState?.trim(),
        billingGstin: parsed.data.billingGstin?.trim() || undefined,
        items: quote.items,
        subtotalPaise: quote.subtotalPaise,
        discountPaise: quote.discountPaise,
        taxPaise: 0,
        taxRatePercent: 0,
        totalPaise: 0,
        refundedPaise: 0,
        currency: 'INR',
        appliedCoupon: quote.appliedCoupon,
        razorpayOrderId: 'FREE_ZERO_VALUE',
        paymentMethod: 'free_order',
        paymentMode: 'test',
        status: 'paid',
        fulfillmentStatus: 'processing',
        termsAcceptedAt: now,
        createdAt: now,
        updatedAt: now,
        paidAt: now,
      };
      state.orders.unshift(freeOrder);
      const fulfilled = fulfillPaidOrderIdempotent(state, freeOrder, {
        paymentId: 'FREE-ZERO-VALUE',
        method: 'free_order',
        actorEmail: emailNorm,
        reason: 'Validated zero-value order',
      });
      saveCommerceState(state);

      return res.status(201).json({
        ok: true,
        freeOrder: true,
        orderId: freeOrder.id,
        invoiceNumber: freeOrder.invoiceNumber,
        currency: 'INR',
        amountPaise: 0,
        mode: 'free',
        paymentStatus: 'captured',
        quote,
        invoice: fulfilled.invoice,
      });
    }

    // Paid order via official Razorpay REST API when server secrets are configured
    if (keyId && keySecret) {
      try {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: quote.totalPaise,
            currency: 'INR',
            receipt: orderId.slice(0, 40),
            notes: { store: 'NETDigital', customer: emailNorm },
          }),
        });
        const rzData = (await rzRes.json()) as { id?: string; error?: { description?: string } };
        if (!rzRes.ok || !rzData.id) {
          return res.status(502).json({ ok: false, error: rzData?.error?.description || 'Razorpay order creation failed.' });
        }

        const order: CommerceOrder = {
          id: orderId,
          invoiceNumber,
          idempotencyKey: idemKey,
          userId,
          isGuest: Boolean(parsed.data.isGuest || !parsed.data.userId),
          customerName: parsed.data.customerName.trim(),
          customerEmail: emailNorm,
          customerPhone: parsed.data.customerPhone.trim(),
          customerState: parsed.data.customerState?.trim(),
          billingGstin: parsed.data.billingGstin?.trim() || undefined,
          items: quote.items,
          subtotalPaise: quote.subtotalPaise,
          discountPaise: quote.discountPaise,
          taxPaise: quote.taxPaise,
          taxRatePercent: quote.taxRatePercent,
          totalPaise: quote.totalPaise,
          refundedPaise: 0,
          currency: 'INR',
          appliedCoupon: quote.appliedCoupon,
          razorpayOrderId: rzData.id,
          paymentMode: envMode,
          status: 'pending',
          fulfillmentStatus: 'pending',
          termsAcceptedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        state.orders.unshift(order);
        state.attempts.unshift({
          id: `patt-${crypto.randomBytes(4).toString('hex')}`,
          orderId,
          razorpayOrderId: rzData.id,
          amountPaise: quote.totalPaise,
          currency: 'INR',
          status: 'created',
          mode: envMode,
          createdAt: now,
          updatedAt: now,
        });
        recordNotification(state, {
          orderId,
          eventType: 'order_created',
          recipientEmail: emailNorm,
          channel: 'in_app',
          message: `Order ${orderId} created for ₹${(quote.totalPaise / 100).toFixed(2)}.`,
        });
        saveCommerceState(state);

        return res.status(201).json({
          ok: true,
          freeOrder: false,
          orderId,
          invoiceNumber,
          razorpayOrderId: rzData.id,
          razorpayKeyId: keyId, // Public Key ID only — NEVER keySecret!
          amountPaise: quote.totalPaise,
          currency: 'INR',
          mode: envMode,
          quote,
        });
      } catch {
        return res.status(502).json({ ok: false, error: 'Unable to reach Razorpay API.' });
      }
    }

    // Never simulate payments in live mode!
    if (deps.storeMode === 'live' || state.settings.mode === 'live') {
      return res.status(503).json({
        ok: false,
        error: 'Live payments require RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Cloudflare Worker secrets.',
      });
    }

    // Test/Demo fallback when Razorpay secrets are not yet provided
    const demoRzOrderId = `order_test_${crypto.randomBytes(5).toString('hex')}`;
    const order: CommerceOrder = {
      id: orderId,
      invoiceNumber,
      idempotencyKey: idemKey,
      userId,
      isGuest: Boolean(parsed.data.isGuest || !parsed.data.userId),
      customerName: parsed.data.customerName.trim(),
      customerEmail: emailNorm,
      customerPhone: parsed.data.customerPhone.trim(),
      customerState: parsed.data.customerState?.trim(),
      billingGstin: parsed.data.billingGstin?.trim() || undefined,
      items: quote.items,
      subtotalPaise: quote.subtotalPaise,
      discountPaise: quote.discountPaise,
      taxPaise: quote.taxPaise,
      taxRatePercent: quote.taxRatePercent,
      totalPaise: quote.totalPaise,
      refundedPaise: 0,
      currency: 'INR',
      appliedCoupon: quote.appliedCoupon,
      razorpayOrderId: demoRzOrderId,
      paymentMode: 'demo',
      status: 'pending',
      fulfillmentStatus: 'pending',
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    state.orders.unshift(order);
    state.attempts.unshift({
      id: `patt-${crypto.randomBytes(4).toString('hex')}`,
      orderId,
      razorpayOrderId: demoRzOrderId,
      amountPaise: quote.totalPaise,
      currency: 'INR',
      status: 'created',
      mode: 'demo',
      createdAt: now,
      updatedAt: now,
    });
    saveCommerceState(state);

    return res.status(201).json({
      ok: true,
      freeOrder: false,
      orderId,
      invoiceNumber,
      razorpayOrderId: demoRzOrderId,
      amountPaise: quote.totalPaise,
      currency: 'INR',
      mode: 'demo',
      quote,
    });
  });

  // ---------------------------------------------------------------------------
  // 2. SERVER-SIDE PAYMENT SIGNATURE VERIFICATION & IDEMPOTENT FULFILLMENT
  // ---------------------------------------------------------------------------
  const verifySchema = z.object({
    orderId: z.string().min(3).max(80),
    razorpayOrderId: z.string().max(120).optional(),
    razorpayPaymentId: z.string().max(120).optional(),
    razorpaySignature: z.string().max(240).optional(),
    demoOutcome: z.enum(['success', 'failed']).optional(),
  });

  app.post('/api/checkout/verify-payment', (req: Request, res: Response) => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid payment verification payload.' });

    const state = loadCommerceState();
    const order = state.orders.find((o) => o.id === parsed.data.orderId);
    if (!order) return res.status(404).json({ ok: false, error: 'Order not found on server.' });

    // Idempotent: if already paid/fulfilled, return existing confirmation without double-granting
    if (order.status === 'paid' && order.fulfillmentStatus === 'fulfilled') {
      const invoice = state.invoices.find((i) => i.orderId === order.id);
      return res.json({
        ok: true,
        alreadyVerified: true,
        paymentStatus: 'captured',
        orderId: order.id,
        invoiceNumber: order.invoiceNumber,
        razorpayPaymentId: order.razorpayPaymentId,
        invoice,
      });
    }

    // Isolated demo-mode test checkout (strictly blocked in live mode)
    if (order.paymentMode === 'demo' && deps.storeMode !== 'live' && state.settings.mode !== 'live') {
      if (parsed.data.demoOutcome === 'failed') {
        order.status = 'failed';
        order.updatedAt = new Date().toISOString();
        recordNotification(state, {
          orderId: order.id,
          eventType: 'payment_failed',
          recipientEmail: order.customerEmail,
          channel: 'in_app',
          message: `Demo test payment failed for ${order.id}.`,
        });
        saveCommerceState(state);
        return res.json({ ok: true, paymentStatus: 'failed', mode: 'demo', orderId: order.id });
      }
      const fakePid = `pay_demo_${Date.now()}`;
      const fulfilled = fulfillPaidOrderIdempotent(state, order, {
        paymentId: fakePid,
        method: 'demo_test',
        actorEmail: order.customerEmail,
        reason: 'Demo test payment simulation',
      });
      saveCommerceState(state);
      return res.json({
        ok: true,
        paymentStatus: 'captured',
        mode: 'demo',
        orderId: order.id,
        invoiceNumber: order.invoiceNumber,
        razorpayPaymentId: fakePid,
        invoice: fulfilled.invoice,
        pdfUnlocked: fulfilled.pdfUnlocked,
        examsUnlocked: fulfilled.examsUnlocked,
      });
    }

    // Strict real Razorpay HMAC-SHA256 verification using SERVER-STORED razorpayOrderId
    const { keySecret } = getRazorpayEnv();
    if (!keySecret || !parsed.data.razorpayPaymentId || !parsed.data.razorpaySignature) {
      return res.status(400).json({ ok: false, error: 'Missing payment verification signature or server secret.' });
    }
    if (parsed.data.razorpayOrderId && parsed.data.razorpayOrderId !== order.razorpayOrderId) {
      return res.status(400).json({ ok: false, error: 'Razorpay order ID mismatch.' });
    }

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${order.razorpayOrderId}|${parsed.data.razorpayPaymentId}`)
      .digest('hex');

    if (!safeEqualHex(parsed.data.razorpaySignature, expected)) {
      order.status = 'failed';
      order.updatedAt = new Date().toISOString();
      recordFinancialAudit(state, {
        orderId: order.id,
        actorEmail: order.customerEmail,
        action: 'SIGNATURE_VERIFICATION_FAILED',
        reason: 'HMAC mismatch on checkout verify-payment',
        amountPaise: order.totalPaise,
      });
      saveCommerceState(state);
      return res.status(401).json({ ok: false, error: 'Payment signature verification failed.' });
    }

    const fulfilled = fulfillPaidOrderIdempotent(state, order, {
      paymentId: parsed.data.razorpayPaymentId,
      method: 'razorpay',
      actorEmail: order.customerEmail,
      reason: 'Verified Razorpay HMAC signature',
    });
    saveCommerceState(state);

    return res.json({
      ok: true,
      paymentStatus: 'captured',
      mode: order.paymentMode,
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      razorpayPaymentId: parsed.data.razorpayPaymentId,
      invoice: fulfilled.invoice,
      pdfUnlocked: fulfilled.pdfUnlocked,
      examsUnlocked: fulfilled.examsUnlocked,
    });
  });

  // ---------------------------------------------------------------------------
  // 3. CUSTOMER ORDERS, INVOICES & GUEST PURCHASE RECOVERY
  // ---------------------------------------------------------------------------
  app.get('/api/orders/my', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = getCustomerIdentity(req);
    if (!id) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const state = loadCommerceState();
    const orders = state.orders.filter(
      (o) => o.userId === id.userId || (id.email && o.customerEmail.toLowerCase() === id.email)
    );
    const invoices = state.invoices.filter((i) => orders.some((o) => o.id === i.orderId));
    const refunds = state.refunds.filter((r) => orders.some((o) => o.id === r.orderId));
    return res.json({ ok: true, orders, invoices, refunds });
  });

  app.get('/api/orders/:orderId/invoice', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCommerceState();
    const order = state.orders.find((o) => o.id === req.params.orderId || o.invoiceNumber === req.params.orderId);
    if (!order) return res.status(404).json({ ok: false, error: 'Order not found.' });

    const id = getCustomerIdentity(req);
    const ownerMatch =
      id && (order.userId === id.userId || (id.email && order.customerEmail.toLowerCase() === id.email));

    if (!ownerMatch) {
      if (!(await deps.requireAdminPdfAccess(req, res))) return;
    }
    const invoice = state.invoices.find((i) => i.orderId === order.id);
    if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice has not been issued yet.' });
    return res.json({ ok: true, invoice, orderStatus: order.status });
  });

  // Guest checkout purchase recovery (matches verified orderId + email)
  app.post('/api/orders/guest-recovery', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`guest-rec:${deps.getClientIp(req)}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many recovery attempts. Please wait a minute.' });
    }
    const orderId = String(req.body?.orderId || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!orderId || !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Both Order ID and purchase Email Address are required.' });
    }
    const state = loadCommerceState();
    const order = state.orders.find(
      (o) =>
        (o.id.toLowerCase() === orderId.toLowerCase() || o.invoiceNumber.toLowerCase() === orderId.toLowerCase()) &&
        o.customerEmail.toLowerCase() === email
    );
    if (!order) {
      return res.status(404).json({ ok: false, error: 'No matching purchase found for that Order ID and email.' });
    }
    // Recover fulfillment if payment was captured but browser closed early
    if (order.status === 'paid' && order.fulfillmentStatus !== 'fulfilled') {
      fulfillPaidOrderIdempotent(state, order, { actorEmail: email, reason: 'Guest purchase recovery' });
      saveCommerceState(state);
    }
    const invoice = state.invoices.find((i) => i.orderId === order.id) || null;
    return res.json({
      ok: true,
      order: {
        id: order.id,
        invoiceNumber: order.invoiceNumber,
        status: order.status,
        fulfillmentStatus: order.fulfillmentStatus,
        totalPaise: order.totalPaise,
        items: order.items,
        createdAt: order.createdAt,
        paidAt: order.paidAt,
      },
      invoice,
    });
  });

  // ---------------------------------------------------------------------------
  // 4. SUPER ADMIN GATEWAY SETTINGS (NEVER returns or saves secret keys!)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/payments/settings', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const { keyId, keySecret, webhookSecret, mode } = getRazorpayEnv();
    const lastPaid = state.orders.find((o) => o.status === 'paid');
    return res.json({
      ok: true,
      settings: state.settings,
      secretsStatus: {
        publicKeyId: keyId ? `${keyId.slice(0, 10)}••••` : 'Not configured',
        keyIdConfigured: Boolean(keyId),
        keySecretConfigured: Boolean(keySecret),
        webhookSecretConfigured: Boolean(webhookSecret),
        envMode: mode,
        webhookUrl: `${deps.appUrl.replace(/\/$/, '')}/api/webhooks/razorpay`,
        manualSetupCommands: [
          'npx wrangler secret put RAZORPAY_KEY_ID',
          'npx wrangler secret put RAZORPAY_KEY_SECRET',
          'npx wrangler secret put RAZORPAY_WEBHOOK_SECRET',
        ],
      },
      lastSuccessfulTransaction: lastPaid
        ? { orderId: lastPaid.id, amountPaise: lastPaid.totalPaise, paidAt: lastPaid.paidAt, mode: lastPaid.paymentMode }
        : null,
      recentNotifications: state.notifications.slice(0, 20),
    });
  });

  app.put('/api/admin/payments/settings', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const b = req.body || {};
    if (typeof b.enabled === 'boolean') state.settings.enabled = b.enabled;
    // Prevent accidental live activation without server secrets!
    if (b.mode === 'live') {
      const { keyId, keySecret } = getRazorpayEnv();
      if (!keyId || !keySecret) {
        return res.status(400).json({
          ok: false,
          error: 'Cannot switch to Live Mode until RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are configured as server secrets.',
        });
      }
      state.settings.mode = 'live';
    } else if (b.mode === 'test') {
      state.settings.mode = 'test';
    }
    if (typeof b.merchantDisplayName === 'string' && b.merchantDisplayName.trim()) {
      state.settings.merchantDisplayName = b.merchantDisplayName.trim().slice(0, 120);
    }
    if (typeof b.merchantSupportEmail === 'string' && b.merchantSupportEmail.includes('@')) {
      state.settings.merchantSupportEmail = b.merchantSupportEmail.trim().slice(0, 120);
    }
    if (typeof b.merchantGstin === 'string') {
      state.settings.merchantGstin = b.merchantGstin.trim().toUpperCase().slice(0, 20);
    }
    if (typeof b.gstEnabled === 'boolean') state.settings.gstEnabled = b.gstEnabled;
    if (Number.isFinite(Number(b.gstRatePercent))) {
      state.settings.gstRatePercent = Math.max(0, Math.min(28, Number(b.gstRatePercent)));
    }
    if (typeof b.revokeAccessOnRefund === 'boolean') state.settings.revokeAccessOnRefund = b.revokeAccessOnRefund;
    recordFinancialAudit(state, {
      actorEmail: getActorEmail(req),
      action: 'GATEWAY_SETTINGS_UPDATED',
      reason: `enabled=${state.settings.enabled}, mode=${state.settings.mode}`,
    });
    saveCommerceState(state);
    return res.json({ ok: true, settings: state.settings });
  });

  app.post('/api/admin/payments/test-connection', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const { keyId, keySecret, mode } = getRazorpayEnv();
    if (!keyId || !keySecret) {
      return res.json({
        ok: false,
        configured: false,
        message: 'Razorpay credentials are not set in environment/Cloudflare secrets. Demo/test checkout simulator remains active.',
      });
    }
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const r = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        headers: { Authorization: `Basic ${authHeader}` },
      });
      if (r.ok) {
        return res.json({ ok: true, configured: true, mode, message: `Connected to Razorpay API (${mode} mode).` });
      }
      return res.json({ ok: false, configured: true, mode, message: `Razorpay API returned HTTP ${r.status}. Verify credentials.` });
    } catch {
      return res.json({ ok: false, configured: true, mode, message: 'Network error reaching api.razorpay.com.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. SUPER ADMIN ORDERS, RECONCILIATION, COMPLIMENTARY ACCESS & REFUNDS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/orders', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');

    let orders = state.orders;
    if (status !== 'all') orders = orders.filter((o) => o.status === status);
    if (search) {
      orders = orders.filter(
        (o) =>
          o.id.toLowerCase().includes(search) ||
          o.invoiceNumber.toLowerCase().includes(search) ||
          (o.razorpayPaymentId || '').toLowerCase().includes(search) ||
          o.customerEmail.toLowerCase().includes(search) ||
          o.customerName.toLowerCase().includes(search)
      );
    }
    return res.json({
      ok: true,
      orders,
      refunds: state.refunds,
      invoices: state.invoices,
      auditLogs: state.auditLogs.slice(0, 100),
    });
  });

  app.get('/api/admin/orders/export', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const header = 'order_id,invoice_number,payment_id,date,customer_name,customer_email,subtotal_inr,discount_inr,tax_inr,total_inr,refunded_inr,status,fulfillment_status,mode';
    const lines = state.orders.map((o) =>
      [
        escapeCsv(o.id), escapeCsv(o.invoiceNumber), escapeCsv(o.razorpayPaymentId || ''),
        escapeCsv(o.createdAt.slice(0, 10)), escapeCsv(o.customerName), escapeCsv(o.customerEmail),
        escapeCsv((o.subtotalPaise / 100).toFixed(2)), escapeCsv((o.discountPaise / 100).toFixed(2)),
        escapeCsv((o.taxPaise / 100).toFixed(2)), escapeCsv((o.totalPaise / 100).toFixed(2)),
        escapeCsv((o.refundedPaise / 100).toFixed(2)), escapeCsv(o.status), escapeCsv(o.fulfillmentStatus), escapeCsv(o.paymentMode),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="netdigital-orders.csv"');
    return res.send([header, ...lines].join('\n'));
  });

  // Authorized Verify Payment / Reconciliation (NEVER an unrestricted "Mark as Paid"!)
  app.post('/api/admin/orders/:orderId/reconcile', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 5) return res.status(400).json({ ok: false, error: 'Provide an audit reason for reconciliation.' });

    const state = loadCommerceState();
    const order = state.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ ok: false, error: 'Order not found.' });

    const { keyId, keySecret } = getRazorpayEnv();
    if (keyId && keySecret && order.razorpayPaymentId && !order.razorpayPaymentId.startsWith('pay_demo_')) {
      try {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const r = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(order.razorpayPaymentId)}`, {
          headers: { Authorization: `Basic ${authHeader}` },
        });
        const p = (await r.json()) as { status?: string; amount?: number; currency?: string; order_id?: string };
        if (!r.ok || p.status !== 'captured' || p.amount !== order.totalPaise || p.currency !== 'INR' || p.order_id !== order.razorpayOrderId) {
          recordFinancialAudit(state, {
            orderId: order.id,
            actorEmail: getActorEmail(req),
            action: 'RECONCILE_MISMATCH',
            reason,
            amountPaise: order.totalPaise,
          });
          saveCommerceState(state);
          return res.status(409).json({ ok: false, error: 'Razorpay payment status or amount does not confirm capture.' });
        }
      } catch {
        return res.status(502).json({ ok: false, error: 'Unable to query Razorpay API for reconciliation.' });
      }
    }

    if (order.status === 'paid' || order.status === 'partially_refunded') {
      const fulfilled = fulfillPaidOrderIdempotent(state, order, {
        actorEmail: getActorEmail(req),
        reason: `Reconciled: ${reason}`,
      });
      saveCommerceState(state);
      return res.json({ ok: true, reconciled: true, order, ...fulfilled });
    }

    return res.status(400).json({
      ok: false,
      error: 'Order is not captured. Unrestricted manual "Mark as Paid" is disabled — use Razorpay verification or audited complimentary access.',
    });
  });

  // Separate audited complimentary access grant
  app.post('/api/admin/orders/complimentary-grant', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const { userId, userEmail, productIds, reason } = req.body || {};
    if (!userId || !userEmail || !Array.isArray(productIds) || !reason || String(reason).trim().length < 5) {
      return res.status(400).json({ ok: false, error: 'userId, userEmail, productIds[], and audit reason (5+ chars) are required.' });
    }
    const resolved = resolveAuthoritativeItems(productIds);
    if (!resolved.ok) return res.status(400).json({ ok: false, error: resolved.error });

    const state = loadCommerceState();
    const now = new Date().toISOString();
    const order: CommerceOrder = {
      id: `COMP-ND-${Date.now().toString(36).toUpperCase()}`,
      invoiceNumber: nextInvoiceNumber(state),
      userId: String(userId),
      isGuest: false,
      customerName: String(userEmail).split('@')[0],
      customerEmail: String(userEmail).trim().toLowerCase(),
      customerPhone: 'N/A',
      items: resolved.items.map((it) => ({ ...it, unitPricePaise: 0 })),
      subtotalPaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      taxRatePercent: 0,
      totalPaise: 0,
      refundedPaise: 0,
      currency: 'INR',
      razorpayOrderId: 'COMPLIMENTARY_GRANT',
      paymentMethod: 'complimentary_admin',
      paymentMode: 'test',
      status: 'paid',
      fulfillmentStatus: 'processing',
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
      paidAt: now,
    };
    state.orders.unshift(order);
    const fulfilled = fulfillPaidOrderIdempotent(state, order, {
      actorEmail: getActorEmail(req),
      reason: `COMPLIMENTARY GRANT: ${reason}`,
    });
    saveCommerceState(state);
    return res.status(201).json({ ok: true, order, ...fulfilled });
  });

  // Authorized full or partial refund (NEVER executes real refund in demo/test mode without explicit live keys)
  app.post('/api/admin/orders/:orderId/refund', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const order = state.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ ok: false, error: 'Order not found.' });
    if (order.status !== 'paid' && order.status !== 'partially_refunded') {
      return res.status(400).json({ ok: false, error: 'Only paid or partially refunded orders can be refunded.' });
    }

    const reason = String(req.body?.reason || '').trim();
    const amountPaise = Math.round(Number(req.body?.amountPaise ?? order.totalPaise - order.refundedPaise));
    const revokeAccess = req.body?.revokeAccess !== false && state.settings.revokeAccessOnRefund;
    const maxRefundable = order.totalPaise - order.refundedPaise;

    if (reason.length < 5) return res.status(400).json({ ok: false, error: 'Provide a clear refund reason.' });
    if (amountPaise <= 0 || amountPaise > maxRefundable) {
      return res.status(400).json({ ok: false, error: `Refund amount must be between ₹0.01 and ₹${(maxRefundable / 100).toFixed(2)}.` });
    }

    const now = new Date().toISOString();
    let rzpRefundId = `rfnd_test_${crypto.randomBytes(4).toString('hex')}`;
    let refundStatus: RefundRecord['status'] = 'processed';

    const { keyId, keySecret } = getRazorpayEnv();
    if (order.paymentMode === 'live' && keyId && keySecret && order.razorpayPaymentId) {
      return res.status(403).json({
        ok: false,
        error: 'Live Razorpay refunds are blocked during testing phase. Switch to test mode or execute manually in Razorpay Dashboard.',
      });
    }

    const refund: RefundRecord = {
      id: `rfnd-${crypto.randomBytes(4).toString('hex')}`,
      orderId: order.id,
      razorpayPaymentId: order.razorpayPaymentId,
      razorpayRefundId: rzpRefundId,
      amountPaise,
      reason,
      status: refundStatus,
      revokeAccess,
      initiatedByEmail: getActorEmail(req),
      mode: order.paymentMode,
      createdAt: now,
      updatedAt: now,
    };
    state.refunds.unshift(refund);
    order.refundedPaise += amountPaise;
    order.status = order.refundedPaise >= order.totalPaise ? 'refunded' : 'partially_refunded';
    order.updatedAt = now;

    if (revokeAccess) {
      revokeEntitlementsForOrder(order.id, `Refunded: ${reason}`);
      order.fulfillmentStatus = 'revoked';
    }
    const inv = state.invoices.find((i) => i.orderId === order.id);
    if (inv) inv.status = order.status === 'refunded' ? 'refunded' : 'partially_refunded';

    recordFinancialAudit(state, {
      orderId: order.id,
      actorEmail: getActorEmail(req),
      action: order.status === 'refunded' ? 'REFUND_FULL' : 'REFUND_PARTIAL',
      reason,
      amountPaise,
    });
    recordNotification(state, {
      orderId: order.id,
      eventType: 'refund_completed',
      recipientEmail: order.customerEmail,
      channel: 'in_app',
      message: `Refund of ₹${(amountPaise / 100).toFixed(2)} recorded for ${order.id}.`,
    });
    saveCommerceState(state);
    return res.status(201).json({ ok: true, refund, order });
  });

  // ---------------------------------------------------------------------------
  // 6. COUPONS, WEBHOOK HISTORY, FULFILLMENT RETRY & REAL REVENUE ANALYTICS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/coupons', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    return res.json({ ok: true, coupons: state.coupons, redemptions: state.redemptions.slice(0, 100) });
  });

  app.post('/api/admin/coupons', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) return res.status(400).json({ ok: false, error: 'Coupon code must be at least 3 alphanumeric characters.' });
    const state = loadCommerceState();
    if (state.coupons.some((c) => c.code.toUpperCase() === code)) {
      return res.status(409).json({ ok: false, error: `Coupon "${code}" already exists.` });
    }
    const now = new Date().toISOString();
    const coupon: ManagedCouponRecord = {
      id: `cpn-${crypto.randomBytes(4).toString('hex')}`,
      code,
      description: String(b.description || '').trim(),
      type: b.type === 'fixed' ? 'fixed' : 'percentage',
      value: Math.max(1, Math.round(Number(b.value || 10))),
      minOrderPaise: Math.max(0, Math.round(Number(b.minOrderPaise || 0))),
      maxDiscountPaise: b.maxDiscountPaise !== undefined && b.maxDiscountPaise !== null && b.maxDiscountPaise !== '' ? Math.max(0, Math.round(Number(b.maxDiscountPaise))) : null,
      eligibleProductIds: Array.isArray(b.eligibleProductIds) ? b.eligibleProductIds.map(String) : [],
      eligibleCategoryIds: Array.isArray(b.eligibleCategoryIds) ? b.eligibleCategoryIds.map(String) : [],
      maxUses: Math.max(1, Math.round(Number(b.maxUses || 100))),
      usedCount: 0,
      perCustomerLimit: Math.max(1, Math.round(Number(b.perCustomerLimit || 1))),
      startsAt: b.startsAt || null,
      expiresAt: b.expiresAt || null,
      active: b.active !== false,
      createdAt: now,
      updatedAt: now,
    };
    state.coupons.unshift(coupon);
    saveCommerceState(state);
    return res.status(201).json({ ok: true, coupon });
  });

  app.post('/api/admin/coupons/:id/toggle', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const c = state.coupons.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ ok: false, error: 'Coupon not found.' });
    c.active = !c.active;
    c.updatedAt = new Date().toISOString();
    saveCommerceState(state);
    return res.json({ ok: true, coupon: c });
  });

  app.get('/api/admin/webhooks/events', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    return res.json({ ok: true, events: state.webhooks.slice(0, 150) });
  });

  app.get('/api/admin/fulfillment/jobs', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    return res.json({ ok: true, jobs: state.fulfillmentJobs.slice(0, 150) });
  });

  app.post('/api/admin/fulfillment/jobs/:id/retry', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const job = state.fulfillmentJobs.find((j) => j.id === req.params.id);
    if (!job) return res.status(404).json({ ok: false, error: 'Fulfillment job not found.' });
    const order = state.orders.find((o) => o.id === job.orderId);
    if (!order || order.status !== 'paid') return res.status(400).json({ ok: false, error: 'Order is not paid.' });
    const result = fulfillPaidOrderIdempotent(state, order, { actorEmail: getActorEmail(req), reason: 'Manual fulfillment retry' });
    saveCommerceState(state);
    return res.json({ ok: true, ...result });
  });

  app.get('/api/admin/revenue/analytics', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCommerceState();
    const fromDate = String(req.query.from || '').trim();
    const toDate = String(req.query.to || '').trim();

    const filteredOrders = state.orders.filter((o) => {
      const dt = (o.paidAt || o.createdAt).slice(0, 10);
      if (fromDate && dt < fromDate) return false;
      if (toDate && dt > toDate) return false;
      return true;
    });
    const filteredRefunds = state.refunds.filter((r) => {
      const dt = r.createdAt.slice(0, 10);
      if (fromDate && dt < fromDate) return false;
      if (toDate && dt > toDate) return false;
      return true;
    });
    const analytics = computeRevenueAnalytics(filteredOrders, filteredRefunds);
    return res.json({ ok: true, analytics });
  });

  // Preserve unused OrderStatus export typing if referenced later
  void (0 as unknown as OrderStatus);
}
