import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  ALLOWED_ANALYTICS_EVENTS,
  checkReferralEligibility,
  evaluateSeoReadinessChecklist,
  isValidInternalUrl,
  sanitizeAnalyticsMetadata,
  slugifyText,
  validateCampaignWindow,
  validateRedirectRuleInput,
  validateRobotsTxtSafety,
  type AbandonedCartRecord,
  type AffiliateAccountRecord,
  type AffiliateCommissionRecord,
  type AffiliatePayoutRecord,
  type AnalyticsEventRecord,
  type AutomationLogRecord,
  type BlogPostRecord,
  type EmailCampaignRecord,
  type EmailDeliveryLogRecord,
  type MarketingCampaignRecord,
  type RedirectRuleRecord,
  type ReferralCodeRecord,
  type SeoAuditIssue,
  type SeoAuditJobRecord,
  type SeoEntitySetting,
  type SeoScope,
} from '../shared/growthSeo.ts';
import { SEO_BLOG_ARTICLES, SEO_CATEGORIES, SEO_PRODUCTS } from '../shared/seoCatalog.ts';
import { INITIAL_MOCK_TESTS } from '../data/mockTests.ts';
import {
  generateRobotsTxt,
  generateSitemapIndexXml,
  generateSubSitemapXml,
  type SeoSitemapKind,
} from '../shared/seo.ts';
import { loadProductState } from './productStore.ts';
import { loadExamState } from './examStore.ts';
import { loadCommerceState } from './commerceStore.ts';
import { loadCmsState } from './cmsStore.ts';
import { appendVerificationAudit, appendVerificationHistory, loadVerificationState, saveVerificationState } from './verificationStore.ts';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  loadGrowthState,
  saveGrowthState,
  type GrowthSeoState,
} from './growthStore.ts';

export interface Phase8RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, max: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  getRequestBaseUrl: (req: Request) => string;
  maskEmail: (email: string) => string;
}

function getResendApiKey(): string {
  return (process.env.RESEND_API_KEY || '').trim();
}

function buildSitemapCatalog(state: GrowthSeoState) {
  const prodState = loadProductState();
  const examState = loadExamState();
  const cmsState = loadCmsState();

  const noindexProductKeys = new Set(
    state.seoEntities.filter((e) => e.scope === 'product' && !e.robotsIndex).map((e) => e.entityKey)
  );
  const noindexPageKeys = new Set(
    state.seoEntities.filter((e) => e.scope === 'landing_page' && !e.robotsIndex).map((e) => e.entityKey)
  );

  const products = (prodState.products.length > 0 ? prodState.products : SEO_PRODUCTS)
    .filter((p) => p.status === 'published' && !noindexProductKeys.has(p.slug) && !noindexProductKeys.has(p.id))
    .map((p) => ({
      slug: p.slug,
      lastmod: ('updatedAt' in p && p.updatedAt ? String(p.updatedAt) : ('lastUpdated' in p && p.lastUpdated ? String(p.lastUpdated) : new Date().toISOString())).slice(0, 10),
    }));

  const categories = SEO_CATEGORIES
    .filter((c) => c.status === 'active')
    .map((c) => ({ slug: c.slug, lastmod: new Date().toISOString().slice(0, 10) }));

  const managedExams = examState.tests
    .filter((t) => t.verificationStatus === 'published' && !t.deletedAt)
    .map((t) => ({ slug: t.slug, lastmod: (t.updatedAt || new Date().toISOString()).slice(0, 10) }));
  const fallbackExams = INITIAL_MOCK_TESTS
    .filter((t) => t.published)
    .map((t) => ({ slug: t.slug, lastmod: (t.updatedAt || new Date().toISOString()).slice(0, 10) }));
  const examMap = new Map<string, { slug: string; lastmod: string }>();
  for (const e of [...fallbackExams, ...managedExams]) examMap.set(e.slug, e);

  const cmsPages = (cmsState.pages || [])
    .filter((pg) => pg.status === 'published' && !noindexPageKeys.has(pg.slug))
    .map((pg) => ({ slug: pg.slug, lastmod: (pg.updatedAt || new Date().toISOString()).slice(0, 10) }));

  const dynamicPosts = state.blogPosts
    .filter((p) => p.status === 'published' && !p.deletedAt)
    .map((p) => ({ slug: p.slug, lastmod: (p.updatedAt || p.publishedAt || new Date().toISOString()).slice(0, 10) }));
  const staticPosts = SEO_BLOG_ARTICLES.map((a) => ({
    slug: a.slug,
    lastmod: (a.publishedAt || new Date().toISOString()).slice(0, 10),
  }));
  const postMap = new Map<string, { slug: string; lastmod: string }>();
  for (const p of [...staticPosts, ...dynamicPosts]) postMap.set(p.slug, p);

  return {
    products,
    categories,
    exams: Array.from(examMap.values()),
    cmsPages,
    posts: Array.from(postMap.values()),
  };
}

function executeInternalSeoAudit(state: GrowthSeoState, triggeredBy: string): SeoAuditJobRecord {
  const startedAt = new Date().toISOString();
  const issues: SeoAuditIssue[] = [];
  const titleMap = new Map<string, string[]>();
  const descMap = new Map<string, string[]>();

  const prodState = loadProductState();
  const examState = loadExamState();
  const products = prodState.products.length > 0 ? prodState.products : SEO_PRODUCTS;
  const activeProducts = products.filter((p) => p.status === 'published');
  let urlsChecked = 0;

  const trackDuplicate = (map: Map<string, string[]>, value: string | undefined, urlPath: string) => {
    const clean = (value || '').trim().toLowerCase();
    if (!clean) return;
    const arr = map.get(clean) || [];
    arr.push(urlPath);
    map.set(clean, arr);
  };

  for (const p of activeProducts) {
    urlsChecked += 1;
    const urlPath = `/product/${p.slug}`;
    const override = state.seoEntities.find((e) => e.scope === 'product' && (e.entityKey === p.slug || e.entityKey === p.id));
    const title = override?.seoTitle || p.title || '';
    const desc = override?.metaDescription || ('shortDescription' in p ? String(p.shortDescription || '') : '') || '';

    if (override && !override.robotsIndex) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'NOINDEX_PUBLIC_PRODUCT',
        severity: 'critical',
        urlPath,
        entityType: 'product',
        entityId: p.id,
        summary: 'Published product is marked noindex and excluded from sitemaps.',
        recommendation: 'Enable "Index" in SEO Manager unless this product is intentionally hidden from search engines.',
      });
    }
    if (!title || title.length < 20) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'SHORT_OR_MISSING_TITLE',
        severity: 'warning',
        urlPath,
        entityType: 'product',
        entityId: p.id,
        summary: `Product SEO title is too short (${title.length} chars).`,
        recommendation: 'Write a clear 30–65 character title describing the exam, subject, and format.',
      });
    }
    if (!desc || desc.length < 60) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'SHORT_OR_MISSING_META_DESC',
        severity: 'warning',
        urlPath,
        entityType: 'product',
        entityId: p.id,
        summary: `Product meta description is too short (${desc.length} chars).`,
        recommendation: 'Add a factual 70–160 character summary explaining what the study pack contains.',
      });
    }
    if (override?.canonicalUrl && !override.canonicalUrl.startsWith('https://')) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'INVALID_CANONICAL',
        severity: 'critical',
        urlPath,
        entityType: 'product',
        entityId: p.id,
        summary: 'Canonical URL does not use HTTPS.',
        recommendation: 'Set canonical URL starting with https://shop.netoday.in/.',
      });
    }
    trackDuplicate(titleMap, title, urlPath);
    trackDuplicate(descMap, desc, urlPath);
  }

  for (const post of state.blogPosts.filter((b) => !b.deletedAt && b.status === 'published')) {
    urlsChecked += 1;
    const urlPath = `/blog/${post.slug}`;
    if (!post.seoTitle && post.title.length < 20) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'BLOG_SHORT_TITLE',
        severity: 'warning',
        urlPath,
        entityType: 'blog_post',
        entityId: post.id,
        summary: 'Published blog post title is short.',
        recommendation: 'Add a descriptive 30–65 character SEO title.',
      });
    }
    if (post.featuredImageUrl && !post.featuredImageAlt) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'MISSING_IMAGE_ALT',
        severity: 'warning',
        urlPath,
        entityType: 'blog_post',
        entityId: post.id,
        summary: 'Featured image is missing alt text.',
        recommendation: 'Provide concise descriptive alt text for accessibility and image search.',
      });
    }
    if (!post.seoDescription && post.excerpt.length < 60) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'BLOG_SHORT_DESC',
        severity: 'info',
        urlPath,
        entityType: 'blog_post',
        entityId: post.id,
        summary: 'Blog post meta description / excerpt is short.',
        recommendation: 'Write a 70–160 character summary for search snippets.',
      });
    }
    trackDuplicate(titleMap, post.seoTitle || post.title, urlPath);
    trackDuplicate(descMap, post.seoDescription || post.excerpt, urlPath);
  }

  for (const test of examState.tests.filter((t) => !t.deletedAt && t.verificationStatus === 'published')) {
    urlsChecked += 1;
    trackDuplicate(titleMap, test.title, `/mock-test/${test.slug}`);
  }

  for (const [val, paths] of titleMap.entries()) {
    if (paths.length > 1) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'DUPLICATE_TITLE',
        severity: 'warning',
        urlPath: paths.join(', '),
        summary: `Duplicate SEO title detected across ${paths.length} URLs: "${val.slice(0, 60)}"`,
        recommendation: 'Differentiate SEO titles so each URL targets a distinct topic or edition.',
      });
    }
  }
  for (const [, paths] of descMap.entries()) {
    if (paths.length > 1) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'DUPLICATE_META_DESC',
        severity: 'info',
        urlPath: paths.join(', '),
        summary: `Duplicate meta description shared by ${paths.length} URLs.`,
        recommendation: 'Write unique descriptions for each product, article, or exam page.',
      });
    }
  }

  // Check active redirect chains / loops
  const redirectMap = new Map<string, RedirectRuleRecord>();
  for (const r of state.redirects) {
    if (r.isActive) redirectMap.set(r.fromPath, r);
  }
  for (const r of state.redirects) {
    if (!r.isActive || r.statusCode === 410 || !r.toPath) continue;
    const next = redirectMap.get(r.toPath);
    if (next) {
      issues.push({
        id: `iss-${crypto.randomUUID()}`,
        issueCode: 'REDIRECT_CHAIN',
        severity: 'warning',
        urlPath: r.fromPath,
        summary: `Redirect chain detected: ${r.fromPath} -> ${r.toPath} -> ${next.toPath || '(410)'}.`,
        recommendation: 'Point the source URL directly to the final destination to reduce crawl hops.',
      });
    }
  }

  // Check robots.txt sitemap reference
  if (!/Sitemap:\s*https:\/\//i.test(state.trackingConfig.robotsTxtContent)) {
    issues.push({
      id: `iss-${crypto.randomUUID()}`,
      issueCode: 'MISSING_SITEMAP_IN_ROBOTS',
      severity: 'info',
      urlPath: '/robots.txt',
      summary: 'robots.txt does not list an absolute HTTPS sitemap URL.',
      recommendation: 'Include "Sitemap: https://shop.netoday.in/sitemap.xml".',
    });
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;
  const passedCount = Math.max(0, urlsChecked - issues.length);
  const completedAt = new Date().toISOString();

  return {
    id: `audit-${crypto.randomUUID()}`,
    status: 'completed',
    triggeredBy,
    totalUrlsChecked: urlsChecked,
    criticalCount,
    warningCount,
    infoCount,
    passedCount,
    notes: 'Internal technical SEO check completed against published store records. Does not measure external Google indexing or rankings.',
    startedAt,
    completedAt,
    issues,
  };
}

