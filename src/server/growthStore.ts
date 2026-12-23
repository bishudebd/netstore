import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_BLOG_CATEGORIES,
  DEFAULT_ROBOTS_TXT,
  type AbandonedCartConfig,
  type AbandonedCartRecord,
  type AffiliateAccountRecord,
  type AffiliateCommissionRecord,
  type AffiliatePayoutRecord,
  type AnalyticsEventRecord,
  type AutomationLogRecord,
  type AutomationRuleRecord,
  type BlogCategoryRecord,
  type BlogPostRecord,
  type EmailCampaignRecord,
  type EmailDeliveryLogRecord,
  type EmailSubscriberRecord,
  type EmailTemplateRecord,
  type MarketingCampaignRecord,
  type MarketingConsentRecord,
  type RedirectRuleRecord,
  type ReferralCodeRecord,
  type ReferralConfig,
  type ReferralConversionRecord,
  type SeoAuditJobRecord,
  type SeoEntitySetting,
  type TrackingIntegrationConfig,
} from '../shared/growthSeo.ts';

export interface GrowthSeoState {
  version: number;
  trackingConfig: TrackingIntegrationConfig;
  seoEntities: SeoEntitySetting[];
  redirects: RedirectRuleRecord[];
  auditJobs: SeoAuditJobRecord[];
  blogCategories: BlogCategoryRecord[];
  blogPosts: BlogPostRecord[];
  campaigns: MarketingCampaignRecord[];
  subscribers: EmailSubscriberRecord[];
  consentLedger: MarketingConsentRecord[];
  emailTemplates: EmailTemplateRecord[];
  emailCampaigns: EmailCampaignRecord[];
  emailDeliveryLogs: EmailDeliveryLogRecord[];
  abandonedCartConfig: AbandonedCartConfig;
  abandonedCarts: AbandonedCartRecord[];
  referralConfig: ReferralConfig;
  referralCodes: ReferralCodeRecord[];
  referralConversions: ReferralConversionRecord[];
  affiliates: AffiliateAccountRecord[];
  affiliateCommissions: AffiliateCommissionRecord[];
  affiliatePayouts: AffiliatePayoutRecord[];
  analyticsEvents: AnalyticsEventRecord[];
  automationRules: AutomationRuleRecord[];
  automationLogs: AutomationLogRecord[];
  updatedAt: string;
}

const PRIVATE_DIR = path.join(process.cwd(), 'private_uploads');
export const GROWTH_STATE_FILE = path.join(PRIVATE_DIR, 'growth_seo_state.json');

export function hashOpaqueToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateOpaqueToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(24).toString('hex');
  return { raw, hash: hashOpaqueToken(raw) };
}

function defaultEmailTemplates(): EmailTemplateRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'etpl-newsletter',
      name: 'Weekly Study Digest',
      templateType: 'newsletter',
      subject: 'New Exam Notes & Practice Updates — NETDigital',
      previewText: 'Fresh syllabus updates, verified guides, and study resources.',
      bodyText: 'Hello {{name}},\n\nHere are the latest verified exam resources and study notes published on NETDigital.\n\nVisit: https://shop.netoday.in/blog\n\nTo stop receiving emails, use your unsubscribe link.',
      isActive: true,
      updatedBy: 'system',
      updatedAt: now,
    },
    {
      id: 'etpl-cart-recovery',
      name: 'Cart Recovery Reminder',
      templateType: 'cart_recovery',
      subject: 'Your study materials are still waiting in your cart',
      previewText: 'Complete your order whenever you are ready.',
      bodyText: 'Hello,\n\nYou left study items in your NETDigital cart. Resume checkout safely here:\n{{recovery_link}}\n\nThis link expires automatically and sends no further reminders once you purchase or unsubscribe.',
      isActive: true,
      updatedBy: 'system',
      updatedAt: now,
    },
    {
      id: 'etpl-free-lead',
      name: 'Free Study Resource Delivery',
      templateType: 'free_resource',
      subject: 'Your free PDF guide from NETDigital',
      previewText: 'Download your complimentary sample guide.',
      bodyText: 'Hello {{name}},\n\nThank you for downloading our free study guide. Explore more verified materials at https://shop.netoday.in/free-resources.',
      isActive: true,
      updatedBy: 'system',
      updatedAt: now,
    },
  ];
}

