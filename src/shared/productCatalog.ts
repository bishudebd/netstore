/**
 * Shared Phase 3 Digital Product Management, Verification, Versioning &
 * Secure Delivery types and validators used by Browser, Express, and Cloudflare Worker.
 * Pure TypeScript — zero Node.js-only dependencies.
 */

import type { Product, ProductStatus, CategoryStatus, Entitlement, Order } from '../types/store.ts';
import { isSafeHrefOrUrl } from './siteBuilder.ts';

export type VerificationWorkflowStatus =
  | 'draft'
  | 'pending_review'
  | 'verified'
  | 'published'
  | 'rejected'
  | 'correction_required'
  | 'archived'
  | 'unpublished';

export interface ProductGalleryImage {
  id: string;
  url: string;
  altText: string;
  sortOrder: number;
}

export interface ProductFileRecord {
  id: string;
  productId: string;
  kind: 'main_pdf' | 'sample_pdf';
  sourceType: 'upload' | 'url';
  fileName: string;
  storageKey: string;
  /** Only returned to authenticated admin endpoints — never exposed publicly */
  externalUrl?: string;
  displayLabel: string;
  mimeType: string;
  sizeBytes: number;
  sizeLabel: string;
  sha256?: string;
  version: string;
  uploadedBy: string;
  uploadedAt: string;
  isActive: boolean;
}

export interface ProductVersionRecord {
  id: string;
  productId: string;
  version: string;
  releaseDate: string;
  changeNotes: string;
  fileId: string;
  fileName: string;
  sizeLabel: string;
  sha256?: string;
  uploadedBy: string;
  isCurrent: boolean;
  updateEligible: boolean;
}

export interface ProductVerificationChecklist {
  descriptionReviewed: boolean;
  pricingVerified: boolean;
  fileIntegrityVerified: boolean;
  /** Never auto-checked solely because a PDF was uploaded */
  contentFactChecked: boolean;
  sampleChecked: boolean;
}

export interface ProductVerificationHistoryItem {
  id: string;
  status: VerificationWorkflowStatus;
  actorEmail: string;
  notes: string;
  timestamp: string;
}

export interface ProductVerificationRecord {
  id: string;
  productId: string;
  productTitle: string;
  status: VerificationWorkflowStatus;
  checklist: ProductVerificationChecklist;
  reviewerNotes: string;
  reviewerEmail?: string;
  verifiedAt?: string;
  updatedAt: string;
  history: ProductVerificationHistoryItem[];
}

export interface ExtendedProductRecord extends Product {
  examName?: string;
  examYear?: string;
  subject?: string;
  questionCount?: number;
  galleryImages?: ProductGalleryImage[];
  saleStartAt?: string;
  saleEndAt?: string;
  seoImage?: string;
  scheduledPublishAt?: string;
  verificationStatus?: VerificationWorkflowStatus;
  hasSampleAttached?: boolean;
  sampleFileName?: string;
  sampleSizeLabel?: string;
  viewsCount?: number;
  salesCount?: number;
  revenuePaise?: number;
  downloadsCount?: number;
  versionHistoryCount?: number;
  deletedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  releaseNotes?: string;
  visibility?: 'public' | 'hidden' | 'unlisted';
}

export interface ExtendedCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: number;
  status: CategoryStatus;
  parentId?: string;
  iconName?: string;
  coverImage?: string;
  seoTitle?: string;
  metaDescription?: string;
  featured?: boolean;
  productCount?: number;
  deletedAt?: string | null;
  updatedAt?: string;
}

export interface ManagedEntitlement extends Entitlement {
  userEmail: string;
  purchasedVersion: string;
  currentVersion: string;
  updateAvailable: boolean;
  invoiceNumber?: string;
  productCoverImage?: string;
  productSlug?: string;
  lastDownloadedAt?: string;
  downloadHistory?: DownloadAuditRecord[];
}

export interface DownloadTokenRecord {
  tokenId: string;
  productId: string;
  orderId: string;
  userId: string;
  buyerEmail: string;
  kind: 'main_pdf' | 'sample_pdf' | 'admin_preview';
  watermarkRef: string;
  issuedAt: string;
  expiresAt: string;
  revoked: boolean;
  usedCount: number;
}

