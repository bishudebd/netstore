/**
 * NEToday Digital Store — Cloudflare Workers Production Entry Point
 * Managed by BorokFy Technologies (https://store.netoday.in)
 *
 * Uses pure Fetch API + Web Crypto API + Supabase PostgreSQL/Storage/Auth +
 * Razorpay REST API + Gemini Interactions API + Cloudflare Cron Triggers.
 * Zero local filesystem persistence. Zero heavy PDF rendering in free Workers.
 */

import { SERVER_CATALOG, calculateServerTotals } from '../src/server/pricing.ts';
import { isPreviewHost, isRouteGone, parsePathToRoute, resolveRedirect } from '../src/shared/routes.ts';
import {
  generateRobotsTxt,
  generateSitemapIndexXml,
  generateSubSitemapXml,
  type SeoCatalogSource,
  type SeoSitemapKind,
} from '../src/shared/seo.ts';
import { INITIAL_MOCK_TESTS } from '../src/data/mockTests.ts';
import { buildCspPolicy } from '../src/shared/securityHardening.ts';
import { SEO_CATEGORIES, SEO_PRODUCTS, SEO_FAQS, type SeoCategory, type SeoProduct } from '../src/shared/seoCatalog.ts';
import { renderGoneHtml, renderSsrHtml } from '../src/shared/ssrRenderer.ts';
import {
  formatFileSize,
  hasPdfMagicBytes,
  maskExternalPdfUrl,
  MAX_PDF_UPLOAD_BYTES,
  sanitizePdfFileName,
  sanitizeProductId,
  validateExternalPdfUrl,
} from '../src/shared/pdfSource.ts';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_MATRIX,
  DEFAULT_SITE_CONFIG,
  parseMockQuestionsCsv,
  validateSiteConfig,
  type SiteConfig,
} from '../src/shared/siteBuilder.ts';
import {
  generateOrderId,
  timingSafeEqualStr,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './crypto.ts';
import {
  createSignedDownloadUrl,
  createSignedUploadUrl,
  isStaffRole,
  isSupabaseConfigured,
  supabaseRest,
  supabaseRpc,
  verifySupabaseUser,
} from './supabase.ts';
import type { Env, WorkerExecutionContext, WorkerScheduledController } from './types.ts';

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Content-Security-Policy-Report-Only': buildCspPolicy(false),
      'Cache-Control': 'no-store, private',
      ...(extraHeaders || {}),
    },
  });
}

function productionStore(env: Env): boolean {
  return (env.STORE_MODE || 'demo').toLowerCase() === 'live';
}

function getDiagnostics(env: Env) {
  const errors: string[] = [];
  const storeMode = (env.STORE_MODE || 'demo').toLowerCase();
  const rzpMode = (env.RAZORPAY_MODE || 'test').toLowerCase();

  if (!env.SUPABASE_URL) errors.push('SUPABASE_URL secret is not set.');
  if (!env.SUPABASE_PUBLISHABLE_KEY) errors.push('SUPABASE_PUBLISHABLE_KEY secret is not set.');
  if (!env.SUPABASE_SERVICE_ROLE_KEY) errors.push('SUPABASE_SERVICE_ROLE_KEY secret is not set.');
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    errors.push('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are required for real payments.');
  }
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    errors.push('RAZORPAY_WEBHOOK_SECRET is required to verify https://store.netoday.in/api/webhooks/razorpay.');
  }
  if (!env.GEMINI_API_KEY) errors.push('GEMINI_API_KEY secret is not set (AI Studio & Support).');
  if (!env.CRON_SECRET) errors.push('CRON_SECRET secret is not set (protects manual cron triggers).');
  if (storeMode === 'live') {
    errors.push('Storefront is live; checkout is disabled until payment and fulfillment integration is verified.');
  }

  return {
    runtime: 'cloudflare-workers',
    storeMode,
    checkoutEnabled: !productionStore(env),
    razorpayMode: rzpMode,
    supabaseConfigured: isSupabaseConfigured(env),
    supabasePublishableSet: Boolean(env.SUPABASE_PUBLISHABLE_KEY),
    razorpayConfigured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
    webhookSecretConfigured: Boolean(env.RAZORPAY_WEBHOOK_SECRET),
    geminiConfigured: Boolean(env.GEMINI_API_KEY),
    emailConfigured: Boolean((env.EMAIL_PROVIDER_API_KEY || env.RESEND_API_KEY) && env.EMAIL_FROM),
    resendConfigured: Boolean(env.RESEND_API_KEY),
    r2Bound: Boolean(env.PDF_BUCKET),
    turnstileConfigured: Boolean(env.TURNSTILE_SECRET_KEY && env.PUBLIC_TURNSTILE_SITE_KEY),
    ga4Configured: Boolean(env.PUBLIC_GA_MEASUREMENT_ID),
    gscConfigured: Boolean(env.VITE_GSC_VERIFICATION),
    cronProtected: Boolean(env.CRON_SECRET),
    privateBucket: env.SUPABASE_PRIVATE_BUCKET || 'paid-pdfs',
    webhookUrl: `${(env.SITE_URL || env.APP_URL || 'https://store.netoday.in').replace(/\/$/, '')}/api/webhooks/razorpay`,
    cronSchedules: ['0 18 * * * (Daily Report 23:30 IST)', '*/30 * * * * (Reconcile & Email)', '0 * * * * (Health)'],
    errors,
  };
}

async function handleRazorpayWebhook(request: Request, env: Env): Promise<Response> {
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    return json({ ok: false, error: 'RAZORPAY_WEBHOOK_SECRET not configured.' }, 503);
  }
  const signature = request.headers.get('x-razorpay-signature') || '';
  const eventId = request.headers.get('x-razorpay-event-id') || '';
  const rawBody = await request.text();

  if (!signature || !rawBody) {
    return json({ ok: false, error: 'Missing signature or raw body.' }, 400);
  }

  const valid = await verifyRazorpayWebhookSignature(env.RAZORPAY_WEBHOOK_SECRET, rawBody, signature);
  if (!valid) {
    return json({ ok: false, error: 'Invalid webhook signature.' }, 401);
  }

  let parsed: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          method?: string;
          status?: string;
          notes?: { order_id?: string };
        };
      };
      order?: {
        entity?: {
          id?: string;
          amount_paid?: number;
          currency?: string;
          notes?: { order_id?: string };
        };
      };
      refund?: {
        entity?: {
          id?: string;
          payment_id?: string;
          amount?: number;
          status?: string;
        };
      };
    };
  };
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: 'Malformed JSON webhook body.' }, 400);
  }

  const eventType = parsed.event || 'unknown';
  const payment = parsed.payload?.payment?.entity;
  const orderEntity = parsed.payload?.order?.entity;
  const refundEntity = parsed.payload?.refund?.entity;

  // Idempotent event insert in Supabase
  if (isSupabaseConfigured(env) && eventId) {
    const existing = await supabaseRest<{ event_id: string; processed: boolean }[]>(
      env,
      `payment_events?event_id=eq.${encodeURIComponent(eventId)}&select=event_id,processed&limit=1`
    );
    if (existing.ok && existing.data && existing.data.length > 0 && existing.data[0].processed) {
      return json({ ok: true, duplicate: true });
    }
    await supabaseRest(env, 'payment_events', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({
        event_id: eventId,
        event_type: eventType,
        razorpay_order_id: payment?.order_id || orderEntity?.id || null,
        razorpay_payment_id: payment?.id || refundEntity?.payment_id || null,
        payload: parsed,
        processed: false,
      }),
    });
  }

  if (
    (eventType === 'payment.captured' || eventType === 'order.paid') &&
    (payment?.order_id || orderEntity?.id)
  ) {
    const rzpOrderId = payment?.order_id || orderEntity?.id || '';
    const rzpPaymentId = payment?.id || '';
    const amountPaise = typeof payment?.amount === 'number' ? payment.amount : orderEntity?.amount_paid;
    const currency = payment?.currency || orderEntity?.currency || 'INR';
    const internalOrderId = payment?.notes?.order_id || orderEntity?.notes?.order_id;
    if (isSupabaseConfigured(env) && internalOrderId && rzpPaymentId && typeof amountPaise === 'number' && currency === 'INR') {
      const rpc = await supabaseRpc<{ ok: boolean; error?: string }>(env, 'confirm_captured_payment', {
        p_order_id: internalOrderId,
        p_razorpay_order_id: rzpOrderId,
        p_razorpay_payment_id: rzpPaymentId,
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_method: payment?.method || 'razorpay',
      });
      if (!rpc.ok || !rpc.data?.ok) {
        return json({ ok: false, error: rpc.data?.error || rpc.error || 'Confirmation failed.' }, 409);
      }
      if (eventId) {
        await supabaseRest(env, `payment_events?event_id=eq.${encodeURIComponent(eventId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ processed: true, processed_at: new Date().toISOString() }),
        });
      }
    }
  } else if (eventType === 'payment.failed' && payment?.order_id && isSupabaseConfigured(env)) {
    // Out-of-order guard: only mark pending orders as failed, never downgrade paid orders
    await supabaseRest(
      env,
      `orders?razorpay_order_id=eq.${encodeURIComponent(payment.order_id)}&status=eq.pending`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'failed', updated_at: new Date().toISOString() }),
      }
    );
    if (eventId) {
      await supabaseRest(env, `payment_events?event_id=eq.${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ processed: true, processed_at: new Date().toISOString() }),
      });
    }
  } else if ((eventType === 'refund.processed' || eventType === 'refund.failed') && refundEntity?.id && isSupabaseConfigured(env)) {
    const newStatus = eventType === 'refund.processed' ? 'processed' : 'failed';
    await supabaseRest(
      env,
      `refunds?razorpay_refund_id=eq.${encodeURIComponent(refundEntity.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus, updated_at: new Date().toISOString() }),
      }
    );
    if (eventId) {
      await supabaseRest(env, `payment_events?event_id=eq.${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ processed: true, processed_at: new Date().toISOString() }),
      });
    }
  }

  return json({ ok: true, received: eventType });
}

