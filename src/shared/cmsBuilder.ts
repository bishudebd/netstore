/**
 * Phase 2 – NETDigital Dynamic Website Builder & CMS Shared Types & Validators.
 * Pure TypeScript (zero Node/DOM deps) shared by Browser, Express Server, and Cloudflare Worker.
 * Strictly validates URLs, hex colors, video embeds, slugs, and image file signatures.
 */

import {
  isSafeHrefOrUrl,
  isValidHexColor,
  sanitizeSafeText,
  type BgVariant,
  type SiteSection,
  type SiteSectionItem,
} from './siteBuilder.ts';

export type CmsComponentType =
  | 'header'
  | 'nav_menu'
  | 'hero'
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
  | 'testimonials'
  | 'statistics'
  | 'faq_accordion'
  | 'promo_banner'
  | 'countdown_timer'
  | 'contact_section'
  | 'social_links'
  | 'newsletter'
  | 'footer'
  | 'divider_spacer';

export interface ComponentPaletteEntry {
  type: CmsComponentType;
  label: string;
  group: 'Layout' | 'Content' | 'Commerce' | 'Exams' | 'Conversion';
  description: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultBg: BgVariant;
  defaultCols: 1 | 2 | 3 | 4;
}

export const COMPONENT_CATALOG: ComponentPaletteEntry[] = [
  { type: 'header', label: 'Header', group: 'Layout', description: 'Top brand bar & CTA strip', defaultTitle: 'NETDigital Store', defaultSubtitle: 'Your Success. Our Commitment.', defaultBg: 'navy', defaultCols: 2 },
  { type: 'nav_menu', label: 'Navigation Menu', group: 'Layout', description: 'Horizontal link bar from Menu Manager', defaultTitle: 'Quick Navigation', defaultSubtitle: 'Jump directly to key collections & mock tests.', defaultBg: 'white', defaultCols: 4 },
  { type: 'announcement_bar', label: 'Announcement Bar', group: 'Layout', description: 'Top highlight strip with link', defaultTitle: 'Free Mock Tests & Instant PDF Delivery Live Now', defaultSubtitle: 'Updated 2026 editions for Tripura, JRBT, LDC & UDC.', defaultBg: 'gold', defaultCols: 1 },
  { type: 'footer', label: 'Footer', group: 'Layout', description: 'Compact branded footer block', defaultTitle: 'NEToday Digital Store', defaultSubtitle: 'Published by BorokFy Technologies · Agartala, Tripura', defaultBg: 'navy', defaultCols: 3 },
  { type: 'divider_spacer', label: 'Divider & Spacer', group: 'Layout', description: 'Visual hairline rule or vertical gap', defaultTitle: 'Divider', defaultSubtitle: '', defaultBg: 'white', defaultCols: 1 },

  { type: 'hero', label: 'Hero Banner', group: 'Content', description: 'Full-width editorial showcase hero', defaultTitle: 'Master Competitive Exams with Verified Notes', defaultSubtitle: 'Instant PDF delivery, updated MCQs, and structured syllabus guides.', defaultBg: 'navy', defaultCols: 2 },
  { type: 'image_slider', label: 'Image Slider', group: 'Content', description: 'Multi-slide promotional carousel', defaultTitle: 'Featured Exam Releases', defaultSubtitle: 'Swipe or browse our latest verified study banners.', defaultBg: 'navy', defaultCols: 1 },
  { type: 'text_block', label: 'Text Block', group: 'Content', description: 'Headline & editorial copy section', defaultTitle: 'Focused Preparation for Every Aspirant', defaultSubtitle: 'Write concise, well-structured study guidance or store updates here.', defaultBg: 'white', defaultCols: 1 },
  { type: 'image_block', label: 'Image Block', group: 'Content', description: 'Responsive image frame with caption', defaultTitle: 'Study Preview Showcase', defaultSubtitle: 'Replace with any verified image from your Media Library.', defaultBg: 'ivory', defaultCols: 1 },
  { type: 'video_embed', label: 'Video Embed', group: 'Content', description: 'Safe YouTube / Vimeo embed player', defaultTitle: 'Exam Strategy Briefing', defaultSubtitle: 'Paste a YouTube or Vimeo HTTPS link to embed securely.', defaultBg: 'ivory', defaultCols: 1 },
  { type: 'button', label: 'Button Callout', group: 'Content', description: 'Standalone action button block', defaultTitle: 'Ready to Start Preparing?', defaultSubtitle: 'Open our complete catalogue of instant PDF guides.', defaultBg: 'white', defaultCols: 1 },

  { type: 'product_grid', label: 'Product Grid', group: 'Commerce', description: 'Published digital products grid', defaultTitle: 'All Study Materials', defaultSubtitle: 'Instant download after secure payment.', defaultBg: 'ivory', defaultCols: 3 },
  { type: 'featured_products', label: 'Featured Products', group: 'Commerce', description: 'Curated featured editions shelf', defaultTitle: 'Featured Editions', defaultSubtitle: 'Hand-picked guides recommended by educators.', defaultBg: 'white', defaultCols: 3 },
  { type: 'product_categories', label: 'Product Categories', group: 'Commerce', description: 'Exam & study category cards', defaultTitle: 'Browse by Exam Track', defaultSubtitle: 'Find materials organized by recruitment board.', defaultBg: 'ivory', defaultCols: 4 },

  { type: 'mock_test_categories', label: 'Mock Test Categories', group: 'Exams', description: 'Practice arena category cards', defaultTitle: 'Online Mock Test Tracks', defaultSubtitle: 'Timed tests with negative marking and explanations.', defaultBg: 'navy', defaultCols: 4 },
  { type: 'exam_listings', label: 'Examination Listings', group: 'Exams', description: 'Upcoming exam & syllabus cards', defaultTitle: 'Active Examination Listings', defaultSubtitle: 'Stay aligned with Tripura & Northeast recruitment calendars.', defaultBg: 'white', defaultCols: 3 },

  { type: 'testimonials', label: 'Testimonials', group: 'Conversion', description: 'Student review quote grid', defaultTitle: 'What Aspirants Say', defaultSubtitle: 'Real feedback from Tripura & Northeast learners.', defaultBg: 'ivory', defaultCols: 3 },
  { type: 'statistics', label: 'Statistics', group: 'Conversion', description: 'Key numeric proof counters', defaultTitle: 'NETDigital in Numbers', defaultSubtitle: 'Trusted preparation resources built for mobile learners.', defaultBg: 'navy', defaultCols: 4 },
  { type: 'faq_accordion', label: 'FAQ Accordion', group: 'Conversion', description: 'Expandable reader questions', defaultTitle: 'Frequently Asked Questions', defaultSubtitle: 'Quick answers about downloads, payments, and mock tests.', defaultBg: 'white', defaultCols: 1 },
  { type: 'promo_banner', label: 'Promotional Banner', group: 'Conversion', description: 'High-contrast offer callout strip', defaultTitle: 'Save on Complete Exam Bundles', defaultSubtitle: 'Combine Tripura GK, LDC/UDC, and JRBT guides in one download.', defaultBg: 'gold', defaultCols: 1 },
  { type: 'countdown_timer', label: 'Countdown Timer', group: 'Conversion', description: 'Live deadline / sale countdown', defaultTitle: 'Special Offer Ends Soon', defaultSubtitle: 'Complete your preparation pack before the timer expires.', defaultBg: 'navy', defaultCols: 1 },
  { type: 'contact_section', label: 'Contact Section', group: 'Conversion', description: 'Support email, phone & address card', defaultTitle: 'Need Help With an Order?', defaultSubtitle: 'Reach our support team in Agartala for instant assistance.', defaultBg: 'ivory', defaultCols: 2 },
  { type: 'social_links', label: 'Social Links', group: 'Conversion', description: 'Official Telegram, YouTube & Instagram links', defaultTitle: 'Connect With NETDigital', defaultSubtitle: 'Follow daily exam updates and free MCQ threads.', defaultBg: 'white', defaultCols: 3 },
  { type: 'newsletter', label: 'Newsletter Section', group: 'Conversion', description: 'Study Dispatch email signup band', defaultTitle: 'Join the Study Dispatch', defaultSubtitle: 'Get verified exam syllabus releases and free mock alerts.', defaultBg: 'navy', defaultCols: 1 },
];