export interface DownloadAuditRecord {
  id: string;
  tokenId: string;
  userId: string;
  userEmail: string;
  orderId: string;
  productId: string;
  productTitle: string;
  kind: 'main_pdf' | 'sample_pdf' | 'admin_preview';
  watermarkRef: string;
  ipSummary: string;
  userAgentSummary: string;
  downloadedAt: string;
  status: 'served' | 'blocked_expired' | 'blocked_revoked' | 'blocked_limit' | 'blocked_unauth';
  suspiciousFlag?: boolean;
}

export interface SuspiciousActivityAlert {
  id: string;
  userEmail: string;
  productId: string;
  productTitle: string;
  reason: string;
  downloadCountInWindow: number;
  detectedAt: string;
}

export interface ProductAnalyticsSummary {
  totalProducts: number;
  publishedProducts: number;
  pendingVerification: number;
  draftProducts: number;
  archivedProducts: number;
  totalViews: number;
  completedPurchases: number;
  totalRevenuePaise: number;
  refundCount: number;
  refundAmountPaise: number;
  totalDownloads: number;
  conversionRatePercent: number | null;
  bestsellingProducts: {
    productId: string;
    title: string;
    slug: string;
    salesCount: number;
    revenuePaise: number;
    downloadsCount: number;
  }[];
  suspiciousAlertsCount: number;
}

export const RESERVED_PRODUCT_SLUGS = new Set([
  'new',
  'edit',
  'admin',
  'api',
  'all',
  'featured',
  'free',
  'bundles',
  'bestsellers',
  'latest',
]);

export function sanitizeProductSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

export function sanitizeSafeText(raw: unknown, maxLen = 4000): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim()
    .slice(0, maxLen);
}

export function isSaleWindowActive(
  regularPricePaise: number,
  discountedPricePaise: number,
  saleStartAt?: string,
  saleEndAt?: string,
  nowMs = Date.now()
): boolean {
  if (discountedPricePaise >= regularPricePaise || discountedPricePaise < 0) return false;
  if (saleStartAt) {
    const start = Date.parse(saleStartAt);
    if (Number.isFinite(start) && nowMs < start) return false;
  }
  if (saleEndAt) {
    const end = Date.parse(saleEndAt);
    if (Number.isFinite(end) && nowMs > end) return false;
  }
  return true;
}

export function getEffectivePricePaise(
  product: Pick<ExtendedProductRecord, 'isFree' | 'regularPricePaise' | 'discountedPricePaise' | 'saleStartAt' | 'saleEndAt'>,
  nowMs = Date.now()
): number {
  if (product.isFree) return 0;
  if (isSaleWindowActive(product.regularPricePaise, product.discountedPricePaise, product.saleStartAt, product.saleEndAt, nowMs)) {
    return product.discountedPricePaise;
  }
  return product.regularPricePaise;
}

export function mapWorkflowToProductStatus(status: VerificationWorkflowStatus): ProductStatus {
  switch (status) {
    case 'published':
      return 'published';
    case 'verified':
      return 'approved';
    case 'pending_review':
      return 'under_review';
    case 'archived':
      return 'archived';
    case 'draft':
    case 'rejected':
    case 'correction_required':
    case 'unpublished':
    default:
      return 'draft';
  }
}

