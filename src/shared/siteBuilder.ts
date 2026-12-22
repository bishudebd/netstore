/**
 * Shared, pure-TypeScript Website Builder, Appearance Tokens, RBAC Permissions
 * and CSV Question Import validator used by Browser, Express Server, and Cloudflare Worker.
 * Strictly validates design tokens & URLs — zero unrestricted HTML/JS execution.
 */

export type SectionType =
  | 'hero'
  | 'benefits'
  | 'featured_catalog'
  | 'bundle_spotlight'
  | 'mock_tests'
  | 'journal'
  | 'categories_faq'
  | 'promo_banner'
  | 'testimonials'
  | 'custom_callout'
  | 'header'
  | 'nav_menu'
  | 'image_slider'
  | 'announcement_bar'
  | 'text_block'
  | 'image_block'
  | 'video_embed'
  | 'button'
  | 'product_grid'
  | 'featured_products'
  | 'product_categories'
  | 'mock_test_categories'
  | 'exam_listings'
  | 'statistics'
  | 'faq_accordion'
  | 'countdown_timer'
  | 'contact_section'
  | 'social_links'
  | 'newsletter'
  | 'footer'
  | 'divider_spacer';

export type BgVariant = 'navy' | 'white' | 'ivory' | 'gold';

export interface SiteSectionItem {
  id: string;
  title: string;
  body: string;
  meta?: string;
}

export interface SiteSection {
  id: string;
  type: SectionType;
  label: string;
  enabled: boolean;
  badgeText?: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  bgVariant: BgVariant;
  desktopCols: 1 | 2 | 3 | 4;
  mobileCols: 1 | 2;
  imageUrl?: string;
  altText?: string;
  videoUrl?: string;
  targetDate?: string;
  iconName?: string;
  items?: SiteSectionItem[];
  style?: {
    bgColor?: string;
    textColor?: string;
    borderColor?: string;
    fontSize?: 'sm' | 'base' | 'lg' | 'xl' | '2xl';
    fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold' | 'extrabold';
    textAlign?: 'left' | 'center' | 'right';
    paddingY?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
    paddingX?: 'none' | 'sm' | 'md' | 'lg';
    marginTop?: 'none' | 'sm' | 'md' | 'lg';
    marginBottom?: 'none' | 'sm' | 'md' | 'lg';
    borderRadius?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
    containerWidth?: 'narrow' | 'standard' | 'wide' | 'full';
    visibleDesktop?: boolean;
    visibleTablet?: boolean;
    visibleMobile?: boolean;
    heightPx?: number;
  };
}

export interface AppearanceTokens {
  brandName: string;
  brandHighlight: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  ivoryColor: string;
  successColor: string;
  textColor?: string;
  headingColor?: string;
  typographyPreset: 'editorial' | 'modern' | 'classic';
  fontScale: 'compact' | 'default' | 'comfortable';
  buttonStyle: 'rounded' | 'pill' | 'sharp';
  borderRadius: 'none' | 'subtle' | 'medium' | 'soft';
  cardStyle: 'elevated' | 'bordered' | 'flat';
  sectionSpacing: 'compact' | 'balanced' | 'spacious';
  containerWidth?: 'standard' | 'wide' | 'full';
  headerLayout: 'standard' | 'centered';
  footerLayout: 'columns' | 'compact';
  mobileNavEnabled?: boolean;
  defaultTheme: 'light' | 'dark';
}

export interface PopupSettings {
  enabled: boolean;
  title: string;
  message: string;
  ctaLabel: string;
  ctaHref: string;
  frequency: 'once_per_session' | 'once_per_day' | 'always';
}

export interface SiteSystemFlags {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  registrationEnabled: boolean;
  supportEmail: string;
  supportPhone: string;
  address: string;
  currency: 'INR';
  timezone: 'Asia/Kolkata';
  socialLinks: {
    website: string;
    telegram: string;
    youtube: string;
    instagram: string;
  };
}

export interface SiteConfig {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  announcement: {
    enabled: boolean;
    text: string;
    href: string;
  };
  popup: PopupSettings;
  appearance: AppearanceTokens;
  system: SiteSystemFlags;
  sections: SiteSection[];
}

export interface SiteRevisionRecord {
  id: string;
  revision: number;
  label: string;
  status: 'draft' | 'published' | 'archived';
  createdBy: string;
  createdAt: string;
  config: SiteConfig;
}