export interface CmsComponentStyle {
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
}

export interface CmsBlockSection extends Omit<SiteSection, 'type'> {
  type: SiteSection['type'] | CmsComponentType;
  style?: CmsComponentStyle;
  videoUrl?: string;
  targetDate?: string;
  altText?: string;
  iconName?: string;
  deleted?: boolean;
}

export function createDefaultItemsForType(type: CmsComponentType): SiteSectionItem[] | undefined {
  switch (type) {
    case 'testimonials':
      return [
        { id: 't-1', title: 'Riya Debbarma', body: 'The Tripura GK MCQ bank helped me revise key state history topics right on my phone.', meta: 'JRBT Aspirant' },
        { id: 't-2', title: 'Sourav Das', body: 'Clean PDF layout, instant download after payment, and accurate explanations.', meta: 'LDC Candidate' },
        { id: 't-3', title: 'Mousumi Sen', body: 'Timed mock tests made negative marking strategy second nature before exam day.', meta: 'TPSC Aspirant' },
      ];
    case 'statistics':
      return [
        { id: 'st-1', title: '500+', body: 'Curated MCQs in Tripura GK', meta: 'Verified Bank' },
        { id: 'st-2', title: 'Instant', body: 'Secure PDF Delivery', meta: 'Post Payment' },
        { id: 'st-3', title: '24×7', body: 'Mobile Practice Arena', meta: 'Timed Tests' },
        { id: 'st-4', title: '100%', body: 'Original Editorial Layout', meta: 'A4 Printable' },
      ];
    case 'faq_accordion':
      return [
        { id: 'fq-1', title: 'How do I receive my PDF after payment?', body: 'Your purchased study guide unlocks immediately in your Library after payment verification.' },
        { id: 'fq-2', title: 'Can I study on my mobile phone?', body: 'Yes, every guide is formatted for clear reading on phones, tablets, and desktop screens.' },
        { id: 'fq-3', title: 'Are mock tests really free?', body: 'Yes, our starter mock tests are free to practice with instant scorecards and explanations.' },
      ];
    case 'image_slider':
      return [
        { id: 'sl-1', title: 'Tripura GK & Heritage 2026', body: 'Updated 500+ MCQ master edition with quick revision notes.', meta: '/products' },
        { id: 'sl-2', title: 'Free Timed Mock Tests', body: 'Real exam timer with negative marking and accuracy breakdown.', meta: '/mock-tests' },
      ];
    case 'exam_listings':
      return [
        { id: 'ex-1', title: 'TPSC Combined Competitive', body: 'Prelims & Mains syllabus notes, GK & current affairs packs.', meta: 'Active Track' },
        { id: 'ex-2', title: 'JRBT Group C & D', body: 'Topic-wise MCQs, English, Aptitude, and Tripura GK.', meta: 'Active Track' },
        { id: 'ex-3', title: 'LDC & UDC Recruitment', body: 'Complete office exam preparation with timed mock series.', meta: 'Active Track' },
      ];
    default:
      return undefined;
  }
}