function isCartSuppressed(state: GrowthSeoState, cart: AbandonedCartRecord): { suppressed: boolean; reason?: string } {
  if (cart.status === 'recovered') return { suppressed: true, reason: 'already_recovered' };
  if (cart.status === 'expired' || Date.parse(cart.recoveryTokenExpiresAt) < Date.now()) {
    return { suppressed: true, reason: 'expired' };
  }
  if (!cart.consentedForRecovery && state.abandonedCartConfig.requireExplicitConsent) {
    return { suppressed: true, reason: 'no_consent' };
  }
  if (!cart.email) return { suppressed: true, reason: 'missing_email' };
  const sub = state.subscribers.find((s) => s.email.toLowerCase() === cart.email!.toLowerCase());
  if (sub && sub.status === 'unsubscribed') {
    return { suppressed: true, reason: 'unsubscribed' };
  }
  const commerce = loadCommerceState();
  const hasPaidOrderAfterCart = commerce.orders.some(
    (o) =>
      o.status === 'paid' &&
      o.customerEmail.toLowerCase() === cart.email!.toLowerCase() &&
      Date.parse(o.createdAt) >= Date.parse(cart.createdAt)
  );
  if (hasPaidOrderAfterCart) {
    cart.status = 'recovered';
    return { suppressed: true, reason: 'purchased_after_cart' };
  }
  return { suppressed: false };
}