export interface MarketingCampaign {
  id: string;
  kind: 'banner' | 'flash_sale' | 'popup' | 'referral';
  title: string;
  message: string;
  ctaLabel: string;
  ctaHref: string;
  discountPercent?: number;
  frequency: 'once_per_session' | 'once_per_day' | 'always';
  startsAt?: string;
  endsAt?: string;
  enabled: boolean;
  updatedAt: string;
}

export interface SecurityEventLog {
  id: string;
  actorEmail: string;
  actorRole: string;
  eventType: string;
  success: boolean;
  details: string;
  createdAt: string;
}

export type PermissionKey =
  | 'view'
  | 'add'
  | 'edit'
  | 'delete'
  | 'restore'
  | 'verify'
  | 'approve'
  | 'reject'
  | 'publish'
  | 'unpublish'
  | 'export'
  | 'manage_permissions'
  | 'site.edit'
  | 'site.publish'
  | 'appearance.edit'
  | 'products.write'
  | 'products.publish'
  | 'tests.manage'
  | 'customers.manage'
  | 'orders.refund'
  | 'marketing.manage'
  | 'seo.manage'
  | 'settings.manage'
  | 'rbac.manage';

export const PHASE1_ACTION_PERMISSIONS: { key: PermissionKey; label: string; group: string }[] = [
  { key: 'view', label: 'View', group: 'Core Actions' },
  { key: 'add', label: 'Add', group: 'Core Actions' },
  { key: 'edit', label: 'Edit', group: 'Core Actions' },
  { key: 'delete', label: 'Delete', group: 'Core Actions' },
  { key: 'restore', label: 'Restore', group: 'Core Actions' },
  { key: 'verify', label: 'Verify', group: 'Workflow' },
  { key: 'approve', label: 'Approve', group: 'Workflow' },
  { key: 'reject', label: 'Reject', group: 'Workflow' },
  { key: 'publish', label: 'Publish', group: 'Lifecycle' },
  { key: 'unpublish', label: 'Unpublish', group: 'Lifecycle' },
  { key: 'export', label: 'Export', group: 'Operations' },
  { key: 'manage_permissions', label: 'Manage Permissions', group: 'Security' },
];

export const ALL_PERMISSIONS: { key: PermissionKey; label: string; group: string }[] = [
  ...PHASE1_ACTION_PERMISSIONS,
  { key: 'site.edit', label: 'Edit Website Builder Drafts', group: 'Website & Brand' },
  { key: 'site.publish', label: 'Publish Live Site & Rollback', group: 'Website & Brand' },
  { key: 'appearance.edit', label: 'Manage Appearance Tokens', group: 'Website & Brand' },
  { key: 'products.write', label: 'Create & Edit Digital Products', group: 'Catalog' },
  { key: 'products.publish', label: 'Verify & Publish Products', group: 'Catalog' },
  { key: 'tests.manage', label: 'Manage Mock Tests & Question Bank', group: 'Exams' },
  { key: 'customers.manage', label: 'Manage Customers & Support', group: 'Operations' },
  { key: 'orders.refund', label: 'Verify & Refund Orders', group: 'Finance' },
  { key: 'marketing.manage', label: 'Manage Coupons, Flash Sales & Popups', group: 'Growth' },
  { key: 'seo.manage', label: 'Manage SEO Metadata & Redirects', group: 'Growth' },
  { key: 'settings.manage', label: 'Modify System Settings', group: 'System' },
  { key: 'rbac.manage', label: 'Manage Staff Roles & Permissions', group: 'Security' },
];

export type RoleMatrix = Record<string, PermissionKey[]>;

export const DEFAULT_ROLE_MATRIX: RoleMatrix = {
  super_admin: ALL_PERMISSIONS.map((p) => p.key),
  admin: [
    'view',
    'add',
    'edit',
    'delete',
    'restore',
    'verify',
    'approve',
    'reject',
    'publish',
    'unpublish',
    'export',
    'site.edit',
    'site.publish',
    'appearance.edit',
    'products.write',
    'products.publish',
    'tests.manage',
    'customers.manage',
    'orders.refund',
    'marketing.manage',
    'seo.manage',
  ],
  product_editor: ['view', 'add', 'edit', 'site.edit', 'products.write', 'tests.manage', 'seo.manage'],
  content_reviewer: ['view', 'verify', 'approve', 'reject', 'products.publish', 'tests.manage'],
  marketing_manager: ['view', 'add', 'edit', 'export', 'site.edit', 'marketing.manage', 'seo.manage'],
  customer_support: ['view', 'edit', 'customers.manage'],
  finance_manager: ['view', 'verify', 'export', 'orders.refund'],
  customer: [],
};