export function createCmsBlock(type: CmsComponentType): CmsBlockSection {
  const entry = COMPONENT_CATALOG.find((c) => c.type === type) || COMPONENT_CATALOG[5];
  const id = `sec-${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const targetDefault =
    type === 'countdown_timer'
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
      : undefined;

  return {
    id,
    type,
    label: entry.label,
    enabled: true,
    badgeText: entry.group,
    title: entry.defaultTitle,
    subtitle: entry.defaultSubtitle,
    ctaLabel: type === 'button' || type === 'hero' || type === 'promo_banner' || type === 'newsletter' || type === 'countdown_timer' ? 'Explore Now' : '',
    ctaHref: type === 'mock_test_categories' ? '/mock-tests' : '/products',
    bgVariant: entry.defaultBg,
    desktopCols: entry.defaultCols,
    mobileCols: entry.defaultCols >= 2 ? 2 : 1,
    items: createDefaultItemsForType(type),
    targetDate: targetDefault,
    style: {
      fontSize: 'base',
      fontWeight: 'normal',
      textAlign: type === 'divider_spacer' || type === 'button' || type === 'countdown_timer' ? 'center' : 'left',
      paddingY: type === 'divider_spacer' ? 'sm' : 'md',
      paddingX: 'md',
      marginTop: 'none',
      marginBottom: 'none',
      borderRadius: 'md',
      containerWidth: 'standard',
      visibleDesktop: true,
      visibleTablet: true,
      visibleMobile: true,
      heightPx: type === 'divider_spacer' ? 32 : undefined,
    },
  };
}

/**
 * Reserved route slugs that custom CMS pages cannot hijack or override.
 */
export const RESERVED_PAGE_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'login',
  'signin',
  'sign-in',
  'register',
  'signup',
  'sign-up',
  'forgot-password',
  'checkout',
  'cart',
  'account',
  'dashboard',
  'library',
  'my-downloads',
  'my-orders',
  'payment',
  'payments',
  'payment-status',
  'verify-order',
  'product',
  'products',
  'category',
  'categories',
  'mock-test',
  'mock-tests',
  'search',
  'blog',
  'sitemap.xml',
  'robots.txt',
  'manifest.json',
  'sw.js',
  'favicon.ico',
  '404',
]);

export function sanitizeSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 80);
}

export function isReservedSlug(slug: string): boolean {
  const clean = sanitizeSlug(slug);
  if (!clean) return true;
  if (RESERVED_PAGE_SLUGS.has(clean)) return true;
  return clean.startsWith('admin-') || clean.startsWith('api-');
}

/**
 * Strict allowlist converting YouTube / Vimeo HTTPS URLs into safe embed URLs.
 * Returns null if protocol or host is not explicitly permitted.
 */
export function normalizeVideoEmbedUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname.startsWith('/embed/')) {
        const id = parsed.pathname.split('/')[2] || '';
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
      }
      const v = parsed.searchParams.get('v') || '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(v) ? `https://www.youtube.com/embed/${v}` : null;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1] || '';
      return /^\d{5,15}$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

export type CmsPageStatus = 'draft' | 'verified' | 'published' | 'scheduled' | 'archived' | 'trashed';

export interface CmsPageRecord {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: CmsPageStatus;
  isHomepage: boolean;
  builtIn?: boolean;
  seoTitle: string;
  metaDescription: string;
  scheduledPublishAt?: string;
  sections: CmsBlockSection[];
  version: number;
  createdBy: string;
  updatedAt: string;
  publishedAt?: string;
  trashedAt?: string;
}

export function validateCmsPageInput(
  input: unknown,
  existingId?: string
): { ok: true; page: Omit<CmsPageRecord, 'id' | 'version' | 'createdBy' | 'updatedAt'> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid page payload.' };
  }
  const obj = input as Partial<CmsPageRecord>;
  const title = sanitizeSafeText(obj.title, 140);
  if (title.length < 2) {
    return { ok: false, error: 'Page title must be at least 2 characters.' };
  }

  const slug = sanitizeSlug(obj.slug || title);
  if (!slug || slug.length < 2) {
    return { ok: false, error: 'Please provide a valid URL slug (letters, numbers, hyphens).' };
  }
  if (!obj.isHomepage && isReservedSlug(slug) && existingId !== 'page-home') {
    return { ok: false, error: `The slug "/${slug}" is reserved for core store or security routes.` };
  }

  const validStatuses: CmsPageStatus[] = ['draft', 'verified', 'published', 'scheduled', 'archived', 'trashed'];
  const status: CmsPageStatus = obj.status && validStatuses.includes(obj.status) ? obj.status : 'draft';

  const sections: CmsBlockSection[] = Array.isArray(obj.sections)
    ? obj.sections.slice(0, 30).map((s, idx) => validateSingleSection(s, idx)).filter((x): x is CmsBlockSection => Boolean(x))
    : [];

  return {
    ok: true,
    page: {
      slug,
      title,
      summary: sanitizeSafeText(obj.summary, 300),
      status,
      isHomepage: Boolean(obj.isHomepage),
      seoTitle: sanitizeSafeText(obj.seoTitle, 160) || `${title} – NETDigital`,
      metaDescription: sanitizeSafeText(obj.metaDescription, 300) || sanitizeSafeText(obj.summary, 200),
      scheduledPublishAt: obj.scheduledPublishAt ? sanitizeSafeText(obj.scheduledPublishAt, 40) : undefined,
      sections,
      publishedAt: status === 'published' ? (obj.publishedAt || new Date().toISOString()) : obj.publishedAt,
      trashedAt: status === 'trashed' ? (obj.trashedAt || new Date().toISOString()) : undefined,
    },
  };
}

