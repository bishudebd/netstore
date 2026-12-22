/**
 * Persistent server-side Phase 3 Product, Category, File Version, Verification,
 * Entitlement, Download Token & Audit Store.
 *
 * Keeps private file metadata strictly inside `private_uploads/` and separate
 * from `public_media/`. Never exposes paid URLs or storage paths publicly.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  INITIAL_CATEGORIES,
  INITIAL_DEMO_ENTITLEMENTS,
  INITIAL_PRODUCTS,
} from '../data/catalog.ts';
import type {
  DownloadAuditRecord,
  DownloadTokenRecord,
  ExtendedCategoryRecord,
  ExtendedProductRecord,
  ManagedEntitlement,
  ProductFileRecord,
  ProductVerificationRecord,
  ProductVersionRecord,
  SuspiciousActivityAlert,
  VerificationWorkflowStatus,
} from '../shared/productCatalog.ts';

export interface PersistedProductState {
  products: ExtendedProductRecord[];
  categories: ExtendedCategoryRecord[];
  files: ProductFileRecord[];
  versions: ProductVersionRecord[];
  verifications: ProductVerificationRecord[];
  entitlements: ManagedEntitlement[];
  downloadTokens: DownloadTokenRecord[];
  downloadLogs: DownloadAuditRecord[];
  suspiciousAlerts: SuspiciousActivityAlert[];
  requireVerificationBeforePublish: boolean;
  updatedAt: string;
}

export const PRIVATE_UPLOADS_DIR = path.resolve(process.cwd(), 'private_uploads');
export const PRIVATE_FILES_DIR = path.resolve(PRIVATE_UPLOADS_DIR, 'product_files');
const STATE_PATH = path.resolve(PRIVATE_UPLOADS_DIR, 'product_state.json');

export function ensurePrivateDirs(): void {
  fs.mkdirSync(PRIVATE_FILES_DIR, { recursive: true });
}

export function resolveConfinedPrivateFile(storageKey: string): string | null {
  if (!storageKey || storageKey.includes('..') || storageKey.includes('/') || storageKey.includes('\\')) {
    return null;
  }
  const clean = path.basename(storageKey);
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) return null;
  const resolved = path.resolve(PRIVATE_FILES_DIR, clean);
  if (!resolved.startsWith(PRIVATE_FILES_DIR + path.sep)) return null;
  return resolved;
}

function defaultState(): PersistedProductState {
  const now = new Date().toISOString();
  const products: ExtendedProductRecord[] = INITIAL_PRODUCTS.map((p) => ({
    ...p,
    verificationStatus: p.status === 'published' ? 'published' : p.status === 'under_review' ? 'pending_review' : p.status === 'approved' ? 'verified' : p.status === 'archived' ? 'archived' : 'draft',
    visibility: 'public',
    viewsCount: 0,
    salesCount: 0,
    revenuePaise: 0,
    downloadsCount: 0,
    versionHistoryCount: 1,
    hasSampleAttached: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  }));

  const categories: ExtendedCategoryRecord[] = INITIAL_CATEGORIES.map((c) => ({
    ...c,
    iconName: 'BookOpen',
    featured: c.order <= 4,
    seoTitle: c.name,
    metaDescription: c.description,
    deletedAt: null,
    updatedAt: now,
  }));

  const verifications: ProductVerificationRecord[] = products.map((p) => ({
    id: `pver-${p.id}`,
    productId: p.id,
    productTitle: p.title,
    status: p.verificationStatus || 'published',
    checklist: {
      descriptionReviewed: p.status === 'published',
      pricingVerified: p.status === 'published',
      fileIntegrityVerified: false,
      contentFactChecked: false,
      sampleChecked: false,
    },
    reviewerNotes: p.status === 'published' ? 'Seeded from existing published catalogue.' : '',
    reviewerEmail: p.status === 'published' ? 'bishudeb@netoday.in' : undefined,
    verifiedAt: p.status === 'published' ? now : undefined,
    updatedAt: now,
    history: [
      {
        id: `vh-${p.id}-init`,
        status: p.verificationStatus || 'draft',
        actorEmail: 'bishudeb@netoday.in',
        notes: 'Initial catalogue record migrated into Phase 3 verification workflow.',
        timestamp: now,
      },
    ],
  }));

  const entitlements: ManagedEntitlement[] = INITIAL_DEMO_ENTITLEMENTS.map((e) => {
    const prod = products.find((p) => p.id === e.productId);
    return {
      ...e,
      userEmail: 'reader.demo@netoday.in',
      purchasedVersion: e.version,
      currentVersion: prod?.version || e.version,
      updateAvailable: Boolean(prod && prod.version !== e.version),
      invoiceNumber: `INV-DEMO-${e.orderId.slice(-4)}`,
      productCoverImage: prod?.coverImage,
      productSlug: prod?.slug,
    };
  });

  return {
    products,
    categories,
    files: [],
    versions: [],
    verifications,
    entitlements,
    downloadTokens: [],
    downloadLogs: [],
    suspiciousAlerts: [],
    requireVerificationBeforePublish: true,
    updatedAt: now,
  };
}

let cachedState: PersistedProductState | null = null;

export function loadProductState(): PersistedProductState {
  if (cachedState) return cachedState;
  ensurePrivateDirs();
  if (fs.existsSync(STATE_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as Partial<PersistedProductState>;
      const base = defaultState();
      cachedState = {
        products: Array.isArray(raw.products) && raw.products.length > 0 ? raw.products : base.products,
        categories: Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : base.categories,
        files: Array.isArray(raw.files) ? raw.files : [],
        versions: Array.isArray(raw.versions) ? raw.versions : [],
        verifications: Array.isArray(raw.verifications) ? raw.verifications : base.verifications,
        entitlements: Array.isArray(raw.entitlements) ? raw.entitlements : base.entitlements,
        downloadTokens: Array.isArray(raw.downloadTokens) ? raw.downloadTokens : [],
        downloadLogs: Array.isArray(raw.downloadLogs) ? raw.downloadLogs : [],
        suspiciousAlerts: Array.isArray(raw.suspiciousAlerts) ? raw.suspiciousAlerts : [],
        requireVerificationBeforePublish:
          typeof raw.requireVerificationBeforePublish === 'boolean'
            ? raw.requireVerificationBeforePublish
            : true,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
      };
      return cachedState;
    } catch {
      // Fallback to fresh seed if JSON corrupt
    }
  }
  cachedState = defaultState();
  saveProductState(cachedState);
  return cachedState;
}

export function saveProductState(state: PersistedProductState): void {
  ensurePrivateDirs();
  state.updatedAt = new Date().toISOString();
  cachedState = state;
  const tmpPath = `${STATE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STATE_PATH);
}

export function decoratePublicProduct(
  p: ExtendedProductRecord,
  state: PersistedProductState
): ExtendedProductRecord {
  const mainFile = state.files.find((f) => f.productId === p.id && f.kind === 'main_pdf' && f.isActive);
  const sampleFile = state.files.find((f) => f.productId === p.id && f.kind === 'sample_pdf' && f.isActive);
  const versionCount = state.versions.filter((v) => v.productId === p.id).length;
  const currentVer = state.versions.find((v) => v.productId === p.id && v.isCurrent);
  return {
    ...p,
    hasPdfAttached: Boolean(mainFile || p.hasPdfAttached),
    pdfSourceType: mainFile?.sourceType ?? p.pdfSourceType,
    pdfFileName: mainFile ? mainFile.fileName : undefined,
    fileSize: mainFile?.sizeLabel && mainFile.sizeLabel !== 'External PDF' ? mainFile.sizeLabel : p.fileSize,
    hasSampleAttached: Boolean(sampleFile),
    sampleFileName: sampleFile?.fileName,
    sampleSizeLabel: sampleFile?.sizeLabel,
    versionHistoryCount: Math.max(1, versionCount),
    releaseNotes: currentVer?.changeNotes || p.releaseNotes,
  };
}

export function grantEntitlementIdempotent(params: {
  userId: string;
  userEmail: string;
  orderId: string;
  productId: string;
  invoiceNumber?: string;
}): { entitlement: ManagedEntitlement; created: boolean } | null {
  const state = loadProductState();
  const product = state.products.find((p) => p.id === params.productId && !p.deletedAt);
  if (!product) return null;

  const existing = state.entitlements.find(
    (e) => e.orderId === params.orderId && e.productId === params.productId && (e.userId === params.userId || e.userEmail.toLowerCase() === params.userEmail.toLowerCase())
  );
  if (existing) {
    return { entitlement: existing, created: false };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + (product.accessDurationDays || 365) * 86_400_000).toISOString().slice(0, 10);
  const activeFile = state.files.find((f) => f.productId === product.id && f.kind === 'main_pdf' && f.isActive);
  const ent: ManagedEntitlement = {
    id: `ent-${crypto.randomBytes(6).toString('hex')}`,
    userId: params.userId,
    userEmail: params.userEmail.toLowerCase(),
    orderId: params.orderId,
    productId: product.id,
    productTitle: product.title,
    version: product.version,
    purchasedVersion: product.version,
    currentVersion: product.version,
    updateAvailable: false,
    fileFormat: product.fileFormat,
    fileSize: activeFile?.sizeLabel || product.fileSize,
    downloadsUsed: 0,
    downloadLimit: product.downloadLimit || 5,
    expiresAt,
    revoked: false,
    createdAt: now.toISOString(),
    invoiceNumber: params.invoiceNumber,
    productCoverImage: product.coverImage,
    productSlug: product.slug,
  };
  state.entitlements.unshift(ent);
  saveProductState(state);
  return { entitlement: ent, created: true };
}

export function getOrCreateVerificationRecord(
  state: PersistedProductState,
  product: ExtendedProductRecord
): ProductVerificationRecord {
  let rec = state.verifications.find((v) => v.productId === product.id);
  if (!rec) {
    const now = new Date().toISOString();
    const st: VerificationWorkflowStatus =
      product.verificationStatus ||
      (product.status === 'published' ? 'published' : product.status === 'under_review' ? 'pending_review' : 'draft');
    rec = {
      id: `pver-${product.id}`,
      productId: product.id,
      productTitle: product.title,
      status: st,
      checklist: {
        descriptionReviewed: false,
        pricingVerified: false,
        fileIntegrityVerified: false,
        contentFactChecked: false,
        sampleChecked: false,
      },
      reviewerNotes: '',
      updatedAt: now,
      history: [
        {
          id: `vh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          status: st,
          actorEmail: 'system@netoday.in',
          notes: 'Verification record initialized.',
          timestamp: now,
        },
      ],
    };
    state.verifications.unshift(rec);
  }
  return rec;
}

export function recordDownloadAuditAndCheckSuspicious(
  state: PersistedProductState,
  entry: Omit<DownloadAuditRecord, 'id' | 'downloadedAt' | 'suspiciousFlag'>
): DownloadAuditRecord {
  const now = Date.now();
  const windowStart = now - 10 * 60_000; // 10-minute rolling window
  const recentCount = state.downloadLogs.filter(
    (l) =>
      l.userEmail.toLowerCase() === entry.userEmail.toLowerCase() &&
      l.productId === entry.productId &&
      l.status === 'served' &&
      Date.parse(l.downloadedAt) >= windowStart
  ).length;
  const suspiciousFlag = entry.kind === 'main_pdf' && recentCount >= 5;

  const log: DownloadAuditRecord = {
    ...entry,
    id: `dl-${crypto.randomBytes(5).toString('hex')}`,
    downloadedAt: new Date(now).toISOString(),
    suspiciousFlag,
  };
  state.downloadLogs.unshift(log);
  if (state.downloadLogs.length > 500) {
    state.downloadLogs = state.downloadLogs.slice(0, 500);
  }

  if (suspiciousFlag) {
    state.suspiciousAlerts.unshift({
      id: `sus-${crypto.randomBytes(4).toString('hex')}`,
      userEmail: entry.userEmail,
      productId: entry.productId,
      productTitle: entry.productTitle,
      reason: `High download frequency (${recentCount + 1} downloads within 10 minutes)`,
      downloadCountInWindow: recentCount + 1,
      detectedAt: new Date(now).toISOString(),
    });
    if (state.suspiciousAlerts.length > 100) {
      state.suspiciousAlerts = state.suspiciousAlerts.slice(0, 100);
    }
  }
  return log;
}