export function validateProductPayload(
  input: unknown,
  existingId?: string
): { ok: true; data: Partial<ExtendedProductRecord> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid product payload.' };
  }
  const obj = input as Record<string, unknown>;
  const title = sanitizeSafeText(obj.title, 180);
  if (title.length < 3) {
    return { ok: false, error: 'Product title must be at least 3 characters.' };
  }

  const slugSource = typeof obj.slug === 'string' && obj.slug.trim() ? obj.slug : title;
  const slug = sanitizeProductSlug(slugSource);
  if (!slug || slug.length < 2) {
    return { ok: false, error: 'Please provide a valid URL slug.' };
  }
  if (RESERVED_PRODUCT_SLUGS.has(slug)) {
    return { ok: false, error: `The slug "${slug}" is reserved and cannot be used.` };
  }

  const isFree = Boolean(obj.isFree);
  const regularPricePaise = Math.max(0, Math.round(Number(obj.regularPricePaise ?? 0)));
  const discountedPricePaise = isFree
    ? 0
    : Math.max(0, Math.round(Number(obj.discountedPricePaise ?? regularPricePaise)));

  if (!isFree && regularPricePaise <= 0) {
    return { ok: false, error: 'Paid products must have a regular price greater than ₹0.' };
  }
  if (!isFree && discountedPricePaise > regularPricePaise) {
    return { ok: false, error: 'Sale price cannot exceed the regular price.' };
  }

  const coverImage = typeof obj.coverImage === 'string' ? obj.coverImage.trim() : '';
  if (coverImage && !isSafeHrefOrUrl(coverImage)) {
    return { ok: false, error: 'Cover image URL must use https:// or a relative /path.' };
  }

  const seoImage = typeof obj.seoImage === 'string' ? obj.seoImage.trim() : '';
  if (seoImage && !isSafeHrefOrUrl(seoImage)) {
    return { ok: false, error: 'Social sharing image URL must use https:// or a relative /path.' };
  }

  const galleryImages: ProductGalleryImage[] = Array.isArray(obj.galleryImages)
    ? obj.galleryImages
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
        .slice(0, 12)
        .map((g, idx) => ({
          id: sanitizeSafeText(g.id, 60) || `img-${idx + 1}`,
          url: typeof g.url === 'string' && isSafeHrefOrUrl(g.url.trim()) ? g.url.trim() : '',
          altText: sanitizeSafeText(g.altText, 180),
          sortOrder: idx,
        }))
        .filter((g) => Boolean(g.url))
    : [];

  const tags = Array.isArray(obj.tags)
    ? obj.tags.map((t) => sanitizeSafeText(t, 40)).filter(Boolean).slice(0, 20)
    : typeof obj.tags === 'string'
      ? obj.tags.split(',').map((t) => sanitizeSafeText(t, 40)).filter(Boolean).slice(0, 20)
      : [];

  const tableOfContents = Array.isArray(obj.tableOfContents)
    ? obj.tableOfContents.map((t) => sanitizeSafeText(t, 200)).filter(Boolean).slice(0, 40)
    : typeof obj.tableOfContents === 'string'
      ? obj.tableOfContents.split('\n').map((t) => sanitizeSafeText(t, 200)).filter(Boolean).slice(0, 40)
      : [];

  const downloadLimit = Math.min(100, Math.max(1, Math.round(Number(obj.downloadLimit ?? 5))));
  const accessDurationDays = Math.min(3650, Math.max(1, Math.round(Number(obj.accessDurationDays ?? 365))));
  const pages = Math.max(0, Math.round(Number(obj.pages ?? 0)));
  const questionCount = obj.questionCount !== undefined && obj.questionCount !== ''
    ? Math.max(0, Math.round(Number(obj.questionCount)))
    : undefined;

  const allowedWorkflow: VerificationWorkflowStatus[] = [
    'draft',
    'pending_review',
    'verified',
    'published',
    'rejected',
    'correction_required',
    'archived',
    'unpublished',
  ];
  const rawWorkflow = typeof obj.verificationStatus === 'string' ? obj.verificationStatus : undefined;
  const verificationStatus = rawWorkflow && allowedWorkflow.includes(rawWorkflow as VerificationWorkflowStatus)
    ? (rawWorkflow as VerificationWorkflowStatus)
    : undefined;

  const allowedVis = ['public', 'hidden', 'unlisted'];
  const visibility = typeof obj.visibility === 'string' && allowedVis.includes(obj.visibility)
    ? (obj.visibility as 'public' | 'hidden' | 'unlisted')
    : 'public';

  return {
    ok: true,
    data: {
      id: existingId || (typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : undefined),
      title,
      slug,
      categoryId: sanitizeSafeText(obj.categoryId, 80) || 'cat-tripura-gk',
      subcategory: sanitizeSafeText(obj.subcategory, 80) || undefined,
      shortDescription: sanitizeSafeText(obj.shortDescription, 320),
      fullDescription: sanitizeSafeText(obj.fullDescription, 12000),
      regularPricePaise,
      discountedPricePaise,
      coverImage: coverImage || '',
      coverTheme:
        obj.coverTheme === 'royal' || obj.coverTheme === 'navy' || obj.coverTheme === 'emerald' || obj.coverTheme === 'bundle'
          ? obj.coverTheme
          : 'navy',
      galleryImages,
      fileFormat: sanitizeSafeText(obj.fileFormat, 80) || 'PDF (A4 Print-Ready)',
      fileSize: sanitizeSafeText(obj.fileSize, 40) || 'Pending Upload',
      pages,
      questionCount,
      examName: sanitizeSafeText(obj.examName, 120) || undefined,
      examYear: sanitizeSafeText(obj.examYear, 16) || undefined,
      subject: sanitizeSafeText(obj.subject, 120) || undefined,
      language: sanitizeSafeText(obj.language, 60) || 'English',
      author: sanitizeSafeText(obj.author, 120) || 'NETDigital Editorial Desk',
      version: sanitizeSafeText(obj.version, 30) || '1.0',
      tags,
      seoTitle: sanitizeSafeText(obj.seoTitle, 160) || title,
      metaDescription: sanitizeSafeText(obj.metaDescription, 320) || sanitizeSafeText(obj.shortDescription, 320),
      seoImage: seoImage || undefined,
      saleStartAt: typeof obj.saleStartAt === 'string' && obj.saleStartAt.trim() ? obj.saleStartAt.trim() : undefined,
      saleEndAt: typeof obj.saleEndAt === 'string' && obj.saleEndAt.trim() ? obj.saleEndAt.trim() : undefined,
      scheduledPublishAt:
        typeof obj.scheduledPublishAt === 'string' && obj.scheduledPublishAt.trim()
          ? obj.scheduledPublishAt.trim()
          : undefined,
      downloadLimit,
      accessDurationDays,
      featured: Boolean(obj.featured),
      bestseller: Boolean(obj.bestseller),
      isBundle: Boolean(obj.isBundle),
      bundleProductIds: Array.isArray(obj.bundleProductIds)
        ? obj.bundleProductIds.map((id) => sanitizeSafeText(id, 80)).filter(Boolean).slice(0, 30)
        : undefined,
      isFree,
      tableOfContents,
      samplePreviewNote: sanitizeSafeText(obj.samplePreviewNote, 600),
      releaseNotes: sanitizeSafeText(obj.releaseNotes, 1000) || undefined,
      verificationStatus,
      visibility,
      lastUpdated: new Date().toISOString().slice(0, 10),
    },
  };
}