export function validateSingleSection(raw: unknown, idx = 0): CmsBlockSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<CmsBlockSection>;
  const safeId = sanitizeSafeText(s.id, 72, `sec-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-');
  const styleInput = (s.style || {}) as CmsComponentStyle;

  const safeStyle: CmsComponentStyle = {
    bgColor: styleInput.bgColor && isValidHexColor(styleInput.bgColor) ? styleInput.bgColor.toUpperCase() : undefined,
    textColor: styleInput.textColor && isValidHexColor(styleInput.textColor) ? styleInput.textColor.toUpperCase() : undefined,
    borderColor: styleInput.borderColor && isValidHexColor(styleInput.borderColor) ? styleInput.borderColor.toUpperCase() : undefined,
    fontSize: ['sm', 'base', 'lg', 'xl', '2xl'].includes(String(styleInput.fontSize)) ? styleInput.fontSize : 'base',
    fontWeight: ['normal', 'medium', 'semibold', 'bold', 'extrabold'].includes(String(styleInput.fontWeight)) ? styleInput.fontWeight : 'normal',
    textAlign: ['left', 'center', 'right'].includes(String(styleInput.textAlign)) ? styleInput.textAlign : 'left',
    paddingY: ['none', 'sm', 'md', 'lg', 'xl'].includes(String(styleInput.paddingY)) ? styleInput.paddingY : 'md',
    paddingX: ['none', 'sm', 'md', 'lg'].includes(String(styleInput.paddingX)) ? styleInput.paddingX : 'md',
    marginTop: ['none', 'sm', 'md', 'lg'].includes(String(styleInput.marginTop)) ? styleInput.marginTop : 'none',
    marginBottom: ['none', 'sm', 'md', 'lg'].includes(String(styleInput.marginBottom)) ? styleInput.marginBottom : 'none',
    borderRadius: ['none', 'sm', 'md', 'lg', 'xl'].includes(String(styleInput.borderRadius)) ? styleInput.borderRadius : 'md',
    containerWidth: ['narrow', 'standard', 'wide', 'full'].includes(String(styleInput.containerWidth)) ? styleInput.containerWidth : 'standard',
    visibleDesktop: styleInput.visibleDesktop !== false,
    visibleTablet: styleInput.visibleTablet !== false,
    visibleMobile: styleInput.visibleMobile !== false,
    heightPx: typeof styleInput.heightPx === 'number' ? Math.max(8, Math.min(240, Math.round(styleInput.heightPx))) : undefined,
  };

  const safeVideo = s.videoUrl ? normalizeVideoEmbedUrl(s.videoUrl) ?? '' : '';
  const items = Array.isArray(s.items)
    ? s.items.slice(0, 16).map((item, i) => ({
        id: sanitizeSafeText(item?.id, 48, `item-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-'),
        title: sanitizeSafeText(item?.title, 140),
        body: sanitizeSafeText(item?.body, 500),
        meta: sanitizeSafeText(item?.meta, 200),
      }))
    : undefined;

  return {
    id: safeId,
    type: s.type || 'text_block',
    label: sanitizeSafeText(s.label, 80, 'Section'),
    enabled: Boolean(s.enabled ?? true),
    deleted: Boolean(s.deleted ?? false),
    badgeText: sanitizeSafeText(s.badgeText, 80),
    title: sanitizeSafeText(s.title, 200, 'Untitled Section'),
    subtitle: sanitizeSafeText(s.subtitle, 600),
    ctaLabel: sanitizeSafeText(s.ctaLabel, 60),
    ctaHref: isSafeHrefOrUrl(s.ctaHref) ? sanitizeSafeText(s.ctaHref, 500) : '',
    secondaryCtaLabel: sanitizeSafeText(s.secondaryCtaLabel, 60),
    secondaryCtaHref: isSafeHrefOrUrl(s.secondaryCtaHref) ? sanitizeSafeText(s.secondaryCtaHref, 500) : '',
    bgVariant: ['navy', 'white', 'ivory', 'gold'].includes(String(s.bgVariant)) ? (s.bgVariant as BgVariant) : 'white',
    desktopCols: [1, 2, 3, 4].includes(Number(s.desktopCols)) ? (Number(s.desktopCols) as 1 | 2 | 3 | 4) : 3,
    mobileCols: [1, 2].includes(Number(s.mobileCols)) ? (Number(s.mobileCols) as 1 | 2) : 1,
    imageUrl: isSafeHrefOrUrl(s.imageUrl) ? sanitizeSafeText(s.imageUrl, 500) : '',
    altText: sanitizeSafeText(s.altText, 200),
    videoUrl: safeVideo,
    targetDate: s.targetDate ? sanitizeSafeText(s.targetDate, 40) : undefined,
    iconName: sanitizeSafeText(s.iconName, 40),
    items,
    style: safeStyle,
  };
}

