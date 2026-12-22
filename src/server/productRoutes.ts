/**
 * Express route module for Phase 3 – Digital Product Management, Hierarchical
 * Categories, Private File Versioning, Verification Centre, Idempotent
 * Entitlements, Customer Digital Library, and Product Analytics.
 */
import express, { type Express, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { z } from 'zod';
import {
  computeProductAnalytics,
  getEffectivePricePaise,
  isSaleWindowActive,
  mapWorkflowToProductStatus,
  sanitizeProductSlug,
  sanitizeSafeText,
  validateCategoryPayload,
  validateProductPayload,
  wouldCreateCategoryCycle,
  type ExtendedCategoryRecord,
  type ExtendedProductRecord,
  type ProductFileRecord,
  type ProductVersionRecord,
  type VerificationWorkflowStatus,
} from '../shared/productCatalog.ts';
import {
  formatFileSize,
  hasPdfMagicBytes,
  maskExternalPdfUrl,
  MAX_PDF_UPLOAD_BYTES,
  sanitizePdfFileName,
  sanitizeProductId,
  validateExternalPdfUrl,
} from '../shared/pdfSource.ts';
import { applyOrderWatermarkToPdf } from '../shared/pdfWatermark.ts';
import {
  decoratePublicProduct,
  ensurePrivateDirs,
  getOrCreateVerificationRecord,
  grantEntitlementIdempotent,
  loadProductState,
  recordDownloadAuditAndCheckSuspicious,
  resolveConfinedPrivateFile,
  saveProductState,
} from './productStore.ts';
import { generateBrandedA4Pdf } from './pdfEngine.ts';
import { appendSecurityLog, loadCmsState, saveCmsState } from './cmsStore.ts';

export interface Phase3RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, maxRequests: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  maskEmail: (email: string) => string;
  storeMode: string;
  signDownloadToken: (payload: {
    productId: string;
    orderId: string;
    watermarkRef: string;
    exp: number;
    tokenId?: string;
    kind?: 'main_pdf' | 'sample_pdf' | 'admin_preview';
    userId?: string;
  }) => string;
  verifyDownloadToken: (token: string) => {
    productId: string;
    orderId: string;
    watermarkRef: string;
    exp: number;
    tokenId?: string;
    kind?: 'main_pdf' | 'sample_pdf' | 'admin_preview';
    userId?: string;
  } | null;
}

function logAdminAction(action: string, target: string, details: string, actor = 'bishudeb@netoday.in') {
  try {
    const cms = loadCmsState();
    appendSecurityLog(cms, {
      actorEmail: actor,
      actorRole: 'super_admin',
      eventType: action,
      success: true,
      details: `[${target}] ${details}`,
    });
    saveCmsState(cms);
  } catch {
    // Non-blocking audit log helper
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
  const uidHeader = req.headers['x-customer-uid'];
  const emailHeader = req.headers['x-customer-email'];
  const qUid = typeof req.query.userId === 'string' ? req.query.userId : '';
  const qEmail = typeof req.query.email === 'string' ? req.query.email : '';
  const uid = (typeof uidHeader === 'string' ? uidHeader : qUid).trim().slice(0, 120);
  const email = (typeof emailHeader === 'string' ? emailHeader : qEmail).trim().toLowerCase().slice(0, 160);
  if (!uid && !email) return null;
  return { userId: uid || `email:${email}`, email: email || '' };
}

/**
 * Registers binary file upload routes BEFORE `express.json()`.
 */
export function registerPhase3BinaryRoutes(app: Express, deps: Phase3RouteDeps): void {
  app.post(
    '/api/admin/products/:productId/files/upload',
    express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '26mb' }),
    async (req: Request, res: Response) => {
      if (!deps.checkRateLimit(`p3-upload:${deps.getClientIp(req)}`, 25, 60_000)) {
        return res.status(429).json({ ok: false, error: 'Too many uploads. Please wait a minute.' });
      }
      if (!(await deps.requireAdminPdfAccess(req, res))) return;

      const productId = sanitizeProductId(String(req.params.productId || ''));
      if (!productId) {
        return res.status(400).json({ ok: false, error: 'Valid productId is required.' });
      }

      const state = loadProductState();
      const product = state.products.find((p) => p.id === productId);
      if (!product) {
        return res.status(404).json({ ok: false, error: 'Product not found.' });
      }

      const kind = req.query.kind === 'sample_pdf' ? 'sample_pdf' : 'main_pdf';
      const version = sanitizeSafeText(String(req.query.version || product.version || '1.0'), 30) || '1.0';
      const changeNotes = sanitizeSafeText(String(req.query.changeNotes || ''), 500);
      const updateEligible = String(req.query.updateEligible ?? 'true') !== 'false';
      const rawName = String(req.query.fileName || req.headers['x-file-name'] || 'edition.pdf');
      const fileName = sanitizePdfFileName(rawName);

      if (!Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
        return res.status(400).json({ ok: false, error: 'Please select a non-empty PDF file.' });
      }
      if (req.body.byteLength > MAX_PDF_UPLOAD_BYTES) {
        return res.status(413).json({ ok: false, error: 'PDF file must be 25 MB or smaller.' });
      }
      if (!hasPdfMagicBytes(new Uint8Array(req.body.subarray(0, 8)))) {
        return res.status(415).json({ ok: false, error: 'Uploaded file failed PDF magic-byte validation.' });
      }

      const storageKey = `${kind === 'sample_pdf' ? 'smp' : 'pdf'}-${productId}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.pdf`;
      const targetPath = resolveConfinedPrivateFile(storageKey);
      if (!targetPath) {
        return res.status(400).json({ ok: false, error: 'Invalid storage filename.' });
      }

      try {
        ensurePrivateDirs();
        fs.writeFileSync(targetPath, req.body, { mode: 0o600 });
        const sha256 = crypto.createHash('sha256').update(req.body).digest('hex');
        const now = new Date().toISOString();
        const actor = getActorEmail(req);

        // Mark previous active files of same kind inactive (DO NOT delete old versions!)
        for (const f of state.files) {
          if (f.productId === productId && f.kind === kind && f.isActive) {
            f.isActive = false;
          }
        }

        const fileRec: ProductFileRecord = {
          id: `file-${crypto.randomBytes(5).toString('hex')}`,
          productId,
          kind,
          sourceType: 'upload',
          fileName,
          storageKey,
          displayLabel: fileName,
          mimeType: 'application/pdf',
          sizeBytes: req.body.byteLength,
          sizeLabel: formatFileSize(req.body.byteLength),
          sha256,
          version,
          uploadedBy: actor,
          uploadedAt: now,
          isActive: true,
        };
        state.files.unshift(fileRec);

        if (kind === 'main_pdf') {
          product.hasPdfAttached = true;
          product.pdfSourceType = 'upload';
          product.pdfFileName = fileName;
          product.fileSize = fileRec.sizeLabel;
          product.version = version;
          product.lastUpdated = now.slice(0, 10);
          product.updatedAt = now;

          // Record version history entry (preserving previous versions and entitlements!)
          for (const v of state.versions) {
            if (v.productId === productId) v.isCurrent = false;
          }
          const verRec: ProductVersionRecord = {
            id: `ver-${crypto.randomBytes(5).toString('hex')}`,
            productId,
            version,
            releaseDate: now,
            changeNotes: changeNotes || `Uploaded ${fileName} (${fileRec.sizeLabel})`,
            fileId: fileRec.id,
            fileName,
            sizeLabel: fileRec.sizeLabel,
            sha256,
            uploadedBy: actor,
            isCurrent: true,
            updateEligible,
          };
          state.versions.unshift(verRec);
          product.versionHistoryCount = state.versions.filter((v) => v.productId === productId).length;
          product.releaseNotes = verRec.changeNotes;

          // Keep existing customer entitlements intact & flag updateAvailable if eligible
          if (updateEligible) {
            for (const ent of state.entitlements) {
              if (ent.productId === productId && !ent.revoked) {
                ent.currentVersion = version;
                ent.fileSize = fileRec.sizeLabel;
                ent.updateAvailable = ent.purchasedVersion !== version;
              }
            }
          }

          // NOTE: Do NOT auto-check contentFactChecked solely because a PDF was uploaded!
          const verState = getOrCreateVerificationRecord(state, product);
          verState.checklist.fileIntegrityVerified = true;
          verState.updatedAt = now;
        } else {
          product.hasSampleAttached = true;
          product.sampleFileName = fileName;
          product.sampleSizeLabel = fileRec.sizeLabel;
          product.updatedAt = now;
        }

        saveProductState(state);
        logAdminAction(
          kind === 'sample_pdf' ? 'PRODUCT_SAMPLE_UPLOADED' : 'PRODUCT_PDF_UPLOADED',
          productId,
          `${fileName} (${fileRec.sizeLabel}) v${version}`,
          actor
        );

        return res.status(201).json({
          ok: true,
          file: {
            ...fileRec,
            storageKey: undefined,
          },
          product: decoratePublicProduct(product, state),
        });
      } catch (err) {
        console.error('Phase 3 private PDF upload error:', err);
        return res.status(500).json({ ok: false, error: 'Failed to store uploaded PDF securely.' });
      }
    }
  );
}

