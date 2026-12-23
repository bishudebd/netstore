import type {
  AbandonedCartConfig,
  AutomationLogRecord,
  AutomationRuleRecord,
  BlogCategoryRecord,
  BlogPostRecord,
  EmailCampaignRecord,
  EmailTemplateRecord,
  MarketingCampaignRecord,
  RedirectRuleRecord,
  ReferralCodeRecord,
  ReferralConfig,
  SeoAuditJobRecord,
  SeoEntitySetting,
  SeoScope,
  TrackingIntegrationConfig,
} from '../shared/growthSeo';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'NETodayAdmin',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface SeoSettingsResponse {
  ok: boolean;
  trackingConfig: TrackingIntegrationConfig;
  seoEntities: SeoEntitySetting[];
  redirects: RedirectRuleRecord[];
  sitemaps: string[];
  latestAudit: SeoAuditJobRecord | null;
  checklistDisclaimer: string;
}

export const fetchSeoSettings = () => apiJson<SeoSettingsResponse>('/api/admin/seo/settings');
export const saveTrackingConfig = (payload: Partial<TrackingIntegrationConfig>) =>
  apiJson<{ ok: boolean; trackingConfig: TrackingIntegrationConfig }>('/api/admin/integrations/tracking', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
export const saveSeoEntity = (payload: {
  scope: SeoScope;
  entityKey: string;
  seoTitle?: string;
  metaDescription?: string;
  focusKeywords?: string[];
  canonicalUrl?: string;
  ogImageUrl?: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
}) =>
  apiJson<{ ok: boolean; entity: SeoEntitySetting }>('/api/admin/seo/entities', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
export const saveRobotsTxt = (content: string) =>
  apiJson<{ ok: boolean; robotsTxtContent: string; securityNote: string }>('/api/admin/seo/robots', {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
export const createSeoRedirect = (payload: {
  fromPath: string;
  toPath?: string | null;
  statusCode: 301 | 302 | 410;
  reason?: string;
}) =>
  apiJson<{ ok: boolean; redirect: RedirectRuleRecord }>('/api/admin/seo/redirects', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const deleteSeoRedirect = (id: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/seo/redirects/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const runInternalSeoAudit = () =>
  apiJson<{ ok: boolean; job: SeoAuditJobRecord }>('/api/admin/seo/audit/run', { method: 'POST' });

export const fetchAdminBlog = (includeDeleted = false) =>
  apiJson<{ ok: boolean; categories: BlogCategoryRecord[]; posts: BlogPostRecord[] }>(
    `/api/admin/blog${includeDeleted ? '?includeDeleted=1' : ''}`
  );
export const createBlogPost = (payload: Partial<BlogPostRecord> & { title: string }) =>
  apiJson<{ ok: boolean; post: BlogPostRecord }>('/api/admin/blog', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const updateBlogPost = (id: string, payload: Partial<BlogPostRecord>) =>
  apiJson<{ ok: boolean; post: BlogPostRecord }>(`/api/admin/blog/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
export const deleteBlogPost = (id: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/blog/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const restoreBlogPost = (id: string) =>
  apiJson<{ ok: boolean; post: BlogPostRecord }>(`/api/admin/blog/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
  });
export const submitBlogForReview = (id: string) =>
  apiJson<{ ok: boolean; post: BlogPostRecord; verificationRequestId: string }>(
    `/api/admin/blog/${encodeURIComponent(id)}/submit-review`,
    { method: 'POST' }
  );

export interface EmailOverviewResponse {
  ok: boolean;
  provider: { name: string; configured: boolean; statusMessage: string };
  stats: { totalSubscribers: number; activeSubscribed: number; unsubscribed: number; consentEvents: number };
  subscribers: Array<{
    id: string;
    emailMasked: string;
    fullName: string;
    status: string;
    source: string;
    tags: string[];
    consentVerified: boolean;
    createdAt: string;
  }>;
  templates: EmailTemplateRecord[];
  campaigns: EmailCampaignRecord[];
  deliveryLogs: Array<{
    id: string;
    recipientEmail: string;
    templateType: string;
    status: string;
    errorMessage?: string;
    createdAt: string;
  }>;
}

export const fetchEmailOverview = () => apiJson<EmailOverviewResponse>('/api/admin/email/overview');
export const createEmailCampaign = (payload: {
  title: string;
  subject: string;
  bodyText: string;
  audienceSegment: EmailCampaignRecord['audienceSegment'];
  audienceTag?: string;
}) =>
  apiJson<{ ok: boolean; campaign: EmailCampaignRecord }>('/api/admin/email/campaigns', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const dispatchEmailCampaign = (id: string) =>
  apiJson<{ ok: boolean; status: string; campaign: EmailCampaignRecord; message?: string }>(
    `/api/admin/email/campaigns/${encodeURIComponent(id)}/send`,
    { method: 'POST' }
  );

export const fetchAbandonedCarts = () =>
  apiJson<{
    ok: boolean;
    config: AbandonedCartConfig;
    carts: Array<{
      id: string;
      emailMasked: string;
      consentedForRecovery: boolean;
      totalPaise: number;
      status: string;
      reminderStage: number;
      createdAt: string;
    }>;
  }>('/api/admin/abandoned-carts');
export const saveAbandonedCartConfig = (cfg: Partial<AbandonedCartConfig>) =>
  apiJson<{ ok: boolean; config: AbandonedCartConfig }>('/api/admin/abandoned-carts/config', {
    method: 'PUT',
    body: JSON.stringify(cfg),
  });
export const runAbandonedCartReminders = () =>
  apiJson<{ ok: boolean; processed: number; queued: number; skipped: number; providerConfigured: boolean }>(
    '/api/admin/abandoned-carts/run-reminders',
    { method: 'POST' }
  );

export const fetchReferralsAdmin = () =>
  apiJson<{
    ok: boolean;
    config: ReferralConfig;
    codes: ReferralCodeRecord[];
    conversions: Array<{
      id: string;
      code: string;
      orderId: string;
      referredEmail: string;
      orderAmountPaise: number;
      rewardPaise: number;
      status: string;
      createdAt: string;
    }>;
  }>('/api/admin/referrals');
export const saveReferralConfig = (cfg: Partial<ReferralConfig>) =>
  apiJson<{ ok: boolean; config: ReferralConfig }>('/api/admin/referrals/config', {
    method: 'PUT',
    body: JSON.stringify(cfg),
  });
export const createReferralCode = (payload: {
  code: string;
  ownerCustomerId: string;
  ownerEmail: string;
  rewardType: 'fixed_paise' | 'percent' | 'coupon';
  rewardValue: number;
  minPurchasePaise: number;
  maxUses: number;
}) =>
  apiJson<{ ok: boolean; referralCode: ReferralCodeRecord }>('/api/admin/referrals/codes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchAffiliatesAdmin = () =>
  apiJson<{
    ok: boolean;
    affiliates: Array<{
      id: string;
      applicantName: string;
      emailMasked: string;
      trackingCode: string;
      status: string;
      defaultCommissionPercent: number;
    }>;
    commissions: Array<{
      id: string;
      affiliateId: string;
      orderId: string;
      productId: string;
      commissionPaise: number;
      status: string;
    }>;
    payouts: Array<{
      id: string;
      affiliateId: string;
      amountPaise: number;
      status: string;
      referenceNote?: string;
    }>;
  }>('/api/admin/affiliates');
export const updateAffiliateStatus = (id: string, status: 'approved' | 'rejected' | 'suspended') =>
  apiJson<{ ok: boolean }>(`/api/admin/affiliates/${encodeURIComponent(id)}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

export const fetchPhase8Campaigns = () =>
  apiJson<{ ok: boolean; campaigns: MarketingCampaignRecord[] }>('/api/admin/campaigns');
export const createPhase8Campaign = (payload: {
  title: string;
  campaignType: MarketingCampaignRecord['campaignType'];
  description: string;
  bannerText: string;
  ctaLabel: string;
  ctaUrl: string;
  couponCode?: string;
  discountPercent?: number;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  showCountdown: boolean;
}) =>
  apiJson<{ ok: boolean; campaign: MarketingCampaignRecord }>('/api/admin/campaigns', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const deletePhase8Campaign = (id: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/campaigns/${encodeURIComponent(id)}`, { method: 'DELETE' });

export interface GrowthAnalyticsResponse {
  ok: boolean;
  rangeDays: number;
  realMetrics: {
    ordersCaptured: number;
    revenuePaise: number;
    averageOrderValuePaise: number;
    activeSubscribers: number;
    abandonedCartsOpen: number;
    abandonedCartsRecovered: number;
    referralConversions: number;
    affiliatePendingCommissionPaise: number;
    publishedBlogPosts: number;
    firstPartyEventCounts: Record<string, number>;
  };
  externalMetrics: {
    organicClicks: { value: number | null; unavailable: boolean; reason: string };
    organicImpressions: { value: number | null; unavailable: boolean; reason: string };
    externalVisitorTraffic: { value: number | null; unavailable: boolean; reason: string };
  };
}

export const fetchGrowthAnalytics = (days = 30) =>
  apiJson<GrowthAnalyticsResponse>(`/api/admin/analytics/growth?days=${days}`);

export const fetchAutomationCentre = () =>
  apiJson<{ ok: boolean; rules: AutomationRuleRecord[]; logs: AutomationLogRecord[] }>(
    '/api/admin/automation/rules'
  );
export const updateAutomationRule = (id: string, patch: Partial<Pick<AutomationRuleRecord, 'isEnabled' | 'testMode'>>) =>
  apiJson<{ ok: boolean; rule: AutomationRuleRecord }>(`/api/admin/automation/rules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
export const runAutomationRule = (id: string, testMode: boolean) =>
  apiJson<{ ok: boolean; deduplicated: boolean; log: AutomationLogRecord }>(
    `/api/admin/automation/rules/${encodeURIComponent(id)}/run`,
    { method: 'POST', body: JSON.stringify({ testMode }) }
  );