export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'restored';
export type VerificationEntityType = 'product' | 'mock_test' | 'page' | 'media' | 'staff_role';

export interface VerificationRequest {
  id: string;
  entityType: VerificationEntityType;
  entityId: string;
  title: string;
  summary: string;
  status: VerificationStatus;
  requestedBy: string;
  reviewedBy?: string;
  reviewNote: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface AdminProfileRecord {
  email: string;
  displayName: string;
  role: string;
  phone: string;
  bio: string;
  avatarUrl: string;
  twoFactorEnabled: boolean;
  sessionTimeoutMinutes: number;
  passwordLastChangedAt: string;
  updatedAt: string;
}

export interface AdminSessionRecord {
  id: string;
  actorEmail: string;
  deviceLabel: string;
  ipSummary: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt?: string;
  isCurrent?: boolean;
}

export interface LoginHistoryEntry {
  id: string;
  actorEmail: string;
  deviceLabel: string;
  ipSummary: string;
  outcome: 'success' | 'blocked' | 'logout';
  createdAt: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  revision: 1,
  updatedAt: '2026-12-22T00:00:00.000Z',
  updatedBy: 'bishudeb@netoday.in',
  announcement: {
    enabled: true,
    text: 'Instant PDF delivery on all Tripura, JRBT, LDC & UDC exam guides. Free mock tests now live.',
    href: '/mock-tests',
  },
  popup: {
    enabled: false,
    title: 'Free Tripura GK & Heritage Mock Test',
    message: 'Practice 10 timed questions with negative marking and instant explanations right in your browser.',
    ctaLabel: 'Take Free Mock Test',
    ctaHref: '/mock-tests',
    frequency: 'once_per_session',
  },
  appearance: {
    brandName: 'NEToday',
    brandHighlight: 'Store',
    tagline: 'Your Success. Our Commitment.',
    logoUrl: '',
    faviconUrl: '',
    primaryColor: '#071426',
    secondaryColor: '#102B50',
    accentColor: '#E8B73E',
    ivoryColor: '#FAF9F6',
    successColor: '#059669',
    typographyPreset: 'editorial',
    fontScale: 'default',
    buttonStyle: 'rounded',
    borderRadius: 'medium',
    cardStyle: 'elevated',
    sectionSpacing: 'balanced',
    headerLayout: 'standard',
    footerLayout: 'columns',
    defaultTheme: 'light',
  },
  system: {
    maintenanceMode: false,
    maintenanceMessage: 'NETDigital is performing brief scheduled maintenance. Downloads remain safe and we will be back shortly.',
    registrationEnabled: true,
    supportEmail: 'info@netoday.in',
    supportPhone: '+91 381 000 0000',
    address: 'Agartala, Tripura, India',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    socialLinks: {
      website: 'https://netoday.in',
      telegram: '',
      youtube: '',
      instagram: '',
    },
  },
  sections: [
    {
      id: 'sec-hero',
      type: 'hero',
      label: 'Hero Showcase',
      enabled: true,
      badgeText: 'NEToday Store · Tripura & Northeast India',
      title: 'Premium Study Materials for Govt. & Competitive Exams',
      subtitle: 'Exam-focused PDF bundles, topic-wise notes and MCQs, updated study materials, and instant download after successful payment.',
      ctaLabel: 'Explore Study Bundles',
      ctaHref: '/bundles',
      secondaryCtaLabel: 'Get Free Sample',
      secondaryCtaHref: '/free-resources',
      bgVariant: 'navy',
      desktopCols: 2,
      mobileCols: 1,
    },
    {
      id: 'sec-benefits',
      type: 'benefits',
      label: 'Value Pillars Strip',
      enabled: true,
      title: 'Why Aspirants Trust NETDigital',
      subtitle: 'Built for fast mobile study and secure digital ownership.',
      bgVariant: 'white',
      desktopCols: 4,
      mobileCols: 1,
    },
    {
      id: 'sec-catalog',
      type: 'featured_catalog',
      label: 'Curated Study Materials',
      enabled: true,
      badgeText: 'Digital Library',
      title: 'Curated Study Materials',
      subtitle: 'Sample demonstration listings previewing the NEToday Store catalogue structure.',
      bgVariant: 'ivory',
      desktopCols: 3,
      mobileCols: 2,
    },
    {
      id: 'sec-spotlight',
      type: 'bundle_spotlight',
      label: 'Bundle & Free Resource Spotlight',
      enabled: true,
      title: 'Featured Bundle & Complimentary Guide',
      subtitle: 'Save more with curated exam packs or try a free revision planner.',
      bgVariant: 'ivory',
      desktopCols: 2,
      mobileCols: 1,
    },
    {
      id: 'sec-mock-tests',
      type: 'mock_tests',
      label: 'Free Online Mock Tests Arena',
      enabled: true,
      badgeText: 'Timed Practice Arena',
      title: 'Free Online Mock Tests',
      subtitle: 'Test your exam readiness with countdown timers, negative marking, instant scorecards, subject-wise accuracy, and detailed answer explanations.',
      ctaLabel: 'Browse All Mock Tests',
      ctaHref: '/mock-tests',
      bgVariant: 'navy',
      desktopCols: 4,
      mobileCols: 1,
    },
    {
      id: 'sec-journal',
      type: 'journal',
      label: 'Latest Educational Articles',
      enabled: true,
      badgeText: 'Study Journal',
      title: 'Latest Educational Articles',
      subtitle: 'Strategy guides, resume checklists, and exam updates.',
      ctaLabel: 'All articles',
      ctaHref: '/blog',
      bgVariant: 'white',
      desktopCols: 3,
      mobileCols: 1,
    },
    {
      id: 'sec-categories-faq',
      type: 'categories_faq',
      label: 'Categories, FAQ & Study Dispatch',
      enabled: true,
      title: 'Preparation Tracks & Reader Information',
      subtitle: 'Organized across Tripura state boards, Northeast India recruitment, and national competitive tests.',
      bgVariant: 'ivory',
      desktopCols: 2,
      mobileCols: 1,
    },
  ],
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
}

/**
 * Validate a button/image URL to block javascript:, data:, vbscript:, file:, etc.
 * Allows relative internal paths (/...), http(s):// URLs, or empty string.
 */
export function isSafeHrefOrUrl(raw: unknown): boolean {
  if (raw === undefined || raw === null || raw === '') return true;
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSafeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

const VALID_SECTION_TYPES = new Set<SectionType>([
  'hero',
  'benefits',
  'featured_catalog',
  'bundle_spotlight',
  'mock_tests',
  'journal',
  'categories_faq',
  'promo_banner',
  'testimonials',
  'custom_callout',
  'header',
  'nav_menu',
  'image_slider',
  'announcement_bar',
  'text_block',
  'image_block',
  'video_embed',
  'button',
  'product_grid',
  'featured_products',
  'product_categories',
  'mock_test_categories',
  'exam_listings',
  'statistics',
  'faq_accordion',
  'countdown_timer',
  'contact_section',
  'social_links',
  'newsletter',
  'footer',
  'divider_spacer',
]);

const VALID_BG_VARIANTS = new Set<BgVariant>(['navy', 'white', 'ivory', 'gold']);

export function validateSiteConfig(input: unknown): { ok: true; config: SiteConfig } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid site configuration payload.' };
  }
  const obj = input as Partial<SiteConfig>;
  const appInput = (obj.appearance || {}) as Partial<AppearanceTokens>;
  const sysInput = (obj.system || {}) as Partial<SiteSystemFlags>;
  const popInput = (obj.popup || {}) as Partial<PopupSettings>;
  const annInput = (obj.announcement || {}) as Partial<SiteConfig['announcement']>;