async function handleApiRequest(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Health & Diagnostics
  if (path === '/api/health' && method === 'GET') {
    let dbOk = false;
    if (isSupabaseConfigured(env)) {
      const ping = await supabaseRest(env, 'public_settings?select=id&limit=1');
      dbOk = ping.ok;
    }
    return json({
      ok: true,
      service: 'NEToday Digital Store (Cloudflare Worker)',
      runtime: 'cloudflare-workers',
      mode: env.STORE_MODE || 'demo',
      supabaseReachable: dbOk,
      timestamp: new Date().toISOString(),
    });
  }

  if (path === '/api/integrations/status' && method === 'GET') {
    return json(getDiagnostics(env));
  }

  // Auth identity verification
  if (path === '/api/auth/me' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user) return json({ ok: false, error: 'Unauthorized' }, 401);
    return json({ ok: true, user });
  }

  // The production storefront must never simulate checkout or use the demo pricing table.
  if (productionStore(env) && method === 'POST' && path.startsWith('/api/checkout/')) {
    return json({ ok: false, error: 'Online checkout is temporarily unavailable.' }, 503);
  }

  // Public catalogue reads (selective columns, pagination, optional category/search filter, short public edge cache)
  if (path === '/api/products' && method === 'GET') {
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 12;
    const rawOffset = Number.parseInt(url.searchParams.get('offset') || '0', 10);
    const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
    const category = (url.searchParams.get('category') || '').trim().toLowerCase().replace(/[^a-z0-9\-]/g, '');
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80).replace(/[,()%*\\]/g, ' ');
    const hasAuth = Boolean(request.headers.get('authorization'));
    const cacheHeaders: Record<string, string> = hasAuth
      ? { 'Cache-Control': 'no-store, private' }
      : { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' };

    if (isSupabaseConfigured(env)) {
      const selectCols =
        'id,title,slug,category_id,subcategory,short_description,full_description,regular_price_paise,discounted_price_paise,cover_image,cover_theme,file_format,file_size,pages,language,author,version,tags,featured,bestseller,is_bundle,is_free,created_at,updated_at,seo_title,meta_description,download_limit,access_duration_days,status,table_of_contents,sample_preview_note';
      const filters = ['status=eq.published', 'deleted_at=is.null', `select=${selectCols}`, 'order=created_at.desc', `limit=${limit}`, `offset=${offset}`];
      if (category) filters.push(`category_id=eq.${encodeURIComponent(category)}`);
      if (q) filters.push(`title=ilike.*${encodeURIComponent(q)}*`);

      const res = await supabaseRest<Record<string, unknown>[]>(env, `products?${filters.join('&')}`);
      if (res.ok && res.data) {
        return json(
          {
            ok: true,
            products: res.data.map((p) => ({
              id: p.id, title: p.title, slug: p.slug, categoryId: p.category_id,
              subcategory: p.subcategory ?? undefined, shortDescription: p.short_description || '',
              fullDescription: p.full_description || '', regularPricePaise: Number(p.regular_price_paise),
              discountedPricePaise: Number(p.discounted_price_paise), coverImage: p.cover_image || '',
              coverTheme: p.cover_theme || 'royal', fileFormat: p.file_format || 'PDF',
              fileSize: p.file_size || '', pages: Number(p.pages || 0), language: p.language || 'English',
              author: p.author || 'NEToday Editorial Team', version: p.version || '1.0',
              lastUpdated: String(p.updated_at || p.created_at || '').slice(0, 10),
              tags: Array.isArray(p.tags) ? p.tags : [], seoTitle: p.seo_title || p.title,
              metaDescription: p.meta_description || p.short_description || '',
              downloadLimit: Number(p.download_limit || 5), accessDurationDays: Number(p.access_duration_days || 365),
              featured: Boolean(p.featured), bestseller: Boolean(p.bestseller), isBundle: Boolean(p.is_bundle),
              isFree: Boolean(p.is_free), status: 'published',
              tableOfContents: Array.isArray(p.table_of_contents) ? p.table_of_contents : [],
              samplePreviewNote: p.sample_preview_note || '',
            })),
            pagination: { limit, offset, hasMore: res.data.length === limit },
            source: 'supabase',
          },
          200,
          cacheHeaders
        );
      }
    }

    if (productionStore(env)) {
      return json({ ok: false, products: [], source: 'unavailable', error: 'Catalogue is temporarily unavailable.' }, 503);
    }

    let items = SERVER_CATALOG;
    if (category) items = items.filter((p) => p.category.toLowerCase() === category);
    if (q) {
      const lower = q.toLowerCase();
      items = items.filter((p) => p.title.toLowerCase().includes(lower) || p.id.toLowerCase().includes(lower));
    }
    const paged = items.slice(offset, offset + limit);
    return json(
      {
        ok: true,
        products: paged,
        pagination: { limit, offset, total: items.length, hasMore: offset + paged.length < items.length },
        source: 'sample',
      },
      200,
      cacheHeaders
    );
  }

  // Checkout quote (strict server-side integer paise calculation)
  if (path === '/api/checkout/quote' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as {
      productIds?: string[];
      couponCode?: string;
      gstEnabled?: boolean;
      gstRatePercent?: number;
    } | null;
    if (!body?.productIds || !Array.isArray(body.productIds) || body.productIds.length === 0) {
      return json({ ok: false, error: 'Invalid productIds.' }, 400);
    }
    const quote = calculateServerTotals(
      body.productIds,
      body.couponCode,
      Boolean(body.gstEnabled),
      Number(body.gstRatePercent || 0)
    );
    if (quote.error) return json({ ok: false, error: quote.error, quote }, 400);
    return json({ ok: true, quote });
  }

  // Create order & Razorpay order
  if (path === '/api/checkout/create-order' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as {
      productIds?: string[];
      couponCode?: string;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      customerState?: string;
      acceptedTerms?: boolean;
    } | null;

    if (!body?.productIds?.length || !body.customerName || !body.customerEmail || body.acceptedTerms !== true) {
      return json({ ok: false, error: 'Complete required billing fields and accept terms.' }, 400);
    }

    const quote = calculateServerTotals(body.productIds, body.couponCode);
    if (quote.error) return json({ ok: false, error: quote.error }, 400);

    const user = await verifySupabaseUser(request, env);
    const orderId = generateOrderId();
    const invoiceNumber = orderId.replace('ORD-', 'INV-');
    const storeMode = (env.STORE_MODE || 'demo').toLowerCase();

    if (quote.totalPaise === 0) {
      if (isSupabaseConfigured(env)) {
        await supabaseRest(env, 'orders', {
          method: 'POST',
          body: JSON.stringify({
            id: orderId,
            invoice_number: invoiceNumber,
            user_id: user?.id || null,
            customer_name: body.customerName,
            customer_email: body.customerEmail,
            subtotal_paise: 0,
            discount_paise: 0,
            tax_paise: 0,
            total_paise: 0,
            currency: 'INR',
            payment_status: 'captured',
            payment_method: 'Free Order',
            mode: storeMode,
          }),
        });
      }
      return json({ ok: true, freeOrder: true, orderId, invoiceNumber, currency: 'INR', mode: storeMode, quote });
    }

    if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
      const auth = btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
      const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: quote.totalPaise,
          currency: 'INR',
          receipt: orderId,
          notes: { order_id: orderId, customer_email: body.customerEmail },
        }),
      });
      const rzData = (await rzRes.json()) as { id?: string; error?: { description?: string } };
      if (!rzRes.ok || !rzData.id) {
        return json({ ok: false, error: rzData.error?.description || 'Razorpay order creation failed.' }, 502);
      }

      if (isSupabaseConfigured(env)) {
        await supabaseRest(env, 'orders', {
          method: 'POST',
          body: JSON.stringify({
            id: orderId,
            invoice_number: invoiceNumber,
            user_id: user?.id || null,
            customer_name: body.customerName,
            customer_email: body.customerEmail,
            customer_phone: body.customerPhone || null,
            customer_state: body.customerState || null,
            coupon_code: quote.appliedCoupon || null,
            subtotal_paise: quote.subtotalPaise,
            discount_paise: quote.discountPaise,
            tax_paise: quote.taxPaise,
            total_paise: quote.totalPaise,
            currency: 'INR',
            payment_status: 'pending',
            razorpay_order_id: rzData.id,
            mode: (env.RAZORPAY_MODE || 'test').toLowerCase(),
          }),
        });
      }

      return json({
        ok: true,
        freeOrder: false,
        orderId,
        invoiceNumber,
        razorpayOrderId: rzData.id,
        razorpayKeyId: env.RAZORPAY_KEY_ID,
        amountPaise: quote.totalPaise,
        currency: 'INR',
        mode: (env.RAZORPAY_MODE || 'test').toLowerCase(),
        quote,
      });
    }

    if (storeMode === 'live') {
      return json({ ok: false, error: 'Razorpay credentials are required when STORE_MODE=live.' }, 503);
    }

    return json({
      ok: true,
      freeOrder: false,
      orderId,
      invoiceNumber,
      razorpayOrderId: `order_demo_${Date.now()}`,
      amountPaise: quote.totalPaise,
      currency: 'INR',
      mode: 'demo',
      quote,
    });
  }

  // Verify Razorpay payment signature using Web Crypto
  if (path === '/api/checkout/verify-payment' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as {
      orderId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      amountPaise?: number;
      demoOutcome?: 'success' | 'failed';
    } | null;

    if (!body?.orderId) return json({ ok: false, error: 'Missing orderId.' }, 400);

    const storeMode = (env.STORE_MODE || 'demo').toLowerCase();
    if (storeMode !== 'live' && body.demoOutcome) {
      return json({
        ok: true,
        paymentStatus: body.demoOutcome === 'success' ? 'captured' : 'failed',
        mode: 'demo',
        orderId: body.orderId,
      });
    }

    if (!env.RAZORPAY_KEY_SECRET || !body.razorpayOrderId || !body.razorpayPaymentId || !body.razorpaySignature) {
      return json({ ok: false, error: 'Missing Razorpay signature verification fields.' }, 400);
    }

    const valid = await verifyRazorpayPaymentSignature(
      env.RAZORPAY_KEY_SECRET,
      body.razorpayOrderId,
      body.razorpayPaymentId,
      body.razorpaySignature
    );
    if (!valid) return json({ ok: false, error: 'Invalid payment signature.' }, 401);

    if (isSupabaseConfigured(env)) {
      const rpc = await supabaseRpc<{ ok: boolean; error?: string }>(env, 'confirm_captured_payment', {
        p_order_id: body.orderId,
        p_razorpay_order_id: body.razorpayOrderId,
        p_razorpay_payment_id: body.razorpayPaymentId,
        p_amount_paise: body.amountPaise || 0,
        p_currency: 'INR',
        p_method: 'razorpay',
      });
      if (!rpc.ok || !rpc.data?.ok) {
        return json({ ok: false, error: rpc.data?.error || 'Could not confirm order atomically.' }, 409);
      }
    }

    return json({
      ok: true,
      paymentStatus: 'captured',
      orderId: body.orderId,
      razorpayPaymentId: body.razorpayPaymentId,
    });
  }

  // Raw-body Razorpay webhook verification
  if (path === '/api/webhooks/razorpay' && method === 'POST') {
    return handleRazorpayWebhook(request, env);
  }

  // Staff-gated Orders listing (Supabase parity)
  if (path === '/api/admin/orders' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: true, orders: [], refunds: [], invoices: [], auditLogs: [] });
    }
    const status = url.searchParams.get('status') || 'all';
    const filter = status !== 'all' ? `&status=eq.${encodeURIComponent(status)}` : '';
    const ordersRes = await supabaseRest<Record<string, unknown>[]>(
      env,
      `orders?select=*${filter}&order=created_at.desc&limit=200`
    );
    const refundsRes = await supabaseRest<Record<string, unknown>[]>(
      env,
      'refunds?select=*&order=created_at.desc&limit=100'
    );
    return json({
      ok: true,
      orders: ordersRes.data || [],
      refunds: refundsRes.data || [],
      invoices: [],
      auditLogs: [],
    });
  }

  // Staff-gated Revenue Analytics (Supabase parity — real records only, no invented fees/settlements)
  if (path === '/api/admin/revenue/analytics' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({
        ok: true,
        analytics: {
          grossRevenuePaise: 0,
          discountTotalPaise: 0,
          taxTotalPaise: 0,
          refundedTotalPaise: 0,
          netRevenuePaise: 0,
          paidOrdersCount: 0,
          failedOrdersCount: 0,
          refundedOrdersCount: 0,
          averageOrderValuePaise: 0,
          gatewayFeesSynced: false,
          settlementsSynced: false,
          note: 'Connect Supabase to display live edge revenue analytics.',
        },
      });
    }
    const ordersRes = await supabaseRest<
      {
        status?: string;
        subtotal_paise?: number;
        discount_paise?: number;
        tax_paise?: number;
        total_paise?: number;
        refunded_paise?: number;
      }[]
    >(env, 'orders?select=status,subtotal_paise,discount_paise,tax_paise,total_paise,refunded_paise&limit=2000');
    const rows = ordersRes.data || [];
    const paid = rows.filter((r) => r.status === 'paid' || r.status === 'captured' || r.status === 'partially_refunded' || r.status === 'refunded');
    const gross = paid.reduce((s, r) => s + Number(r.total_paise || 0), 0);
    const discounts = paid.reduce((s, r) => s + Number(r.discount_paise || 0), 0);
    const tax = paid.reduce((s, r) => s + Number(r.tax_paise || 0), 0);
    const refunded = paid.reduce((s, r) => s + Number(r.refunded_paise || 0), 0);
    const failedCount = rows.filter((r) => r.status === 'failed').length;
    const refundedCount = rows.filter((r) => r.status === 'refunded' || r.status === 'partially_refunded').length;
    return json({
      ok: true,
      analytics: {
        grossRevenuePaise: gross,
        discountTotalPaise: discounts,
        taxTotalPaise: tax,
        refundedTotalPaise: refunded,
        netRevenuePaise: Math.max(0, gross - refunded),
        paidOrdersCount: paid.length,
        failedOrdersCount: failedCount,
        refundedOrdersCount: refundedCount,
        averageOrderValuePaise: paid.length > 0 ? Math.round(gross / paid.length) : 0,
        gatewayFeesSynced: false,
        settlementsSynced: false,
        note: 'Gateway fees and bank settlements are not auto-synced; reconcile against Razorpay Dashboard payouts.',
      },
    });
  }

  // Staff-gated Customers CRM listing (Supabase parity — paginated)
  if (path === '/api/admin/customers' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: true, customers: [], total: 0, page: 1, pageSize: 25 });
    }
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 25)));
    const offset = (page - 1) * pageSize;
    const status = url.searchParams.get('status') || 'all';
    const filter = status !== 'all' ? `&account_status=eq.${encodeURIComponent(status)}` : '';
    const rowsRes = await supabaseRest<Record<string, unknown>[]>(
      env,
      `customer_profiles?select=id,full_name,email,mobile_number,email_verified,mobile_verified,account_status,preferred_language,target_exam,last_login_at,created_at${filter}&order=created_at.desc&limit=${pageSize}&offset=${offset}`
    );
    return json({ ok: true, customers: rowsRes.data || [], total: (rowsRes.data || []).length, page, pageSize });
  }

  // Admin PDF source list & external HTTPS URL attachment (Supabase digital_files)
  if (path === '/api/admin/products/pdfs' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: true, pdfs: {} });
    }
    const res = await supabaseRest<
      {
        product_id: string;
        source_type?: string;
        external_url?: string | null;
        original_file_name?: string | null;
        storage_path: string;
        size_bytes: number;
        sha256_checksum?: string | null;
        created_at: string;
      }[]
    >(
      env,
      'digital_files?select=product_id,source_type,external_url,original_file_name,storage_path,size_bytes,sha256_checksum,created_at&order=created_at.desc&limit=500'
    );
    const pdfs: Record<string, unknown> = {};
    for (const row of res.data || []) {
      if (pdfs[row.product_id]) continue;
      const isUrl = row.source_type === 'url' && Boolean(row.external_url);
      const fileName = row.original_file_name || row.storage_path.split('/').pop() || 'edition.pdf';
      pdfs[row.product_id] = {
        productId: row.product_id,
        sourceType: isUrl ? 'url' : 'upload',
        fileName,
        sizeBytes: Number(row.size_bytes || 0),
        sizeLabel: isUrl ? 'External PDF' : formatFileSize(Number(row.size_bytes || 0)),
        displayLabel: isUrl && row.external_url ? maskExternalPdfUrl(row.external_url) : fileName,
        externalUrl: isUrl ? row.external_url || undefined : undefined,
        uploadedAt: row.created_at,
        sha256: row.sha256_checksum || undefined,
      };
    }
    return json({ ok: true, pdfs });
  }

  const adminPdfUrlMatch = path.match(/^\/api\/admin\/products\/([a-zA-Z0-9_-]+)\/pdf-url$/);
  if (adminPdfUrlMatch && method === 'POST') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    const productId = sanitizeProductId(adminPdfUrlMatch[1]);
    const body = (await request.json().catch(() => null)) as { url?: string; fileName?: string } | null;
    const check = validateExternalPdfUrl(body?.url || '');
    if (!productId || !check.ok || !check.normalizedUrl) {
      return json({ ok: false, error: check.error || 'Provide a valid https:// PDF URL.' }, 400);
    }
    const fileName = sanitizePdfFileName(body?.fileName || check.suggestedFileName || 'edition.pdf');
    if (isSupabaseConfigured(env)) {
      const storagePath = `external/${productId}/${Date.now()}-${crypto.randomUUID()}`;
      await supabaseRest(env, 'digital_files', {
        method: 'POST',
        body: JSON.stringify({
          product_id: productId,
          source_type: 'url',
          external_url: check.normalizedUrl,
          original_file_name: fileName,
          storage_bucket: 'external-link',
          storage_path: storagePath,
          mime_type: 'application/pdf',
          size_bytes: 0,
          uploaded_by: user.id,
        }),
      });
    }
    return json({
      ok: true,
      pdf: {
        productId,
        sourceType: 'url',
        fileName,
        sizeBytes: 0,
        sizeLabel: 'External PDF',
        displayLabel: maskExternalPdfUrl(check.normalizedUrl),
        externalUrl: check.normalizedUrl,
        uploadedAt: new Date().toISOString(),
      },
    });
  }

  const adminPdfDeleteMatch = path.match(/^\/api\/admin\/products\/([a-zA-Z0-9_-]+)\/pdf$/);
  if (adminPdfDeleteMatch && method === 'DELETE') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    const productId = sanitizeProductId(adminPdfDeleteMatch[1]);
    if (isSupabaseConfigured(env) && productId) {
      await supabaseRest(env, `digital_files?product_id=eq.${encodeURIComponent(productId)}`, {
        method: 'DELETE',
      });
    }
    return json({ ok: true, productId });
  }

  // Dynamic Website Builder & Appearance Config (Public edge-cached read)
  if (path === '/api/site/config' && method === 'GET') {
    if (isSupabaseConfigured(env)) {
      const [cfgRes, campRes] = await Promise.all([
        supabaseRest<{ value: SiteConfig }[]>(env, 'public_settings?id=eq.site_builder_v1&select=value&limit=1'),
        supabaseRest<unknown[]>(env, 'marketing_campaigns?enabled=eq.true&order=updated_at.desc&limit=20'),
      ]);
      const published = cfgRes.ok && cfgRes.data?.[0]?.value ? cfgRes.data[0].value : DEFAULT_SITE_CONFIG;
      return json(
        { ok: true, config: published, campaigns: campRes.ok && campRes.data ? campRes.data : [] },
        200,
        { 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300' }
      );
    }
    return json(
      { ok: true, config: DEFAULT_SITE_CONFIG, campaigns: [] },
      200,
      { 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300' }
    );
  }

  if (path === '/api/admin/site/config' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: true, published: DEFAULT_SITE_CONFIG, draft: DEFAULT_SITE_CONFIG, revisions: [] });
    }
    const [pubRes, revRes] = await Promise.all([
      supabaseRest<{ value: SiteConfig }[]>(env, 'public_settings?id=eq.site_builder_v1&select=value&limit=1'),
      supabaseRest<unknown[]>(env, 'site_config_revisions?order=revision_number.desc&limit=20'),
    ]);
    const published = pubRes.ok && pubRes.data?.[0]?.value ? pubRes.data[0].value : DEFAULT_SITE_CONFIG;
    return json({ ok: true, published, draft: published, revisions: revRes.ok && revRes.data ? revRes.data : [] });
  }

  if ((path === '/api/admin/site/draft' && method === 'PUT') || (path === '/api/admin/site/publish' && method === 'POST')) {
    const user = await verifySupabaseUser(request, env);
    const isPublish = path.endsWith('/publish');
    if (!user || !isStaffRole(user.role) || (isPublish && !['super_admin', 'admin'].includes(user.role))) {
      return json({ ok: false, error: 'Authorized admin role required.' }, 403);
    }
    const body = (await request.json().catch(() => null)) as { config?: unknown; label?: string } | null;
    const validation = validateSiteConfig(body?.config ?? body);
    if (!validation.ok) return json({ ok: false, error: validation.error }, 400);
    if (!isSupabaseConfigured(env)) {
      return json({ ok: false, error: 'Supabase PostgreSQL secrets are not configured on this Worker.' }, 503);
    }
    const now = new Date().toISOString();
    const rev = (validation.config.revision || 1) + (isPublish ? 1 : 0);
    const nextConfig: SiteConfig = { ...validation.config, revision: rev, updatedAt: now, updatedBy: user.email };

    if (isPublish) {
      await supabaseRest(env, 'public_settings', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ id: 'site_builder_v1', value: nextConfig, updated_at: now }),
      });
    }
    await supabaseRest(env, 'site_config_revisions', {
      method: 'POST',
      body: JSON.stringify({
        id: `rev-${rev}-${Date.now()}`,
        revision_number: rev,
        status: isPublish ? 'published' : 'draft',
        label: body?.label || (isPublish ? `Published v${rev}` : `Draft v${rev}`),
        config: nextConfig,
        created_by: user.id,
        created_by_email: user.email,
        published_at: isPublish ? now : null,
      }),
    });
    return json({ ok: true, [isPublish ? 'published' : 'draft']: nextConfig });
  }

  if (path === '/api/admin/rbac/matrix' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || user.role !== 'super_admin') {
      return json({ ok: false, error: 'Super Admin access required.' }, 403);
    }
    return json({ ok: true, permissions: ALL_PERMISSIONS, roleMatrix: DEFAULT_ROLE_MATRIX });
  }

  if (path === '/api/admin/security/logs' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || user.role !== 'super_admin') {
      return json({ ok: false, error: 'Super Admin access required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) return json({ ok: true, logs: [] });
    const res = await supabaseRest<unknown[]>(env, 'security_login_logs?order=created_at.desc&limit=100');
    return json({ ok: true, logs: res.ok && res.data ? res.data : [] });
  }

  if (path === '/api/admin/mock-tests/import-csv' && method === 'POST') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    const body = (await request.json().catch(() => null)) as { csv?: string; existingQuestions?: string[] } | null;
    const csvText = typeof body?.csv === 'string' ? body.csv : '';
    if (!csvText.trim()) return json({ ok: false, error: 'CSV content is empty.' }, 400);
    if (csvText.length > 500_000) return json({ ok: false, error: 'CSV exceeds 500 KB limit.' }, 413);
    const result = parseMockQuestionsCsv(csvText, Array.isArray(body?.existingQuestions) ? body.existingQuestions : []);
    return json({
      ok: true,
      validCount: result.valid.length,
      duplicateCount: result.duplicates.length,
      errorCount: result.errors.length,
      ...result,
    });
  }

  // Phase 1: Verification Centre (Supabase-backed on Cloudflare Workers)
  if (path === '/api/admin/verifications' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) return json({ ok: true, items: [] });
    const res = await supabaseRest<unknown[]>(env, 'verification_requests?order=created_at.desc&limit=100');
    return json({ ok: true, items: res.ok && res.data ? res.data : [] });
  }

  if (path === '/api/admin/verifications' && method === 'POST') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: false, error: 'Supabase PostgreSQL secrets are not configured on this Worker.' }, 503);
    }
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 160) : '';
    if (!title) return json({ ok: false, error: 'Verification title is required.' }, 400);
    const entityType = ['product', 'mock_test', 'page', 'media', 'staff_role'].includes(String(body?.entityType))
      ? String(body?.entityType)
      : 'product';
    const row = {
      id: `ver-${Date.now()}`,
      entity_type: entityType,
      entity_id: String(body?.entityId || 'general').slice(0, 80),
      title,
      summary: String(body?.summary || '').slice(0, 400),
      status: 'pending',
      requested_by: user.email,
      review_note: '',
    };
    await supabaseRest(env, 'verification_requests', { method: 'POST', body: JSON.stringify(row) });
    return json({ ok: true, item: row }, 201);
  }

  const verMatch = path.match(/^\/api\/admin\/verifications\/([a-zA-Z0-9_-]+)$/);
  if (verMatch && method === 'PATCH') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !['super_admin', 'admin', 'content_reviewer'].includes(user.role)) {
      return json({ ok: false, error: 'Reviewer or Admin permission required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({ ok: false, error: 'Supabase PostgreSQL secrets are not configured on this Worker.' }, 503);
    }
    const body = (await request.json().catch(() => null)) as { status?: string; reviewNote?: string } | null;
    const nextStatus = String(body?.status || '');
    if (!['pending', 'approved', 'rejected', 'restored'].includes(nextStatus)) {
      return json({ ok: false, error: 'Invalid verification status.' }, 400);
    }
    const now = new Date().toISOString();
    await supabaseRest(env, `verification_requests?id=eq.${encodeURIComponent(verMatch[1])}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        reviewed_by: user.email,
        review_note: String(body?.reviewNote || '').slice(0, 400),
        reviewed_at: now,
        updated_at: now,
      }),
    });
    return json({ ok: true, id: verMatch[1], status: nextStatus });
  }

  // Phase 1: Admin Profile & Active Sessions
  if (path === '/api/admin/profile' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    if (!isSupabaseConfigured(env)) {
      return json({
        ok: true,
        profile: { email: user.email, displayName: user.email.split('@')[0], role: user.role, phone: '', bio: '', avatarUrl: '', twoFactorEnabled: false, sessionTimeoutMinutes: 60 },
        sessions: [],
        loginHistory: [],
      });
    }
    const [sessRes, histRes] = await Promise.all([
      supabaseRest<unknown[]>(env, `admin_sessions?actor_email=eq.${encodeURIComponent(user.email)}&order=last_seen_at.desc&limit=20`),
      supabaseRest<unknown[]>(env, `security_login_logs?actor_email=eq.${encodeURIComponent(user.email)}&order=created_at.desc&limit=50`),
    ]);
    return json({
      ok: true,
      profile: {
        email: user.email,
        displayName: user.email.split('@')[0],
        role: user.role,
        phone: '',
        bio: '',
        avatarUrl: '',
        twoFactorEnabled: false,
        sessionTimeoutMinutes: 60,
      },
      sessions: sessRes.ok && sessRes.data ? sessRes.data : [],
      loginHistory: histRes.ok && histRes.data ? histRes.data : [],
    });
  }

  // Phase 2: Public CMS Menus & Published Page Lookup (zero draft leakage)
  if (path === '/api/site/menus' && method === 'GET') {
    if (!isSupabaseConfigured(env)) {
      return json({ ok: true, menus: { header: [], footer: [], mobile: [], updatedAt: new Date().toISOString() } });
    }
    const rows = await supabaseRest<Array<{ id: string; location: string; label: string; href: string; sort_order: number; enabled: boolean; open_in_new_tab: boolean; children?: unknown[] }>>(
      env,
      'navigation_menus?enabled=eq.true&order=sort_order.asc'
    );
    const list = rows.ok && rows.data ? rows.data : [];
    const grouped = {
      header: list.filter((i) => i.location === 'header').map((i) => ({ id: i.id, label: i.label, href: i.href, visible: i.enabled, openInNewTab: i.open_in_new_tab, children: i.children || undefined })),
      footer: list.filter((i) => i.location === 'footer').map((i) => ({ id: i.id, label: i.label, href: i.href, visible: i.enabled, openInNewTab: i.open_in_new_tab, children: i.children || undefined })),
      mobile: list.filter((i) => i.location === 'mobile').map((i) => ({ id: i.id, label: i.label, href: i.href, visible: i.enabled, openInNewTab: i.open_in_new_tab, children: i.children || undefined })),
      updatedAt: new Date().toISOString(),
    };
    return json({ ok: true, menus: grouped }, 200, { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' });
  }

  const pubPageMatch = path.match(/^\/api\/site\/pages\/([^/]+)$/);
  if (pubPageMatch && method === 'GET') {
    if (!isSupabaseConfigured(env)) return json({ ok: false, error: 'Page not found.' }, 404);
    const slug = decodeURIComponent(pubPageMatch[1]).toLowerCase().replace(/[^a-z0-9-]/g, '');
    const res = await supabaseRest<unknown[]>(
      env,
      `cms_pages?slug=eq.${encodeURIComponent(slug)}&status=eq.published&trashed_at=is.null&limit=1`
    );
    if (!res.ok || !res.data || res.data.length === 0) return json({ ok: false, error: 'Page not found.' }, 404);
    return json({ ok: true, page: res.data[0] }, 200, { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' });
  }

  if (path === '/api/admin/cms/pages' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, pages: [] });
    const res = await supabaseRest<unknown[]>(env, 'cms_pages?order=updated_at.desc');
    return json({ ok: true, pages: res.ok && res.data ? res.data : [] });
  }

  if (path === '/api/admin/cms/history' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, workflow: { status: 'published', version: 1 }, history: [] });
    const res = await supabaseRest<unknown[]>(env, 'cms_publish_history?order=created_at.desc&limit=50');
    return json({ ok: true, workflow: { status: 'published', version: 1 }, history: res.ok && res.data ? res.data : [] });
  }

  if (path === '/api/admin/cms/media' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, items: [] });
    const res = await supabaseRest<unknown[]>(env, 'media_library?is_public=eq.true&order=created_at.desc&limit=100');
    return json({ ok: true, items: res.ok && res.data ? res.data : [] });
  }

  // Phase 3 – Public & Staff Digital Product, Category, Verification & Streaming R2 Endpoints
  if (path === '/api/categories' && method === 'GET') {
    if (!isSupabaseConfigured(env)) return json({ ok: true, categories: [] });
    const res = await supabaseRest<Record<string, unknown>[]>(env, 'categories?status=eq.active&deleted_at=is.null&select=id,name,slug,description,display_order,status,parent_id&order=display_order.asc');
    if (!res.ok && productionStore(env)) return json({ ok: false, categories: [], error: 'Catalogue is temporarily unavailable.' }, 503);
    return json({ ok: true, categories: (res.data || []).map((c) => ({
      id: c.id, name: c.name, slug: c.slug, description: c.description || '', order: Number(c.display_order || 0), status: 'active', parentId: c.parent_id ?? undefined,
    })) }, 200, {
      'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=120',
    });
  }

  if (path === '/api/admin/products' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, products: [], requireVerificationBeforePublish: true });
    const res = await supabaseRest<unknown[]>(env, 'products?order=updated_at.desc');
    return json({ ok: true, products: res.ok && res.data ? res.data : [], requireVerificationBeforePublish: true });
  }

  if (path === '/api/admin/product-verifications' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, items: [], requireVerificationBeforePublish: true });
    const res = await supabaseRest<unknown[]>(env, 'product_verifications?order=updated_at.desc');
    return json({ ok: true, items: res.ok && res.data ? res.data : [], requireVerificationBeforePublish: true });
  }

  if (path === '/api/admin/downloads/logs' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, logs: [], alerts: [] });
    const res = await supabaseRest<unknown[]>(env, 'download_logs?order=downloaded_at.desc&limit=200');
    return json({ ok: true, logs: res.ok && res.data ? res.data : [], alerts: [] });
  }

  // Stream private R2 object directly without buffering whole PDF in Worker memory
  if (path === '/api/r2/stream' && method === 'GET') {
    if (!env.PDF_BUCKET) {
      return json({ ok: false, error: 'R2 binding PDF_BUCKET is not configured.' }, 503);
    }
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Authorization required.' }, 403);
    }
    const key = url.searchParams.get('key') || '';
    if (!key || key.includes('..') || (!key.startsWith('paid/') && !key.startsWith('samples/'))) {
      return json({ ok: false, error: 'Invalid object key.' }, 400);
    }
    const obj = await env.PDF_BUCKET.get(key);
    if (!obj || !obj.body) return json({ ok: false, error: 'File not found.' }, 404);
    const headers = new Headers();
    headers.set('Content-Type', 'application/pdf');
    headers.set('Content-Disposition', `attachment; filename="${sanitizePdfFileName(key.split('/').pop() || 'edition.pdf')}"`);
    headers.set('Cache-Control', 'private, no-store, max-age=0');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(obj.body, { status: 200, headers });
  }

  // Phase 4: CBT Examination Engine & Question Bank (Supabase-backed Worker parity)
  if (path === '/api/exams/catalog' && method === 'GET') {
    if (!isSupabaseConfigured(env)) return json({ ok: true, categories: [], tests: [], series: [] });
    const [cats, tests, series] = await Promise.all([
      supabaseRest<unknown[]>(env, 'exam_categories?deleted_at=is.null&is_active=eq.true&verification_status=eq.published&order=display_order.asc&limit=100'),
      supabaseRest<unknown[]>(env, 'mock_tests?deleted_at=is.null&workflow_status=eq.published&select=id,slug,title,exam_category,description,duration_minutes,marks_per_question,negative_marks,difficulty,language,is_free,price_paise,test_type,qualifying_marks,result_release_mode,published_at&limit=100'),
      supabaseRest<unknown[]>(env, 'test_series?deleted_at=is.null&verification_status=eq.published&limit=50'),
    ]);
    return json({
      ok: true,
      categories: cats.ok && cats.data ? cats.data : [],
      tests: tests.ok && tests.data ? tests.data : [],
      series: series.ok && series.data ? series.data : [],
    });
  }

  if (path === '/api/exams/leaderboard' && method === 'GET') {
    if (!isSupabaseConfigured(env)) return json({ ok: true, leaderboard: [], totalEligibleAttempts: 0 });
    const mockTestId = url.searchParams.get('mockTestId') || '';
    const filter = mockTestId ? `&mock_test_id=eq.${encodeURIComponent(mockTestId)}` : '';
    const res = await supabaseRest<Array<{ obtained_marks: number; total_marks: number; accuracy_percent: number; completion_time_seconds: number; user_id: string; computed_at: string; mock_test_id: string }>>(
      env,
      `exam_results?select=obtained_marks,total_marks,accuracy_percent,completion_time_seconds,user_id,computed_at,mock_test_id${filter}&order=obtained_marks.desc,accuracy_percent.desc,completion_time_seconds.asc&limit=50`
    );
    const rows = res.ok && res.data ? res.data : [];
    const total = rows.length;
    const leaderboard = rows.map((r, i) => ({
      rank: i + 1,
      percentile: total <= 1 ? 100 : Number((((total - (i + 1)) / (total - 1)) * 100).toFixed(2)),
      anonymizedId: `ND-${String(r.user_id || '').slice(-4).toUpperCase().padStart(4, '0')}`,
      displayName: `Aspirant (${String(r.user_id || '').slice(-4).toUpperCase().padStart(4, '0')})`,
      mockTestId: r.mock_test_id,
      obtainedMarks: Number(r.obtained_marks),
      totalMarks: Number(r.total_marks),
      accuracyPercent: Number(r.accuracy_percent),
      completionTimeSeconds: Number(r.completion_time_seconds),
      submittedAt: r.computed_at,
    }));
    return json({ ok: true, leaderboard, totalEligibleAttempts: total });
  }

  if (path === '/api/admin/exams/questions' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, items: [], total: 0, page: 1, pageSize: 25, totalPages: 1 });
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 25)));
    const offset = (page - 1) * pageSize;
    const res = await supabaseRest<unknown[]>(
      env,
      `question_bank?deleted_at=is.null&order=created_at.desc&limit=${pageSize}&offset=${offset}`
    );
    return json({ ok: true, items: res.ok && res.data ? res.data : [], page, pageSize });
  }

  if (path === '/api/admin/exams/analytics' && method === 'GET') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) return json({ ok: false, error: 'Admin authentication required.' }, 403);
    if (!isSupabaseConfigured(env)) return json({ ok: true, analytics: { totalQuestions: 0, verifiedQuestions: 0, totalTests: 0, publishedTests: 0, totalAttempts: 0, completedAttempts: 0 } });
    const [qs, ts, atts] = await Promise.all([
      supabaseRest<Array<{ verification_status: string }>>(env, 'question_bank?deleted_at=is.null&select=verification_status&limit=5000'),
      supabaseRest<Array<{ workflow_status: string }>>(env, 'mock_tests?deleted_at=is.null&select=workflow_status&limit=1000'),
      supabaseRest<Array<{ status: string }>>(env, 'exam_attempts?select=status&limit=5000'),
    ]);
    const qList = qs.data || [];
    const tList = ts.data || [];
    const aList = atts.data || [];
    return json({
      ok: true,
      analytics: {
        totalQuestions: qList.length,
        verifiedQuestions: qList.filter((q) => q.verification_status === 'verified' || q.verification_status === 'published').length,
        totalTests: tList.length,
        publishedTests: tList.filter((t) => t.workflow_status === 'published').length,
        totalAttempts: aList.length,
        completedAttempts: aList.filter((a) => a.status !== 'active').length,
      },
    });
  }

  // Secure Direct Upload URL for Admins (large PDFs bypass Worker memory limits)
  if (path === '/api/storage/upload-url' && method === 'POST') {
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Admin authentication required.' }, 403);
    }
    const body = (await request.json().catch(() => null)) as { fileName?: string; productId?: string } | null;
    const productId = sanitizeProductId(body?.productId || '');
    if (!body?.fileName || !productId) {
      return json({ ok: false, error: 'Provide productId and fileName.' }, 400);
    }
    const safeName = sanitizePdfFileName(body.fileName);
    const storagePath = `${productId}/${Date.now()}-${safeName}`;
    const result = await createSignedUploadUrl(env, env.SUPABASE_PRIVATE_BUCKET || 'paid-pdfs', storagePath);
    if (!result.ok) return json({ ok: false, error: result.error }, 502);
    return json({ ...result, ok: true, fileName: safeName });
  }

  // Optional Cloudflare R2 direct PDF upload for staff (validates MIME, magic bytes & size <= 25 MB)
  if (path === '/api/r2/upload' && method === 'POST') {
    if (!env.PDF_BUCKET) {
      return json({ ok: false, error: 'Cloudflare R2 binding PDF_BUCKET is not yet configured in wrangler.jsonc.' }, 503);
    }
    const user = await verifySupabaseUser(request, env);
    if (!user || !isStaffRole(user.role)) {
      return json({ ok: false, error: 'Staff authentication required.' }, 403);
    }
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/pdf')) {
      return json({ ok: false, error: 'Only application/pdf uploads are permitted.' }, 415);
    }
    const productId = sanitizeProductId(url.searchParams.get('productId') || '');
    const fileName = sanitizePdfFileName(url.searchParams.get('fileName') || 'document.pdf');
    if (!productId) {
      return json({ ok: false, error: 'Missing productId query parameter.' }, 400);
    }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_UPLOAD_BYTES) {
      return json({ ok: false, error: 'PDF size must be between 1 byte and 25 MB.' }, 413);
    }
    if (!hasPdfMagicBytes(new Uint8Array(bytes.slice(0, 8)))) {
      return json({ ok: false, error: 'Uploaded file is not a valid PDF document.' }, 415);
    }
    const key = `paid/${productId}/${Date.now()}-${fileName}`;
    await env.PDF_BUCKET.put(key, bytes, {
      httpMetadata: { contentType: 'application/pdf', cacheControl: 'private, no-store' },
    });
    return json({ ok: true, key, fileName, size: bytes.byteLength });
  }

  // Secure short-lived signed download URL (streams directly from Supabase Storage or safe HTTPS link!)
  if (path === '/api/downloads/request-token' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as {
      entitlementId?: string;
      buyerEmail?: string;
      ttlMinutes?: number;
    } | null;

    if (!isSupabaseConfigured(env)) {
      return json(
        {
          ok: false,
          error: 'Supabase private storage is not configured on this Worker yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
        },
        503
      );
    }

    const user = await verifySupabaseUser(request, env);
    if (!user || !user.emailConfirmed) {
      return json({ ok: false, error: 'Verified customer account required.' }, 401);
    }
    if (!body?.entitlementId) {
      return json({ ok: false, error: 'Missing entitlementId.' }, 400);
    }

    const ttlMinutes = Math.min(10, Math.max(5, Number(body.ttlMinutes || 8)));
    const rpc = await supabaseRpc<{
      ok: boolean;
      error?: string;
      source_type?: string;
      external_url?: string;
      storage_bucket?: string;
      storage_path?: string;
    }>(env, 'consume_download_entitlement', {
      p_entitlement_id: body.entitlementId,
      p_user_id: user.id,
      p_watermark_ref: `${user.email.slice(0, 3)}***`,
      p_ttl_minutes: ttlMinutes,
    });

    if (!rpc.ok || !rpc.data?.ok) {
      return json({ ok: false, error: rpc.data?.error || 'Download denied.' }, 403);
    }

    if (rpc.data.source_type === 'url' && rpc.data.external_url) {
      const check = validateExternalPdfUrl(rpc.data.external_url);
      if (!check.ok || !check.normalizedUrl) {
        return json({ ok: false, error: 'Linked PDF URL is invalid or unsafe.' }, 400);
      }
      return json({ ok: true, downloadUrl: check.normalizedUrl, sourceType: 'url', ttlMinutes });
    }

    if (!rpc.data.storage_path) {
      return json({ ok: false, error: 'No PDF file attached to this product.' }, 404);
    }

    const signed = await createSignedDownloadUrl(
      env,
      rpc.data.storage_bucket || env.SUPABASE_PRIVATE_BUCKET || 'paid-pdfs',
      rpc.data.storage_path,
      ttlMinutes * 60
    );
    if (!signed.ok) return json({ ok: false, error: signed.error }, 502);

    return json({ ok: true, downloadUrl: signed.signedUrl, sourceType: 'upload', ttlMinutes });
  }

  // Gemini AI Generation via pure Fetch (no Node SDK dependency)
  if ((path === '/api/ai/generate' || path === '/api/ai/support') && method === 'POST') {
    if (!env.GEMINI_API_KEY) {
      return json({ ok: false, error: 'GEMINI_API_KEY secret is not configured.' }, 503);
    }
    const body = (await request.json().catch(() => null)) as Record<string, string> | null;
    const isSupport = path === '/api/ai/support';
    const inputPrompt = isSupport
      ? body?.question || ''
      : `Content type: ${body?.contentType || 'study_notes'}\nTopic: ${body?.topic || ''}\nLanguage: ${body?.language || 'English'}\nSyllabus: ${body?.syllabus || ''}\nInclude an Editorial Verification Checklist.`;

    if (!inputPrompt.trim()) return json({ ok: false, error: 'Prompt is required.' }, 400);

    const gemRes = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        model: 'gemini-helium',
        store: false,
        system_instruction: isSupport
          ? 'Concise NEToday Digital Store policy helper. Never promise refunds or price changes; escalate payment/refund disputes to a human ticket.'
          : 'Editorial assistant for NEToday Digital Store by BorokFy Technologies. Flag facts for human verification.',
        input: inputPrompt,
      }),
    });
    const gemData = (await gemRes.json()) as { output_text?: string; error?: { message?: string } };
    if (!gemRes.ok) {
      return json({ ok: false, error: gemData.error?.message || 'Gemini API error.' }, 502);
    }
    return json(
      isSupport
        ? { ok: true, reply: gemData.output_text || '', escalateToHuman: false }
        : { ok: true, draft: gemData.output_text || '', duplicateWarnings: 0, requiresHumanApproval: true }
    );
  }

  // Protected manual Cron Trigger endpoint
  if (path === '/api/cron/run' && method === 'POST') {
    const auth = request.headers.get('Authorization') || '';
    const expected = env.CRON_SECRET ? `Bearer ${env.CRON_SECRET}` : '';
    if (!expected || !timingSafeEqualStr(auth, expected)) {
      return json({ ok: false, error: 'Unauthorized cron trigger.' }, 401);
    }
    const result = await runScheduledTasks('manual', env);
    return json({ ok: true, result });
  }

  return json({ ok: false, error: 'API route not found.' }, 404);
}

/**
 * Free-tier friendly resumable Cron jobs.
 * Each run processes bounded small batches to stay well within Cloudflare CPU limits.
 */
async function runScheduledTasks(cronExpr: string, env: Env): Promise<Record<string, unknown>> {
  const summary: Record<string, unknown> = { cron: cronExpr, executedAt: new Date().toISOString() };

  if (!isSupabaseConfigured(env)) {
    summary.skipped = 'Supabase bindings not yet configured.';
    return summary;
  }

  // Daily Sales Report (0 18 * * * UTC = 23:30 IST)
  if (cronExpr === '0 18 * * *' || cronExpr === 'manual') {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const res = await supabaseRest<{ total_paise: number }[]>(
      env,
      `orders?payment_status=eq.captured&created_at=gte.${encodeURIComponent(since)}&select=total_paise&limit=500`
    );
    const totalPaise = (res.data || []).reduce((s, r) => s + Number(r.total_paise || 0), 0);
    summary.dailySalesPaise = totalPaise;
    await supabaseRest(env, 'automation_logs', {
      method: 'POST',
      body: JSON.stringify({
        job_id: 'auto-daily-report',
        status: 'completed',
        summary: `Captured ${res.data?.length || 0} orders totaling Rs. ${(totalPaise / 100).toFixed(0)}`,
      }),
    });
  }

  // Pending Emails Batch + Scheduled Exam Publications (every 30 mins, idempotent)
  if (cronExpr === '*/30 * * * *' || cronExpr === 'manual') {
    const queued = await supabaseRest<{ id: string; recipient: string; subject: string }[]>(
      env,
      'email_logs?status=eq.queued&retries=lt.3&select=id,recipient,subject&limit=10'
    );
    summary.pendingEmailsChecked = queued.data?.length || 0;

    // Idempotent membership expiry sweep (permanent purchased products untouched)
    const nowIso = new Date().toISOString();
    const expiredRes = await supabaseRest(
      env,
      `memberships?status=in.(active,trial)&expires_at=lte.${encodeURIComponent(nowIso)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'expired', updated_at: nowIso }),
      }
    );
    summary.membershipExpiryChecked = expiredRes.ok;

    // Phase 7 idempotent publishing_jobs check (revalidates scheduled status & approval)
    const duePubJobs = await supabaseRest<Array<{ id: string; request_id: string | null; module: string; record_id: string; revision_id: string }>>(
      env,
      `publishing_jobs?status=eq.scheduled&scheduled_for_utc=lte.${encodeURIComponent(nowIso)}&select=id,request_id,module,record_id,revision_id&limit=10`
    );
    let phase7JobsChecked = 0;
    for (const pj of duePubJobs.data || []) {
      phase7JobsChecked += 1;
      if (pj.request_id) {
        const vrRes = await supabaseRest<Array<{ status: string; revision_id: string }>>(
          env,
          `verification_requests?id=eq.${encodeURIComponent(pj.request_id)}&select=status,revision_id&limit=1`
        );
        const vr = vrRes.data?.[0];
        if (!vr || vr.revision_id !== pj.revision_id || (vr.status !== 'scheduled' && vr.status !== 'approved')) {
          await supabaseRest(env, `publishing_jobs?id=eq.${encodeURIComponent(pj.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'invalidated', message: 'Approval or revision changed prior to schedule.', executed_at: nowIso }),
          });
          continue;
        }
      }
      await supabaseRest(env, `publishing_jobs?id=eq.${encodeURIComponent(pj.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'published', message: 'Executed by Cloudflare Cron Trigger.', executed_at: nowIso }),
      });
    }
    summary.phase7PublishingJobsChecked = phase7JobsChecked;

    // Phase 8 idempotent check: due scheduled blog posts (never auto-publishes without human review) & open abandoned carts
    const dueBlogs = await supabaseRest<Array<{ id: string; title: string }>>(
      env,
      `blog_posts?status=eq.scheduled&scheduled_publish_at=lte.${encodeURIComponent(nowIso)}&deleted_at=is.null&select=id,title&limit=10`
    );
    const openCarts = await supabaseRest<Array<{ id: string }>>(
      env,
      `abandoned_carts?status=eq.open&consented_for_recovery=eq.true&recovery_token_expires_at=gt.${encodeURIComponent(nowIso)}&select=id&limit=25`
    );
    summary.phase8DueBlogPosts = dueBlogs.data?.length || 0;
    summary.phase8OpenConsentedCarts = openCarts.data?.length || 0;

    // Due scheduled mock tests / daily quizzes (Asia/Kolkata UTC-converted schedule)
    const dueJobs = await supabaseRest<Array<{ id: string; mock_test_id: string | null; title: string }>>(
      env,
      `scheduled_publications?status=eq.pending&scheduled_for_utc=lte.${encodeURIComponent(nowIso)}&select=id,mock_test_id,title&limit=10`
    );
    let publishedExams = 0;
    let skippedExams = 0;
    for (const job of dueJobs.data || []) {
      if (!job.mock_test_id) {
        await supabaseRest(env, `scheduled_publications?id=eq.${encodeURIComponent(job.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'failed', message: 'Missing mock_test_id.', executed_at: nowIso }),
        });
        continue;
      }
      const qRes = await supabaseRest<Array<{ question_id: string }>>(
        env,
        `mock_test_questions?mock_test_id=eq.${encodeURIComponent(job.mock_test_id)}&select=question_id&limit=1`
      );
      if (!qRes.data || qRes.data.length === 0) {
        skippedExams += 1;
        await supabaseRest(env, `scheduled_publications?id=eq.${encodeURIComponent(job.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'skipped_no_questions',
            message: 'Skipped: no verified questions linked to this scheduled test.',
            executed_at: nowIso,
          }),
        });
        continue;
      }
      const tRes = await supabaseRest<Array<{ workflow_status: string }>>(
        env,
        `mock_tests?id=eq.${encodeURIComponent(job.mock_test_id)}&select=workflow_status&limit=1`
      );
      const tStatus = tRes.data?.[0]?.workflow_status;
      if (tStatus !== 'verified' && tStatus !== 'published') {
        skippedExams += 1;
        await supabaseRest(env, `scheduled_publications?id=eq.${encodeURIComponent(job.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'skipped_no_questions',
            message: `Skipped: human verification required (current status: ${tStatus || 'unknown'}).`,
            executed_at: nowIso,
          }),
        });
        continue;
      }
      await supabaseRest(env, `mock_tests?id=eq.${encodeURIComponent(job.mock_test_id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ workflow_status: 'published', published_at: nowIso, updated_at: nowIso }),
      });
      await supabaseRest(env, `scheduled_publications?id=eq.${encodeURIComponent(job.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'published', message: `Published "${job.title}".`, executed_at: nowIso }),
      });
      publishedExams += 1;
    }
    summary.scheduledExamsPublished = publishedExams;
    summary.scheduledExamsSkipped = skippedExams;
  }

  // Hourly Health Check
  if (cronExpr === '0 * * * *' || cronExpr === 'manual') {
    const diag = getDiagnostics(env);
    summary.healthErrors = diag.errors.length;
    await supabaseRest(env, 'automation_logs', {
      method: 'POST',
      body: JSON.stringify({
        job_id: 'auto-health',
        status: diag.errors.length === 0 ? 'completed' : 'warning',
        summary: `${diag.errors.length} configuration warning(s)`,
      }),
    });
  }

  return summary;
}

const WORKER_STATIC_ASSET_EXT_RE =
  /\.(js|mjs|cjs|css|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|eot|otf|pdf|json|webmanifest|xml|txt|mp4|webm|wasm)$/i;

async function loadWorkerSeoCatalog(env: Env): Promise<SeoCatalogSource> {
  const fallback: SeoCatalogSource = productionStore(env)
    ? { products: [], categories: [], blogArticles: [], mockTests: [], faqs: SEO_FAQS.filter((f) => !/demo mode/i.test(f.q + ' ' + f.a)) }
    : { products: SEO_PRODUCTS, categories: SEO_CATEGORIES };
  if (!isSupabaseConfigured(env)) {
    return fallback;
  }

  try {
    const [prodRes, catRes] = await Promise.all([
      supabaseRest<
        {
          id: string;
          title: string;
          slug: string;
          category_id: string;
          short_description?: string;
          full_description?: string;
          regular_price_paise: number;
          discounted_price_paise: number;
          cover_image?: string;
          file_format?: string;
          file_size?: string;
          pages?: number;
          language?: string;
          author?: string;
          version?: string;
          updated_at?: string;
          seo_title?: string;
          meta_description?: string;
          featured?: boolean;
          bestseller?: boolean;
          is_bundle?: boolean;
          is_free?: boolean;
          status: string;
          tags?: string[];
          table_of_contents?: string[];
          sample_preview_note?: string;
        }[]
      >(env, 'products?status=eq.published&deleted_at=is.null&select=id,title,slug,category_id,short_description,full_description,regular_price_paise,discounted_price_paise,cover_image,file_format,file_size,pages,language,author,version,updated_at,seo_title,meta_description,featured,bestseller,is_bundle,is_free,status,tags,table_of_contents,sample_preview_note&limit=500'),
      supabaseRest<
        { id: string; name: string; slug: string; description?: string; display_order?: number; status: string }[]
      >(env, 'categories?status=eq.active&deleted_at=is.null&select=id,name,slug,description,display_order,status&order=display_order.asc&limit=100'),
    ]);

    const categories: SeoCategory[] =
      catRes.ok && catRes.data
        ? catRes.data.map((c, idx) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description || `Browse ${c.name} digital study materials at NEToday Digital Store.`,
            order: typeof c.display_order === 'number' ? c.display_order : idx + 1,
            status: 'active' as const,
          }))
        : (fallback.categories || []);

    const catMap = new Map(categories.map((c) => [c.id, c]));

    const products: SeoProduct[] =
      prodRes.ok && prodRes.data
        ? prodRes.data.map((p) => {
            const cat = catMap.get(p.category_id);
            return {
              id: p.id,
              title: p.title,
              slug: p.slug,
              categoryId: p.category_id,
              categoryName: cat?.name || 'Study Materials',
              categorySlug: cat?.slug || 'tripura-government-exams',
              shortDescription: p.short_description || p.title,
              fullDescription: p.full_description || p.short_description || p.title,
              regularPricePaise: Number(p.regular_price_paise || 0),
              discountedPricePaise: Number(p.discounted_price_paise || 0),
              coverImage: p.cover_image || '/src/assets/images/luxury_hero_ebooks.webp',
              fileFormat: p.file_format || 'PDF (A4)',
              fileSize: p.file_size || 'Digital PDF',
              pages: Number(p.pages || 0),
              language: p.language || 'English',
              author: p.author || 'NEToday Editorial Team',
              version: p.version || '1.0',
              lastUpdated: (p.updated_at || new Date().toISOString()).slice(0, 10),
              tags: Array.isArray(p.tags) ? p.tags : [],
              seoTitle: p.seo_title || `${p.title} – NEToday Digital Store`,
              metaDescription: p.meta_description || p.short_description || p.title,
              featured: Boolean(p.featured),
              bestseller: Boolean(p.bestseller),
              isBundle: Boolean(p.is_bundle),
              isFree: Boolean(p.is_free),
              status: 'published' as const,
              tableOfContents: Array.isArray(p.table_of_contents) ? p.table_of_contents : [],
              samplePreviewNote: p.sample_preview_note || 'Instant private PDF download after checkout.',
            };
          })
        : (fallback.products || []);

    return { ...fallback, products, categories };
  } catch {
    return fallback;
  }
}

async function lookupSupabaseRedirect(
  env: Env,
  sourcePath: string
): Promise<{ targetPath: string | null; statusCode: 301 | 410 } | null> {
  if (!isSupabaseConfigured(env)) return null;
  try {
    const clean = sourcePath.length > 1 && sourcePath.endsWith('/') ? sourcePath.slice(0, -1) : sourcePath;
    const res = await supabaseRest<{ target_path: string | null; status_code: number }[]>(
      env,
      `redirects?active=eq.true&source_path=eq.${encodeURIComponent(clean.toLowerCase())}&select=target_path,status_code&limit=1`
    );
    const row = res.ok && res.data?.[0];
    if (row) {
      if (row.status_code === 410) return { targetPath: null, statusCode: 410 };
      if (row.status_code === 301 && row.target_path && row.target_path !== clean) {
        return { targetPath: row.target_path, statusCode: 301 };
      }
    }
  } catch {
    // Table may not be migrated yet — safely ignore
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env, _ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const base = (env.SITE_URL || env.APP_URL || url.origin || 'https://store.netoday.in').replace(/\/+$/, '');
    const previewMode = isPreviewHost(url.hostname);

    if (url.pathname === '/sitemap.xml') {
      const xml = generateSitemapIndexXml(base);
      return new Response(xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=1800, s-maxage=3600',
        },
      });
    }

    const subMapMatch = url.pathname.match(/^\/sitemap-(products|categories|exams|pages|posts)\.xml$/);
    if (subMapMatch) {
      const kind = subMapMatch[1] as SeoSitemapKind;
      const catalog = await loadWorkerSeoCatalog(env);
      const xml = generateSubSitemapXml(base, kind, {
        products: (catalog?.products ?? SEO_PRODUCTS).filter((p) => p.status === 'published').map((p) => ({ slug: p.slug, lastmod: p.lastUpdated })),
        categories: (catalog?.categories ?? SEO_CATEGORIES).filter((c) => c.status === 'active').map((c) => ({ slug: c.slug })),
        exams: (productionStore(env) ? [] : INITIAL_MOCK_TESTS).filter((t) => t.published).map((t) => ({ slug: t.slug, lastmod: t.updatedAt })),
        posts: (catalog?.blogArticles ?? []).map((a) => ({ slug: a.slug, lastmod: a.publishedAt })),
      });
      return new Response(xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=1800, s-maxage=3600',
        },
      });
    }

    if (url.pathname === '/robots.txt') {
      return new Response(generateRobotsTxt(base), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600, s-maxage=3600',
        },
      });
    }

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env, url);
    }

    // Pass static assets straight through to Cloudflare Workers Static Assets
    if (
      url.pathname === '/offline.html' ||
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/src/assets/') ||
      WORKER_STATIC_ASSET_EXT_RE.test(url.pathname)
    ) {
      return env.ASSETS.fetch(request);
    }

    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return env.ASSETS.fetch(request);
    }

    // 1. Check permanent 301 redirects (static legacy aliases + trailing slash + changed slugs)
    const catalog = await loadWorkerSeoCatalog(env);
    const knownProductSlugs = new Set((catalog.products || []).map((p) => p.slug));
    const staticRedirect = resolveRedirect(
      url.pathname,
      url.search,
      undefined,
      undefined,
      knownProductSlugs
    );
    if (staticRedirect) {
      const targetUrl = new URL(staticRedirect, url.origin).toString();
      return new Response(null, {
        status: 301,
        headers: {
          Location: targetUrl,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    // Check Supabase public.redirects table for dynamic 301 / 410 rules
    const dbRedirect = await lookupSupabaseRedirect(env, url.pathname);
    if (dbRedirect?.statusCode === 301 && dbRedirect.targetPath) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: new URL(`${dbRedirect.targetPath}${url.search}`, url.origin).toString(),
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    // 2. Fetch built index.html template and inject HTTP 410 Gone or route-specific SSR HTML & SEO meta
    const assetReq = new Request(new URL('/index.html', url.origin).toString(), { method: 'GET' });
    const templateRes = await env.ASSETS.fetch(assetReq);
    if (!templateRes.ok) {
      return new Response('Storefront shell unavailable.', { status: 500 });
    }
    const templateHtml = await templateRes.text();

    if (dbRedirect?.statusCode === 410 || isRouteGone(url.pathname)) {
      const gone = renderGoneHtml(templateHtml, url.pathname, base);
      const goneHeaders = new Headers({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });
      if (previewMode) goneHeaders.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(method === 'HEAD' ? null : gone.html, { status: 410, headers: goneHeaders });
    }

    const route = parsePathToRoute(url.pathname, url.search);
    const { html, status } = renderSsrHtml(templateHtml, route, base, catalog);

    const headers = new Headers({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    if (previewMode) headers.set('X-Robots-Tag', 'noindex, nofollow');

    return new Response(method === 'HEAD' ? null : html, { status, headers });
  },

  async scheduled(controller: WorkerScheduledController, env: Env, ctx: WorkerExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledTasks(controller.cron, env));
  },
};