export function validateCategoryPayload(
  input: unknown,
  existingId?: string
): { ok: true; data: Partial<ExtendedCategoryRecord> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid category payload.' };
  }
  const obj = input as Record<string, unknown>;
  const name = sanitizeSafeText(obj.name, 100);
  if (name.length < 2) {
    return { ok: false, error: 'Category name must be at least 2 characters.' };
  }
  const slug = sanitizeProductSlug(typeof obj.slug === 'string' && obj.slug.trim() ? obj.slug : name);
  if (!slug) {
    return { ok: false, error: 'Please provide a valid category slug.' };
  }
  const coverImage = typeof obj.coverImage === 'string' ? obj.coverImage.trim() : '';
  if (coverImage && !isSafeHrefOrUrl(coverImage)) {
    return { ok: false, error: 'Category cover image URL must use https:// or a relative /path.' };
  }
  const parentId = sanitizeSafeText(obj.parentId, 80) || undefined;
  if (existingId && parentId === existingId) {
    return { ok: false, error: 'A category cannot be its own parent.' };
  }
  const status: CategoryStatus =
    obj.status === 'disabled' || obj.status === 'archived' ? obj.status : 'active';

  return {
    ok: true,
    data: {
      id: existingId || (typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : undefined),
      name,
      slug,
      description: sanitizeSafeText(obj.description, 600),
      parentId,
      iconName: sanitizeSafeText(obj.iconName, 40) || 'BookOpen',
      coverImage: coverImage || undefined,
      seoTitle: sanitizeSafeText(obj.seoTitle, 160) || name,
      metaDescription: sanitizeSafeText(obj.metaDescription, 320) || sanitizeSafeText(obj.description, 320),
      featured: Boolean(obj.featured),
      status,
      order: Number.isFinite(Number(obj.order)) ? Math.max(0, Math.round(Number(obj.order))) : undefined,
    },
  };
}