  const colors: [keyof AppearanceTokens, string][] = [
    ['primaryColor', appInput.primaryColor ?? DEFAULT_SITE_CONFIG.appearance.primaryColor],
    ['secondaryColor', appInput.secondaryColor ?? DEFAULT_SITE_CONFIG.appearance.secondaryColor],
    ['accentColor', appInput.accentColor ?? DEFAULT_SITE_CONFIG.appearance.accentColor],
    ['ivoryColor', appInput.ivoryColor ?? DEFAULT_SITE_CONFIG.appearance.ivoryColor],
    ['successColor', appInput.successColor ?? DEFAULT_SITE_CONFIG.appearance.successColor],
  ];
  for (const [key, val] of colors) {
    if (!isValidHexColor(val)) {
      return { ok: false, error: `Invalid hex color for ${key}. Use #RRGGBB format.` };
    }
  }

  if (!isSafeHrefOrUrl(appInput.logoUrl)) return { ok: false, error: 'Logo URL must be HTTPS or a relative path.' };
  if (!isSafeHrefOrUrl(appInput.faviconUrl)) return { ok: false, error: 'Favicon URL must be HTTPS or a relative path.' };
  if (!isSafeHrefOrUrl(annInput.href)) return { ok: false, error: 'Announcement link URL is unsafe.' };
  if (!isSafeHrefOrUrl(popInput.ctaHref)) return { ok: false, error: 'Popup CTA URL is unsafe.' };