export function registerPhase8Routes(app: Express, deps: Phase8RouteDeps): void {
  const { requireAdminPdfAccess, checkRateLimit, getClientIp, getRequestBaseUrl, maskEmail } = deps;

  // ---------------------------------------------------------------------------
  // 1. Dynamic Split XML Sitemaps & Configurable Robots.txt
  // ---------------------------------------------------------------------------
  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const base = getRequestBaseUrl(req);
    const xml = generateSitemapIndexXml(base);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
    res.send(xml);
  });

  const subSitemaps: Array<{ path: string; kind: SeoSitemapKind }> = [
    { path: '/sitemap-products.xml', kind: 'products' },
    { path: '/sitemap-categories.xml', kind: 'categories' },
    { path: '/sitemap-exams.xml', kind: 'exams' },
    { path: '/sitemap-pages.xml', kind: 'pages' },
    { path: '/sitemap-posts.xml', kind: 'posts' },
  ];

  for (const sm of subSitemaps) {
    app.get(sm.path, (req: Request, res: Response) => {
      const base = getRequestBaseUrl(req);
      const state = loadGrowthState();
      const cat = buildSitemapCatalog(state);
      const xml = generateSubSitemapXml(base, sm.kind, cat);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
      res.send(xml);
    });
  }

  app.get('/robots.txt', (req: Request, res: Response) => {
    const base = getRequestBaseUrl(req);
    const state = loadGrowthState();
    const custom = state.trackingConfig.robotsTxtContent?.trim();
    const body = custom
      ? custom.replace(/https:\/\/shop\.netoday\.in\/sitemap\.xml/gi, `${base}/sitemap.xml`)
      : generateRobotsTxt(base);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
    res.send(body);
  });

  // ---------------------------------------------------------------------------
  // 2. Public Blog, Active Campaigns, Newsletter, Unsubscribe, Cart Recovery & Analytics
  // ---------------------------------------------------------------------------
  app.get('/api/blog', (req: Request, res: Response) => {
    const state = loadGrowthState();
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let posts = state.blogPosts.filter((p) => p.status === 'published' && !p.deletedAt);
    if (category) posts = posts.filter((p) => p.categorySlug === category);
    if (q) {
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    posts.sort((a, b) => Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt));
    return res.json({
      ok: true,
      categories: state.blogCategories.filter((c) => c.isActive),
      posts,
    });
  });

  app.get('/api/blog/:slug', (req: Request, res: Response) => {
    const state = loadGrowthState();
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const post = state.blogPosts.find((p) => p.slug === slug && p.status === 'published' && !p.deletedAt);
    if (!post) return res.status(404).json({ ok: false, error: 'Article not found.' });
    return res.json({ ok: true, post });
  });

  app.get('/api/marketing/active-campaigns', (_req: Request, res: Response) => {
    const state = loadGrowthState();
    const now = Date.now();
    const active = state.campaigns.filter(
      (c) => c.isActive && Date.parse(c.startsAt) <= now && Date.parse(c.endsAt) > now
    );
    return res.json({ ok: true, campaigns: active, serverTime: new Date(now).toISOString() });
  });

  const newsletterSchema = z.object({
    email: z.string().email().max(180),
    fullName: z.string().max(120).optional(),
    source: z.string().max(80).default('newsletter_form'),
    consent: z.boolean(),
    consentText: z.string().max(300).optional(),
    tags: z.array(z.string().max(40)).max(10).optional(),
    channel: z.enum(['email_newsletter', 'email_promotions', 'free_lead_magnet']).default('email_newsletter'),
  });

  app.post('/api/marketing/newsletter', (req: Request, res: Response) => {
    if (!checkRateLimit(`newsletter:${getClientIp(req)}`, 15, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many subscription attempts. Please wait a moment.' });
    }
    const parsed = newsletterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
    }
    if (!parsed.data.consent) {
      return res.status(400).json({
        ok: false,
        error: 'Explicit marketing consent checkbox is required before subscribing.',
      });
    }

    const state = loadGrowthState();
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const now = new Date().toISOString();
    let sub = state.subscribers.find((s) => s.email.toLowerCase() === normalizedEmail);
    if (sub) {
      sub.status = 'subscribed';
      sub.fullName = parsed.data.fullName?.trim() || sub.fullName;
      sub.consentVerified = true;
      sub.consentRecordedAt = now;
      sub.unsubscribedAt = undefined;
      if (parsed.data.tags?.length) {
        sub.tags = Array.from(new Set([...sub.tags, ...parsed.data.tags.map((t) => t.trim().toLowerCase())]));
      }
      sub.updatedAt = now;
    } else {
      const { hash } = generateOpaqueToken();
      sub = {
        id: `sub-${crypto.randomUUID()}`,
        email: normalizedEmail,
        fullName: parsed.data.fullName?.trim(),
        status: 'subscribed',
        source: parsed.data.source,
        tags: (parsed.data.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean),
        consentVerified: true,
        consentRecordedAt: now,
        unsubscribeTokenHash: hash,
        createdAt: now,
        updatedAt: now,
      };
      state.subscribers.unshift(sub);
    }

    state.consentLedger.unshift({
      id: `cons-${crypto.randomUUID()}`,
      email: normalizedEmail,
      channel: parsed.data.channel,
      consented: true,
      source: parsed.data.source,
      consentText: parsed.data.consentText || 'User explicitly opted in to receive educational updates and offers.',
      recordedAt: now,
    });
    saveGrowthState(state);

    return res.status(201).json({
      ok: true,
      message: 'Subscription saved with recorded consent.',
      subscriberId: sub.id,
    });
  });

  const unsubSchema = z.object({
    email: z.string().email().max(180).optional(),
    token: z.string().min(16).max(128).optional(),
  });

  app.post('/api/marketing/unsubscribe', (req: Request, res: Response) => {
    const parsed = unsubSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.email && !parsed.data.token)) {
      return res.status(400).json({ ok: false, error: 'Provide a valid unsubscribe token or email address.' });
    }
    const state = loadGrowthState();
    const now = new Date().toISOString();
    let matchedEmail: string | undefined;

    if (parsed.data.token) {
      const hash = hashOpaqueToken(parsed.data.token);
      const sub = state.subscribers.find((s) => s.unsubscribeTokenHash === hash);
      if (sub) {
        sub.status = 'unsubscribed';
        sub.unsubscribedAt = now;
        sub.updatedAt = now;
        matchedEmail = sub.email.toLowerCase();
      }
    } else if (parsed.data.email) {
      const target = parsed.data.email.trim().toLowerCase();
      matchedEmail = target;
      const sub = state.subscribers.find((s) => s.email.toLowerCase() === target);
      if (sub) {
        sub.status = 'unsubscribed';
        sub.unsubscribedAt = now;
        sub.updatedAt = now;
      }
    }

    if (matchedEmail) {
      state.consentLedger.unshift({
        id: `cons-${crypto.randomUUID()}`,
        email: matchedEmail,
        channel: 'email_newsletter',
        consented: false,
        source: 'unsubscribe_endpoint',
        consentText: 'User unsubscribed from marketing emails.',
        recordedAt: now,
      });
      // Immediately suppress any pending abandoned cart reminders
      for (const cart of state.abandonedCarts) {
        if (cart.email?.toLowerCase() === matchedEmail && cart.status === 'open') {
          cart.status = 'unsubscribed';
          cart.updatedAt = now;
        }
      }
      saveGrowthState(state);
    }

    return res.json({
      ok: true,
      message: 'Unsubscribe preference recorded. Future promotional and cart reminders are suppressed.',
    });
  });

  // Public opaque cart recovery lookup — ZERO customer PII exposed!
  app.get('/api/marketing/cart-recovery/:token', (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 24) {
      return res.status(404).json({ ok: false, error: 'Invalid recovery link.' });
    }
    const state = loadGrowthState();
    const hash = hashOpaqueToken(rawToken);
    const cart = state.abandonedCarts.find((c) => c.recoveryTokenHash === hash);
    if (!cart) {
      return res.status(404).json({ ok: false, error: 'Recovery link not found.' });
    }
    if (Date.parse(cart.recoveryTokenExpiresAt) < Date.now()) {
      return res.status(410).json({ ok: false, error: 'This recovery link has expired.' });
    }
    if (cart.status !== 'open') {
      return res.status(410).json({ ok: false, error: 'This cart is no longer eligible for recovery.' });
    }
    return res.json({
      ok: true,
      cart: {
        items: cart.items.map((i) => ({ productId: i.productId, title: i.title, quantity: i.quantity, pricePaise: i.pricePaise })),
        totalPaise: cart.totalPaise,
        couponCode: cart.couponCode || null,
        expiresAt: cart.recoveryTokenExpiresAt,
      },
    });
  });

  const analyticsEventSchema = z.object({
    eventName: z.enum(ALLOWED_ANALYTICS_EVENTS),
    entityType: z.string().max(40).optional(),
    entityId: z.string().max(120).optional(),
    orderId: z.string().max(120).optional(),
    valuePaise: z.number().int().min(0).max(500_000_000).optional(),
    couponCode: z.string().max(60).optional(),
    sourceChannel: z.string().max(60).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  });

  app.post('/api/analytics/event', (req: Request, res: Response) => {
    if (!checkRateLimit(`analytics:${getClientIp(req)}`, 120, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Rate limit exceeded.' });
    }
    const parsed = analyticsEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Unsupported analytics event payload.' });
    }

    const state = loadGrowthState();
    const d = parsed.data;
    const dedupKey = d.eventName === 'purchase' && d.orderId ? `purchase:${d.orderId}` : undefined;
    if (dedupKey && state.analyticsEvents.some((e) => e.dedupKey === dedupKey)) {
      return res.json({ ok: true, deduplicated: true });
    }

    const sanitizedMeta = sanitizeAnalyticsMetadata(d.metadata);
    const ev: AnalyticsEventRecord = {
      id: `evt-${crypto.randomUUID()}`,
      eventName: d.eventName,
      entityType: d.entityType,
      entityId: d.entityId,
      orderId: d.orderId,
      valuePaise: d.valuePaise,
      couponCode: d.couponCode,
      sourceChannel: d.sourceChannel,
      dedupKey,
      metadata: sanitizedMeta,
      createdAt: new Date().toISOString(),
    };
    state.analyticsEvents.unshift(ev);
    if (state.analyticsEvents.length > 5000) {
      state.analyticsEvents = state.analyticsEvents.slice(0, 5000);
    }
    saveGrowthState(state);

    return res.status(201).json({ ok: true, eventId: ev.id, deduplicated: false });
  });

  // ---------------------------------------------------------------------------
  // 3. Admin SEO Settings, Robots, Redirects & Technical Audit
  // ---------------------------------------------------------------------------
  app.get('/api/admin/seo/settings', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    res.setHeader('Cache-Control', 'no-store');
    const state = loadGrowthState();
    const base = getRequestBaseUrl(req);
    return res.json({
      ok: true,
      trackingConfig: {
        ...state.trackingConfig,
        gscApiConnected: false, // Honest status unless GSC OAuth API is configured
      },
      seoEntities: state.seoEntities,
      redirects: state.redirects,
      sitemaps: [
        `${base}/sitemap.xml`,
        `${base}/sitemap-products.xml`,
        `${base}/sitemap-categories.xml`,
        `${base}/sitemap-exams.xml`,
        `${base}/sitemap-pages.xml`,
        `${base}/sitemap-posts.xml`,
      ],
      latestAudit: state.auditJobs[0] || null,
      checklistDisclaimer: 'Internal SEO checklists do not guarantee Google indexing or rankings.',
    });
  });

  const trackingSchema = z.object({
    gscVerificationMeta: z.string().max(180).optional(),
    gscPropertyUrl: z.string().max(240).optional(),
    ga4MeasurementId: z.string().max(40).optional(),
    gtmContainerId: z.string().max(40).optional(),
  });

  app.put('/api/admin/integrations/tracking', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = trackingSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid tracking settings.' });
    const state = loadGrowthState();
    state.trackingConfig = {
      ...state.trackingConfig,
      ...(parsed.data.gscVerificationMeta !== undefined ? { gscVerificationMeta: parsed.data.gscVerificationMeta.trim() } : {}),
      ...(parsed.data.gscPropertyUrl !== undefined ? { gscPropertyUrl: parsed.data.gscPropertyUrl.trim() } : {}),
      ...(parsed.data.ga4MeasurementId !== undefined ? { ga4MeasurementId: parsed.data.ga4MeasurementId.trim() } : {}),
      ...(parsed.data.gtmContainerId !== undefined ? { gtmContainerId: parsed.data.gtmContainerId.trim() } : {}),
      gscApiConnected: false,
      updatedBy: 'super_admin',
      updatedAt: new Date().toISOString(),
    };
    saveGrowthState(state);
    return res.json({ ok: true, trackingConfig: state.trackingConfig });
  });

  const seoEntitySchema = z.object({
    scope: z.enum(['global', 'homepage', 'product', 'category', 'exam', 'mock_test', 'landing_page', 'blog_post', 'free_resource']),
    entityKey: z.string().min(1).max(160),
    seoTitle: z.string().max(120).optional(),
    metaDescription: z.string().max(320).optional(),
    focusKeywords: z.array(z.string().max(60)).max(15).optional(),
    canonicalUrl: z.string().max(300).optional(),
    ogTitle: z.string().max(120).optional(),
    ogDescription: z.string().max(320).optional(),
    ogImageUrl: z.string().max(400).optional(),
    twitterTitle: z.string().max(120).optional(),
    twitterDescription: z.string().max(320).optional(),
    twitterImageUrl: z.string().max(400).optional(),
    robotsIndex: z.boolean().default(true),
    robotsFollow: z.boolean().default(true),
    robotsExtra: z.string().max(120).optional(),
    breadcrumbLabel: z.string().max(80).optional(),
    schemaType: z.string().max(60).optional(),
  });

  app.put('/api/admin/seo/entities', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = seoEntitySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid SEO entity fields.' });
    }
    const d = parsed.data;
    if (d.canonicalUrl && !d.canonicalUrl.startsWith('https://')) {
      return res.status(400).json({ ok: false, error: 'Canonical URL must begin with https://.' });
    }
    const state = loadGrowthState();
    const now = new Date().toISOString();
    const idx = state.seoEntities.findIndex((e) => e.scope === d.scope && e.entityKey === d.entityKey);
    const record: SeoEntitySetting = {
      id: idx >= 0 ? state.seoEntities[idx].id : `seo-${crypto.randomUUID()}`,
      scope: d.scope as SeoScope,
      entityKey: d.entityKey,
      seoTitle: d.seoTitle?.trim(),
      metaDescription: d.metaDescription?.trim(),
      focusKeywords: (d.focusKeywords || []).map((k) => k.trim()).filter(Boolean),
      canonicalUrl: d.canonicalUrl?.trim(),
      ogTitle: d.ogTitle?.trim(),
      ogDescription: d.ogDescription?.trim(),
      ogImageUrl: d.ogImageUrl?.trim(),
      twitterTitle: d.twitterTitle?.trim(),
      twitterDescription: d.twitterDescription?.trim(),
      twitterImageUrl: d.twitterImageUrl?.trim(),
      robotsIndex: d.robotsIndex,
      robotsFollow: d.robotsFollow,
      robotsExtra: d.robotsExtra?.trim(),
      breadcrumbLabel: d.breadcrumbLabel?.trim(),
      schemaType: d.schemaType?.trim(),
      updatedBy: 'super_admin',
      updatedAt: now,
    };
    if (idx >= 0) state.seoEntities[idx] = record;
    else state.seoEntities.unshift(record);
    saveGrowthState(state);

    const checklist = evaluateSeoReadinessChecklist({
      title: record.seoTitle,
      description: record.metaDescription,
      focusKeyword: record.focusKeywords[0],
      canonicalUrl: record.canonicalUrl,
      ogImageUrl: record.ogImageUrl,
      isIndexable: record.robotsIndex,
    });
    return res.json({ ok: true, entity: record, checklist });
  });

  app.put('/api/admin/seo/robots', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    const check = validateRobotsTxtSafety(content);
    if (!check.ok) {
      return res.status(400).json({ ok: false, error: check.error });
    }
    const state = loadGrowthState();
    state.trackingConfig.robotsTxtContent = check.sanitized;
    state.trackingConfig.updatedBy = 'super_admin';
    state.trackingConfig.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({
      ok: true,
      robotsTxtContent: check.sanitized,
      securityNote: 'robots.txt guides crawlers only. It does NOT protect private PDFs, APIs, or admin routes.',
    });
  });

  app.get('/api/admin/seo/redirects', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({ ok: true, redirects: state.redirects });
  });

  const redirectCreateSchema = z.object({
    fromPath: z.string().min(1).max(220),
    toPath: z.string().max(220).nullable().optional(),
    statusCode: z.union([z.literal(301), z.literal(302), z.literal(410)]).default(301),
    reason: z.string().max(200).optional(),
  });

  app.post('/api/admin/seo/redirects', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = redirectCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid redirect fields.' });
    const state = loadGrowthState();
    const check = validateRedirectRuleInput(
      parsed.data.fromPath,
      parsed.data.toPath,
      parsed.data.statusCode,
      state.redirects
    );
    if (!check.ok) return res.status(400).json({ ok: false, error: check.error });

    const now = new Date().toISOString();
    const existing = state.redirects.find((r) => r.fromPath === check.fromPath);
    if (existing) {
      existing.toPath = check.toPath;
      existing.statusCode = parsed.data.statusCode;
      existing.reason = parsed.data.reason?.trim();
      existing.isActive = true;
      existing.updatedAt = now;
      saveGrowthState(state);
      return res.json({ ok: true, redirect: existing });
    }
    const rule: RedirectRuleRecord = {
      id: `red-${crypto.randomUUID()}`,
      fromPath: check.fromPath,
      toPath: check.toPath,
      statusCode: parsed.data.statusCode,
      reason: parsed.data.reason?.trim(),
      isActive: true,
      hitCount: 0,
      createdBy: 'super_admin',
      createdAt: now,
      updatedAt: now,
    };
    state.redirects.unshift(rule);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, redirect: rule });
  });

  app.delete('/api/admin/seo/redirects/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const before = state.redirects.length;
    state.redirects = state.redirects.filter((r) => r.id !== req.params.id);
    if (state.redirects.length === before) {
      return res.status(404).json({ ok: false, error: 'Redirect rule not found.' });
    }
    saveGrowthState(state);
    return res.json({ ok: true });
  });

  app.post('/api/admin/seo/audit/run', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    if (!checkRateLimit(`seo-audit:${getClientIp(req)}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Please wait before running another SEO audit.' });
    }
    const state = loadGrowthState();
    const job = executeInternalSeoAudit(state, 'super_admin');
    state.auditJobs.unshift(job);
    state.auditJobs = state.auditJobs.slice(0, 20);
    saveGrowthState(state);
    return res.json({ ok: true, job });
  });

  app.get('/api/admin/seo/audit/latest', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({ ok: true, latest: state.auditJobs[0] || null, history: state.auditJobs.slice(0, 10) });
  });

  // ---------------------------------------------------------------------------
  // 4. Admin Blog & Educational Content CMS (linked to Phase 7 Verification)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/blog', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const includeDeleted = req.query.includeDeleted === '1';
    const posts = includeDeleted ? state.blogPosts : state.blogPosts.filter((p) => !p.deletedAt);
    return res.json({ ok: true, categories: state.blogCategories, posts });
  });

  const blogUpsertSchema = z.object({
    title: z.string().min(3).max(180),
    slug: z.string().max(120).optional(),
    categorySlug: z.string().min(1).max(80).default('preparation-guides'),
    tags: z.array(z.string().max(40)).max(15).optional(),
    excerpt: z.string().max(400).default(''),
    bodyMarkdown: z.string().max(40_000).default(''),
    featuredImageUrl: z.string().max(400).optional(),
    featuredImageAlt: z.string().max(200).optional(),
    authorName: z.string().max(100).default('NETDigital Editorial Team'),
    relatedProductIds: z.array(z.string().max(80)).max(10).optional(),
    relatedMockTestIds: z.array(z.string().max(80)).max(10).optional(),
    seoTitle: z.string().max(120).optional(),
    seoDescription: z.string().max(320).optional(),
    focusKeywords: z.array(z.string().max(60)).max(12).optional(),
    canonicalUrl: z.string().max(300).optional(),
    scheduledPublishAt: z.string().optional(),
    status: z.enum(['draft', 'pending_review', 'verified', 'scheduled', 'published', 'rejected', 'archived']).optional(),
  });

  app.post('/api/admin/blog', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = blogUpsertSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid blog post payload.' });
    const d = parsed.data;
    const slug = slugifyText(d.slug || d.title);
    if (!slug) return res.status(400).json({ ok: false, error: 'Could not generate a valid slug.' });

    const state = loadGrowthState();
    if (state.blogPosts.some((p) => p.slug === slug && !p.deletedAt)) {
      return res.status(409).json({ ok: false, error: `A blog post with slug "${slug}" already exists.` });
    }
    const now = new Date().toISOString();
    const post: BlogPostRecord = {
      id: `blog-${crypto.randomUUID()}`,
      title: d.title.trim(),
      slug,
      categorySlug: d.categorySlug,
      tags: (d.tags || []).map((t) => t.trim()).filter(Boolean),
      excerpt: d.excerpt.trim(),
      bodyMarkdown: d.bodyMarkdown,
      featuredImageUrl: d.featuredImageUrl?.trim() || undefined,
      featuredImageAlt: d.featuredImageAlt?.trim() || undefined,
      authorName: d.authorName.trim() || 'NETDigital Editorial Team',
      relatedProductIds: d.relatedProductIds || [],
      relatedMockTestIds: d.relatedMockTestIds || [],
      seoTitle: d.seoTitle?.trim() || undefined,
      seoDescription: d.seoDescription?.trim() || undefined,
      focusKeywords: d.focusKeywords || [],
      canonicalUrl: d.canonicalUrl?.trim() || undefined,
      scheduledPublishAt: d.scheduledPublishAt || undefined,
      status: d.status === 'published' ? 'draft' : (d.status || 'draft'), // Require explicit review/publish
      createdBy: 'super_admin',
      updatedBy: 'super_admin',
      createdAt: now,
      updatedAt: now,
    };
    state.blogPosts.unshift(post);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, post });
  });

  app.put('/api/admin/blog/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = blogUpsertSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid blog update fields.' });
    const state = loadGrowthState();
    const post = state.blogPosts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ ok: false, error: 'Blog post not found.' });

    const d = parsed.data;
    if (d.title !== undefined) post.title = d.title.trim();
    if (d.slug !== undefined) {
      const nextSlug = slugifyText(d.slug);
      if (nextSlug && nextSlug !== post.slug) {
        if (state.blogPosts.some((p) => p.id !== post.id && p.slug === nextSlug && !p.deletedAt)) {
          return res.status(409).json({ ok: false, error: `Slug "${nextSlug}" is already in use.` });
        }
        post.slug = nextSlug;
      }
    }
    if (d.categorySlug !== undefined) post.categorySlug = d.categorySlug;
    if (d.tags !== undefined) post.tags = d.tags.map((t) => t.trim()).filter(Boolean);
    if (d.excerpt !== undefined) post.excerpt = d.excerpt.trim();
    if (d.bodyMarkdown !== undefined) post.bodyMarkdown = d.bodyMarkdown;
    if (d.featuredImageUrl !== undefined) post.featuredImageUrl = d.featuredImageUrl.trim() || undefined;
    if (d.featuredImageAlt !== undefined) post.featuredImageAlt = d.featuredImageAlt.trim() || undefined;
    if (d.authorName !== undefined) post.authorName = d.authorName.trim();
    if (d.relatedProductIds !== undefined) post.relatedProductIds = d.relatedProductIds;
    if (d.relatedMockTestIds !== undefined) post.relatedMockTestIds = d.relatedMockTestIds;
    if (d.seoTitle !== undefined) post.seoTitle = d.seoTitle.trim() || undefined;
    if (d.seoDescription !== undefined) post.seoDescription = d.seoDescription.trim() || undefined;
    if (d.focusKeywords !== undefined) post.focusKeywords = d.focusKeywords;
    if (d.canonicalUrl !== undefined) post.canonicalUrl = d.canonicalUrl.trim() || undefined;
    if (d.scheduledPublishAt !== undefined) post.scheduledPublishAt = d.scheduledPublishAt || undefined;
    if (d.status !== undefined) {
      post.status = d.status;
      if (d.status === 'published' && !post.publishedAt) {
        post.publishedAt = new Date().toISOString();
      }
    }
    post.updatedBy = 'super_admin';
    post.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({ ok: true, post });
  });

  app.delete('/api/admin/blog/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const post = state.blogPosts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ ok: false, error: 'Blog post not found.' });
    post.deletedAt = new Date().toISOString();
    post.updatedAt = post.deletedAt;
    saveGrowthState(state);
    return res.json({ ok: true, post });
  });

  app.post('/api/admin/blog/:id/restore', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const post = state.blogPosts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ ok: false, error: 'Blog post not found.' });
    post.deletedAt = undefined;
    post.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({ ok: true, post });
  });

  app.post('/api/admin/blog/:id/submit-review', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const post = state.blogPosts.find((p) => p.id === req.params.id && !p.deletedAt);
    if (!post) return res.status(404).json({ ok: false, error: 'Blog post not found.' });

    const now = new Date().toISOString();
    const vState = loadVerificationState();
    const reqId = post.verificationRequestId || `vreq-${crypto.randomUUID()}`;
    const existing = vState.requests.find((r) => r.id === reqId);
    if (!existing) {
      const revisionId = `rev-${post.updatedAt}`;
      vState.requests.unshift({
        id: reqId,
        module: 'website_page',
        recordId: post.id,
        revisionId,
        title: `[Blog] ${post.title}`,
        summary: 'Educational article submitted for human factual & SEO verification.',
        status: 'pending_review',
        priority: 'normal',
        submittedBy: 'super_admin',
        assignedReviewer: null,
        requiresIndependentReviewer: false,
        lastReason: 'Submitted from Phase 8 Blog CMS.',
        validationErrors: [],
        checklistResults: [
          {
            checklistId: 'blog-review',
            itemId: 'blog-facts',
            revisionId,
            passed: false,
            note: 'Human factual & exam-date accuracy check required before publishing.',
            checkedBy: '',
            checkedAt: '',
          },
          {
            checklistId: 'blog-review',
            itemId: 'blog-seo',
            revisionId,
            passed: false,
            note: 'Unique title, meta description & image alt text verification required.',
            checkedBy: '',
            checkedAt: '',
          },
        ],
        reviews: [],
        metadata: { categorySlug: post.categorySlug, slug: post.slug, source: 'phase8_blog_cms' },
        versionLock: 1,
        createdAt: now,
        updatedAt: now,
      });
      appendVerificationHistory(vState, {
        requestId: reqId,
        revisionId,
        actorEmail: 'super_admin',
        actorRole: 'super_admin',
        previousStatus: 'draft',
        newStatus: 'pending_review',
        action: 'submit_blog_review',
        reason: `Submitted blog article "${post.title}" from Phase 8 Blog CMS.`,
      });
      appendVerificationAudit(vState, {
        actorEmail: 'super_admin',
        actorRole: 'super_admin',
        module: 'website_page',
        recordId: post.id,
        revisionId,
        action: 'submit_blog_review',
        previousStatus: 'draft',
        newStatus: 'pending_review',
        reason: `Queued blog article "${post.title}" for factual review.`,
        metadata: { requestId: reqId, slug: post.slug },
      });
      saveVerificationState(vState);
    }

    post.status = 'pending_review';
    post.verificationRequestId = reqId;
    post.updatedAt = now;
    saveGrowthState(state);
    return res.json({ ok: true, post, verificationRequestId: reqId });
  });

  // ---------------------------------------------------------------------------
  // 5. Email Marketing Centre (Honest Provider Status — Never Simulates Sends)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/email/overview', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const providerConfigured = Boolean(getResendApiKey());
    return res.json({
      ok: true,
      provider: {
        name: 'Resend',
        configured: providerConfigured,
        statusMessage: providerConfigured
          ? 'RESEND_API_KEY detected.'
          : 'Email delivery provider is not configured (RESEND_API_KEY unset). Campaigns will be recorded as "provider_not_configured" and never simulated as sent.',
      },
      stats: {
        totalSubscribers: state.subscribers.length,
        activeSubscribed: state.subscribers.filter((s) => s.status === 'subscribed' && s.consentVerified).length,
        unsubscribed: state.subscribers.filter((s) => s.status === 'unsubscribed').length,
        consentEvents: state.consentLedger.length,
      },
      subscribers: state.subscribers.slice(0, 100).map((s) => ({
        id: s.id,
        emailMasked: maskEmail(s.email),
        fullName: s.fullName || '',
        status: s.status,
        source: s.source,
        tags: s.tags,
        consentVerified: s.consentVerified,
        consentRecordedAt: s.consentRecordedAt,
        createdAt: s.createdAt,
      })),
      templates: state.emailTemplates,
      campaigns: state.emailCampaigns,
      deliveryLogs: state.emailDeliveryLogs.slice(0, 100).map((l) => ({
        ...l,
        recipientEmail: maskEmail(l.recipientEmail),
      })),
    });
  });

  const emailTemplateSchema = z.object({
    name: z.string().min(2).max(100),
    templateType: z.enum(['newsletter', 'promotion', 'cart_recovery', 'welcome', 'free_resource', 'exam_alert']),
    subject: z.string().min(2).max(180),
    previewText: z.string().max(240).default(''),
    bodyText: z.string().min(5).max(10_000),
    isActive: z.boolean().default(true),
  });

  app.post('/api/admin/email/templates', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = emailTemplateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid email template fields.' });
    const state = loadGrowthState();
    const now = new Date().toISOString();
    const tpl = {
      id: `etpl-${crypto.randomUUID()}`,
      ...parsed.data,
      updatedBy: 'super_admin',
      updatedAt: now,
    };
    state.emailTemplates.unshift(tpl);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, template: tpl });
  });

  const emailCampaignSchema = z.object({
    title: z.string().min(2).max(140),
    templateId: z.string().optional(),
    subject: z.string().min(2).max(180),
    bodyText: z.string().min(5).max(10_000),
    audienceSegment: z.enum(['all_subscribed', 'newsletter_only', 'free_lead_subscribers', 'exam_tag', 'customers_with_consent']),
    audienceTag: z.string().max(40).optional(),
    scheduledFor: z.string().optional(),
  });

  app.post('/api/admin/email/campaigns', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = emailCampaignSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid email campaign payload.' });
    const state = loadGrowthState();
    const now = new Date().toISOString();
    const campaign: EmailCampaignRecord = {
      id: `ecamp-${crypto.randomUUID()}`,
      title: parsed.data.title.trim(),
      templateId: parsed.data.templateId,
      subject: parsed.data.subject.trim(),
      bodyText: parsed.data.bodyText,
      audienceSegment: parsed.data.audienceSegment,
      audienceTag: parsed.data.audienceTag?.trim().toLowerCase() || undefined,
      status: parsed.data.scheduledFor ? 'scheduled' : 'draft',
      recipientCount: 0,
      sentCount: 0,
      failedCount: 0,
      scheduledFor: parsed.data.scheduledFor,
      createdBy: 'super_admin',
      createdAt: now,
      updatedAt: now,
    };
    state.emailCampaigns.unshift(campaign);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, campaign });
  });

  app.post('/api/admin/email/campaigns/:id/send', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const campaign = state.emailCampaigns.find((c) => c.id === req.params.id);
    if (!campaign) return res.status(404).json({ ok: false, error: 'Email campaign not found.' });

    const eligible = state.subscribers.filter((s) => {
      if (s.status !== 'subscribed' || !s.consentVerified) return false;
      if (campaign.audienceSegment === 'exam_tag' && campaign.audienceTag) {
        return s.tags.includes(campaign.audienceTag);
      }
      if (campaign.audienceSegment === 'free_lead_subscribers') {
        return s.source.includes('free');
      }
      return true;
    });

    campaign.recipientCount = eligible.length;
    const now = new Date().toISOString();
    const apiKey = getResendApiKey();
    if (!apiKey) {
      campaign.status = 'provider_not_configured';
      campaign.lastError = 'RESEND_API_KEY is not configured. Delivery was not attempted or simulated.';
      campaign.updatedAt = now;
      state.emailDeliveryLogs.unshift({
        id: `elog-${crypto.randomUUID()}`,
        campaignId: campaign.id,
        recipientEmail: eligible[0]?.email || 'none@local',
        templateType: 'campaign',
        provider: 'resend',
        status: 'provider_not_configured',
        errorMessage: campaign.lastError,
        idempotencyKey: `camp:${campaign.id}:noconfig:${now.slice(0, 13)}`,
        createdAt: now,
      });
      saveGrowthState(state);
      return res.json({
        ok: true,
        status: 'provider_not_configured',
        campaign,
        message: 'Email provider is not configured. Campaign saved as provider_not_configured (not marked sent).',
      });
    }

    // Provider configured — dispatch via Resend REST API honestly per recipient
    let sentCount = 0;
    let failedCount = 0;
    const fromAddr = process.env.EMAIL_FROM || 'NETDigital <noreply@shop.netoday.in>';
    for (const sub of eligible.slice(0, 100)) {
      const idemKey = `camp:${campaign.id}:${sub.id}`;
      if (state.emailDeliveryLogs.some((l) => l.idempotencyKey === idemKey)) continue;
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: fromAddr, to: sub.email, subject: campaign.subject, text: campaign.bodyText }),
        });
        const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
        const ok = resp.ok;
        if (ok) sentCount += 1;
        else failedCount += 1;
        state.emailDeliveryLogs.unshift({
          id: `elog-${crypto.randomUUID()}`,
          campaignId: campaign.id,
          recipientEmail: sub.email,
          templateType: 'campaign',
          provider: 'resend',
          providerMessageId: data.id,
          status: ok ? 'sent' : 'failed',
          errorMessage: ok ? undefined : (data.message || `HTTP ${resp.status}`),
          idempotencyKey: idemKey,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        failedCount += 1;
        state.emailDeliveryLogs.unshift({
          id: `elog-${crypto.randomUUID()}`,
          campaignId: campaign.id,
          recipientEmail: sub.email,
          templateType: 'campaign',
          provider: 'resend',
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : 'Network error',
          idempotencyKey: idemKey,
          createdAt: new Date().toISOString(),
        });
      }
    }
    campaign.sentCount = sentCount;
    campaign.failedCount = failedCount;
    campaign.status = failedCount > 0 && sentCount === 0 ? 'failed' : 'sent';
    campaign.sentAt = new Date().toISOString();
    campaign.updatedAt = campaign.sentAt;
    saveGrowthState(state);
    return res.json({ ok: true, status: campaign.status, campaign });
  });

  // ---------------------------------------------------------------------------
  // 6. Consent-Aware Abandoned Cart Recovery (1h / 24h / 72h, deduped)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/abandoned-carts', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({
      ok: true,
      config: state.abandonedCartConfig,
      carts: state.abandonedCarts.map((c) => ({
        id: c.id,
        sessionId: c.sessionId,
        emailMasked: c.email ? maskEmail(c.email) : '(no email)',
        consentedForRecovery: c.consentedForRecovery,
        items: c.items,
        totalPaise: c.totalPaise,
        couponCode: c.couponCode,
        status: c.status,
        reminderStage: c.reminderStage,
        reminder1hSentAt: c.reminder1hSentAt,
        reminder24hSentAt: c.reminder24hSentAt,
        reminder72hSentAt: c.reminder72hSentAt,
        recoveryTokenExpiresAt: c.recoveryTokenExpiresAt,
        createdAt: c.createdAt,
      })),
    });
  });

  const cartConfigSchema = z.object({
    isEnabled: z.boolean().optional(),
    reminder1hMinutes: z.number().int().min(15).max(1440).optional(),
    reminder24hMinutes: z.number().int().min(60).max(10080).optional(),
    reminder72hMinutes: z.number().int().min(180).max(20160).optional(),
    defaultCouponCode: z.string().max(40).optional(),
    requireExplicitConsent: z.boolean().optional(),
    tokenExpiryHours: z.number().int().min(12).max(240).optional(),
  });

  app.put('/api/admin/abandoned-carts/config', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = cartConfigSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid abandoned cart config.' });
    const state = loadGrowthState();
    state.abandonedCartConfig = { ...state.abandonedCartConfig, ...parsed.data };
    saveGrowthState(state);
    return res.json({ ok: true, config: state.abandonedCartConfig });
  });

  const trackCartSchema = z.object({
    sessionId: z.string().min(4).max(120),
    email: z.string().email().max(180).optional(),
    consentedForRecovery: z.boolean().default(false),
    items: z.array(
      z.object({
        productId: z.string().min(1).max(80),
        title: z.string().min(1).max(160),
        pricePaise: z.number().int().min(0),
        quantity: z.number().int().min(1).max(20),
      })
    ).min(1).max(25),
    couponCode: z.string().max(40).optional(),
    createdAtOverride: z.string().optional(),
  });

  app.post('/api/admin/abandoned-carts/track', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = trackCartSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid cart tracking payload.' });
    const state = loadGrowthState();
    const { raw, hash } = generateOpaqueToken();
    const now = parsed.data.createdAtOverride && !Number.isNaN(Date.parse(parsed.data.createdAtOverride))
      ? parsed.data.createdAtOverride
      : new Date().toISOString();
    const totalPaise = parsed.data.items.reduce((sum, i) => sum + i.pricePaise * i.quantity, 0);
    const expiresAt = new Date(Date.now() + state.abandonedCartConfig.tokenExpiryHours * 3600_000).toISOString();
    const cart: AbandonedCartRecord = {
      id: `cart-${crypto.randomUUID()}`,
      sessionId: parsed.data.sessionId,
      email: parsed.data.email?.trim().toLowerCase(),
      consentedForRecovery: parsed.data.consentedForRecovery,
      items: parsed.data.items,
      totalPaise,
      couponCode: parsed.data.couponCode || state.abandonedCartConfig.defaultCouponCode,
      recoveryTokenHash: hash,
      recoveryTokenExpiresAt: expiresAt,
      status: parsed.data.consentedForRecovery ? 'open' : 'suppressed_no_consent',
      reminderStage: 0,
      createdAt: now,
      updatedAt: now,
    };
    state.abandonedCarts.unshift(cart);
    saveGrowthState(state);
    return res.status(201).json({
      ok: true,
      cartId: cart.id,
      status: cart.status,
      // Returned once for email dispatch assembly — never exposed in public GET listing
      recoveryTokenOnce: raw,
    });
  });

  app.post('/api/admin/abandoned-carts/run-reminders', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cfg = state.abandonedCartConfig;
    const hasProvider = Boolean(getResendApiKey());
    let processed = 0;
    let skipped = 0;
    let queued = 0;

    for (const cart of state.abandonedCarts) {
      const check = isCartSuppressed(state, cart);
      if (check.suppressed) {
        skipped += 1;
        continue;
      }
      const ageMinutes = (nowMs - Date.parse(cart.createdAt)) / 60_000;
      let targetStage = 0;
      if (ageMinutes >= cfg.reminder72hMinutes && !cart.reminder72hSentAt) targetStage = 3;
      else if (ageMinutes >= cfg.reminder24hMinutes && !cart.reminder24hSentAt) targetStage = 2;
      else if (ageMinutes >= cfg.reminder1hMinutes && !cart.reminder1hSentAt) targetStage = 1;
      if (targetStage === 0) continue;

      const idemKey = `cart:${cart.id}:stage${targetStage}`;
      if (state.emailDeliveryLogs.some((l) => l.idempotencyKey === idemKey)) {
        skipped += 1;
        continue;
      }
      processed += 1;
      queued += 1;
      if (targetStage === 1) cart.reminder1hSentAt = nowIso;
      if (targetStage === 2) cart.reminder24hSentAt = nowIso;
      if (targetStage === 3) cart.reminder72hSentAt = nowIso;
      cart.reminderStage = Math.max(cart.reminderStage, targetStage);
      cart.updatedAt = nowIso;

      const log: EmailDeliveryLogRecord = {
        id: `elog-${crypto.randomUUID()}`,
        abandonedCartId: cart.id,
        recipientEmail: cart.email!,
        templateType: `cart_recovery_stage_${targetStage}`,
        provider: 'resend',
        status: hasProvider ? 'queued' : 'provider_not_configured',
        errorMessage: hasProvider ? undefined : 'RESEND_API_KEY unset; recorded cleanly without faking sent status.',
        idempotencyKey: idemKey,
        createdAt: nowIso,
      };
      state.emailDeliveryLogs.unshift(log);
    }
    saveGrowthState(state);
    return res.json({ ok: true, processed, queued, skipped, providerConfigured: hasProvider });
  });

  // ---------------------------------------------------------------------------
  // 7. Referral Programme (Anti-Self-Referral, Verified Order, Refund Reversal)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/referrals', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({
      ok: true,
      config: state.referralConfig,
      codes: state.referralCodes,
      conversions: state.referralConversions.map((c) => ({ ...c, referredEmail: maskEmail(c.referredEmail) })),
    });
  });

  app.put('/api/admin/referrals/config', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const body = req.body || {};
    if (typeof body.isEnabled === 'boolean') state.referralConfig.isEnabled = body.isEnabled;
    if (['fixed_paise', 'percent', 'coupon'].includes(body.defaultRewardType)) {
      state.referralConfig.defaultRewardType = body.defaultRewardType;
    }
    if (typeof body.defaultRewardValue === 'number' && body.defaultRewardValue >= 0) {
      state.referralConfig.defaultRewardValue = Math.round(body.defaultRewardValue);
    }
    if (typeof body.minPurchasePaise === 'number' && body.minPurchasePaise >= 0) {
      state.referralConfig.minPurchasePaise = Math.round(body.minPurchasePaise);
    }
    saveGrowthState(state);
    return res.json({ ok: true, config: state.referralConfig });
  });

  const refCodeSchema = z.object({
    code: z.string().min(4).max(32).regex(/^[A-Z0-9_-]+$/i),
    ownerCustomerId: z.string().min(1).max(100),
    ownerEmail: z.string().email().max(180),
    rewardType: z.enum(['fixed_paise', 'percent', 'coupon']).optional(),
    rewardValue: z.number().int().min(0).max(500_000).optional(),
    minPurchasePaise: z.number().int().min(0).max(500_000_000).optional(),
    maxUses: z.number().int().min(1).max(10_000).optional(),
    expiresAt: z.string().optional(),
  });

  app.post('/api/admin/referrals/codes', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = refCodeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid referral code payload.' });
    const state = loadGrowthState();
    const code = parsed.data.code.toUpperCase();
    if (state.referralCodes.some((c) => c.code === code)) {
      return res.status(409).json({ ok: false, error: `Referral code "${code}" already exists.` });
    }
    const cfg = state.referralConfig;
    const rec: ReferralCodeRecord = {
      id: `refc-${crypto.randomUUID()}`,
      code,
      ownerCustomerId: parsed.data.ownerCustomerId,
      ownerEmail: parsed.data.ownerEmail.trim().toLowerCase(),
      rewardType: parsed.data.rewardType || cfg.defaultRewardType,
      rewardValue: parsed.data.rewardValue ?? cfg.defaultRewardValue,
      minPurchasePaise: parsed.data.minPurchasePaise ?? cfg.minPurchasePaise,
      maxUses: parsed.data.maxUses ?? cfg.defaultMaxUses,
      usedCount: 0,
      expiresAt: parsed.data.expiresAt,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    state.referralCodes.unshift(rec);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, referralCode: rec });
  });

  const refConvertSchema = z.object({
    code: z.string().min(4).max(32),
    referredCustomerId: z.string().min(1).max(100),
    referredEmail: z.string().email().max(180),
    orderId: z.string().min(1).max(120),
    orderAmountPaise: z.number().int().min(0),
    paymentVerified: z.boolean(),
  });

  app.post('/api/admin/referrals/convert', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = refConvertSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid referral conversion payload.' });
    if (!parsed.data.paymentVerified) {
      return res.status(400).json({ ok: false, error: 'Referral rewards can only be issued after verified payment.' });
    }
    const state = loadGrowthState();
    const ref = state.referralCodes.find((r) => r.code === parsed.data.code.toUpperCase());
    if (!ref) return res.status(404).json({ ok: false, error: 'Referral code not found.' });

    const eligibility = checkReferralEligibility({
      referrerCustomerId: ref.ownerCustomerId,
      referrerEmail: ref.ownerEmail,
      referredCustomerId: parsed.data.referredCustomerId,
      referredEmail: parsed.data.referredEmail,
      orderAmountPaise: parsed.data.orderAmountPaise,
      minPurchasePaise: ref.minPurchasePaise,
      usedCount: ref.usedCount,
      maxUses: ref.maxUses,
      expiresAt: ref.expiresAt,
      isActive: ref.isActive,
      orderAlreadyRewarded: state.referralConversions.some((c) => c.orderId === parsed.data.orderId),
    });
    if (!eligibility.ok) {
      return res.status(400).json({ ok: false, error: eligibility.reason });
    }

    const rewardPaise =
      ref.rewardType === 'percent'
        ? Math.round((parsed.data.orderAmountPaise * ref.rewardValue) / 100)
        : ref.rewardValue;
    const now = new Date().toISOString();
    const conv = {
      id: `refv-${crypto.randomUUID()}`,
      referralCodeId: ref.id,
      code: ref.code,
      referrerCustomerId: ref.ownerCustomerId,
      referredCustomerId: parsed.data.referredCustomerId,
      referredEmail: parsed.data.referredEmail.trim().toLowerCase(),
      orderId: parsed.data.orderId,
      orderAmountPaise: parsed.data.orderAmountPaise,
      rewardPaise,
      status: 'rewarded' as const,
      createdAt: now,
      updatedAt: now,
    };
    ref.usedCount += 1;
    state.referralConversions.unshift(conv);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, conversion: conv });
  });

  app.post('/api/admin/referrals/conversions/:id/reverse', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const conv = state.referralConversions.find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ ok: false, error: 'Conversion not found.' });
    conv.status = 'reversed_refund';
    conv.reversalReason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : 'Order refunded';
    conv.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({ ok: true, conversion: conv });
  });

  // ---------------------------------------------------------------------------
  // 8. Affiliate Management (Manual Approval Payouts — Zero Auto Transfers)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/affiliates', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({
      ok: true,
      affiliates: state.affiliates.map((a) => ({ ...a, emailMasked: maskEmail(a.email) })),
      commissions: state.affiliateCommissions,
      payouts: state.affiliatePayouts,
    });
  });

  const affiliateCreateSchema = z.object({
    applicantName: z.string().min(2).max(120),
    email: z.string().email().max(180),
    websiteOrChannel: z.string().max(240).optional(),
    trackingCode: z.string().min(3).max(32).regex(/^[A-Z0-9_-]+$/i),
    defaultCommissionPercent: z.number().min(0).max(50).default(10),
  });

  app.post('/api/admin/affiliates', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = affiliateCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid affiliate details.' });
    const state = loadGrowthState();
    const code = parsed.data.trackingCode.toUpperCase();
    if (state.affiliates.some((a) => a.trackingCode === code || a.email === parsed.data.email.toLowerCase())) {
      return res.status(409).json({ ok: false, error: 'Affiliate email or tracking code already exists.' });
    }
    const now = new Date().toISOString();
    const aff: AffiliateAccountRecord = {
      id: `aff-${crypto.randomUUID()}`,
      applicantName: parsed.data.applicantName.trim(),
      email: parsed.data.email.trim().toLowerCase(),
      websiteOrChannel: parsed.data.websiteOrChannel?.trim(),
      trackingCode: code,
      status: 'pending',
      defaultCommissionPercent: parsed.data.defaultCommissionPercent,
      productCommissionOverrides: {},
      createdAt: now,
      updatedAt: now,
    };
    state.affiliates.unshift(aff);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, affiliate: aff });
  });

  app.put('/api/admin/affiliates/:id/status', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const nextStatus = req.body?.status;
    if (!['pending', 'approved', 'rejected', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid affiliate status.' });
    }
    const state = loadGrowthState();
    const aff = state.affiliates.find((a) => a.id === req.params.id);
    if (!aff) return res.status(404).json({ ok: false, error: 'Affiliate not found.' });
    aff.status = nextStatus;
    if (nextStatus === 'approved') {
      aff.approvedBy = 'super_admin';
      aff.approvedAt = new Date().toISOString();
    }
    aff.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({ ok: true, affiliate: aff });
  });

  const commissionSchema = z.object({
    affiliateId: z.string().min(1),
    orderId: z.string().min(1).max(120),
    productId: z.string().min(1).max(120),
    orderAmountPaise: z.number().int().min(1),
  });

  app.post('/api/admin/affiliates/commission', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = commissionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid commission payload.' });
    const state = loadGrowthState();
    const aff = state.affiliates.find((a) => a.id === parsed.data.affiliateId);
    if (!aff || aff.status !== 'approved') {
      return res.status(400).json({ ok: false, error: 'Commission can only be recorded for approved affiliates.' });
    }
    const existing = state.affiliateCommissions.find(
      (c) => c.orderId === parsed.data.orderId && c.productId === parsed.data.productId
    );
    if (existing) {
      return res.json({ ok: true, deduplicated: true, commission: existing });
    }
    const pct = aff.productCommissionOverrides[parsed.data.productId] ?? aff.defaultCommissionPercent;
    const commissionPaise = Math.round((parsed.data.orderAmountPaise * pct) / 100);
    const now = new Date().toISOString();
    const rec: AffiliateCommissionRecord = {
      id: `acomm-${crypto.randomUUID()}`,
      affiliateId: aff.id,
      orderId: parsed.data.orderId,
      productId: parsed.data.productId,
      orderAmountPaise: parsed.data.orderAmountPaise,
      commissionPercent: pct,
      commissionPaise,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    state.affiliateCommissions.unshift(rec);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, deduplicated: false, commission: rec });
  });

  app.post('/api/admin/affiliates/payouts', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const affiliateId = String(req.body?.affiliateId || '');
    const amountPaise = Number(req.body?.amountPaise || 0);
    if (!affiliateId || !Number.isFinite(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ ok: false, error: 'Provide a valid affiliateId and positive amountPaise.' });
    }
    const state = loadGrowthState();
    const now = new Date().toISOString();
    const payout: AffiliatePayoutRecord = {
      id: `apay-${crypto.randomUUID()}`,
      affiliateId,
      amountPaise: Math.round(amountPaise),
      commissionIds: Array.isArray(req.body?.commissionIds) ? req.body.commissionIds : [],
      // Strictly manual approval — never initiates real-money automatic transfers
      status: 'pending_approval',
      referenceNote: typeof req.body?.referenceNote === 'string' ? req.body.referenceNote.slice(0, 200) : 'Manual transfer review required.',
      createdAt: now,
      updatedAt: now,
    };
    state.affiliatePayouts.unshift(payout);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, payout });
  });

  // ---------------------------------------------------------------------------
  // 9. Promotional Campaign Manager (Real Server-Side Validity)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/campaigns', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({ ok: true, campaigns: state.campaigns });
  });

  const campaignSchema = z.object({
    title: z.string().min(2).max(140),
    slug: z.string().max(120).optional(),
    campaignType: z.enum([
      'flash_sale', 'festival_offer', 'product_launch', 'exam_season',
      'membership_promo', 'bundle_offer', 'first_purchase', 'free_resource', 'landing_page',
    ]).default('flash_sale'),
    description: z.string().max(600).default(''),
    bannerText: z.string().max(200).default(''),
    ctaLabel: z.string().max(60).default('Explore Offer'),
    ctaUrl: z.string().max(200).default('/products'),
    couponCode: z.string().max(40).optional(),
    discountPercent: z.number().min(0).max(90).optional(),
    discountPaise: z.number().int().min(0).optional(),
    targetProductIds: z.array(z.string().max(80)).max(50).optional(),
    targetCategorySlugs: z.array(z.string().max(80)).max(30).optional(),
    startsAt: z.string().min(10),
    endsAt: z.string().min(10),
    isActive: z.boolean().default(false),
    landingPageSlug: z.string().max(120).optional(),
    showCountdown: z.boolean().default(true),
  });

  app.post('/api/admin/campaigns', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = campaignSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid campaign fields.' });
    const d = parsed.data;
    const win = validateCampaignWindow(d.startsAt, d.endsAt);
    if (!win.ok) return res.status(400).json({ ok: false, error: win.error });
    if (!isValidInternalUrl(d.ctaUrl)) {
      return res.status(400).json({ ok: false, error: 'CTA URL must be a safe internal path starting with /.' });
    }
    const state = loadGrowthState();
    const slug = slugifyText(d.slug || d.title);
    if (!slug || state.campaigns.some((c) => c.slug === slug)) {
      return res.status(409).json({ ok: false, error: 'Campaign slug is empty or already exists.' });
    }
    const now = new Date().toISOString();
    const camp: MarketingCampaignRecord = {
      id: `mcamp-${crypto.randomUUID()}`,
      title: d.title.trim(),
      slug,
      campaignType: d.campaignType,
      description: d.description.trim(),
      bannerText: d.bannerText.trim(),
      ctaLabel: d.ctaLabel.trim(),
      ctaUrl: d.ctaUrl.trim(),
      couponCode: d.couponCode?.trim().toUpperCase(),
      discountPercent: d.discountPercent,
      discountPaise: d.discountPaise,
      targetProductIds: d.targetProductIds || [],
      targetCategorySlugs: d.targetCategorySlugs || [],
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      isActive: d.isActive,
      landingPageSlug: d.landingPageSlug?.trim(),
      showCountdown: d.showCountdown,
      createdBy: 'super_admin',
      createdAt: now,
      updatedAt: now,
    };
    state.campaigns.unshift(camp);
    saveGrowthState(state);
    return res.status(201).json({ ok: true, campaign: camp });
  });

  app.delete('/api/admin/campaigns/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    state.campaigns = state.campaigns.filter((c) => c.id !== req.params.id);
    saveGrowthState(state);
    return res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 10. Real Business & Growth Analytics (Honest Unavailable External Traffic)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/analytics/growth', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const commerce = loadCommerceState();
    const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
    const cutoff = Date.now() - days * 86_400_000;

    const capturedOrders = commerce.orders.filter(
      (o) => o.status === 'paid' && Date.parse(o.createdAt) >= cutoff
    );
    const revenuePaise = capturedOrders.reduce((s, o) => s + Number(o.totalPaise || 0), 0);
    const eventsInRange = state.analyticsEvents.filter((e) => Date.parse(e.createdAt) >= cutoff);
    const eventCounts: Record<string, number> = {};
    for (const ev of eventsInRange) {
      eventCounts[ev.eventName] = (eventCounts[ev.eventName] || 0) + 1;
    }

    const ga4Configured = Boolean(state.trackingConfig.ga4MeasurementId);
    const gscConnected = false;

    return res.json({
      ok: true,
      rangeDays: days,
      realMetrics: {
        ordersCaptured: capturedOrders.length,
        revenuePaise,
        averageOrderValuePaise: capturedOrders.length > 0 ? Math.round(revenuePaise / capturedOrders.length) : 0,
        activeSubscribers: state.subscribers.filter((s) => s.status === 'subscribed' && s.consentVerified).length,
        abandonedCartsOpen: state.abandonedCarts.filter((c) => c.status === 'open').length,
        abandonedCartsRecovered: state.abandonedCarts.filter((c) => c.status === 'recovered').length,
        referralConversions: state.referralConversions.filter((c) => c.status === 'rewarded').length,
        affiliatePendingCommissionPaise: state.affiliateCommissions
          .filter((c) => c.status === 'pending' || c.status === 'approved')
          .reduce((s, c) => s + c.commissionPaise, 0),
        publishedBlogPosts: state.blogPosts.filter((p) => p.status === 'published' && !p.deletedAt).length,
        firstPartyEventCounts: eventCounts,
      },
      externalMetrics: {
        organicClicks: { value: null, unavailable: true, reason: gscConnected ? '' : 'Google Search Console API OAuth is not connected.' },
        organicImpressions: { value: null, unavailable: true, reason: gscConnected ? '' : 'Google Search Console API OAuth is not connected.' },
        externalVisitorTraffic: {
          value: null,
          unavailable: true,
          reason: ga4Configured
            ? 'GA4 Measurement ID saved; connect server-side GA4 Data API reporting to pull sessions here.'
            : 'GA4 is not configured yet.',
        },
      },
    });
  });

  // ---------------------------------------------------------------------------
  // 11. Business Automation Centre (Idempotent, Test Mode, Execution Logs)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/automation/rules', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    return res.json({
      ok: true,
      rules: state.automationRules,
      logs: state.automationLogs.slice(0, 80),
    });
  });

  app.put('/api/admin/automation/rules/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const rule = state.automationRules.find((r) => r.id === req.params.id);
    if (!rule) return res.status(404).json({ ok: false, error: 'Automation rule not found.' });
    if (typeof req.body?.isEnabled === 'boolean') rule.isEnabled = req.body.isEnabled;
    if (typeof req.body?.testMode === 'boolean') rule.testMode = req.body.testMode;
    if (typeof req.body?.rateLimitPerHour === 'number' && req.body.rateLimitPerHour >= 1 && req.body.rateLimitPerHour <= 600) {
      rule.rateLimitPerHour = Math.round(req.body.rateLimitPerHour);
    }
    rule.updatedAt = new Date().toISOString();
    saveGrowthState(state);
    return res.json({ ok: true, rule });
  });

  app.post('/api/admin/automation/rules/:id/run', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadGrowthState();
    const rule = state.automationRules.find((r) => r.id === req.params.id);
    if (!rule) return res.status(404).json({ ok: false, error: 'Automation rule not found.' });

    const testMode = typeof req.body?.testMode === 'boolean' ? req.body.testMode : rule.testMode;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim()
        : `${rule.id}:${new Date().toISOString().slice(0, 16)}`;

    const duplicate = state.automationLogs.find((l) => l.idempotencyKey === idempotencyKey);
    if (duplicate) {
      return res.json({ ok: true, deduplicated: true, log: duplicate });
    }

    const now = new Date().toISOString();
    let status: AutomationLogRecord['status'] = testMode ? 'simulated_test' : 'success';
    let message = '';
    const details: Record<string, string | number | boolean> = { testMode };

    if (rule.actionType === 'run_seo_audit') {
      if (testMode) {
        message = 'Test mode: SEO audit dry-run validated (no audit job persisted).';
      } else {
        const job = executeInternalSeoAudit(state, `automation:${rule.id}`);
        state.auditJobs.unshift(job);
        state.auditJobs = state.auditJobs.slice(0, 20);
        message = `SEO audit completed: ${job.totalUrlsChecked} URLs checked, ${job.criticalCount} critical.`;
        details.urlsChecked = job.totalUrlsChecked;
        details.critical = job.criticalCount;
      }
    } else if (rule.actionType === 'flag_scheduled_content_for_check') {
      const due = state.blogPosts.filter(
        (p) => !p.deletedAt && p.status === 'scheduled' && p.scheduledPublishAt && Date.parse(p.scheduledPublishAt) <= Date.now()
      );
      details.dueCount = due.length;
      message = due.length > 0
        ? `${due.length} scheduled blog post(s) ready for final human verification check (never auto-published unverified).`
        : 'No scheduled blog posts are currently due.';
    } else if (rule.actionType === 'queue_email_reminder') {
      const openConsented = state.abandonedCarts.filter((c) => c.status === 'open' && c.consentedForRecovery).length;
      details.eligibleCarts = openConsented;
      message = testMode
        ? `Test mode: ${openConsented} consented open cart(s) eligible for reminder check.`
        : `Checked ${openConsented} consented open cart(s).`;
    } else {
      message = testMode
        ? `Test mode completed for "${rule.name}".`
        : `Rule "${rule.name}" executed safely with zero automatic money transfers.`;
    }

    rule.lastRunAt = now;
    const log: AutomationLogRecord = {
      id: `alog-${crypto.randomUUID()}`,
      ruleId: rule.id,
      idempotencyKey,
      status,
      message,
      details,
      createdAt: now,
    };
    state.automationLogs.unshift(log);
    state.automationLogs = state.automationLogs.slice(0, 200);
    saveGrowthState(state);
    return res.json({ ok: true, deduplicated: false, log });
  });
}
