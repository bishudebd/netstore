// Shared Phase 8 types, validators, SEO checklist helpers, redirect safety checks,
// JSON-LD builders, PII-safe analytics sanitizer, and social share builders.
// Pure TypeScript — safe for Node server, Cloudflare Worker, and React client.

export type SeoScope =
  | 'global'
  | 'homepage'
  | 'product'
  | 'category'
  | 'exam'
  | 'mock_test'
  | 'landing_page'
  | 'blog_post'
  | 'free_resource';

export interface SeoEntitySetting {
  id: string;
  scope: SeoScope;
  entityKey: string;
  seoTitle?: string;
  metaDescription?: string;
  focusKeywords: string[];
  canonicalUrl?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImageUrl?: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  robotsExtra?: string;
  breadcrumbLabel?: string;
  schemaType?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface TrackingIntegrationConfig {
  gscVerificationMeta: string;
  gscPropertyUrl: string;
  gscApiConnected: boolean; // Honest flag: false unless OAuth Search Console API is configured
  ga4MeasurementId: string;
  gtmContainerId: string;
  robotsTxtContent: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface RedirectRuleRecord {
  id: string;
  fromPath: string;
  toPath?: string | null;
  statusCode: 301 | 302 | 410;
  reason?: string;
  isActive: boolean;
  hitCount: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type SeoIssueSeverity = 'critical' | 'warning' | 'info';

export interface SeoAuditIssue {
  id: string;
  issueCode: string;
  severity: SeoIssueSeverity;
  urlPath: string;
  entityType?: string;
  entityId?: string;
  summary: string;
  recommendation: string;
}

export interface SeoAuditJobRecord {
  id: string;
  status: 'completed' | 'failed';
  triggeredBy: string;
  totalUrlsChecked: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  passedCount: number;
  notes: string;
  startedAt: string;
  completedAt: string;
  issues: SeoAuditIssue[];
}

export interface BlogCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  isActive: boolean;
}

export type BlogPostStatus =
  | 'draft'
  | 'pending_review'
  | 'verified'
  | 'scheduled'
  | 'published'
  | 'rejected'
  | 'archived';

export interface BlogPostRecord {
  id: string;
  title: string;
  slug: string;
  categorySlug: string;
  tags: string[];
  excerpt: string;
  bodyMarkdown: string;
  featuredImageUrl?: string;
  featuredImageAlt?: string;
  authorName: string;
  relatedProductIds: string[];
  relatedMockTestIds: string[];
  seoTitle?: string;
  seoDescription?: string;
  focusKeywords: string[];
  canonicalUrl?: string;
  status: BlogPostStatus;
  verificationRequestId?: string;
  humanReviewedBy?: string;
  humanReviewedAt?: string;
  scheduledPublishAt?: string;
  publishedAt?: string;
  deletedAt?: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type CampaignType =
  | 'flash_sale'
  | 'festival_offer'
  | 'product_launch'
  | 'exam_season'
  | 'membership_promo'
  | 'bundle_offer'
  | 'first_purchase'
  | 'free_resource'
  | 'landing_page';

export interface MarketingCampaignRecord {
  id: string;
  title: string;
  slug: string;
  campaignType: CampaignType;
  description: string;
  bannerText: string;
  ctaLabel: string;
  ctaUrl: string;
  couponCode?: string;
  discountPercent?: number;
  discountPaise?: number;
  targetProductIds: string[];
  targetCategorySlugs: string[];
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  landingPageSlug?: string;
  showCountdown: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailSubscriberRecord {
  id: string;
  email: string;
  fullName?: string;
  customerId?: string;
  status: 'subscribed' | 'unsubscribed' | 'bounced';
  source: string;
  tags: string[];
  consentVerified: boolean;
  consentRecordedAt?: string;
  unsubscribedAt?: string;
  unsubscribeTokenHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingConsentRecord {
  id: string;
  email: string;
  customerId?: string;
  channel: 'email_newsletter' | 'email_cart_recovery' | 'email_promotions' | 'free_lead_magnet';
  consented: boolean;
  source: string;
  consentText: string;
  recordedAt: string;
}

export interface EmailTemplateRecord {
  id: string;
  name: string;
  templateType: 'newsletter' | 'promotion' | 'cart_recovery' | 'welcome' | 'free_resource' | 'exam_alert';
  subject: string;
  previewText: string;
  bodyText: string;
  isActive: boolean;
  updatedBy: string;
  updatedAt: string;
}

export type EmailCampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'queued'
  | 'sent'
  | 'provider_not_configured'
  | 'cancelled'
  | 'failed';

export interface EmailCampaignRecord {
  id: string;
  title: string;
  templateId?: string;
  subject: string;
  bodyText: string;
  audienceSegment: 'all_subscribed' | 'newsletter_only' | 'free_lead_subscribers' | 'exam_tag' | 'customers_with_consent';
  audienceTag?: string;
  status: EmailCampaignStatus;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  scheduledFor?: string;
  sentAt?: string;
  lastError?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDeliveryLogRecord {
  id: string;
  campaignId?: string;
  abandonedCartId?: string;
  recipientEmail: string;
  templateType: string;
  provider: string;
  providerMessageId?: string;
  status: 'queued' | 'sent' | 'skipped_unsubscribed' | 'skipped_no_consent' | 'provider_not_configured' | 'failed';
  errorMessage?: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AbandonedCartItem {
  productId: string;
  title: string;
  pricePaise: number;
  quantity: number;
}

export interface AbandonedCartConfig {
  isEnabled: boolean;
  reminder1hMinutes: number;
  reminder24hMinutes: number;
  reminder72hMinutes: number;
  defaultCouponCode?: string;
  requireExplicitConsent: boolean;
  tokenExpiryHours: number;
}

export interface AbandonedCartRecord {
  id: string;
  sessionId: string;
  customerId?: string;
  email?: string;
  consentedForRecovery: boolean;
  items: AbandonedCartItem[];
  totalPaise: number;
  couponCode?: string;
  recoveryTokenHash: string;
  recoveryTokenExpiresAt: string;
  status: 'open' | 'recovered' | 'expired' | 'unsubscribed' | 'suppressed_no_consent';
  reminderStage: number;
  reminder1hSentAt?: string;
  reminder24hSentAt?: string;
  reminder72hSentAt?: string;
  recoveredOrderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralConfig {
  isEnabled: boolean;
  defaultRewardType: 'fixed_paise' | 'percent' | 'coupon';
  defaultRewardValue: number;
  minPurchasePaise: number;
  defaultMaxUses: number;
  defaultExpiryDays: number;
}

export interface ReferralCodeRecord {
  id: string;
  code: string;
  ownerCustomerId: string;
  ownerEmail: string;
  rewardType: 'fixed_paise' | 'percent' | 'coupon';
  rewardValue: number;
  minPurchasePaise: number;
  maxUses: number;
  usedCount: number;
  expiresAt?: string;
  isActive: boolean;
  createdAt: string;
}

export interface ReferralConversionRecord {
  id: string;
  referralCodeId: string;
  code: string;
  referrerCustomerId: string;
  referredCustomerId: string;
  referredEmail: string;
  orderId: string;
  orderAmountPaise: number;
  rewardPaise: number;
  status: 'pending_payment' | 'rewarded' | 'reversed_refund' | 'rejected_fraud';
  reversalReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateAccountRecord {
  id: string;
  applicantName: string;
  email: string;
  websiteOrChannel?: string;
  trackingCode: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  defaultCommissionPercent: number;
  productCommissionOverrides: Record<string, number>;
  notes?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateCommissionRecord {
  id: string;
  affiliateId: string;
  orderId: string;
  productId: string;
  orderAmountPaise: number;
  commissionPercent: number;
  commissionPaise: number;
  status: 'pending' | 'approved' | 'rejected' | 'reversed_refund' | 'paid';
  reversalReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliatePayoutRecord {
  id: string;
  affiliateId: string;
  amountPaise: number;
  commissionIds: string[];
  status: 'pending_approval' | 'approved_manual' | 'marked_paid' | 'rejected';
  referenceNote?: string;
  reviewedBy?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const ALLOWED_ANALYTICS_EVENTS = [
  'product_view',
  'add_to_cart',
  'begin_checkout',
  'purchase',
  'free_download',
  'mock_test_start',
  'mock_test_complete',
  'membership_purchase',
  'coupon_applied',
  'referral_conversion',
  'blog_view',
  'social_share',
] as const;

export type AnalyticsEventName = (typeof ALLOWED_ANALYTICS_EVENTS)[number];

export interface AnalyticsEventRecord {
  id: string;
  eventName: AnalyticsEventName;
  entityType?: string;
  entityId?: string;
  orderId?: string;
  valuePaise?: number;
  couponCode?: string;
  sourceChannel?: string;
  dedupKey?: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export type AutomationTriggerEvent =
  | 'order_verified'
  | 'cart_abandoned'
  | 'scheduled_blog_due'
  | 'seo_audit_weekly'
  | 'membership_expiring_soon'
  | 'refund_completed';

export type AutomationActionType =
  | 'queue_email_reminder'
  | 'run_seo_audit'
  | 'flag_scheduled_content_for_check'
  | 'reverse_referral_commission'
  | 'log_internal_alert';

export interface AutomationRuleRecord {
  id: string;
  name: string;
  triggerEvent: AutomationTriggerEvent;
  actionType: AutomationActionType;
  isEnabled: boolean;
  testMode: boolean;
  rateLimitPerHour: number;
  lastRunAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationLogRecord {
  id: string;
  ruleId: string;
  idempotencyKey: string;
  status: 'success' | 'simulated_test' | 'skipped' | 'failed';
  message: string;
  details: Record<string, string | number | boolean>;
  createdAt: string;
}

export const DEFAULT_BLOG_CATEGORIES: BlogCategoryRecord[] = [
  { id: 'bcat-exam-news', name: 'Exam Notifications', slug: 'exam-notifications', description: 'Official competitive exam notification summaries and verified dates.', displayOrder: 1, isActive: true },
  { id: 'bcat-prep-guides', name: 'Preparation Guides', slug: 'preparation-guides', description: 'Structured study plans and subject-wise strategy notes.', displayOrder: 2, isActive: true },
  { id: 'bcat-syllabus', name: 'Syllabus & Pattern', slug: 'syllabus-pattern', description: 'Verified exam syllabus breakdowns and marking schemes.', displayOrder: 3, isActive: true },
  { id: 'bcat-current-affairs', name: 'Current Affairs Notes', slug: 'current-affairs', description: 'Concise monthly digests for SSC, Banking, Railway, and State PSC.', displayOrder: 4, isActive: true },
  { id: 'bcat-pyq', name: 'Previous Year Analysis', slug: 'previous-year-analysis', description: 'Topic weightage analysis from past exam papers.', displayOrder: 5, isActive: true },
  { id: 'bcat-free-notes', name: 'Free Study Notes', slug: 'free-study-notes', description: 'Complimentary downloadable PDF notes and practice sheets.', displayOrder: 6, isActive: true },
  { id: 'bcat-tips', name: 'CBT & Time Management', slug: 'cbt-tips', description: 'Practical computer-based test tips and accuracy techniques.', displayOrder: 7, isActive: true },
];

export const DEFAULT_ROBOTS_TXT = [
  '# NETDigital Robots.txt',
  '# NOTE: robots.txt guides search engine crawlers; it does NOT secure private files or admin pages.',
  'User-agent: *',
  'Allow: /',
  'Disallow: /admin',
  'Disallow: /api/',
  'Disallow: /checkout',
  'Disallow: /dashboard',
  'Disallow: /account',
  'Disallow: /login',
  'Disallow: /register',
  'Disallow: /payment/',
  'Disallow: /private/',
  '',
  'Sitemap: https://shop.netoday.in/sitemap.xml',
].join('\n');

export const DISALLOWED_ROBOTS_CRITICAL_PATHS = [
  '/',
  '/products',
  '/products/',
  '/mock-tests',
  '/mock-tests/',
  '/blog',
  '/blog/',
  '/categories',
  '/categories/',
];

export function normalizeInternalPath(rawPath: string): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  // Reject absolute URLs, protocol-relative URLs, javascript:, data:, etc.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return '';
  }
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const clean = withSlash.split('#')[0].split('?')[0].replace(/\/{2,}/g, '/');
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean;
}

export function validateRedirectRuleInput(
  fromPathRaw: string,
  toPathRaw: string | null | undefined,
  statusCode: 301 | 302 | 410,
  existingRules: RedirectRuleRecord[],
  ignoreId?: string
): { ok: true; fromPath: string; toPath: string | null } | { ok: false; error: string } {
  const fromPath = normalizeInternalPath(fromPathRaw);
  if (!fromPath || fromPath === '/') {
    return { ok: false, error: 'Source path must be a valid internal path (e.g. /old-slug) and cannot be /.' };
  }
  if (fromPath.startsWith('/api/') || fromPath.startsWith('/admin')) {
    return { ok: false, error: 'Redirecting /api/ or /admin paths is blocked for safety.' };
  }

  if (statusCode === 410) {
    return { ok: true, fromPath, toPath: null };
  }

  const toPath = normalizeInternalPath(toPathRaw || '');
  if (!toPath) {
    return { ok: false, error: 'Destination must be a safe internal path (external redirects are blocked to prevent open-redirect vulnerabilities).' };
  }
  if (fromPath === toPath) {
    return { ok: false, error: 'Redirect loop detected: source and destination cannot be identical.' };
  }

  // Build adjacency graph and check for cycles
  const graph = new Map<string, string>();
  for (const r of existingRules) {
    if (!r.isActive || r.id === ignoreId || r.statusCode === 410 || !r.toPath) continue;
    graph.set(r.fromPath, r.toPath);
  }
  graph.set(fromPath, toPath);

  const visited = new Set<string>([fromPath]);
  let current: string | undefined = toPath;
  let hops = 0;
  while (current && hops < 25) {
    if (visited.has(current)) {
      return { ok: false, error: `Redirect loop detected involving "${current}". Resolve the cycle before saving.` };
    }
    visited.add(current);
    current = graph.get(current);
    hops += 1;
  }

  return { ok: true, fromPath, toPath };
}

export function validateRobotsTxtSafety(content: string): { ok: true; sanitized: string } | { ok: false; error: string } {
  const normalized = (content || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { ok: false, error: 'robots.txt content cannot be empty.' };
  }
  if (normalized.length > 8000) {
    return { ok: false, error: 'robots.txt exceeds maximum allowed length (8000 chars).' };
  }

  const lines = normalized.split('\n');
  let appliesToAll = false;
  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const matchUA = line.match(/^User-agent:\s*(.+)$/i);
    if (matchUA) {
      appliesToAll = matchUA[1].trim() === '*';
      continue;
    }
    const matchDisallow = line.match(/^Disallow:\s*(.+)$/i);
    if (appliesToAll && matchDisallow) {
      const target = matchDisallow[1].trim();
      if (DISALLOWED_ROBOTS_CRITICAL_PATHS.includes(target)) {
        return {
          ok: false,
          error: `Safety guardrail blocked "Disallow: ${target}" for User-agent: * because it would de-index public storefront/exam pages.`,
        };
      }
    }
  }

  const hasSitemap = /^Sitemap:\s*https:\/\//im.test(normalized);
  const sanitized = hasSitemap
    ? normalized
    : `${normalized}\n\nSitemap: https://shop.netoday.in/sitemap.xml`;

  return { ok: true, sanitized };
}

export interface SeoChecklistResult {
  score: number;
  checks: Array<{ id: string; label: string; passed: boolean; note: string }>;
  disclaimer: string;
}

export function evaluateSeoReadinessChecklist(input: {
  title?: string;
  description?: string;
  focusKeyword?: string;
  canonicalUrl?: string;
  ogImageUrl?: string;
  hasStructuredData?: boolean;
  isIndexable?: boolean;
}): SeoChecklistResult {
  const title = (input.title || '').trim();
  const description = (input.description || '').trim();
  const kw = (input.focusKeyword || '').trim().toLowerCase();
  const canonical = (input.canonicalUrl || '').trim();

  const checks = [
    {
      id: 'title_length',
      label: 'SEO Title length (30–65 chars)',
      passed: title.length >= 30 && title.length <= 65,
      note: title ? `Current length: ${title.length} chars.` : 'Title is missing.',
    },
    {
      id: 'description_length',
      label: 'Meta Description length (70–160 chars)',
      passed: description.length >= 70 && description.length <= 160,
      note: description ? `Current length: ${description.length} chars.` : 'Description is missing.',
    },
    {
      id: 'focus_keyword_title',
      label: 'Focus keyword appears in SEO Title',
      passed: Boolean(kw && title.toLowerCase().includes(kw)),
      note: kw ? (title.toLowerCase().includes(kw) ? `Found "${kw}".` : `Add "${kw}" naturally in title.`) : 'Set a focus keyword to evaluate.',
    },
    {
      id: 'canonical_https',
      label: 'Canonical URL uses HTTPS',
      passed: canonical.startsWith('https://'),
      note: canonical ? canonical : 'Canonical URL missing (auto-generated fallback used).',
    },
    {
      id: 'og_image',
      label: 'Social share (OG) image configured',
      passed: Boolean(input.ogImageUrl && input.ogImageUrl.trim().startsWith('https://')),
      note: input.ogImageUrl ? 'Image URL present.' : 'Add an HTTPS cover image for better link previews.',
    },
    {
      id: 'structured_data',
      label: 'Schema.org JSON-LD enabled',
      passed: input.hasStructuredData !== false,
      note: 'Valid structured data helps crawlers understand page entities.',
    },
    {
      id: 'indexable',
      label: 'Robots directive allows indexing',
      passed: input.isIndexable !== false,
      note: input.isIndexable === false ? 'Marked noindex — excluded from sitemaps.' : 'Indexable and eligible for sitemap inclusion.',
    },
  ];

  const passed = checks.filter((c) => c.passed).length;
  const score = Math.round((passed / checks.length) * 100);
  return {
    score,
    checks,
    disclaimer: 'Internal readiness checklist only. It does NOT guarantee search rankings or Google indexing.',
  };
}

const PII_KEY_PATTERN = /(email|phone|mobile|password|secret|token|card|cvv|pan|aadhaar|address|ip)/i;
const EMAIL_VALUE_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_VALUE_PATTERN = /(\+?\d[\d\s-]{8,}\d)/;

export function sanitizeAnalyticsMetadata(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (PII_KEY_PATTERN.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k.slice(0, 40)] = v;
    } else if (typeof v === 'boolean') {
      out[k.slice(0, 40)] = v;
    } else if (typeof v === 'string') {
      const trimmed = v.trim().slice(0, 120);
      if (EMAIL_VALUE_PATTERN.test(trimmed) || PHONE_VALUE_PATTERN.test(trimmed)) continue;
      out[k.slice(0, 40)] = trimmed;
    }
  }
  return out;
}

export function buildArticleJsonLd(post: {
  title: string;
  description: string;
  url: string;
  imageUrl?: string;
  authorName: string;
  publishedAt: string;
  updatedAt: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.description,
    mainEntityOfPage: { '@type': 'WebPage', '@id': post.url },
    ...(post.imageUrl ? { image: [post.imageUrl] } : {}),
    author: { '@type': 'Organization', name: post.authorName || 'NETDigital' },
    publisher: {
      '@type': 'Organization',
      name: 'NETDigital',
      url: 'https://shop.netoday.in',
    },
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
  };
}

export function buildCourseOrExamJsonLd(exam: {
  title: string;
  description: string;
  url: string;
  providerName?: string;
  priceInr?: number;
}): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: exam.title,
    description: exam.description,
    url: exam.url,
    provider: {
      '@type': 'Organization',
      name: exam.providerName || 'NETDigital',
      sameAs: 'https://shop.netoday.in',
    },
  };
  if (typeof exam.priceInr === 'number' && exam.priceInr >= 0) {
    schema.offers = {
      '@type': 'Offer',
      price: exam.priceInr.toFixed(2),
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
      url: exam.url,
    };
  }
  return schema;
}

export function buildSocialShareLinks(url: string, caption: string) {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(`${caption} ${url}`.trim());
  const encodedCaption = encodeURIComponent(caption);
  return {
    whatsapp: `https://wa.me/?text=${encodedText}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedCaption}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    x: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedCaption}`,
  };
}

export function isValidInternalUrl(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//') && !/\s/.test(url);
}

export function slugifyText(input: string): string {
  return (input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

export function validateCampaignWindow(startsAt: string, endsAt: string): { ok: true } | { ok: false; error: string } {
  const s = Date.parse(startsAt);
  const e = Date.parse(endsAt);
  if (Number.isNaN(s) || Number.isNaN(e)) {
    return { ok: false, error: 'Campaign start and end dates must be valid ISO timestamps.' };
  }
  if (e <= s) {
    return { ok: false, error: 'Campaign end date must be strictly after start date.' };
  }
  return { ok: true };
}

export function checkReferralEligibility(input: {
  referrerCustomerId: string;
  referrerEmail: string;
  referredCustomerId: string;
  referredEmail: string;
  orderAmountPaise: number;
  minPurchasePaise: number;
  usedCount: number;
  maxUses: number;
  expiresAt?: string;
  isActive: boolean;
  orderAlreadyRewarded: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.isActive) return { ok: false, reason: 'Referral code is inactive.' };
  if (input.expiresAt && Date.parse(input.expiresAt) < Date.now()) {
    return { ok: false, reason: 'Referral code has expired.' };
  }
  if (input.usedCount >= input.maxUses) {
    return { ok: false, reason: 'Referral code has reached its maximum usage limit.' };
  }
  if (
    input.referrerCustomerId === input.referredCustomerId ||
    input.referrerEmail.trim().toLowerCase() === input.referredEmail.trim().toLowerCase()
  ) {
    return { ok: false, reason: 'Self-referrals are blocked.' };
  }
  if (input.orderAlreadyRewarded) {
    return { ok: false, reason: 'Referral reward has already been recorded for this order.' };
  }
  if (input.orderAmountPaise < input.minPurchasePaise) {
    return {
      ok: false,
      reason: `Order value must be at least INR ${(input.minPurchasePaise / 100).toFixed(2)} for this referral code.`,
    };
  }
  return { ok: true };
}