  const rawSections = Array.isArray(obj.sections) ? obj.sections : DEFAULT_SITE_CONFIG.sections;
  if (rawSections.length === 0 || rawSections.length > 25) {
    return { ok: false, error: 'Sections list must contain between 1 and 25 sections.' };
  }

  const seenIds = new Set<string>();
  const sections: SiteSection[] = [];
  for (let i = 0; i < rawSections.length; i++) {
    const s = rawSections[i] as Partial<SiteSection>;
    const type: SectionType = s.type && VALID_SECTION_TYPES.has(s.type) ? s.type : 'custom_callout';
    const rawId = sanitizeSafeText(s.id, 64, `sec-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const id = seenIds.has(rawId) ? `${rawId}-${i + 1}` : rawId;
    seenIds.add(id);

    if (!isSafeHrefOrUrl(s.ctaHref)) return { ok: false, error: `Section "${s.label || id}" has an unsafe primary button URL.` };
    if (!isSafeHrefOrUrl(s.secondaryCtaHref)) return { ok: false, error: `Section "${s.label || id}" has an unsafe secondary button URL.` };
    if (!isSafeHrefOrUrl(s.imageUrl)) return { ok: false, error: `Section "${s.label || id}" has an unsafe image URL.` };

    const items: SiteSectionItem[] | undefined = Array.isArray(s.items)
      ? s.items.slice(0, 12).map((item, idx) => ({
          id: sanitizeSafeText(item?.id, 48, `item-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-'),
          title: sanitizeSafeText(item?.title, 120, ''),
          body: sanitizeSafeText(item?.body, 500, ''),
          meta: sanitizeSafeText(item?.meta, 80, ''),
        }))
      : undefined;

    const rawStyle = (s.style || {}) as NonNullable<SiteSection['style']>;
    const safeStyle: SiteSection['style'] = s.style
      ? {
          bgColor: rawStyle.bgColor && isValidHexColor(rawStyle.bgColor) ? rawStyle.bgColor.toUpperCase() : undefined,
          textColor: rawStyle.textColor && isValidHexColor(rawStyle.textColor) ? rawStyle.textColor.toUpperCase() : undefined,
          borderColor: rawStyle.borderColor && isValidHexColor(rawStyle.borderColor) ? rawStyle.borderColor.toUpperCase() : undefined,
          fontSize: ['sm', 'base', 'lg', 'xl', '2xl'].includes(String(rawStyle.fontSize)) ? rawStyle.fontSize : 'base',
          fontWeight: ['normal', 'medium', 'semibold', 'bold', 'extrabold'].includes(String(rawStyle.fontWeight)) ? rawStyle.fontWeight : 'normal',
          textAlign: ['left', 'center', 'right'].includes(String(rawStyle.textAlign)) ? rawStyle.textAlign : 'left',
          paddingY: ['none', 'sm', 'md', 'lg', 'xl'].includes(String(rawStyle.paddingY)) ? rawStyle.paddingY : 'md',
          paddingX: ['none', 'sm', 'md', 'lg'].includes(String(rawStyle.paddingX)) ? rawStyle.paddingX : 'md',
          marginTop: ['none', 'sm', 'md', 'lg'].includes(String(rawStyle.marginTop)) ? rawStyle.marginTop : 'none',
          marginBottom: ['none', 'sm', 'md', 'lg'].includes(String(rawStyle.marginBottom)) ? rawStyle.marginBottom : 'none',
          borderRadius: ['none', 'sm', 'md', 'lg', 'xl'].includes(String(rawStyle.borderRadius)) ? rawStyle.borderRadius : 'md',
          containerWidth: ['narrow', 'standard', 'wide', 'full'].includes(String(rawStyle.containerWidth)) ? rawStyle.containerWidth : 'standard',
          visibleDesktop: rawStyle.visibleDesktop !== false,
          visibleTablet: rawStyle.visibleTablet !== false,
          visibleMobile: rawStyle.visibleMobile !== false,
          heightPx: typeof rawStyle.heightPx === 'number' ? Math.max(8, Math.min(240, Math.round(rawStyle.heightPx))) : undefined,
        }
      : undefined;

    if (s.videoUrl && !isSafeHrefOrUrl(s.videoUrl)) {
      return { ok: false, error: `Section "${s.label || id}" has an unsafe video URL.` };
    }

    sections.push({
      id,
      type,
      label: sanitizeSafeText(s.label, 80, 'Section'),
      enabled: Boolean(s.enabled ?? true),
      badgeText: sanitizeSafeText(s.badgeText, 80, ''),
      title: sanitizeSafeText(s.title, 180, 'Untitled Section'),
      subtitle: sanitizeSafeText(s.subtitle, 500, ''),
      ctaLabel: sanitizeSafeText(s.ctaLabel, 60, ''),
      ctaHref: sanitizeSafeText(s.ctaHref, 500, ''),
      secondaryCtaLabel: sanitizeSafeText(s.secondaryCtaLabel, 60, ''),
      secondaryCtaHref: sanitizeSafeText(s.secondaryCtaHref, 500, ''),
      bgVariant: s.bgVariant && VALID_BG_VARIANTS.has(s.bgVariant) ? s.bgVariant : 'white',
      desktopCols: [1, 2, 3, 4].includes(Number(s.desktopCols)) ? (Number(s.desktopCols) as 1 | 2 | 3 | 4) : 3,
      mobileCols: [1, 2].includes(Number(s.mobileCols)) ? (Number(s.mobileCols) as 1 | 2) : 1,
      imageUrl: sanitizeSafeText(s.imageUrl, 500, ''),
      altText: sanitizeSafeText(s.altText, 200, ''),
      videoUrl: sanitizeSafeText(s.videoUrl, 500, ''),
      targetDate: s.targetDate ? sanitizeSafeText(s.targetDate, 40) : undefined,
      iconName: sanitizeSafeText(s.iconName, 40, ''),
      items,
      style: safeStyle,
    });
  }

  const social = sysInput.socialLinks || DEFAULT_SITE_CONFIG.system.socialLinks;
  for (const [k, v] of Object.entries(social)) {
    if (!isSafeHrefOrUrl(v)) {
      return { ok: false, error: `Social link "${k}" must use https://.` };
    }
  }

  const config: SiteConfig = {
    revision: Math.max(1, Number(obj.revision) || 1),
    updatedAt: new Date().toISOString(),
    updatedBy: sanitizeSafeText(obj.updatedBy, 120, 'admin@netoday.in'),
    announcement: {
      enabled: Boolean(annInput.enabled ?? DEFAULT_SITE_CONFIG.announcement.enabled),
      text: sanitizeSafeText(annInput.text, 220, DEFAULT_SITE_CONFIG.announcement.text),
      href: sanitizeSafeText(annInput.href, 500, ''),
    },
    popup: {
      enabled: Boolean(popInput.enabled ?? false),
      title: sanitizeSafeText(popInput.title, 120, DEFAULT_SITE_CONFIG.popup.title),
      message: sanitizeSafeText(popInput.message, 400, DEFAULT_SITE_CONFIG.popup.message),
      ctaLabel: sanitizeSafeText(popInput.ctaLabel, 60, DEFAULT_SITE_CONFIG.popup.ctaLabel),
      ctaHref: sanitizeSafeText(popInput.ctaHref, 500, '/mock-tests'),
      frequency: ['once_per_session', 'once_per_day', 'always'].includes(String(popInput.frequency))
        ? (popInput.frequency as PopupSettings['frequency'])
        : 'once_per_session',
    },
    appearance: {
      brandName: sanitizeSafeText(appInput.brandName, 40, 'NEToday'),
      brandHighlight: sanitizeSafeText(appInput.brandHighlight, 40, 'Store'),
      tagline: sanitizeSafeText(appInput.tagline, 120, DEFAULT_SITE_CONFIG.appearance.tagline),
      logoUrl: sanitizeSafeText(appInput.logoUrl, 500, ''),
      faviconUrl: sanitizeSafeText(appInput.faviconUrl, 500, ''),
      primaryColor: (appInput.primaryColor || '#071426').toUpperCase(),
      secondaryColor: (appInput.secondaryColor || '#102B50').toUpperCase(),
      accentColor: (appInput.accentColor || '#E8B73E').toUpperCase(),
      ivoryColor: (appInput.ivoryColor || '#FAF9F6').toUpperCase(),
      successColor: (appInput.successColor || '#059669').toUpperCase(),
      textColor: appInput.textColor && isValidHexColor(appInput.textColor) ? appInput.textColor.toUpperCase() : '#101828',
      headingColor: appInput.headingColor && isValidHexColor(appInput.headingColor) ? appInput.headingColor.toUpperCase() : '#071426',
      typographyPreset: ['editorial', 'modern', 'classic'].includes(String(appInput.typographyPreset))
        ? (appInput.typographyPreset as AppearanceTokens['typographyPreset'])
        : 'editorial',
      fontScale: ['compact', 'default', 'comfortable'].includes(String(appInput.fontScale))
        ? (appInput.fontScale as AppearanceTokens['fontScale'])
        : 'default',
      buttonStyle: ['rounded', 'pill', 'sharp'].includes(String(appInput.buttonStyle))
        ? (appInput.buttonStyle as AppearanceTokens['buttonStyle'])
        : 'rounded',
      borderRadius: ['none', 'subtle', 'medium', 'soft'].includes(String(appInput.borderRadius))
        ? (appInput.borderRadius as AppearanceTokens['borderRadius'])
        : 'medium',
      cardStyle: ['elevated', 'bordered', 'flat'].includes(String(appInput.cardStyle))
        ? (appInput.cardStyle as AppearanceTokens['cardStyle'])
        : 'elevated',
      sectionSpacing: ['compact', 'balanced', 'spacious'].includes(String(appInput.sectionSpacing))
        ? (appInput.sectionSpacing as AppearanceTokens['sectionSpacing'])
        : 'balanced',
      containerWidth: ['standard', 'wide', 'full'].includes(String(appInput.containerWidth))
        ? (appInput.containerWidth as AppearanceTokens['containerWidth'])
        : 'standard',
      headerLayout: appInput.headerLayout === 'centered' ? 'centered' : 'standard',
      footerLayout: appInput.footerLayout === 'compact' ? 'compact' : 'columns',
      mobileNavEnabled: appInput.mobileNavEnabled !== false,
      defaultTheme: appInput.defaultTheme === 'dark' ? 'dark' : 'light',
    },
    system: {
      maintenanceMode: Boolean(sysInput.maintenanceMode ?? false),
      maintenanceMessage: sanitizeSafeText(
        sysInput.maintenanceMessage,
        300,
        DEFAULT_SITE_CONFIG.system.maintenanceMessage
      ),
      registrationEnabled: sysInput.registrationEnabled !== false,
      supportEmail: sanitizeSafeText(sysInput.supportEmail, 120, 'info@netoday.in'),
      supportPhone: sanitizeSafeText(sysInput.supportPhone, 40, ''),
      address: sanitizeSafeText(sysInput.address, 200, 'Agartala, Tripura, India'),
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      socialLinks: {
        website: sanitizeSafeText(social.website, 300, 'https://netoday.in'),
        telegram: sanitizeSafeText(social.telegram, 300, ''),
        youtube: sanitizeSafeText(social.youtube, 300, ''),
        instagram: sanitizeSafeText(social.instagram, 300, ''),
      },
    },
    sections,
  };

  return { ok: true, config };
}