export function wouldCreateCategoryCycle(
  categories: ExtendedCategoryRecord[],
  categoryId: string,
  candidateParentId?: string
): boolean {
  if (!candidateParentId) return false;
  let current: string | undefined = candidateParentId;
  const seen = new Set<string>();
  while (current) {
    if (current === categoryId) return true;
    if (seen.has(current)) return true;
    seen.add(current);
    current = categories.find((c) => c.id === current)?.parentId;
  }
  return false;
}

export function computeProductAnalytics(params: {
  products: ExtendedProductRecord[];
  orders: Pick<Order, 'items' | 'paymentStatus' | 'totalPaise'>[];
  downloadLogs: DownloadAuditRecord[];
  suspiciousAlerts: SuspiciousActivityAlert[];
}): ProductAnalyticsSummary {
  const active = params.products.filter((p) => !p.deletedAt);
  const totalProducts = active.length;
  const publishedProducts = active.filter((p) => p.status === 'published' && p.visibility !== 'hidden').length;
  const pendingVerification = active.filter((p) => p.verificationStatus === 'pending_review' || p.status === 'under_review').length;
  const draftProducts = active.filter((p) => p.status === 'draft').length;
  const archivedProducts = active.filter((p) => p.status === 'archived').length;

  const salesByProduct = new Map<string, { salesCount: number; revenuePaise: number }>();
  let completedPurchases = 0;
  let totalRevenuePaise = 0;
  let refundCount = 0;
  let refundAmountPaise = 0;

  for (const o of params.orders) {
    if (o.paymentStatus === 'captured') {
      completedPurchases += 1;
      totalRevenuePaise += o.totalPaise || 0;
      for (const item of o.items || []) {
        const cur = salesByProduct.get(item.productId) || { salesCount: 0, revenuePaise: 0 };
        cur.salesCount += 1;
        cur.revenuePaise += item.pricePaise || 0;
        salesByProduct.set(item.productId, cur);
      }
    } else if (o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded') {
      refundCount += 1;
      refundAmountPaise += o.totalPaise || 0;
    }
  }

  const downloadsByProduct = new Map<string, number>();
  let totalDownloads = 0;
  for (const log of params.downloadLogs) {
    if (log.status === 'served' && log.kind === 'main_pdf') {
      totalDownloads += 1;
      downloadsByProduct.set(log.productId, (downloadsByProduct.get(log.productId) || 0) + 1);
    }
  }

  const totalViews = active.reduce((sum, p) => sum + (p.viewsCount || 0), 0);
  const conversionRatePercent = totalViews > 0 ? Math.round((completedPurchases / totalViews) * 1000) / 10 : null;

  const bestsellingProducts = active
    .map((p) => {
      const s = salesByProduct.get(p.id) || { salesCount: p.salesCount || 0, revenuePaise: p.revenuePaise || 0 };
      const dl = downloadsByProduct.get(p.id) || p.downloadsCount || 0;
      return {
        productId: p.id,
        title: p.title,
        slug: p.slug,
        salesCount: s.salesCount,
        revenuePaise: s.revenuePaise,
        downloadsCount: dl,
      };
    })
    .filter((p) => p.salesCount > 0 || p.downloadsCount > 0)
    .sort((a, b) => b.salesCount - a.salesCount || b.revenuePaise - a.revenuePaise)
    .slice(0, 8);

  return {
    totalProducts,
    publishedProducts,
    pendingVerification,
    draftProducts,
    archivedProducts,
    totalViews,
    completedPurchases,
    totalRevenuePaise,
    refundCount,
    refundAmountPaise,
    totalDownloads,
    conversionRatePercent,
    bestsellingProducts,
    suspiciousAlertsCount: params.suspiciousAlerts.length,
  };
}