function defaultAutomationRules(): AutomationRuleRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'arule-cart-recovery',
      name: 'Consent-Aware Abandoned Cart Reminders (1h / 24h / 72h)',
      triggerEvent: 'cart_abandoned',
      actionType: 'queue_email_reminder',
      isEnabled: false,
      testMode: true,
      rateLimitPerHour: 30,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'arule-weekly-seo-audit',
      name: 'Internal Technical SEO Health Check',
      triggerEvent: 'seo_audit_weekly',
      actionType: 'run_seo_audit',
      isEnabled: false,
      testMode: true,
      rateLimitPerHour: 6,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'arule-scheduled-blog',
      name: 'Flag Due Scheduled Blog Posts for Human Check',
      triggerEvent: 'scheduled_blog_due',
      actionType: 'flag_scheduled_content_for_check',
      isEnabled: false,
      testMode: true,
      rateLimitPerHour: 12,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'arule-refund-reversal',
      name: 'Reverse Referral & Affiliate Commissions on Refund',
      triggerEvent: 'refund_completed',
      actionType: 'reverse_referral_commission',
      isEnabled: false,
      testMode: true,
      rateLimitPerHour: 60,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDefaultGrowthState(): GrowthSeoState {
  const now = new Date().toISOString();
  return {
    version: 1,
    trackingConfig: {
      gscVerificationMeta: process.env.GSC_VERIFICATION_META || '',
      gscPropertyUrl: 'https://shop.netoday.in/',
      gscApiConnected: false, // Honest: no GSC OAuth API configured by default
      ga4MeasurementId: process.env.GA4_MEASUREMENT_ID || '',
      gtmContainerId: process.env.GTM_CONTAINER_ID || '',
      robotsTxtContent: DEFAULT_ROBOTS_TXT,
      updatedBy: 'system',
      updatedAt: now,
    },
    seoEntities: [],
    redirects: [],
    auditJobs: [],
    blogCategories: DEFAULT_BLOG_CATEGORIES.map((c) => ({ ...c })),
    blogPosts: [],
    campaigns: [],
    subscribers: [],
    consentLedger: [],
    emailTemplates: defaultEmailTemplates(),
    emailCampaigns: [],
    emailDeliveryLogs: [],
    abandonedCartConfig: {
      isEnabled: false,
      reminder1hMinutes: 60,
      reminder24hMinutes: 1440,
      reminder72hMinutes: 4320,
      requireExplicitConsent: true,
      tokenExpiryHours: 96,
    },
    abandonedCarts: [],
    referralConfig: {
      isEnabled: false,
      defaultRewardType: 'fixed_paise',
      defaultRewardValue: 5000,
      minPurchasePaise: 19900,
      defaultMaxUses: 25,
      defaultExpiryDays: 90,
    },
    referralCodes: [],
    referralConversions: [],
    affiliates: [],
    affiliateCommissions: [],
    affiliatePayouts: [],
    analyticsEvents: [],
    automationRules: defaultAutomationRules(),
    automationLogs: [],
    updatedAt: now,
  };
}

export function loadGrowthState(): GrowthSeoState {
  try {
    if (!fs.existsSync(GROWTH_STATE_FILE)) {
      return createDefaultGrowthState();
    }
    const raw = fs.readFileSync(GROWTH_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GrowthSeoState>;
    const defaults = createDefaultGrowthState();
    return {
      ...defaults,
      ...parsed,
      trackingConfig: { ...defaults.trackingConfig, ...(parsed.trackingConfig || {}) },
      abandonedCartConfig: { ...defaults.abandonedCartConfig, ...(parsed.abandonedCartConfig || {}) },
      referralConfig: { ...defaults.referralConfig, ...(parsed.referralConfig || {}) },
      blogCategories: Array.isArray(parsed.blogCategories) && parsed.blogCategories.length > 0
        ? parsed.blogCategories
        : defaults.blogCategories,
      emailTemplates: Array.isArray(parsed.emailTemplates) && parsed.emailTemplates.length > 0
        ? parsed.emailTemplates
        : defaults.emailTemplates,
      automationRules: Array.isArray(parsed.automationRules) && parsed.automationRules.length > 0
        ? parsed.automationRules
        : defaults.automationRules,
    };
  } catch {
    return createDefaultGrowthState();
  }
}

export function saveGrowthState(state: GrowthSeoState): void {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  const tmpFile = `${GROWTH_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, GROWTH_STATE_FILE);
}