/**
 * Pure CSV parser supporting quoted commas & escaped quotes + duplicate detection hash.
 * Expected columns: question,option_a,option_b,option_c,option_d,answer,explanation,subject,difficulty
 */
export interface ParsedCsvQuestionRow {
  rowNumber: number;
  question: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  subject: string;
  difficulty: 'easy' | 'medium' | 'hard';
  normalizedKey: string;
}

export function normalizeQuestionKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseMockQuestionsCsv(
  csvText: string,
  existingQuestionTexts: string[] = []
): {
  valid: ParsedCsvQuestionRow[];
  duplicates: { rowNumber: number; question: string }[];
  errors: { rowNumber: number; error: string }[];
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { valid: [], duplicates: [], errors: [{ rowNumber: 1, error: 'CSV content is empty.' }] };
  }

  const seenKeys = new Set(existingQuestionTexts.map(normalizeQuestionKey));
  const valid: ParsedCsvQuestionRow[] = [];
  const duplicates: { rowNumber: number; question: string }[] = [];
  const errors: { rowNumber: number; error: string }[] = [];

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols[0]?.includes('question');
  const startIdx = hasHeader ? 1 : 0;

  for (let i = startIdx; i < lines.length; i++) {
    const rowNumber = i + 1;
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 6) {
      errors.push({
        rowNumber,
        error: 'Expected at least 6 columns: question, option_a, option_b, option_c, option_d, answer.',
      });
      continue;
    }

    const question = sanitizeSafeText(cols[0], 1000);
    const optA = sanitizeSafeText(cols[1], 300);
    const optB = sanitizeSafeText(cols[2], 300);
    const optC = sanitizeSafeText(cols[3], 300);
    const optD = sanitizeSafeText(cols[4], 300);
    const rawAnswer = (cols[5] || '').trim().toUpperCase();
    const explanation = sanitizeSafeText(cols[6] || '', 1000);
    const subject = sanitizeSafeText(cols[7] || 'General Knowledge', 80);
    const rawDiff = (cols[8] || 'medium').trim().toLowerCase();

    if (question.length < 5) {
      errors.push({ rowNumber, error: 'Question prompt must be at least 5 characters.' });
      continue;
    }
    if (!optA || !optB || !optC || !optD) {
      errors.push({ rowNumber, error: 'All four options (A–D) are required.' });
      continue;
    }

    let answerIndex = -1;
    if (rawAnswer === 'A' || rawAnswer === '0') answerIndex = 0;
    else if (rawAnswer === 'B' || rawAnswer === '1') answerIndex = 1;
    else if (rawAnswer === 'C' || rawAnswer === '2') answerIndex = 2;
    else if (rawAnswer === 'D' || rawAnswer === '3') answerIndex = 3;
    else if (rawAnswer === '4') answerIndex = 3;

    if (answerIndex < 0 || answerIndex > 3) {
      errors.push({ rowNumber, error: `Invalid answer "${cols[5]}". Use A, B, C, or D.` });
      continue;
    }

    const difficulty: 'easy' | 'medium' | 'hard' =
      rawDiff === 'easy' || rawDiff === 'hard' ? rawDiff : 'medium';

    const normalizedKey = normalizeQuestionKey(question);
    if (seenKeys.has(normalizedKey)) {
      duplicates.push({ rowNumber, question });
      continue;
    }
    seenKeys.add(normalizedKey);

    valid.push({
      rowNumber,
      question,
      options: [optA, optB, optC, optD],
      answerIndex,
      explanation: explanation || `Correct answer is Option ${String.fromCharCode(65 + answerIndex)}.`,
      subject,
      difficulty,
      normalizedKey,
    });
  }

  return { valid, duplicates, errors };
}