export type CmsMenuLocation = 'header' | 'footer' | 'mobile';

export interface CmsMenuItem {
  id: string;
  label: string;
  href: string;
  openInNewTab?: boolean;
  visible: boolean;
  children?: { id: string; label: string; href: string; openInNewTab?: boolean; visible: boolean }[];
}

export interface CmsMenusConfig {
  header: CmsMenuItem[];
  footer: CmsMenuItem[];
  mobile: CmsMenuItem[];
  updatedAt: string;
}

export const DEFAULT_CMS_MENUS: CmsMenusConfig = {
  updatedAt: '2026-12-22T00:00:00.000Z',
  header: [
    { id: 'h-home', label: 'Home', href: '/', visible: true },
    { id: 'h-bundles', label: 'Study Bundles', href: '/bundles', visible: true },
    { id: 'h-exams', label: 'Exams', href: '/categories', visible: true },
    { id: 'h-mock', label: 'Mock Tests', href: '/mock-tests', visible: true },
    { id: 'h-free', label: 'Free', href: '/free-resources', visible: true },
    { id: 'h-about', label: 'About', href: '/about', visible: true },
    { id: 'h-contact', label: 'Contact', href: '/contact', visible: true },
  ],
  footer: [
    { id: 'f-all', label: 'All Digital Editions', href: '/products', visible: true },
    { id: 'f-cat', label: 'Exam Categories', href: '/categories', visible: true },
    { id: 'f-bundles', label: 'Study Bundles', href: '/bundles', visible: true },
    { id: 'f-mock', label: 'Online Mock Tests', href: '/mock-tests', visible: true },
    { id: 'f-free', label: 'Free Resources', href: '/free-resources', visible: true },
    { id: 'f-blog', label: 'Study Journal', href: '/blog', visible: true },
  ],
  mobile: [
    { id: 'm-home', label: 'Home', href: '/', visible: true },
    { id: 'm-cat', label: 'Categories', href: '/categories', visible: true },
    { id: 'm-search', label: 'Search', href: '/search', visible: true },
    { id: 'm-lib', label: 'Library', href: '/dashboard/downloads', visible: true },
    { id: 'm-acc', label: 'Account', href: '/dashboard', visible: true },
  ],
};