/**
 * Registers JSON, public storefront, customer library, hardened download,
 * verification, version rollback, and analytics routes AFTER `express.json()`.
 */
export function registerPhase3Routes(app: Express, deps: Phase3RouteDeps): void {
  // ---------------------------------------------------------------------------
  // 1. PUBLIC STOREFRONT CATALOG & CATEGORIES (zero private file paths/URLs!)
  // ---------------------------------------------------------------------------
  app.get('/api/products', (req: Request, res: Response) => {
    const state = loadProductState();
    const nowMs = Date.now();

    // Auto-publish scheduled products whose time has arrived
    let changed = false;
    for (const p of state.products) {
      if (
        !p.deletedAt &&
        p.status === 'approved' &&
        p.scheduledPublishAt &&
        Date.parse(p.scheduledPublishAt) <= nowMs
      ) {
        p.status = 'published';
        p.verificationStatus = 'published';
        p.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) saveProductState(state);

    let list = state.products.filter(
      (p) => !p.deletedAt && p.status === 'published' && p.visibility !== 'hidden'
    );

    const catSlug = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (catSlug) {
      const cat = state.categories.find((c) => !c.deletedAt && c.slug === catSlug);
      if (cat) {
        const subIds = state.categories.filter((c) => c.parentId === cat.id).map((c) => c.id);
        const matchIds = new Set([cat.id, ...subIds]);
        list = list.filter((p) => matchIds.has(p.categoryId));
      } else {
        list = [];
      }
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    if (search) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.shortDescription.toLowerCase().includes(search) ||
          (p.examName || '').toLowerCase().includes(search) ||
          (p.subject || '').toLowerCase().includes(search) ||
          p.tags.some((t) => t.toLowerCase().includes(search))
      );
    }

    const filter = typeof req.query.filter === 'string' ? req.query.filter : '';
    if (filter === 'featured') list = list.filter((p) => p.featured);
    else if (filter === 'bestsellers') list = list.filter((p) => p.bestseller || (p.salesCount || 0) > 0);
    else if (filter === 'bundles') list = list.filter((p) => p.isBundle);
    else if (filter === 'free') list = list.filter((p) => p.isFree);
    else if (filter === 'sale') {
      list = list.filter((p) =>
        !p.isFree && isSaleWindowActive(p.regularPricePaise, p.discountedPricePaise, p.saleStartAt, p.saleEndAt, nowMs)
      );
    }

    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'featured';
    if (sort === 'price_asc') list.sort((a, b) => getEffectivePricePaise(a, nowMs) - getEffectivePricePaise(b, nowMs));
    else if (sort === 'price_desc') list.sort((a, b) => getEffectivePricePaise(b, nowMs) - getEffectivePricePaise(a, nowMs));
    else if (sort === 'latest') list.sort((a, b) => (b.updatedAt || b.lastUpdated).localeCompare(a.updatedAt || a.lastUpdated));
    else if (sort === 'bestsellers') list.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
    else list.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.bestseller) - Number(a.bestseller));

    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=120');
    return res.json({
      ok: true,
      products: list.map((p) => decoratePublicProduct(p, state)),
    });
  });

  app.get('/api/products/:slug', (req: Request, res: Response) => {
    const state = loadProductState();
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const product = state.products.find(
      (p) => !p.deletedAt && p.slug === slug && p.status === 'published' && p.visibility !== 'hidden'
    );
    if (!product) {
      return res.status(404).json({ ok: false, error: 'Product not found.' });
    }
    product.viewsCount = (product.viewsCount || 0) + 1;
    saveProductState(state);

    const related = state.products
      .filter((p) => !p.deletedAt && p.status === 'published' && p.id !== product.id && p.visibility !== 'hidden')
      .sort((a, b) => Number(b.categoryId === product.categoryId) - Number(a.categoryId === product.categoryId))
      .slice(0, 4)
      .map((p) => decoratePublicProduct(p, state));

    return res.json({
      ok: true,
      product: decoratePublicProduct(product, state),
      related,
      versions: state.versions
        .filter((v) => v.productId === product.id)
        .map((v) => ({ version: v.version, releaseDate: v.releaseDate, changeNotes: v.changeNotes, isCurrent: v.isCurrent })),
    });
  });

  app.get('/api/categories', (_req: Request, res: Response) => {
    const state = loadProductState();
    const activeProducts = state.products.filter((p) => !p.deletedAt && p.status === 'published' && p.visibility !== 'hidden');
    const categories = state.categories
      .filter((c) => !c.deletedAt && c.status === 'active')
      .sort((a, b) => a.order - b.order)
      .map((c) => ({
        ...c,
        productCount: activeProducts.filter((p) => p.categoryId === c.id).length,
      }));
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=120');
    return res.json({ ok: true, categories });
  });

  // Public FREE sample PDF endpoint (NEVER serves the paid main PDF!)
  app.get('/api/products/:productId/sample', async (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`sample:${deps.getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).send('Too many sample download requests. Please wait a minute.');
    }
    const productId = sanitizeProductId(String(req.params.productId || ''));
    const state = loadProductState();
    const product = state.products.find((p) => !p.deletedAt && p.id === productId);
    if (!product || (product.status !== 'published' && !req.headers['x-requested-with'])) {
      return res.status(404).send('Sample preview not found.');
    }

    const sampleFile = state.files.find(
      (f) => f.productId === productId && f.kind === 'sample_pdf' && f.isActive
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');

    if (sampleFile && sampleFile.sourceType === 'upload' && sampleFile.storageKey) {
      const resolved = resolveConfinedPrivateFile(sampleFile.storageKey);
      if (resolved && fs.existsSync(resolved)) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${sanitizePdfFileName(sampleFile.fileName)}"`);
        return fs.createReadStream(resolved).pipe(res);
      }
    }

    // Fallback: generate a clearly marked sample preview booklet (never full paid content)
    try {
      const cat = state.categories.find((c) => c.id === product.categoryId)?.name || 'Digital Edition';
      const pdfBytes = await generateBrandedA4Pdf({
        title: `${product.title} (Free Sample)`,
        subtitle: `${cat} — Sample Preview`,
        category: cat,
        version: product.version,
        orderId: 'FREE-SAMPLE',
        watermarkRef: 'NETDigital Sample Preview',
        tableOfContents: product.tableOfContents || [],
        isSample: true,
        sections: [
          {
            heading: 'Sample Preview Notice',
            body:
              product.samplePreviewNote ||
              'This complimentary sample displays the syllabus structure and formatting preview. Purchase the complete edition to unlock the full verified study material.',
          },
        ],
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${product.slug}-sample.pdf"`);
      return res.send(Buffer.from(pdfBytes));
    } catch {
      return res.status(500).send('Unable to generate sample PDF.');
    }
  });

  // ---------------------------------------------------------------------------
  // 2. CUSTOMER DIGITAL LIBRARY & HARDENED DOWNLOAD TOKEN / STREAMING ENDPOINTS
  // ---------------------------------------------------------------------------
  app.get('/api/customer/library', (req: Request, res: Response) => {
    const identity = getCustomerIdentity(req);
    if (!identity) {
      return res.status(401).json({ ok: false, error: 'Sign in required to view your digital library.' });
    }
    const state = loadProductState();
    const myEnts = state.entitlements
      .filter((e) => {
        if (identity.userId && e.userId === identity.userId) return true;
        if (identity.email && e.userEmail.toLowerCase() === identity.email) return true;
        return false;
      })
      .map((e) => {
        const prod = state.products.find((p) => p.id === e.productId);
        const activeFile = state.files.find((f) => f.productId === e.productId && f.kind === 'main_pdf' && f.isActive);
        const logs = state.downloadLogs.filter((l) => l.orderId === e.orderId && l.productId === e.productId).slice(0, 10);
        return {
          ...e,
          currentVersion: prod?.version || e.currentVersion || e.version,
          updateAvailable: Boolean(prod && prod.version !== (e.purchasedVersion || e.version)),
          fileSize: activeFile?.sizeLabel || e.fileSize || prod?.fileSize || 'PDF',
          productCoverImage: prod?.coverImage || e.productCoverImage,
          productSlug: prod?.slug || e.productSlug,
          lastDownloadedAt: logs.find((l) => l.status === 'served')?.downloadedAt,
          downloadHistory: logs,
        };
      });

    const myLogs = state.downloadLogs
      .filter((l) => {
        if (identity.userId && l.userId === identity.userId) return true;
        if (identity.email && l.userEmail.toLowerCase() === identity.email) return true;
        return false;
      })
      .slice(0, 50);

    return res.json({ ok: true, entitlements: myEnts, downloadLogs: myLogs });
  });

  // Server-side idempotent entitlement provisioning (Admin or verified server flow only)
  const grantSchema = z.object({
    userId: z.string().min(1).max(120),
    userEmail: z.string().email().max(160),
    orderId: z.string().min(1).max(80),
    productId: z.string().min(1).max(80),
    invoiceNumber: z.string().max(80).optional(),
  });

  app.post('/api/admin/entitlements/grant', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const parsed = grantSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid entitlement payload.' });
    }
    const result = grantEntitlementIdempotent(parsed.data);
    if (!result) {
      return res.status(404).json({ ok: false, error: 'Product not found.' });
    }
    logAdminAction(
      result.created ? 'ENTITLEMENT_GRANTED' : 'ENTITLEMENT_IDEMPOTENT_SKIP',
      parsed.data.productId,
      `Order ${parsed.data.orderId} for ${deps.maskEmail(parsed.data.userEmail)}`,
      getActorEmail(req)
    );
    return res.status(result.created ? 201 : 200).json({
      ok: true,
      entitlement: result.entitlement,
      created: result.created,
    });
  });

  app.get('/api/admin/entitlements', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    return res.json({ ok: true, entitlements: state.entitlements });
  });

  app.post('/api/admin/entitlements/:id/revoke', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const ent = state.entitlements.find((e) => e.id === req.params.id);
    if (!ent) return res.status(404).json({ ok: false, error: 'Entitlement not found.' });
    const restore = Boolean(req.body?.restore);
    ent.revoked = !restore;
    ent.revokeReason = restore ? undefined : sanitizeSafeText(req.body?.reason, 200) || 'Revoked by administrator';
    // Also revoke any active download tokens for this order+product
    if (!restore) {
      for (const t of state.downloadTokens) {
        if (t.orderId === ent.orderId && t.productId === ent.productId) t.revoked = true;
      }
    }
    saveProductState(state);
    logAdminAction(restore ? 'ENTITLEMENT_RESTORED' : 'ENTITLEMENT_REVOKED', ent.id, `Order ${ent.orderId}`, getActorEmail(req));
    return res.json({ ok: true, entitlement: ent });
  });

  // Hardened short-lived download token issuance (verifies ownership for paid PDFs!)
  const dlTokenSchema = z.object({
    productId: z.string().min(1).max(80),
    orderId: z.string().min(1).max(80),
    buyerEmail: z.string().email().max(160),
    userId: z.string().max(120).optional(),
    ttlMinutes: z.number().min(1).max(10).optional(),
  });

  app.post('/api/downloads/request-token', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`dl:${deps.getClientIp(req)}`, 25, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many download requests. Please wait briefly.' });
    }
    const parsed = dlTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid download request.' });
    }

    const state = loadProductState();
    const product = state.products.find((p) => !p.deletedAt && p.id === parsed.data.productId);
    if (!product) {
      return res.status(404).json({ ok: false, error: 'Requested digital product was not found.' });
    }

    // Paid PDFs require a verified, non-revoked, unexpired entitlement with remaining quota!
    const isSampleRequest = parsed.data.orderId === 'SAMPLE-PREVIEW';
    if (isSampleRequest) {
      return res.json({
        ok: true,
        downloadUrl: `/api/products/${encodeURIComponent(product.id)}/sample`,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        ttlMinutes: 5,
        watermarkRef: 'FREE SAMPLE PREVIEW',
      });
    }

    let ent = state.entitlements.find(
      (e) =>
        e.productId === product.id &&
        e.orderId === parsed.data.orderId &&
        (e.userEmail.toLowerCase() === parsed.data.buyerEmail.toLowerCase() ||
          (parsed.data.userId && e.userId === parsed.data.userId))
    );

    if (!product.isFree) {
      if (!ent) {
        recordDownloadAuditAndCheckSuspicious(state, {
          tokenId: 'none',
          userId: parsed.data.userId || 'unknown',
          userEmail: parsed.data.buyerEmail,
          orderId: parsed.data.orderId,
          productId: product.id,
          productTitle: product.title,
          kind: 'main_pdf',
          watermarkRef: 'BLOCKED',
          ipSummary: deps.getClientIp(req),
          userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 80),
          status: 'blocked_unauth',
        });
        saveProductState(state);
        return res.status(403).json({
          ok: false,
          error: 'No verified purchase entitlement found for this product and order.',
        });
      }
      if (ent.revoked) {
        return res.status(403).json({
          ok: false,
          error: `Download access has been revoked (${ent.revokeReason || 'Refunded'}).`,
        });
      }
      if (Date.parse(ent.expiresAt) < Date.now() - 86_400_000) {
        return res.status(403).json({ ok: false, error: 'Download access period has expired.' });
      }
      if (ent.downloadsUsed >= ent.downloadLimit) {
        return res.status(403).json({ ok: false, error: 'Maximum download limit reached for this order.' });
      }
    }

    const tokenId = `tok-${crypto.randomBytes(6).toString('hex')}`;
    const ttlMinutes = parsed.data.ttlMinutes ?? 8;
    const exp = Date.now() + ttlMinutes * 60_000;
    const watermarkRef = `${parsed.data.orderId} | ${deps.maskEmail(parsed.data.buyerEmail)}`;
    const token = deps.signDownloadToken({
      tokenId,
      productId: product.id,
      orderId: parsed.data.orderId,
      userId: ent?.userId || parsed.data.userId || parsed.data.buyerEmail,
      kind: 'main_pdf',
      watermarkRef,
      exp,
    });

    state.downloadTokens.unshift({
      tokenId,
      productId: product.id,
      orderId: parsed.data.orderId,
      userId: ent?.userId || parsed.data.userId || parsed.data.buyerEmail,
      buyerEmail: parsed.data.buyerEmail.toLowerCase(),
      kind: 'main_pdf',
      watermarkRef,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(exp).toISOString(),
      revoked: false,
      usedCount: 0,
    });
    if (state.downloadTokens.length > 500) {
      state.downloadTokens = state.downloadTokens.slice(0, 500);
    }
    saveProductState(state);

    return res.json({
      ok: true,
      tokenId,
      downloadUrl: `/api/downloads/file/${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
      ttlMinutes,
      watermarkRef,
    });
  });

  // Streaming, watermarked, audited download handler
  app.get('/api/downloads/file/:token', async (req: Request, res: Response) => {
    const rawToken = req.params.token;
    if (typeof rawToken !== 'string') {
      return res.status(400).send('Invalid download token.');
    }

    const verified = deps.verifyDownloadToken(decodeURIComponent(rawToken));
    if (!verified) {
      return res.status(403).send('Download link is invalid or has expired (short-lived access token).');
    }

    const state = loadProductState();
    const product = state.products.find((p) => p.id === verified.productId);
    const tokenRec = verified.tokenId
      ? state.downloadTokens.find((t) => t.tokenId === verified.tokenId)
      : undefined;

    if (tokenRec && tokenRec.revoked) {
      return res.status(403).send('Download token has been revoked.');
    }

    // Re-check entitlement status for non-admin, non-sample downloads
    const isAdminPreview = verified.orderId === 'ADMIN-VERIFY' || verified.kind === 'admin_preview';
    if (!isAdminPreview && product && !product.isFree) {
      const ent = state.entitlements.find(
        (e) => e.productId === verified.productId && e.orderId === verified.orderId
      );
      if (!ent || ent.revoked) {
        return res.status(403).send('Access revoked or entitlement missing.');
      }
      if (ent.downloadsUsed >= ent.downloadLimit) {
        recordDownloadAuditAndCheckSuspicious(state, {
          tokenId: verified.tokenId || 'signed',
          userId: ent.userId,
          userEmail: ent.userEmail,
          orderId: ent.orderId,
          productId: product.id,
          productTitle: product.title,
          kind: 'main_pdf',
          watermarkRef: verified.watermarkRef,
          ipSummary: deps.getClientIp(req),
          userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 80),
          status: 'blocked_limit',
        });
        saveProductState(state);
        return res.status(403).send('Download limit reached for this purchase.');
      }
      ent.downloadsUsed += 1;
      if (tokenRec) tokenRec.usedCount += 1;
      product.downloadsCount = (product.downloadsCount || 0) + 1;
      recordDownloadAuditAndCheckSuspicious(state, {
        tokenId: verified.tokenId || 'signed',
        userId: ent.userId,
        userEmail: ent.userEmail,
        orderId: ent.orderId,
        productId: product.id,
        productTitle: product.title,
        kind: 'main_pdf',
        watermarkRef: verified.watermarkRef,
        ipSummary: deps.getClientIp(req),
        userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 80),
        status: 'served',
      });
      saveProductState(state);
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, max-age=0');

    // 1. Check Phase 3 private versioned uploaded PDF first
    const activeMainFile = state.files.find(
      (f) => f.productId === verified.productId && f.kind === 'main_pdf' && f.isActive
    );
    if (activeMainFile && activeMainFile.sourceType === 'upload' && activeMainFile.storageKey) {
      const resolved = resolveConfinedPrivateFile(activeMainFile.storageKey);
      if (resolved && fs.existsSync(resolved)) {
        const safeName = sanitizePdfFileName(activeMainFile.fileName);
        const stat = fs.statSync(resolved);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        if (stat.size <= 12 * 1024 * 1024) {
          const rawBytes = new Uint8Array(fs.readFileSync(resolved));
          const wm = await applyOrderWatermarkToPdf(rawBytes, {
            watermarkRef: verified.watermarkRef,
            orderId: verified.orderId,
            editionVersion: activeMainFile.version,
          });
          res.setHeader('X-NETDigital-Watermarked', wm.watermarked ? '1' : '0');
          return res.send(Buffer.from(wm.bytes));
        }
        // Stream large PDFs directly without buffering whole file in memory
        return fs.createReadStream(resolved).pipe(res);
      }
    }

    if (activeMainFile && activeMainFile.sourceType === 'url' && activeMainFile.externalUrl) {
      const check = validateExternalPdfUrl(activeMainFile.externalUrl);
      if (check.ok && check.normalizedUrl) {
        return res.redirect(302, check.normalizedUrl);
      }
    }

    // Fallback to branded demo A4 PDF if no custom binary uploaded yet
    if (!product) {
      return res.status(404).send('Digital file not found.');
    }
    try {
      const cat = state.categories.find((c) => c.id === product.categoryId)?.name || 'Digital Edition';
      const pdfBytes = await generateBrandedA4Pdf({
        title: product.title,
        subtitle: `${cat} — ${product.fileFormat}`,
        category: cat,
        version: product.version,
        orderId: verified.orderId,
        watermarkRef: verified.watermarkRef,
        tableOfContents: product.tableOfContents || [],
        isSample: deps.storeMode === 'demo' || product.version.includes('demo'),
        sections: [
          { heading: 'Edition Notice', body: product.samplePreviewNote || 'Verified digital study edition.' },
        ],
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${product.slug}-v${product.version}.pdf"`);
      return res.send(Buffer.from(pdfBytes));
    } catch {
      return res.status(500).send('Unable to generate PDF document.');
    }
  });

  // ---------------------------------------------------------------------------
  // 3. ADMIN PRODUCT MANAGEMENT CRUD, BULK OPS, VERSIONS & ANALYTICS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/products', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const includeDeleted = req.query.includeDeleted === '1';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';

    let list = state.products.filter((p) => (includeDeleted ? true : !p.deletedAt));
    if (statusFilter === 'trash') list = state.products.filter((p) => Boolean(p.deletedAt));
    else if (statusFilter !== 'all') {
      list = list.filter((p) => p.status === statusFilter || p.verificationStatus === statusFilter);
    }
    if (search) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.id.toLowerCase().includes(search) ||
          p.slug.toLowerCase().includes(search) ||
          (p.examName || '').toLowerCase().includes(search)
      );
    }

    return res.json({
      ok: true,
      products: list.map((p) => decoratePublicProduct(p, state)),
      requireVerificationBeforePublish: state.requireVerificationBeforePublish,
    });
  });

  app.get('/api/admin/products/analytics', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const summary = computeProductAnalytics({
      products: state.products,
      orders: [],
      downloadLogs: state.downloadLogs,
      suspiciousAlerts: state.suspiciousAlerts,
    });
    return res.json({ ok: true, analytics: summary, alerts: state.suspiciousAlerts.slice(0, 20) });
  });

  app.get('/api/admin/downloads/logs', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    return res.json({
      ok: true,
      logs: state.downloadLogs.slice(0, 200),
      alerts: state.suspiciousAlerts.slice(0, 50),
    });
  });

  app.post('/api/admin/products', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const validated = validateProductPayload(req.body);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });

    const state = loadProductState();
    const d = validated.data;
    if (state.products.some((p) => !p.deletedAt && p.slug === d.slug)) {
      return res.status(409).json({ ok: false, error: `Slug "${d.slug}" is already used by another product.` });
    }

    const now = new Date().toISOString();
    const newId = d.id && !state.products.some((p) => p.id === d.id)
      ? d.id
      : `prod-${crypto.randomBytes(4).toString('hex')}`;

    let workflowStatus: VerificationWorkflowStatus = d.verificationStatus || 'draft';
    if (workflowStatus === 'published' && state.requireVerificationBeforePublish) {
      workflowStatus = 'pending_review';
    }

    const record: ExtendedProductRecord = {
      id: newId,
      title: d.title!,
      slug: d.slug!,
      categoryId: d.categoryId!,
      subcategory: d.subcategory,
      shortDescription: d.shortDescription || '',
      fullDescription: d.fullDescription || '',
      regularPricePaise: d.regularPricePaise ?? 0,
      discountedPricePaise: d.discountedPricePaise ?? 0,
      coverImage: d.coverImage || '',
      coverTheme: d.coverTheme || 'navy',
      galleryImages: d.galleryImages || [],
      fileFormat: d.fileFormat || 'PDF (A4 Print-Ready)',
      fileSize: d.fileSize || 'Pending Upload',
      pages: d.pages || 0,
      questionCount: d.questionCount,
      examName: d.examName,
      examYear: d.examYear,
      subject: d.subject,
      language: d.language || 'English',
      author: d.author || 'NETDigital Editorial Desk',
      version: d.version || '1.0',
      lastUpdated: now.slice(0, 10),
      tags: d.tags || [],
      seoTitle: d.seoTitle || d.title!,
      metaDescription: d.metaDescription || '',
      seoImage: d.seoImage,
      saleStartAt: d.saleStartAt,
      saleEndAt: d.saleEndAt,
      scheduledPublishAt: d.scheduledPublishAt,
      downloadLimit: d.downloadLimit ?? 5,
      accessDurationDays: d.accessDurationDays ?? 365,
      featured: Boolean(d.featured),
      bestseller: Boolean(d.bestseller),
      isBundle: Boolean(d.isBundle),
      bundleProductIds: d.bundleProductIds,
      isFree: Boolean(d.isFree),
      status: mapWorkflowToProductStatus(workflowStatus),
      verificationStatus: workflowStatus,
      visibility: d.visibility || 'public',
      tableOfContents: d.tableOfContents || [],
      samplePreviewNote: d.samplePreviewNote || '',
      releaseNotes: d.releaseNotes,
      viewsCount: 0,
      salesCount: 0,
      revenuePaise: 0,
      downloadsCount: 0,
      versionHistoryCount: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    state.products.unshift(record);
    getOrCreateVerificationRecord(state, record);
    saveProductState(state);
    logAdminAction('PRODUCT_CREATED', record.id, `Created "${record.title}" (${record.slug})`, getActorEmail(req));
    return res.status(201).json({ ok: true, product: decoratePublicProduct(record, state) });
  });

  app.put('/api/admin/products/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const idx = state.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Product not found.' });

    const validated = validateProductPayload(req.body, req.params.id);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });
    const d = validated.data;

    if (state.products.some((p) => p.id !== req.params.id && !p.deletedAt && p.slug === d.slug)) {
      return res.status(409).json({ ok: false, error: `Slug "${d.slug}" is already used by another product.` });
    }

    const existing = state.products[idx];
    const now = new Date().toISOString();
    const updated: ExtendedProductRecord = {
      ...existing,
      ...d,
      id: existing.id,
      updatedAt: now,
      lastUpdated: now.slice(0, 10),
    };
    if (d.verificationStatus) {
      if (
        d.verificationStatus === 'published' &&
        state.requireVerificationBeforePublish &&
        existing.verificationStatus !== 'verified' &&
        existing.verificationStatus !== 'published'
      ) {
        return res.status(400).json({
          ok: false,
          error: 'Explicit verification approval is required before publishing this product.',
        });
      }
      updated.verificationStatus = d.verificationStatus;
      updated.status = mapWorkflowToProductStatus(d.verificationStatus);
    }

    state.products[idx] = updated;
    const vRec = getOrCreateVerificationRecord(state, updated);
    vRec.productTitle = updated.title;
    vRec.status = updated.verificationStatus || vRec.status;
    vRec.updatedAt = now;
    saveProductState(state);

    logAdminAction('PRODUCT_UPDATED', updated.id, `Updated "${updated.title}"`, getActorEmail(req));
    return res.json({ ok: true, product: decoratePublicProduct(updated, state) });
  });

  app.post('/api/admin/products/:id/duplicate', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const src = state.products.find((p) => p.id === req.params.id);
    if (!src) return res.status(404).json({ ok: false, error: 'Product not found.' });

    const now = new Date().toISOString();
    const copyId = `prod-${crypto.randomBytes(4).toString('hex')}`;
    const copySlug = sanitizeProductSlug(`${src.slug}-copy-${Math.random().toString(36).slice(2, 5)}`);
    const copy: ExtendedProductRecord = {
      ...src,
      id: copyId,
      title: `${src.title} (Copy)`,
      slug: copySlug,
      status: 'draft',
      verificationStatus: 'draft',
      featured: false,
      bestseller: false,
      hasPdfAttached: false,
      hasSampleAttached: false,
      viewsCount: 0,
      salesCount: 0,
      revenuePaise: 0,
      downloadsCount: 0,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      lastUpdated: now.slice(0, 10),
    };
    state.products.unshift(copy);
    getOrCreateVerificationRecord(state, copy);
    saveProductState(state);
    logAdminAction('PRODUCT_DUPLICATED', copy.id, `Duplicated from ${src.id}`, getActorEmail(req));
    return res.status(201).json({ ok: true, product: decoratePublicProduct(copy, state) });
  });

  app.post('/api/admin/products/:id/action', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const p = state.products.find((item) => item.id === req.params.id);
    if (!p) return res.status(404).json({ ok: false, error: 'Product not found.' });

    const action = String(req.body?.action || '');
    const now = new Date().toISOString();
    const actor = getActorEmail(req);

    if (action === 'archive') {
      p.status = 'archived';
      p.verificationStatus = 'archived';
    } else if (action === 'delete') {
      p.deletedAt = now;
      p.status = 'archived';
      p.verificationStatus = 'archived';
    } else if (action === 'restore') {
      p.deletedAt = null;
      p.status = 'draft';
      p.verificationStatus = 'draft';
    } else if (action === 'unpublish') {
      p.status = 'draft';
      p.verificationStatus = 'unpublished';
    } else if (action === 'toggle-featured') {
      p.featured = !p.featured;
    } else if (action === 'submit-review') {
      p.status = 'under_review';
      p.verificationStatus = 'pending_review';
      const vr = getOrCreateVerificationRecord(state, p);
      vr.status = 'pending_review';
      vr.updatedAt = now;
      vr.history.unshift({
        id: `vh-${Date.now()}`,
        status: 'pending_review',
        actorEmail: actor,
        notes: sanitizeSafeText(req.body?.notes, 500) || 'Submitted for verification review.',
        timestamp: now,
      });
    } else if (action === 'publish') {
      if (
        state.requireVerificationBeforePublish &&
        p.verificationStatus !== 'verified' &&
        p.verificationStatus !== 'published'
      ) {
        return res.status(400).json({
          ok: false,
          error: 'Product must be verified in the Verification Centre before publishing.',
        });
      }
      p.status = 'published';
      p.verificationStatus = 'published';
    } else if (action === 'schedule') {
      const scheduledAt = typeof req.body?.scheduledPublishAt === 'string' ? req.body.scheduledPublishAt : '';
      if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
        return res.status(400).json({ ok: false, error: 'Valid scheduled date/time is required.' });
      }
      p.scheduledPublishAt = scheduledAt;
      p.status = 'approved';
      p.verificationStatus = 'verified';
    } else {
      return res.status(400).json({ ok: false, error: 'Unknown product action.' });
    }

    p.updatedAt = now;
    saveProductState(state);
    logAdminAction(`PRODUCT_${action.toUpperCase().replace(/-/g, '_')}`, p.id, p.title, actor);
    return res.json({ ok: true, product: decoratePublicProduct(p, state) });
  });

  app.post('/api/admin/products/bulk', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const action = String(req.body?.action || '');
    if (ids.length === 0) return res.status(400).json({ ok: false, error: 'Select at least one product.' });

    const state = loadProductState();
    const now = new Date().toISOString();
    let updatedCount = 0;
    for (const id of ids) {
      const p = state.products.find((item) => item.id === id);
      if (!p) continue;
      if (action === 'archive') {
        p.status = 'archived';
        p.verificationStatus = 'archived';
      } else if (action === 'delete') {
        p.deletedAt = now;
      } else if (action === 'restore') {
        p.deletedAt = null;
        p.status = 'draft';
        p.verificationStatus = 'draft';
      } else if (action === 'unpublish') {
        p.status = 'draft';
        p.verificationStatus = 'unpublished';
      } else if (action === 'feature') {
        p.featured = true;
      } else if (action === 'unfeature') {
        p.featured = false;
      } else if (action === 'publish') {
        if (state.requireVerificationBeforePublish && p.verificationStatus !== 'verified' && p.verificationStatus !== 'published') {
          continue;
        }
        p.status = 'published';
        p.verificationStatus = 'published';
      } else {
        continue;
      }
      p.updatedAt = now;
      updatedCount += 1;
    }
    saveProductState(state);
    logAdminAction('PRODUCT_BULK_ACTION', action, `Affected ${updatedCount} product(s)`, getActorEmail(req));
    return res.json({ ok: true, updatedCount });
  });

  // ---------------------------------------------------------------------------
  // 4. PRODUCT VERSION HISTORY & ROLLBACK
  // ---------------------------------------------------------------------------
  app.get('/api/admin/products/:productId/versions', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const productId = sanitizeProductId(String(req.params.productId || ''));
    const versions = state.versions.filter((v) => v.productId === productId);
    const files = state.files
      .filter((f) => f.productId === productId)
      .map((f) => ({ ...f, storageKey: undefined }));
    return res.json({ ok: true, versions, files });
  });

  app.post('/api/admin/products/:productId/versions/:versionId/rollback', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const productId = sanitizeProductId(String(req.params.productId || ''));
    const product = state.products.find((p) => p.id === productId);
    const targetVer = state.versions.find((v) => v.id === req.params.versionId && v.productId === productId);
    if (!product || !targetVer) return res.status(404).json({ ok: false, error: 'Version record not found.' });

    for (const v of state.versions) {
      if (v.productId === productId) v.isCurrent = v.id === targetVer.id;
    }
    for (const f of state.files) {
      if (f.productId === productId && f.kind === 'main_pdf') {
        f.isActive = f.id === targetVer.fileId;
      }
    }
    product.version = targetVer.version;
    product.fileSize = targetVer.sizeLabel;
    product.updatedAt = new Date().toISOString();
    product.releaseNotes = `Rolled back to v${targetVer.version}`;
    saveProductState(state);
    logAdminAction('PRODUCT_VERSION_ROLLBACK', productId, `Rolled back to v${targetVer.version}`, getActorEmail(req));
    return res.json({ ok: true, product: decoratePublicProduct(product, state), activeVersion: targetVer });
  });

  app.post('/api/admin/products/:productId/pdf/preview-token', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const productId = sanitizeProductId(String(req.params.productId || ''));
    const exp = Date.now() + 5 * 60_000;
    const token = deps.signDownloadToken({
      productId,
      orderId: 'ADMIN-VERIFY',
      kind: 'admin_preview',
      watermarkRef: 'ADMIN VERIFICATION',
      exp,
    });
    return res.json({
      ok: true,
      downloadUrl: `/api/downloads/file/${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
    });
  });

  // ---------------------------------------------------------------------------
  // 5. PRODUCT VERIFICATION CENTRE
  // ---------------------------------------------------------------------------
  app.get('/api/admin/product-verifications', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const list = state.products
      .filter((p) => !p.deletedAt)
      .map((p) => {
        const vRec = getOrCreateVerificationRecord(state, p);
        const mainFile = state.files.find((f) => f.productId === p.id && f.kind === 'main_pdf' && f.isActive);
        return {
          ...vRec,
          productSlug: p.slug,
          productPricePaise: p.discountedPricePaise,
          productRegularPricePaise: p.regularPricePaise,
          productIsFree: p.isFree,
          hasPdfAttached: Boolean(mainFile || p.hasPdfAttached),
          fileSize: mainFile?.sizeLabel || p.fileSize,
          version: p.version,
        };
      });
    return res.json({
      ok: true,
      items: list,
      requireVerificationBeforePublish: state.requireVerificationBeforePublish,
    });
  });

  app.post('/api/admin/products/:productId/verification', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const product = state.products.find((p) => p.id === req.params.productId && !p.deletedAt);
    if (!product) return res.status(404).json({ ok: false, error: 'Product not found.' });

    const vr = getOrCreateVerificationRecord(state, product);
    const now = new Date().toISOString();
    const actor = getActorEmail(req);
    const nextStatus = req.body?.status as VerificationWorkflowStatus | undefined;
    const notes = sanitizeSafeText(req.body?.reviewerNotes, 1000);
    const rawChecklist = req.body?.checklist;

    if (rawChecklist && typeof rawChecklist === 'object') {
      vr.checklist = {
        descriptionReviewed: Boolean(rawChecklist.descriptionReviewed),
        pricingVerified: Boolean(rawChecklist.pricingVerified),
        fileIntegrityVerified: Boolean(rawChecklist.fileIntegrityVerified),
        contentFactChecked: Boolean(rawChecklist.contentFactChecked),
        sampleChecked: Boolean(rawChecklist.sampleChecked),
      };
    }

    const allowed: VerificationWorkflowStatus[] = [
      'draft',
      'pending_review',
      'verified',
      'published',
      'rejected',
      'correction_required',
      'archived',
      'unpublished',
    ];
    if (nextStatus && !allowed.includes(nextStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid verification status.' });
    }

    if (nextStatus === 'verified' || nextStatus === 'published') {
      if (!vr.checklist.descriptionReviewed || !vr.checklist.pricingVerified) {
        return res.status(400).json({
          ok: false,
          error: 'Confirm Description Review and Pricing Verification before approving.',
        });
      }
      vr.verifiedAt = now;
      vr.reviewerEmail = actor;
    }

    if (nextStatus) {
      vr.status = nextStatus;
      product.verificationStatus = nextStatus;
      product.status = mapWorkflowToProductStatus(nextStatus);
    }
    vr.reviewerNotes = notes || vr.reviewerNotes;
    vr.updatedAt = now;
    vr.history.unshift({
      id: `vh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: vr.status,
      actorEmail: actor,
      notes: notes || `Status updated to ${vr.status.replace('_', ' ')}.`,
      timestamp: now,
    });

    saveProductState(state);
    logAdminAction('PRODUCT_VERIFICATION_UPDATED', product.id, `Status -> ${vr.status}`, actor);
    return res.json({ ok: true, verification: vr, product: decoratePublicProduct(product, state) });
  });

  // ---------------------------------------------------------------------------
  // 6. HIERARCHICAL CATEGORY MANAGEMENT CRUD & REORDER
  // ---------------------------------------------------------------------------
  app.get('/api/admin/categories', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const activeProducts = state.products.filter((p) => !p.deletedAt);
    const categories = [...state.categories]
      .sort((a, b) => a.order - b.order)
      .map((c) => ({
        ...c,
        productCount: activeProducts.filter((p) => p.categoryId === c.id).length,
      }));
    return res.json({ ok: true, categories });
  });

  app.post('/api/admin/categories', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const validated = validateCategoryPayload(req.body);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });
    const state = loadProductState();
    const d = validated.data;
    if (state.categories.some((c) => !c.deletedAt && c.slug === d.slug)) {
      return res.status(409).json({ ok: false, error: `Category slug "${d.slug}" already exists.` });
    }
    const newCat: ExtendedCategoryRecord = {
      id: d.id || `cat-${crypto.randomBytes(4).toString('hex')}`,
      name: d.name!,
      slug: d.slug!,
      description: d.description || '',
      order: d.order ?? state.categories.length + 1,
      status: d.status || 'active',
      parentId: d.parentId,
      iconName: d.iconName || 'BookOpen',
      coverImage: d.coverImage,
      seoTitle: d.seoTitle || d.name!,
      metaDescription: d.metaDescription || '',
      featured: Boolean(d.featured),
      deletedAt: null,
      updatedAt: new Date().toISOString(),
    };
    state.categories.push(newCat);
    saveProductState(state);
    logAdminAction('CATEGORY_CREATED', newCat.id, newCat.name, getActorEmail(req));
    return res.status(201).json({ ok: true, category: newCat });
  });

  app.put('/api/admin/categories/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const idx = state.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Category not found.' });
    const validated = validateCategoryPayload(req.body, req.params.id);
    if (!validated.ok) return res.status(400).json({ ok: false, error: validated.error });
    const d = validated.data;
    if (d.parentId && wouldCreateCategoryCycle(state.categories, req.params.id, d.parentId)) {
      return res.status(400).json({ ok: false, error: 'Invalid hierarchy: circular parent category detected.' });
    }
    if (state.categories.some((c) => c.id !== req.params.id && !c.deletedAt && c.slug === d.slug)) {
      return res.status(409).json({ ok: false, error: `Category slug "${d.slug}" already exists.` });
    }
    const updated: ExtendedCategoryRecord = {
      ...state.categories[idx],
      ...d,
      id: req.params.id,
      updatedAt: new Date().toISOString(),
    };
    state.categories[idx] = updated;
    saveProductState(state);
    return res.json({ ok: true, category: updated });
  });

  app.post('/api/admin/categories/:id/action', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadProductState();
    const cat = state.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ ok: false, error: 'Category not found.' });
    const action = String(req.body?.action || '');

    if (action === 'delete') {
      const activeCount = state.products.filter((p) => !p.deletedAt && p.categoryId === cat.id).length;
      const childCount = state.categories.filter((c) => !c.deletedAt && c.parentId === cat.id).length;
      if (activeCount > 0) {
        return res.status(409).json({
          ok: false,
          error: `Cannot delete "${cat.name}" while ${activeCount} active product(s) belong to it. Move or archive those products first.`,
        });
      }
      if (childCount > 0) {
        return res.status(409).json({
          ok: false,
          error: `Cannot delete "${cat.name}" while it has ${childCount} subcategory(ies).`,
        });
      }
      cat.deletedAt = new Date().toISOString();
      cat.status = 'archived';
    } else if (action === 'restore') {
      cat.deletedAt = null;
      cat.status = 'active';
    } else if (action === 'toggle-visibility') {
      cat.status = cat.status === 'active' ? 'disabled' : 'active';
    } else if (action === 'toggle-featured') {
      cat.featured = !cat.featured;
    } else {
      return res.status(400).json({ ok: false, error: 'Unknown category action.' });
    }
    cat.updatedAt = new Date().toISOString();
    saveProductState(state);
    return res.json({ ok: true, category: cat });
  });

  app.post('/api/admin/categories/reorder', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const orderedIds: string[] = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map((id: unknown) => String(id))
      : [];
    const state = loadProductState();
    orderedIds.forEach((id: string, idx: number) => {
      const c = state.categories.find((item) => item.id === id);
      if (c) c.order = idx + 1;
    });
    saveProductState(state);
    return res.json({ ok: true });
  });
}