/**
 * Apply validated AppearanceTokens onto :root CSS variables (browser-only safe).
 */
export function applyAppearanceTokensToDocument(tokens: AppearanceTokens): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (isValidHexColor(tokens.primaryColor)) root.style.setProperty('--nd-primary', tokens.primaryColor);
  if (isValidHexColor(tokens.secondaryColor)) root.style.setProperty('--nd-secondary', tokens.secondaryColor);
  if (isValidHexColor(tokens.accentColor)) root.style.setProperty('--nd-accent', tokens.accentColor);
  if (isValidHexColor(tokens.ivoryColor)) root.style.setProperty('--nd-ivory', tokens.ivoryColor);
  if (isValidHexColor(tokens.successColor)) root.style.setProperty('--nd-success', tokens.successColor);

  const radiusMap = { none: '0px', subtle: '4px', medium: '12px', soft: '20px' };
  const btnRadiusMap = { sharp: '2px', rounded: '8px', pill: '9999px' };
  const fontScaleMap = { compact: '14px', default: '16px', comfortable: '17px' };
  root.style.setProperty('--nd-radius', radiusMap[tokens.borderRadius] || '12px');
  root.style.setProperty('--nd-btn-radius', btnRadiusMap[tokens.buttonStyle] || '8px');
  root.style.fontSize = fontScaleMap[tokens.fontScale] || '16px';

  root.dataset.ndFont = tokens.typographyPreset;
  root.dataset.ndCard = tokens.cardStyle;
  root.dataset.ndSpacing = tokens.sectionSpacing;

  if (tokens.brandName) {
    document.title = document.title.replace(/NEToday/g, tokens.brandName);
  }
  if (tokens.faviconUrl && isSafeHrefOrUrl(tokens.faviconUrl)) {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (existing) existing.href = tokens.faviconUrl;
  }
}