export function validateCmsMenusInput(
  input: unknown
): { ok: true; menus: CmsMenusConfig } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid navigation menu payload.' };
  }
  const obj = input as Partial<CmsMenusConfig>;

  const sanitizeList = (list: unknown, loc: string): { ok: true; items: CmsMenuItem[] } | { ok: false; error: string } => {
    if (!Array.isArray(list)) return { ok: true, items: [] };
    if (list.length > 25) return { ok: false, error: `${loc} menu supports up to 25 top-level links.` };
    const out: CmsMenuItem[] = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i] as Partial<CmsMenuItem>;
      const label = sanitizeSafeText(item?.label, 50);
      const href = sanitizeSafeText(item?.href, 500);
      if (!label) return { ok: false, error: `A link in the ${loc} menu is missing its label.` };
      if (!href || !isSafeHrefOrUrl(href)) {
        return { ok: false, error: `Link "${label}" in ${loc} menu uses an unsafe URL protocol.` };
      }
      const children: CmsMenuItem['children'] = [];
      if (Array.isArray(item.children)) {
        for (const ch of item.children.slice(0, 12)) {
          const chLabel = sanitizeSafeText(ch?.label, 50);
          const chHref = sanitizeSafeText(ch?.href, 500);
          if (!chLabel) continue;
          if (!isSafeHrefOrUrl(chHref)) {
            return { ok: false, error: `Dropdown link "${chLabel}" uses an unsafe URL protocol.` };
          }
          children.push({
            id: sanitizeSafeText(ch.id, 48, `sub-${i}-${children.length}`).replace(/[^a-zA-Z0-9_-]/g, '-'),
            label: chLabel,
            href: chHref,
            openInNewTab: Boolean(ch.openInNewTab),
            visible: ch.visible !== false,
          });
        }
      }
      out.push({
        id: sanitizeSafeText(item.id, 48, `${loc}-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-'),
        label,
        href,
        openInNewTab: Boolean(item.openInNewTab),
        visible: item.visible !== false,
        children: children.length > 0 ? children : undefined,
      });
    }
    return { ok: true, items: out };
  };

  const h = sanitizeList(obj.header ?? DEFAULT_CMS_MENUS.header, 'header');
  if (!h.ok) return h;
  const f = sanitizeList(obj.footer ?? DEFAULT_CMS_MENUS.footer, 'footer');
  if (!f.ok) return f;
  const m = sanitizeList(obj.mobile ?? DEFAULT_CMS_MENUS.mobile, 'mobile');
  if (!m.ok) return m;

  return {
    ok: true,
    menus: {
      header: h.items,
      footer: f.items,
      mobile: m.items,
      updatedAt: new Date().toISOString(),
    },
  };
}

export interface CmsMediaItem {
  id: string;
  fileName: string;
  storageKey: string;
  url: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  sizeBytes: number;
  width?: number;
  height?: number;
  altText: string;
  category: 'banner' | 'logo' | 'product_cover' | 'general';
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
  usageRefs?: string[];
}

export interface CmsPublishHistoryRecord {
  id: string;
  revision: number;
  action: 'verified' | 'published' | 'restored' | 'reset';
  label: string;
  actorEmail: string;
  createdAt: string;
}

export interface CmsWorkflowState {
  status: 'draft' | 'verified' | 'published';
  verifiedAt?: string;
  verifiedBy?: string;
  version: number;
}

export const MAX_MEDIA_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB max for public site images

/**
 * Inspect real binary magic bytes to guarantee uploaded media is a safe raster image
 * (blocks SVG scripts, HTML payloads, executables renamed to .png/.jpg).
 */
export function detectSafeImageMime(bytes: Uint8Array): CmsMediaItem['mimeType'] | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function extForMime(mime: CmsMediaItem['mimeType']): string {
  switch (mime) {
    case 'image/png': return 'png';
    case 'image/jpeg': return 'jpg';
    case 'image/webp': return 'webp';
    case 'image/gif': return 'gif';
  }
}
