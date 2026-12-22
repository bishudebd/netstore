import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { SERVER_CATALOG, calculateServerTotals } from './src/server/pricing.ts';
import { generateBrandedA4Pdf } from './src/server/pdfEngine.ts';
import { isPreviewHost, isRouteGone, parsePathToRoute, resolveRedirect } from './src/shared/routes.ts';
import { generateRobotsTxt, generateSitemapXml } from './src/shared/seo.ts';
import { SEO_CATEGORIES, SEO_PRODUCTS } from './src/shared/seoCatalog.ts';
import { renderGoneHtml, renderSsrHtml } from './src/shared/ssrRenderer.ts';
import {
  formatFileSize,
  hasPdfMagicBytes,
  maskExternalPdfUrl,
  MAX_PDF_UPLOAD_BYTES,
  sanitizePdfFileName,
  sanitizeProductId,
  validateExternalPdfUrl,
  type ProductPdfSummary,
} from './src/shared/pdfSource.ts';
import {
  ALL_PERMISSIONS,
  isSafeHrefOrUrl,
  parseMockQuestionsCsv,
  sanitizeSafeText,
  validateSiteConfig,
  type MarketingCampaign,
  type PermissionKey,
  type RoleMatrix,
  type VerificationEntityType,
  type VerificationRequest,
  type VerificationStatus,
} from './src/shared/siteBuilder.ts';
import {
  appendLoginHistory,
  appendPublishHistory,
  appendSecurityLog,
  computeMediaUsageRefs,
  loadCmsState,
  PUBLIC_MEDIA_DIR,
  saveCmsState,
} from './src/server/cmsStore.ts';
import {
  detectSafeImageMime,
  extForMime,
  MAX_MEDIA_UPLOAD_BYTES,
  sanitizeSlug,
  validateCmsMenusInput,
  validateCmsPageInput,
  type CmsMediaItem,
  type CmsPageRecord,
} from './src/shared/cmsBuilder.ts';
import { DEFAULT_SITE_CONFIG } from './src/shared/siteBuilder.ts';

const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const STORE_MODE = (process.env.STORE_MODE || 'demo').toLowerCase(); // 'demo' | 'test' | 'live'
const APP_URL = process.env.SITE_URL || process.env.APP_URL || `http://localhost:${PORT}`;

// Server-side signing secret (ephemeral fallback if unset in dev/preview)
const DOWNLOAD_SIGNING_SECRET =
  process.env.DOWNLOAD_SIGNING_SECRET && process.env.DOWNLOAD_SIGNING_SECRET.length >= 16
    ? process.env.DOWNLOAD_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

// Shared Gemini client initialized per gemini-api guidelines
const ai = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// In-memory stores for idempotency & lightweight preview state
const processedWebhookEvents = new Set<string>();
const pendingServerOrders = new Map<
  string,
  {
    orderId: string;
    totalPaise: number;
    subtotalPaise: number;
    discountPaise: number;
    taxPaise: number;
    items: { productId: string; title: string; pricePaise: number; fileFormat: string; version: string }[];
    userEmail: string;
    userName: string;
    razorpayOrderId: string;
    mode: string;
    createdAt: string;
    status: 'pending' | 'captured' | 'failed';
  }
>();

// Runtime dynamic slug redirect maps & HTTP 410 Gone paths (supplement src/shared/routes.ts)
const dynamicProductRedirects = new Map<string, string>();
const dynamicCategoryRedirects = new Map<string, string>();
const dynamicGonePaths = new Set<string>();

// Private server-side PDF storage (never mounted statically under Express or Vite)
const PRIVATE_UPLOAD_DIR = path.resolve(process.cwd(), 'private_uploads');
const PDF_REGISTRY_FILE = path.join(PRIVATE_UPLOAD_DIR, 'pdf-registry.json');
const ADMIN_EMAIL_ALLOWLIST = new Set(['bishudeb@netoday.in']);

interface StoredPdfEntry extends ProductPdfSummary {
  storagePath?: string; // basename relative to PRIVATE_UPLOAD_DIR
}

function ensurePrivateUploadDir(): void {
  if (!fs.existsSync(PRIVATE_UPLOAD_DIR)) {
    fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true, mode: 0o700 });
  }
}

function resolveConfinedUploadPath(fileName: string): string | null {
  const safeBase = path.basename(fileName);
  if (!safeBase || safeBase === '.' || safeBase === '..') return null;
  const resolved = path.resolve(PRIVATE_UPLOAD_DIR, safeBase);
  if (!resolved.startsWith(PRIVATE_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function loadPdfRegistry(): Map<string, StoredPdfEntry> {
  const map = new Map<string, StoredPdfEntry>();
  try {
    if (!fs.existsSync(PDF_REGISTRY_FILE)) return map;
    const raw = JSON.parse(fs.readFileSync(PDF_REGISTRY_FILE, 'utf8')) as Record<string, StoredPdfEntry>;
    if (raw && typeof raw === 'object') {
      for (const [key, val] of Object.entries(raw)) {
        if (val && typeof val === 'object' && val.productId) {
          map.set(key, val);
        }
      }
    }
  } catch {
    // Corrupt registry file — start clean in memory without crashing server
  }
  return map;
}

const pdfRegistry = loadPdfRegistry();

function persistPdfRegistry(): void {
  ensurePrivateUploadDir();
  const obj = Object.fromEntries(pdfRegistry.entries());
  const tmpFile = `${PDF_REGISTRY_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(obj, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, PDF_REGISTRY_FILE);
}

function readFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return '';
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    return cfg.projectId || '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = readFirebaseProjectId();
let cachedGoogleJwks: { expiresAt: number; keys: Map<string, crypto.KeyObject> } | null = null;

async function getGoogleSecureTokenKeys(): Promise<Map<string, crypto.KeyObject>> {
  if (cachedGoogleJwks && cachedGoogleJwks.expiresAt > Date.now()) {
    return cachedGoogleJwks.keys;
  }
  const res = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) throw new Error('Unable to fetch Firebase public keys.');
  const data = (await res.json()) as { keys?: Array<Record<string, unknown> & { kid?: string }> };
  const keys = new Map<string, crypto.KeyObject>();
  for (const jwk of data.keys || []) {
    if (jwk.kid) {
      keys.set(
        jwk.kid,
        crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: 'jwk' })
      );
    }
  }
  cachedGoogleJwks = { expiresAt: Date.now() + 60 * 60 * 1000, keys };
  return keys;
}

async function verifyFirebaseIdToken(token: string): Promise<{ email: string; emailVerified: boolean } | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
  if (!payload.email) return null;

  const keys = await getGoogleSecureTokenKeys();
  const key = keys.get(header.kid);
  if (!key) return null;

  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
    key,
    Buffer.from(sigB64, 'base64url')
  );
  if (!valid) return null;
  return { email: payload.email.toLowerCase(), emailVerified: Boolean(payload.email_verified) };
}

async function requireAdminPdfAccess(req: Request, res: Response): Promise<boolean> {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ ok: false, error: 'Missing authentication token.' });
      return false;
    }
    try {
      const verified = await verifyFirebaseIdToken(token);
      if (!verified || !verified.emailVerified || !ADMIN_EMAIL_ALLOWLIST.has(verified.email)) {
        res.status(403).json({ ok: false, error: 'Admin account verification required.' });
        return false;
      }
      return true;
    } catch {
      res.status(401).json({ ok: false, error: 'Could not verify admin session token.' });
      return false;
    }
  }

  // Live mode strictly requires a verified admin token
  if (STORE_MODE === 'live') {
    res.status(401).json({ ok: false, error: 'Admin sign-in required in live mode.' });
    return false;
  }

  // Preview/demo mode: require explicit admin action header to block cross-site form requests
  if (req.headers['x-requested-with'] !== 'NETodayAdmin') {
    res.status(403).json({ ok: false, error: 'Admin request header required.' });
    return false;
  }
  return true;
}

function toPublicAdminSummary(entry: StoredPdfEntry): ProductPdfSummary {
  const { storagePath: _hidden, ...rest } = entry;
  return rest;
}

const STATIC_ASSET_EXT_RE =
  /\.(js|mjs|cjs|css|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|eot|otf|pdf|json|webmanifest|xml|txt|mp4|webm|wasm)$/i;

function getRequestBaseUrl(req: Request): string {
  const configured = (process.env.SITE_URL || process.env.APP_URL || '').trim();
  if (configured && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim();
  const proto = protoHeader || req.protocol || 'http';
  const hostHeader = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim();
  const host = hostHeader || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

// Lightweight sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) return false;
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function getClientIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signDownloadToken(payload: {
  productId: string;
  orderId: string;
  watermarkRef: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', DOWNLOAD_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyDownloadToken(token: string): {
  productId: string;
  orderId: string;
  watermarkRef: string;
  exp: number;
} | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', DOWNLOAD_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeEqualHex(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'verified-buyer';
  return `${local.slice(0, Math.min(3, local.length))}***@${domain}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options so AI Studio iframe works)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy-Report-Only',
      "default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://apis.google.com https://www.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://*.googleapis.com https://*.firebaseio.com https://*.supabase.co; frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://*.firebaseapp.com;"
    );
    const reqHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.headers.host || '';
    if (isPreviewHost(reqHost)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Raw-body route for Razorpay webhooks MUST come before express.json()
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '512kb' }),
    (req: Request, res: Response) => {
      const signature = req.headers['x-razorpay-signature'];
      const eventId = (req.headers['x-razorpay-event-id'] as string) || '';

      if (!RAZORPAY_WEBHOOK_SECRET) {
        return res.status(503).json({
          ok: false,
          error: 'Webhook secret not configured on server. Set RAZORPAY_WEBHOOK_SECRET in Settings > Secrets.',
        });
      }

      if (typeof signature !== 'string' || !Buffer.isBuffer(req.body)) {
        return res.status(400).json({ ok: false, error: 'Missing webhook signature or raw body.' });
      }

      const expectedSig = crypto
        .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
        .update(req.body)
        .digest('hex');

      if (!timingSafeEqualHex(signature, expectedSig)) {
        return res.status(401).json({ ok: false, error: 'Invalid webhook signature.' });
      }

      if (eventId && processedWebhookEvents.has(eventId)) {
        return res.status(200).json({ ok: true, duplicate: true });
      }
      if (eventId) processedWebhookEvents.add(eventId);

      try {
        const event = JSON.parse(req.body.toString('utf8'));
        const eventType = event?.event || 'unknown';
        const entityOrderId = event?.payload?.payment?.entity?.order_id;
        if (eventType === 'payment.captured' && entityOrderId) {
          for (const order of pendingServerOrders.values()) {
            if (order.razorpayOrderId === entityOrderId) {
              order.status = 'captured';
            }
          }
        }
        return res.status(200).json({ ok: true, received: eventType });
      } catch {
        return res.status(400).json({ ok: false, error: 'Malformed webhook payload.' });
      }
    }
  );

  // Binary PDF upload route for admins MUST come before express.json()
  app.post(
    '/api/admin/products/:productId/pdf-upload',
    express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '26mb' }),
    async (req: Request, res: Response) => {
      if (!checkRateLimit(`pdf-upload:${getClientIp(req)}`, 20, 60_000)) {
        return res.status(429).json({ ok: false, error: 'Too many uploads. Please wait a minute.' });
      }
      if (!(await requireAdminPdfAccess(req, res))) return;

      const productId = sanitizeProductId(String(req.params.productId || ''));
      if (!productId) {
        return res.status(400).json({ ok: false, error: 'Valid productId is required.' });
      }

      if (!Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
        return res.status(400).json({ ok: false, error: 'Please select a non-empty PDF file.' });
      }
      if (req.body.byteLength > MAX_PDF_UPLOAD_BYTES) {
        return res.status(413).json({ ok: false, error: 'PDF file must be 25 MB or smaller.' });
      }
      if (!hasPdfMagicBytes(new Uint8Array(req.body.subarray(0, 8)))) {
        return res.status(415).json({ ok: false, error: 'File does not appear to be a valid PDF document.' });
      }

      const rawNameHeader = String(req.query.fileName || req.headers['x-file-name'] || 'edition.pdf');
      const fileName = sanitizePdfFileName(rawNameHeader);
      const storageFileName = `${productId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.pdf`;
      const targetPath = resolveConfinedUploadPath(storageFileName);
      if (!targetPath) {
        return res.status(400).json({ ok: false, error: 'Invalid storage filename.' });
      }

      try {
        ensurePrivateUploadDir();
        // Clean up any previously uploaded binary for this product
        const prev = pdfRegistry.get(productId);
        if (prev?.storagePath) {
          const oldPath = resolveConfinedUploadPath(prev.storagePath);
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }

        fs.writeFileSync(targetPath, req.body, { mode: 0o600 });
        const sha256 = crypto.createHash('sha256').update(req.body).digest('hex');
        const entry: StoredPdfEntry = {
          productId,
          sourceType: 'upload',
          fileName,
          sizeBytes: req.body.byteLength,
          sizeLabel: formatFileSize(req.body.byteLength),
          displayLabel: fileName,
          uploadedAt: new Date().toISOString(),
          sha256,
          storagePath: storageFileName,
        };
        pdfRegistry.set(productId, entry);
        persistPdfRegistry();

        return res.json({ ok: true, pdf: toPublicAdminSummary(entry) });
      } catch (err) {
        console.error('Private PDF upload failed:', err);
        return res.status(500).json({ ok: false, error: 'Failed to store uploaded PDF securely.' });
      }
    }
  );

  // JSON parsing for standard API endpoints
  app.use(express.json({ limit: '1mb' }));

  // ---------------------------------------------------------------------------
  // Admin PDF Source Management (External HTTPS Link or Uploaded Private PDF)
  // ---------------------------------------------------------------------------
  const pdfUrlSchema = z.object({
    url: z.string().min(8).max(2000),
    fileName: z.string().max(140).optional(),
  });

  app.get('/api/admin/products/pdfs', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const list: Record<string, ProductPdfSummary> = {};
    for (const [id, entry] of pdfRegistry.entries()) {
      list[id] = toPublicAdminSummary(entry);
    }
    return res.json({ ok: true, pdfs: list });
  });

  app.post('/api/admin/products/:productId/pdf-url', async (req: Request, res: Response) => {
    if (!checkRateLimit(`pdf-url:${getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many updates. Please wait a minute.' });
    }
    if (!(await requireAdminPdfAccess(req, res))) return;

    const productId = sanitizeProductId(String(req.params.productId || ''));
    if (!productId) {
      return res.status(400).json({ ok: false, error: 'Valid productId is required.' });
    }

    const parsed = pdfUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please provide a valid HTTPS PDF URL.' });
    }

    const check = validateExternalPdfUrl(parsed.data.url);
    if (!check.ok || !check.normalizedUrl) {
      return res.status(400).json({ ok: false, error: check.error || 'Invalid PDF URL.' });
    }

    const fileName = sanitizePdfFileName(parsed.data.fileName?.trim() || check.suggestedFileName || 'edition.pdf');

    // Remove previous uploaded file if replacing an upload with a URL link
    const prev = pdfRegistry.get(productId);
    if (prev?.storagePath) {
      const oldPath = resolveConfinedUploadPath(prev.storagePath);
      if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const entry: StoredPdfEntry = {
      productId,
      sourceType: 'url',
      fileName,
      sizeBytes: 0,
      sizeLabel: 'External PDF',
      displayLabel: maskExternalPdfUrl(check.normalizedUrl),
      externalUrl: check.normalizedUrl,
      uploadedAt: new Date().toISOString(),
    };
    pdfRegistry.set(productId, entry);
    persistPdfRegistry();

    return res.json({ ok: true, pdf: toPublicAdminSummary(entry) });
  });

  app.delete('/api/admin/products/:productId/pdf', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const productId = sanitizeProductId(String(req.params.productId || ''));
    if (!productId) {
      return res.status(400).json({ ok: false, error: 'Valid productId is required.' });
    }
    const existing = pdfRegistry.get(productId);
    if (existing?.storagePath) {
      const oldPath = resolveConfinedUploadPath(existing.storagePath);
      if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    pdfRegistry.delete(productId);
    persistPdfRegistry();
    return res.json({ ok: true, productId });
  });

  app.post('/api/admin/products/:productId/pdf/preview-token', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const productId = sanitizeProductId(String(req.params.productId || ''));
    if (!productId || !pdfRegistry.has(productId)) {
      return res.status(404).json({ ok: false, error: 'No PDF is currently attached to this product.' });
    }
    const exp = Date.now() + 5 * 60_000;
    const token = signDownloadToken({
      productId,
      orderId: 'ADMIN-VERIFY',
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
  // Dynamic Website Builder, Appearance Tokens, Revisions, RBAC & Marketing APIs
  // ---------------------------------------------------------------------------
  app.get('/api/site/config', (_req: Request, res: Response) => {
    const state = loadCmsState();
    res.setHeader('ETag', `"netdigital-rev-${state.published.revision}"`);
    res.setHeader('Cache-Control', 'public, max-age=10, s-maxage=30, stale-while-revalidate=120');
    return res.json({
      ok: true,
      config: state.published,
      campaigns: state.campaigns.filter((c) => c.enabled),
      menus: state.menus,
    });
  });

  app.get('/api/site/menus', (_req: Request, res: Response) => {
    const state = loadCmsState();
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=120');
    return res.json({ ok: true, menus: state.menus });
  });

  app.get('/api/site/pages/:slug', (req: Request, res: Response) => {
    const state = loadCmsState();
    const slug = sanitizeSlug(req.params.slug);
    const nowMs = Date.now();
    const page = state.pages.find((p) => {
      if (p.slug !== slug || p.trashedAt) return false;
      if (p.status === 'published') return true;
      if (p.status === 'scheduled' && p.scheduledPublishAt) {
        return Date.parse(p.scheduledPublishAt) <= nowMs;
      }
      return false;
    });
    if (!page) {
      return res.status(404).json({ ok: false, error: 'Page not found.' });
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=120');
    return res.json({ ok: true, page });
  });

  // Public website images served strictly from public_media/ (never private paid PDFs)
  app.get('/api/media/:filename', (req: Request, res: Response) => {
    const safeName = path.basename(String(req.params.filename || '')).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeName || !/\.(png|jpg|jpeg|webp|gif)$/i.test(safeName)) {
      return res.status(404).json({ ok: false, error: 'Media not found.' });
    }
    const target = path.resolve(PUBLIC_MEDIA_DIR, safeName);
    if (!target.startsWith(PUBLIC_MEDIA_DIR + path.sep) || !fs.existsSync(target)) {
      return res.status(404).json({ ok: false, error: 'Media not found.' });
    }
    const ext = path.extname(safeName).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    return res.sendFile(target);
  });

  app.get('/api/admin/site/config', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({
      ok: true,
      published: state.published,
      draft: state.draft,
      revisions: state.revisions.slice(0, 20),
    });
  });

  app.put('/api/admin/site/draft', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    if (!checkRateLimit(`cms-draft:${getClientIp(req)}`, 40, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many save requests. Please wait a moment.' });
    }
    const validation = validateSiteConfig(req.body?.config ?? req.body);
    if (!validation.ok) {
      return res.status(400).json({ ok: false, error: validation.error });
    }
    const state = loadCmsState();
    state.draft = {
      ...validation.config,
      revision: state.published.revision,
      updatedBy: sanitizeSafeText(req.body?.actorEmail, 120, 'admin@netoday.in'),
    };
    appendSecurityLog(state, {
      actorEmail: state.draft.updatedBy,
      actorRole: 'super_admin',
      eventType: 'site_draft_saved',
      success: true,
      details: `Saved Website Builder draft (${state.draft.sections.length} sections).`,
    });
    saveCmsState(state);
    return res.json({ ok: true, draft: state.draft });
  });

  app.post('/api/admin/site/publish', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    if (!checkRateLimit(`cms-pub:${getClientIp(req)}`, 20, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many publish requests. Please wait.' });
    }
    const state = loadCmsState();
    const candidate = req.body?.config ?? state.draft;
    const validation = validateSiteConfig(candidate);
    if (!validation.ok) {
      return res.status(400).json({ ok: false, error: validation.error });
    }
    const nextRev = (state.published.revision || 1) + 1;
    const actor = sanitizeSafeText(req.body?.actorEmail, 120, 'bishudeb@netoday.in');
    const label = sanitizeSafeText(req.body?.label, 100, `Published revision v${nextRev}`);
    const now = new Date().toISOString();

    const nextConfig = {
      ...validation.config,
      revision: nextRev,
      updatedAt: now,
      updatedBy: actor,
    };

    state.revisions = state.revisions.map((r) =>
      r.status === 'published' ? { ...r, status: 'archived' as const } : r
    );
    state.revisions.unshift({
      id: `rev-${nextRev}-${Date.now()}`,
      revision: nextRev,
      label,
      status: 'published',
      createdBy: actor,
      createdAt: now,
      config: nextConfig,
    });
    state.revisions = state.revisions.slice(0, 30);
    state.published = nextConfig;
    state.draft = nextConfig;

    appendSecurityLog(state, {
      actorEmail: actor,
      actorRole: 'super_admin',
      eventType: 'site_published',
      success: true,
      details: `Published revision v${nextRev}: ${label}`,
    });
    saveCmsState(state);
    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({
      ok: true,
      published: state.published,
      draft: state.draft,
      revisions: state.revisions.slice(0, 20),
    });
  });

  app.post('/api/admin/site/revisions/:revisionId/restore', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const revisionId = String(req.params.revisionId || '');
    const state = loadCmsState();
    const target = state.revisions.find((r) => r.id === revisionId);
    if (!target) {
      return res.status(404).json({ ok: false, error: 'Revision not found.' });
    }
    const actor = sanitizeSafeText(req.body?.actorEmail, 120, 'bishudeb@netoday.in');
    const nextRev = (state.published.revision || 1) + 1;
    const now = new Date().toISOString();
    const restoredConfig = {
      ...target.config,
      revision: nextRev,
      updatedAt: now,
      updatedBy: actor,
    };
    state.revisions = state.revisions.map((r) =>
      r.status === 'published' ? { ...r, status: 'archived' as const } : r
    );
    state.revisions.unshift({
      id: `rev-${nextRev}-${Date.now()}`,
      revision: nextRev,
      label: `Restored from v${target.revision}`,
      status: 'published',
      createdBy: actor,
      createdAt: now,
      config: restoredConfig,
    });
    state.published = restoredConfig;
    state.draft = restoredConfig;
    appendSecurityLog(state, {
      actorEmail: actor,
      actorRole: 'super_admin',
      eventType: 'site_revision_restored',
      success: true,
      details: `Restored revision v${target.revision} as live v${nextRev}.`,
    });
    saveCmsState(state);
    return res.json({
      ok: true,
      published: state.published,
      draft: state.draft,
      revisions: state.revisions.slice(0, 20),
    });
  });

  app.get('/api/admin/rbac/matrix', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({ ok: true, permissions: ALL_PERMISSIONS, roleMatrix: state.roleMatrix });
  });

  app.put('/api/admin/rbac/matrix', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const incoming = req.body?.roleMatrix;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid role matrix payload.' });
    }
    const validKeys = new Set<PermissionKey>(ALL_PERMISSIONS.map((p) => p.key));
    const sanitized: RoleMatrix = {};
    for (const [role, perms] of Object.entries(incoming as Record<string, unknown>)) {
      if (!/^[a-z_]{2,40}$/.test(role) || !Array.isArray(perms)) continue;
      sanitized[role] = Array.from(
        new Set(perms.filter((p): p is PermissionKey => typeof p === 'string' && validKeys.has(p as PermissionKey)))
      );
    }
    // Privilege-escalation guard: super_admin always retains every permission (cannot self-lockout)
    sanitized.super_admin = ALL_PERMISSIONS.map((p) => p.key);
    sanitized.customer = [];

    const state = loadCmsState();
    state.roleMatrix = sanitized;
    appendSecurityLog(state, {
      actorEmail: sanitizeSafeText(req.body?.actorEmail, 120, 'bishudeb@netoday.in'),
      actorRole: 'super_admin',
      eventType: 'rbac_matrix_updated',
      success: true,
      details: `Updated permissions across ${Object.keys(sanitized).length} roles.`,
    });
    saveCmsState(state);
    return res.json({ ok: true, roleMatrix: state.roleMatrix });
  });

  app.get('/api/admin/security/logs', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({ ok: true, logs: state.securityLogs });
  });

  app.get('/api/admin/marketing', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({ ok: true, campaigns: state.campaigns });
  });

  app.post('/api/admin/marketing', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const body = req.body || {};
    const title = sanitizeSafeText(body.title, 120);
    if (!title) return res.status(400).json({ ok: false, error: 'Campaign title is required.' });
    const kind = ['banner', 'flash_sale', 'popup', 'referral'].includes(body.kind) ? body.kind : 'banner';
    const frequency = ['once_per_session', 'once_per_day', 'always'].includes(body.frequency)
      ? body.frequency
      : 'once_per_session';
    const rawHref = sanitizeSafeText(body.ctaHref, 500, '');
    if (rawHref && !(rawHref.startsWith('/') || rawHref.startsWith('https://'))) {
      return res.status(400).json({ ok: false, error: 'CTA URL must start with https:// or /.' });
    }
    const campaign: MarketingCampaign = {
      id: sanitizeSafeText(body.id, 60, `cmp-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-'),
      kind,
      title,
      message: sanitizeSafeText(body.message, 320, ''),
      ctaLabel: sanitizeSafeText(body.ctaLabel, 60, 'Learn More'),
      ctaHref: rawHref || '/products',
      discountPercent:
        body.discountPercent !== undefined && body.discountPercent !== ''
          ? Math.min(95, Math.max(0, Number(body.discountPercent) || 0))
          : undefined,
      frequency,
      startsAt: sanitizeSafeText(body.startsAt, 40, '') || undefined,
      endsAt: sanitizeSafeText(body.endsAt, 40, '') || undefined,
      enabled: Boolean(body.enabled ?? true),
      updatedAt: new Date().toISOString(),
    };
    const state = loadCmsState();
    const idx = state.campaigns.findIndex((c) => c.id === campaign.id);
    if (idx >= 0) state.campaigns[idx] = campaign;
    else state.campaigns.unshift(campaign);
    saveCmsState(state);
    return res.json({ ok: true, campaign, campaigns: state.campaigns });
  });

  app.delete('/api/admin/marketing/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const id = String(req.params.id || '');
    const state = loadCmsState();
    state.campaigns = state.campaigns.filter((c) => c.id !== id);
    saveCmsState(state);
    return res.json({ ok: true, campaigns: state.campaigns });
  });

  app.post('/api/admin/mock-tests/import-csv', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const csvText = typeof req.body?.csv === 'string' ? req.body.csv : '';
    const existingQuestions = Array.isArray(req.body?.existingQuestions)
      ? req.body.existingQuestions.filter((q: unknown): q is string => typeof q === 'string')
      : [];
    if (!csvText.trim()) {
      return res.status(400).json({ ok: false, error: 'CSV content is empty.' });
    }
    if (csvText.length > 500_000) {
      return res.status(413).json({ ok: false, error: 'CSV exceeds 500 KB limit.' });
    }
    const result = parseMockQuestionsCsv(csvText, existingQuestions);
    return res.json({
      ok: true,
      validCount: result.valid.length,
      duplicateCount: result.duplicates.length,
      errorCount: result.errors.length,
      valid: result.valid,
      duplicates: result.duplicates,
      errors: result.errors,
    });
  });

  // ---------------------------------------------------------------------------
  // Phase 1: Verification Centre, Admin Profile, Sessions & Login History
  // ---------------------------------------------------------------------------
  app.get('/api/admin/verifications', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({ ok: true, items: state.verifications });
  });

  app.post('/api/admin/verifications', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const body = req.body || {};
    const title = sanitizeSafeText(body.title, 160);
    if (!title) return res.status(400).json({ ok: false, error: 'Verification title is required.' });
    const validTypes: VerificationEntityType[] = ['product', 'mock_test', 'page', 'media', 'staff_role'];
    const entityType: VerificationEntityType = validTypes.includes(body.entityType) ? body.entityType : 'product';
    const item: VerificationRequest = {
      id: `ver-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      entityType,
      entityId: sanitizeSafeText(body.entityId, 80, 'general').replace(/[^a-zA-Z0-9_-]/g, '-'),
      title,
      summary: sanitizeSafeText(body.summary, 400, ''),
      status: 'pending',
      requestedBy: sanitizeSafeText(body.requestedBy, 120, 'staff@netoday.in'),
      reviewNote: '',
      createdAt: new Date().toISOString(),
    };
    const state = loadCmsState();
    state.verifications.unshift(item);
    appendSecurityLog(state, {
      actorEmail: item.requestedBy,
      actorRole: 'staff',
      eventType: 'verification_submitted',
      success: true,
      details: `Submitted "${item.title}" (${item.entityType}) for verification.`,
    });
    saveCmsState(state);
    return res.status(201).json({ ok: true, item, items: state.verifications });
  });

  app.patch('/api/admin/verifications/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const id = String(req.params.id || '');
    const nextStatus = String(req.body?.status || '') as VerificationStatus;
    if (!['pending', 'approved', 'rejected', 'restored'].includes(nextStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid verification status.' });
    }
    const state = loadCmsState();
    const target = state.verifications.find((v) => v.id === id);
    if (!target) return res.status(404).json({ ok: false, error: 'Verification request not found.' });

    const reviewer = sanitizeSafeText(req.body?.reviewerEmail, 120, 'bishudeb@netoday.in');
    const note = sanitizeSafeText(req.body?.reviewNote, 400, '');
    target.status = nextStatus;
    target.reviewedBy = reviewer;
    target.reviewNote = note;
    target.reviewedAt = new Date().toISOString();

    appendSecurityLog(state, {
      actorEmail: reviewer,
      actorRole: 'super_admin',
      eventType: `verification_${nextStatus}`,
      success: true,
      details: `${nextStatus.toUpperCase()} "${target.title}"${note ? ` — ${note}` : ''}`,
    });
    saveCmsState(state);
    return res.json({ ok: true, item: target, items: state.verifications });
  });

  app.get('/api/admin/profile', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({
      ok: true,
      profile: state.adminProfile,
      sessions: state.adminSessions,
      loginHistory: state.loginHistory.slice(0, 50),
    });
  });

  app.put('/api/admin/profile', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const body = req.body || {};
    if (body.avatarUrl !== undefined && !isSafeHrefOrUrl(body.avatarUrl)) {
      return res.status(400).json({ ok: false, error: 'Profile photo URL must use HTTPS or a relative path.' });
    }
    const state = loadCmsState();
    const timeout = Math.min(1440, Math.max(15, Number(body.sessionTimeoutMinutes) || state.adminProfile.sessionTimeoutMinutes));
    state.adminProfile = {
      ...state.adminProfile,
      displayName: sanitizeSafeText(body.displayName, 80, state.adminProfile.displayName),
      phone: sanitizeSafeText(body.phone, 32, state.adminProfile.phone),
      bio: sanitizeSafeText(body.bio, 300, state.adminProfile.bio),
      avatarUrl: body.avatarUrl !== undefined ? sanitizeSafeText(body.avatarUrl, 500, '') : state.adminProfile.avatarUrl,
      twoFactorEnabled: body.twoFactorEnabled !== undefined ? Boolean(body.twoFactorEnabled) : state.adminProfile.twoFactorEnabled,
      sessionTimeoutMinutes: timeout,
      updatedAt: new Date().toISOString(),
    };
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'admin_profile_updated',
      success: true,
      details: `Updated profile settings (2FA: ${state.adminProfile.twoFactorEnabled ? 'enabled' : 'disabled'}, timeout: ${timeout}m).`,
    });
    saveCmsState(state);
    return res.json({ ok: true, profile: state.adminProfile });
  });

  app.post('/api/admin/sessions/:id/revoke', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const id = String(req.params.id || '');
    const state = loadCmsState();
    const now = new Date().toISOString();
    let count = 0;
    state.adminSessions = state.adminSessions.map((s) => {
      if (id === 'others' && !s.isCurrent && !s.revokedAt) {
        count++;
        return { ...s, revokedAt: now };
      }
      if (s.id === id && !s.isCurrent && !s.revokedAt) {
        count++;
        return { ...s, revokedAt: now };
      }
      return s;
    });
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'admin_session_revoked',
      success: true,
      details: id === 'others' ? `Revoked ${count} other active session(s).` : `Revoked session ${id}.`,
    });
    saveCmsState(state);
    return res.json({ ok: true, sessions: state.adminSessions, revokedCount: count });
  });

  app.post('/api/admin/auth/logout-event', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const actor = sanitizeSafeText(req.body?.actorEmail, 120, state.adminProfile.email);
    appendLoginHistory(state, {
      actorEmail: actor,
      deviceLabel: sanitizeSafeText(req.headers['user-agent'], 64, 'Web Browser'),
      ipSummary: 'Current device',
      outcome: 'logout',
    });
    appendSecurityLog(state, {
      actorEmail: actor,
      actorRole: state.adminProfile.role,
      eventType: 'admin_logout',
      success: true,
      details: 'Administrator signed out securely.',
    });
    saveCmsState(state);
    return res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Phase 2 – CMS Workflow, Pages Manager, Navigation Menus & Media Library
  // ---------------------------------------------------------------------------
  app.get('/api/admin/cms/history', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({
      ok: true,
      workflow: state.workflow,
      history: state.publishHistory.slice(0, 50),
    });
  });

  app.post('/api/admin/cms/workflow/verify', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const validation = validateSiteConfig(req.body?.config ?? req.body);
    if (!validation.ok) return res.status(400).json({ ok: false, error: validation.error });
    const state = loadCmsState();
    const actor = sanitizeSafeText(req.body?.actorEmail, 120, state.adminProfile.email);
    const now = new Date().toISOString();
    state.draft = { ...validation.config, updatedAt: now, updatedBy: actor };
    state.workflow = {
      status: 'verified',
      verifiedAt: now,
      verifiedBy: actor,
      version: (state.workflow?.version || 1) + 1,
    };
    appendPublishHistory(state, {
      revision: state.published.revision,
      action: 'verified',
      label: 'Draft verified and ready to publish',
      actorEmail: actor,
    });
    appendSecurityLog(state, {
      actorEmail: actor,
      actorRole: state.adminProfile.role,
      eventType: 'cms_draft_verified',
      success: true,
      details: 'Website builder draft verified for publication.',
    });
    saveCmsState(state);
    return res.json({ ok: true, draft: state.draft, workflow: state.workflow });
  });

  app.post('/api/admin/cms/reset', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const actor = sanitizeSafeText(req.body?.actorEmail, 120, state.adminProfile.email);
    const now = new Date().toISOString();
    const nextRev = (state.published.revision || 1) + 1;
    const resetConfig = {
      ...DEFAULT_SITE_CONFIG,
      revision: nextRev,
      updatedAt: now,
      updatedBy: actor,
    };
    state.draft = resetConfig;
    state.published = resetConfig;
    state.revisions.unshift({
      id: `rev-${nextRev}`,
      revision: nextRev,
      label: 'Reset to Original NETDigital Design',
      status: 'published',
      createdBy: actor,
      createdAt: now,
      config: resetConfig,
    });
    state.revisions = state.revisions.slice(0, 30);
    state.workflow = { status: 'published', version: (state.workflow?.version || 1) + 1 };
    appendPublishHistory(state, {
      revision: nextRev,
      action: 'reset',
      label: 'Reset to Original NETDigital Design',
      actorEmail: actor,
    });
    appendSecurityLog(state, {
      actorEmail: actor,
      actorRole: state.adminProfile.role,
      eventType: 'cms_design_reset',
      success: true,
      details: `Restored factory NETDigital theme & sections (rev ${nextRev}).`,
    });
    saveCmsState(state);
    return res.json({
      ok: true,
      draft: state.draft,
      published: state.published,
      revisions: state.revisions.slice(0, 20),
    });
  });

  // Dynamic Pages Manager
  app.get('/api/admin/cms/pages', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({ ok: true, pages: state.pages });
  });

  app.post('/api/admin/cms/pages', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const validation = validateCmsPageInput(req.body?.page ?? req.body);
    if (!validation.ok) return res.status(400).json({ ok: false, error: validation.error });
    const state = loadCmsState();
    if (state.pages.some((p) => p.slug === validation.page.slug && !p.trashedAt)) {
      return res.status(409).json({ ok: false, error: `A page with slug "/${validation.page.slug}" already exists.` });
    }
    const now = new Date().toISOString();
    const record: CmsPageRecord = {
      id: `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      ...validation.page,
      version: 1,
      createdBy: state.adminProfile.email,
      updatedAt: now,
    };
    if (record.isHomepage) {
      state.pages = state.pages.map((p) => ({ ...p, isHomepage: false }));
    }
    state.pages.unshift(record);
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'cms_page_created',
      success: true,
      details: `Created CMS page "/${record.slug}" (${record.status}).`,
    });
    saveCmsState(state);
    return res.status(201).json({ ok: true, page: record, pages: state.pages });
  });

  app.put('/api/admin/cms/pages/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const idx = state.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Page not found.' });
    const existing = state.pages[idx];
    const expected = req.body?.expectedVersion;
    if (typeof expected === 'number' && expected !== existing.version) {
      return res.status(409).json({
        ok: false,
        error: 'This page was modified by another session. Reload to avoid overwriting changes.',
      });
    }
    const validation = validateCmsPageInput(req.body?.page ?? req.body, existing.id);
    if (!validation.ok) return res.status(400).json({ ok: false, error: validation.error });
    if (state.pages.some((p) => p.id !== existing.id && p.slug === validation.page.slug && !p.trashedAt)) {
      return res.status(409).json({ ok: false, error: `Slug "/${validation.page.slug}" is already used by another page.` });
    }
    const updated: CmsPageRecord = {
      ...existing,
      ...validation.page,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };
    if (updated.isHomepage) {
      state.pages = state.pages.map((p) => (p.id === updated.id ? updated : { ...p, isHomepage: false }));
    } else {
      state.pages[idx] = updated;
    }
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'cms_page_updated',
      success: true,
      details: `Updated CMS page "/${updated.slug}" (v${updated.version}).`,
    });
    saveCmsState(state);
    return res.json({ ok: true, page: updated, pages: state.pages });
  });

  app.post('/api/admin/cms/pages/:id/duplicate', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const src = state.pages.find((p) => p.id === req.params.id);
    if (!src) return res.status(404).json({ ok: false, error: 'Page not found.' });
    const now = new Date().toISOString();
    const copySlug = sanitizeSlug(`${src.slug}-copy-${Date.now().toString(36).slice(-4)}`);
    const copy: CmsPageRecord = {
      ...src,
      id: `page-${Date.now().toString(36)}`,
      slug: copySlug,
      title: `${src.title} (Copy)`,
      status: 'draft',
      isHomepage: false,
      version: 1,
      publishedAt: undefined,
      trashedAt: undefined,
      updatedAt: now,
    };
    state.pages.unshift(copy);
    saveCmsState(state);
    return res.status(201).json({ ok: true, page: copy, pages: state.pages });
  });

  app.post('/api/admin/cms/pages/:id/action', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const idx = state.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Page not found.' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();
    const p = state.pages[idx];

    if (action === 'publish') {
      p.status = 'published';
      p.publishedAt = now;
      p.trashedAt = undefined;
    } else if (action === 'unpublish') {
      p.status = 'draft';
    } else if (action === 'trash') {
      if (p.isHomepage) return res.status(400).json({ ok: false, error: 'Cannot trash the active homepage.' });
      p.status = 'trashed';
      p.trashedAt = now;
    } else if (action === 'restore') {
      p.status = 'draft';
      p.trashedAt = undefined;
    } else if (action === 'set-homepage') {
      state.pages = state.pages.map((item) => ({ ...item, isHomepage: item.id === p.id }));
      state.pages[idx].status = 'published';
      state.pages[idx].publishedAt = state.pages[idx].publishedAt || now;
    } else {
      return res.status(400).json({ ok: false, error: 'Invalid page action.' });
    }
    p.version += 1;
    p.updatedAt = now;
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: `cms_page_${action}`,
      success: true,
      details: `Page "/${p.slug}" action: ${action}.`,
    });
    saveCmsState(state);
    return res.json({ ok: true, pages: state.pages });
  });

  // Navigation Menu Manager
  app.get('/api/admin/cms/menus', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    return res.json({ ok: true, menus: state.menus });
  });

  app.put('/api/admin/cms/menus', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const validation = validateCmsMenusInput(req.body?.menus ?? req.body);
    if (!validation.ok) return res.status(400).json({ ok: false, error: validation.error });
    const state = loadCmsState();
    state.menus = validation.menus;
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'cms_menus_updated',
      success: true,
      details: `Updated navigation menus (${state.menus.header.length} header, ${state.menus.footer.length} footer, ${state.menus.mobile.length} mobile).`,
    });
    saveCmsState(state);
    return res.json({ ok: true, menus: state.menus });
  });

  // Media Library (strict magic-byte raster image validation, separated from private paid PDFs)
  app.get('/api/admin/cms/media', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const withUsage = state.media.map((item) => ({
      ...item,
      usageRefs: computeMediaUsageRefs(state, item.url),
    }));
    return res.json({ ok: true, items: withUsage });
  });

  app.post('/api/admin/cms/media', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    if (!checkRateLimit(`cms-media:${getClientIp(req)}`, 20, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Upload rate limit reached. Please wait a minute.' });
    }
    const rawBase64 = String(req.body?.dataBase64 || '').replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    if (!rawBase64) return res.status(400).json({ ok: false, error: 'No image data provided.' });
    const buf = Buffer.from(rawBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_MEDIA_UPLOAD_BYTES) {
      return res.status(400).json({ ok: false, error: 'Image must be between 1 byte and 5 MB.' });
    }
    const mime = detectSafeImageMime(new Uint8Array(buf));
    if (!mime) {
      return res.status(400).json({ ok: false, error: 'Only valid PNG, JPEG, WebP, or GIF images are allowed.' });
    }
    const ext = extForMime(mime);
    const baseName = path
      .basename(String(req.body?.fileName || 'asset'))
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .slice(0, 40) || 'image';
    const fileName = `${baseName}-${Date.now().toString(36)}.${ext}`;
    if (!fs.existsSync(PUBLIC_MEDIA_DIR)) fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
    const target = path.resolve(PUBLIC_MEDIA_DIR, fileName);
    if (!target.startsWith(PUBLIC_MEDIA_DIR + path.sep)) {
      return res.status(400).json({ ok: false, error: 'Invalid filename.' });
    }
    fs.writeFileSync(target, buf);

    const state = loadCmsState();
    const now = new Date().toISOString();
    const category = ['banner', 'logo', 'product_cover', 'general'].includes(String(req.body?.category))
      ? (req.body.category as CmsMediaItem['category'])
      : 'general';
    const altText = sanitizeSafeText(req.body?.altText, 200, baseName);
    const url = `/api/media/${fileName}`;

    const replaceId = typeof req.body?.replaceId === 'string' ? req.body.replaceId : '';
    let savedItem: CmsMediaItem;
    if (replaceId) {
      const idx = state.media.findIndex((m) => m.id === replaceId);
      if (idx >= 0) {
        const prevUrl = state.media[idx].url;
        const oldPath = path.resolve(PUBLIC_MEDIA_DIR, path.basename(state.media[idx].storageKey));
        if (oldPath.startsWith(PUBLIC_MEDIA_DIR + path.sep) && fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
        }
        savedItem = {
          ...state.media[idx],
          fileName,
          storageKey: fileName,
          url,
          mimeType: mime,
          sizeBytes: buf.length,
          altText: altText || state.media[idx].altText,
          updatedAt: now,
        };
        state.media[idx] = savedItem;
        // Update references smoothly on replace
        state.draft.sections.forEach((s) => { if (s.imageUrl === prevUrl) s.imageUrl = url; });
        state.published.sections.forEach((s) => { if (s.imageUrl === prevUrl) s.imageUrl = url; });
      } else {
        return res.status(404).json({ ok: false, error: 'Media item to replace not found.' });
      }
    } else {
      savedItem = {
        id: `med-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        fileName,
        storageKey: fileName,
        url,
        mimeType: mime,
        sizeBytes: buf.length,
        altText,
        category,
        uploadedBy: state.adminProfile.email,
        createdAt: now,
        updatedAt: now,
      };
      state.media.unshift(savedItem);
    }

    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: replaceId ? 'cms_media_replaced' : 'cms_media_uploaded',
      success: true,
      details: `${replaceId ? 'Replaced' : 'Uploaded'} public media "${fileName}" (${Math.round(buf.length / 1024)} KB, ${mime}).`,
    });
    saveCmsState(state);
    const withUsage = state.media.map((item) => ({ ...item, usageRefs: computeMediaUsageRefs(state, item.url) }));
    return res.status(201).json({ ok: true, item: savedItem, items: withUsage });
  });

  app.patch('/api/admin/cms/media/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const item = state.media.find((m) => m.id === req.params.id);
    if (!item) return res.status(404).json({ ok: false, error: 'Media item not found.' });
    if (typeof req.body?.altText === 'string') item.altText = sanitizeSafeText(req.body.altText, 200);
    if (['banner', 'logo', 'product_cover', 'general'].includes(String(req.body?.category))) {
      item.category = req.body.category as CmsMediaItem['category'];
    }
    item.updatedAt = new Date().toISOString();
    saveCmsState(state);
    const withUsage = state.media.map((m) => ({ ...m, usageRefs: computeMediaUsageRefs(state, m.url) }));
    return res.json({ ok: true, items: withUsage });
  });

  app.delete('/api/admin/cms/media/:id', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadCmsState();
    const idx = state.media.findIndex((m) => m.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Media item not found.' });
    const item = state.media[idx];
    const refs = computeMediaUsageRefs(state, item.url);
    const force = req.query.force === '1';
    if (refs.length > 0 && !force) {
      return res.status(409).json({
        ok: false,
        usageRefs: refs,
        error: `Image is currently used in ${refs.length} place(s). Remove references or confirm force delete.`,
      });
    }
    const target = path.resolve(PUBLIC_MEDIA_DIR, path.basename(item.storageKey));
    if (target.startsWith(PUBLIC_MEDIA_DIR + path.sep) && fs.existsSync(target)) {
      try { fs.unlinkSync(target); } catch { /* ignore */ }
    }
    state.media.splice(idx, 1);
    appendSecurityLog(state, {
      actorEmail: state.adminProfile.email,
      actorRole: state.adminProfile.role,
      eventType: 'cms_media_deleted',
      success: true,
      details: `Deleted public media "${item.fileName}".`,
    });
    saveCmsState(state);
    const withUsage = state.media.map((m) => ({ ...m, usageRefs: computeMediaUsageRefs(state, m.url) }));
    return res.json({ ok: true, items: withUsage });
  });

  // ---------------------------------------------------------------------------
  // Dynamic SEO Routes (Sitemap, Robots, Slug Redirect Registry)
  // ---------------------------------------------------------------------------
  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const base = getRequestBaseUrl(req);
    const xml = generateSitemapXml(base);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.send(xml);
  });

  app.get('/robots.txt', (req: Request, res: Response) => {
    const base = getRequestBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.send(generateRobotsTxt(base));
  });

  const redirectSchema = z.object({
    type: z.enum(['product', 'category', 'gone']),
    oldSlug: z.string().min(1).max(180).regex(/^[a-z0-9/-]+$/i),
    newSlug: z.string().min(1).max(160).regex(/^[a-z0-9-]+$/i).optional(),
    status: z.union([z.literal(301), z.literal(410)]).optional(),
  });

  app.get('/api/seo/redirects', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      products: Object.fromEntries(dynamicProductRedirects),
      categories: Object.fromEntries(dynamicCategoryRedirects),
      gone: Array.from(dynamicGonePaths),
    });
  });

  app.post('/api/seo/redirects', (req: Request, res: Response) => {
    if (!checkRateLimit(`seo-redirect:${getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many redirect updates. Please wait a moment.' });
    }
    const parsed = redirectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Provide valid lowercase slug values for type, oldSlug, and (for 301) newSlug.' });
    }
    let oldSlug = parsed.data.oldSlug.toLowerCase().replace(/^\/+|\/+$/g, '');
    if (parsed.data.type === 'product') oldSlug = oldSlug.replace(/^product\//, '');
    if (parsed.data.type === 'category') oldSlug = oldSlug.replace(/^category\//, '');
    if (!oldSlug) {
      return res.status(400).json({ ok: false, error: 'Invalid oldSlug path.' });
    }
    if (parsed.data.type === 'gone' || parsed.data.status === 410) {
      const gonePath = `/${oldSlug}`;
      dynamicGonePaths.add(gonePath);
      return res.json({
        ok: true,
        redirect: { from: gonePath, to: null, status: 410 },
      });
    }
    let newSlug = (parsed.data.newSlug || '').toLowerCase().replace(/^\/+|\/+$/g, '');
    if (parsed.data.type === 'product') newSlug = newSlug.replace(/^product\//, '');
    if (parsed.data.type === 'category') newSlug = newSlug.replace(/^category\//, '');
    if (!newSlug || oldSlug === newSlug) {
      return res.status(400).json({ ok: false, error: 'Provide a different newSlug for 301 redirects.' });
    }
    if (parsed.data.type === 'product') {
      dynamicProductRedirects.set(oldSlug, newSlug);
    } else {
      dynamicCategoryRedirects.set(oldSlug, newSlug);
    }
    return res.json({
      ok: true,
      redirect: {
        from: `/${parsed.data.type}/${oldSlug}`,
        to: `/${parsed.data.type}/${newSlug}`,
        status: 301,
      },
    });
  });

  // Public catalogue API (parity with Cloudflare Worker /api/products & /api/categories)
  app.get('/api/products', (req: Request, res: Response) => {
    const rawLimit = Number.parseInt(String(req.query.limit || '12'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 12;
    const rawOffset = Number.parseInt(String(req.query.offset || '0'), 10);
    const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
    const category = String(req.query.category || '').trim().toLowerCase().replace(/[^a-z0-9\-]/g, '');
    const q = String(req.query.q || '').trim().slice(0, 80).toLowerCase();

    let items = SEO_PRODUCTS.filter((p) => p.status === 'published');
    if (category) items = items.filter((p) => p.categorySlug.toLowerCase() === category || p.categoryId.toLowerCase() === category);
    if (q) {
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    const paged = items.slice(offset, offset + limit);
    const hasAuth = Boolean(req.headers.authorization);
    res.setHeader(
      'Cache-Control',
      hasAuth ? 'no-store, private' : 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
    );
    return res.json({
      ok: true,
      products: paged,
      pagination: { limit, offset, total: items.length, hasMore: offset + paged.length < items.length },
      source: 'sample',
    });
  });

  app.get('/api/categories', (_req: Request, res: Response) => {
    const categories = SEO_CATEGORIES.filter((c) => c.status === 'active').sort((a, b) => a.order - b.order);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    return res.json({ ok: true, categories, source: 'sample' });
  });

  // ---------------------------------------------------------------------------
  // Health & Integration Status (booleans only — NEVER leaks secrets)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'NEToday Digital Store API',
      mode: STORE_MODE,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/integrations/status', (_req: Request, res: Response) => {
    const errors: string[] = [];
    const supabaseConfigured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
    const razorpayConfigured = Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);
    const webhookSecretConfigured = Boolean(RAZORPAY_WEBHOOK_SECRET);
    const geminiConfigured = Boolean(GEMINI_API_KEY);
    const cronProtected = Boolean(process.env.CRON_SECRET);
    const rzpMode = (process.env.RAZORPAY_MODE || 'test').toLowerCase();

    if (!supabaseConfigured) errors.push('Supabase production bindings (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are ready in wrangler.jsonc / .dev.vars.example.');
    if (!razorpayConfigured) errors.push('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not set (Demo Mode simulator active).');
    if (!webhookSecretConfigured) errors.push('RAZORPAY_WEBHOOK_SECRET is required before enabling live webhooks.');
    if (!geminiConfigured) errors.push('GEMINI_API_KEY is not configured.');
    if (!cronProtected) errors.push('CRON_SECRET is not set for manual cron route authentication.');
    if (STORE_MODE === 'live' && rzpMode !== 'live') errors.push('STORE_MODE=live requires RAZORPAY_MODE=live.');

    res.json({
      runtime: 'local-preview (Cloudflare Worker ready at worker/index.ts)',
      storeMode: STORE_MODE,
      supabaseConfigured,
      supabasePublishableSet: Boolean(process.env.SUPABASE_PUBLISHABLE_KEY),
      razorpayConfigured,
      razorpayMode: rzpMode,
      webhookSecretConfigured,
      geminiConfigured,
      emailProvider: process.env.EMAIL_PROVIDER || 'resend/brevo',
      emailConfigured: Boolean(
        process.env.EMAIL_PROVIDER_API_KEY ||
          (process.env.EMAIL_PROVIDER &&
            process.env.EMAIL_PROVIDER !== 'disabled' &&
            (process.env.APPS_SCRIPT_EMAIL_WEBHOOK_URL || process.env.EMAIL_API_KEY))
      ),
      storageAdapter: supabaseConfigured ? 'supabase_private_storage' : (process.env.STORAGE_ADAPTER || 'local_sample'),
      privateBucket: process.env.SUPABASE_PRIVATE_BUCKET || 'paid-pdfs',
      webhookUrl: `${APP_URL.replace(/\/$/, '')}/api/webhooks/razorpay`,
      cronSchedules: ['0 18 * * * (Daily Report 23:30 IST)', '*/30 * * * * (Reconcile & Email)', '0 * * * * (Health)'],
      cronProtected,
      firebaseConfigured: fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json')),
      r2Bound: Boolean(process.env.STORAGE_ADAPTER === 'r2' && process.env.STORAGE_BUCKET),
      turnstileConfigured: Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.PUBLIC_TURNSTILE_SITE_KEY),
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      ga4Configured: Boolean(process.env.PUBLIC_GA_MEASUREMENT_ID || process.env.VITE_GA4_MEASUREMENT_ID),
      gscConfigured: Boolean(process.env.VITE_GSC_VERIFICATION),
      errors,
    });
  });

  // ---------------------------------------------------------------------------
  // Server-Validated Pricing & Coupon Preview
  // ---------------------------------------------------------------------------
  const priceQuoteSchema = z.object({
    productIds: z.array(z.string().min(1).max(80)).min(1).max(20),
    couponCode: z.string().max(40).optional(),
    gstEnabled: z.boolean().optional(),
    gstRatePercent: z.number().min(0).max(28).optional(),
  });

  app.post('/api/checkout/quote', (req: Request, res: Response) => {
    const parsed = priceQuoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid cart payload.' });
    }
    const result = calculateServerTotals(
      parsed.data.productIds,
      parsed.data.couponCode,
      Boolean(parsed.data.gstEnabled),
      parsed.data.gstRatePercent || 0
    );
    if (result.error) {
      return res.status(400).json({ ok: false, error: result.error, quote: result });
    }
    return res.json({ ok: true, quote: result });
  });

  // ---------------------------------------------------------------------------
  // Create Order (Server Calculates Totals — Never Trusts Browser Prices)
  // ---------------------------------------------------------------------------
  const createOrderSchema = z.object({
    productIds: z.array(z.string().min(1).max(80)).min(1).max(20),
    couponCode: z.string().max(40).optional(),
    customerName: z.string().min(2).max(120),
    customerEmail: z.string().email().max(160),
    customerPhone: z.string().max(32).optional(),
    customerState: z.string().max(80).optional(),
    acceptedTerms: z.literal(true),
  });

  app.post('/api/checkout/create-order', async (req: Request, res: Response) => {
    if (!checkRateLimit(`order:${getClientIp(req)}`, 20, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many order attempts. Please wait a minute.' });
    }

    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Please complete all required billing details and accept terms.',
      });
    }

    const quote = calculateServerTotals(parsed.data.productIds, parsed.data.couponCode);
    if (quote.error) {
      return res.status(400).json({ ok: false, error: quote.error });
    }

    const seq = Math.floor(1050 + Math.random() * 8900);
    const orderId = `ORD-NT-${new Date().getFullYear()}-${seq}`;
    const invoiceNumber = `INV-NT-${String(new Date().getFullYear()).slice(-2)}-${seq}`;

    // Zero-value order for free resources — bypasses Razorpay cleanly
    if (quote.totalPaise === 0) {
      pendingServerOrders.set(orderId, {
        orderId,
        totalPaise: 0,
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        items: quote.items,
        userEmail: parsed.data.customerEmail,
        userName: parsed.data.customerName,
        razorpayOrderId: 'FREE_ZERO_VALUE',
        mode: STORE_MODE,
        createdAt: new Date().toISOString(),
        status: 'captured',
      });

      return res.json({
        ok: true,
        freeOrder: true,
        orderId,
        invoiceNumber,
        currency: 'INR',
        mode: STORE_MODE,
        quote,
        paymentStatus: 'captured',
      });
    }

    // If Razorpay credentials exist on server, create a real Razorpay order
    if (RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET) {
      try {
        const authHeader = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
        const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: quote.totalPaise,
            currency: 'INR',
            receipt: orderId,
            notes: { store: 'NEToday Digital Store', customer: parsed.data.customerEmail },
          }),
        });
        const rzData = (await rzRes.json()) as { id?: string; error?: { description?: string } };
        if (!rzRes.ok || !rzData.id) {
          return res.status(502).json({
            ok: false,
            error: rzData?.error?.description || 'Failed to create Razorpay order.',
          });
        }

        pendingServerOrders.set(orderId, {
          orderId,
          totalPaise: quote.totalPaise,
          subtotalPaise: quote.subtotalPaise,
          discountPaise: quote.discountPaise,
          taxPaise: quote.taxPaise,
          items: quote.items,
          userEmail: parsed.data.customerEmail,
          userName: parsed.data.customerName,
          razorpayOrderId: rzData.id,
          mode: (process.env.RAZORPAY_MODE || 'test').toLowerCase(),
          createdAt: new Date().toISOString(),
          status: 'pending',
        });

        return res.json({
          ok: true,
          freeOrder: false,
          orderId,
          invoiceNumber,
          razorpayOrderId: rzData.id,
          razorpayKeyId: RAZORPAY_KEY_ID,
          amountPaise: quote.totalPaise,
          currency: 'INR',
          mode: (process.env.RAZORPAY_MODE || 'test').toLowerCase(),
          quote,
        });
      } catch {
        return res.status(502).json({ ok: false, error: 'Unable to reach Razorpay API.' });
      }
    }

    // Fallback in Demo Mode ONLY (never simulate in live mode)
    if (STORE_MODE === 'live') {
      return res.status(503).json({
        ok: false,
        error: 'Live payments require RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET configured on server.',
      });
    }

    const demoRazorpayOrderId = `order_demo_${seq}`;
    pendingServerOrders.set(orderId, {
      orderId,
      totalPaise: quote.totalPaise,
      subtotalPaise: quote.subtotalPaise,
      discountPaise: quote.discountPaise,
      taxPaise: quote.taxPaise,
      items: quote.items,
      userEmail: parsed.data.customerEmail,
      userName: parsed.data.customerName,
      razorpayOrderId: demoRazorpayOrderId,
      mode: 'demo',
      createdAt: new Date().toISOString(),
      status: 'pending',
    });

    return res.json({
      ok: true,
      freeOrder: false,
      orderId,
      invoiceNumber,
      razorpayOrderId: demoRazorpayOrderId,
      amountPaise: quote.totalPaise,
      currency: 'INR',
      mode: 'demo',
      quote,
    });
  });

  // ---------------------------------------------------------------------------
  // Verify Payment Signature (Real HMAC in test/live, isolated simulation in demo)
  // ---------------------------------------------------------------------------
  const verifyPaymentSchema = z.object({
    orderId: z.string().min(3).max(80),
    razorpayOrderId: z.string().max(100).optional(),
    razorpayPaymentId: z.string().max(100).optional(),
    razorpaySignature: z.string().max(200).optional(),
    demoOutcome: z.enum(['success', 'failed']).optional(),
  });

  app.post('/api/checkout/verify-payment', (req: Request, res: Response) => {
    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid verification payload.' });
    }

    const order = pendingServerOrders.get(parsed.data.orderId);
    if (!order) {
      return res.status(404).json({ ok: false, error: 'Order not found on server.' });
    }

    if (order.mode === 'demo' && STORE_MODE !== 'live') {
      if (parsed.data.demoOutcome === 'failed') {
        order.status = 'failed';
        return res.json({ ok: true, paymentStatus: 'failed', mode: 'demo', orderId: order.orderId });
      }
      order.status = 'captured';
      return res.json({
        ok: true,
        paymentStatus: 'captured',
        mode: 'demo',
        orderId: order.orderId,
        razorpayPaymentId: `pay_demo_${Date.now()}`,
      });
    }

    // Strict real Razorpay HMAC-SHA256 verification
    if (!RAZORPAY_KEY_SECRET || !parsed.data.razorpayOrderId || !parsed.data.razorpayPaymentId || !parsed.data.razorpaySignature) {
      return res.status(400).json({ ok: false, error: 'Missing Razorpay payment signature fields.' });
    }
    if (parsed.data.razorpayOrderId !== order.razorpayOrderId) {
      return res.status(400).json({ ok: false, error: 'Razorpay order ID mismatch.' });
    }

    const expected = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`)
      .digest('hex');

    if (!timingSafeEqualHex(parsed.data.razorpaySignature, expected)) {
      order.status = 'failed';
      return res.status(401).json({ ok: false, error: 'Payment signature verification failed.' });
    }

    order.status = 'captured';
    return res.json({
      ok: true,
      paymentStatus: 'captured',
      mode: order.mode,
      orderId: order.orderId,
      razorpayPaymentId: parsed.data.razorpayPaymentId,
    });
  });

  // ---------------------------------------------------------------------------
  // Short-Lived Signed PDF Download Delivery (5–10 Minute TTL)
  // ---------------------------------------------------------------------------
  const downloadTokenSchema = z.object({
    productId: z.string().min(1).max(80),
    orderId: z.string().min(1).max(80),
    buyerEmail: z.string().email().max(160),
    ttlMinutes: z.number().min(5).max(10).optional(),
  });

  app.post('/api/downloads/request-token', (req: Request, res: Response) => {
    if (!checkRateLimit(`dl:${getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many download requests. Please wait briefly.' });
    }

    const parsed = downloadTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid download request.' });
    }

    const product = SERVER_CATALOG.find((p) => p.id === parsed.data.productId);
    const attachedPdf = pdfRegistry.get(parsed.data.productId);
    if (!product && !attachedPdf) {
      return res.status(404).json({ ok: false, error: 'Requested digital product was not found.' });
    }

    const ttlMinutes = parsed.data.ttlMinutes ?? 8;
    const exp = Date.now() + ttlMinutes * 60_000;
    const watermarkRef = `${parsed.data.orderId} | ${maskEmail(parsed.data.buyerEmail)}`;
    const token = signDownloadToken({
      productId: parsed.data.productId,
      orderId: parsed.data.orderId,
      watermarkRef,
      exp,
    });

    return res.json({
      ok: true,
      downloadUrl: `/api/downloads/file/${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
      ttlMinutes,
      watermarkRef,
    });
  });

  app.get('/api/downloads/file/:token', async (req: Request, res: Response) => {
    const rawToken = req.params.token;
    if (typeof rawToken !== 'string') {
      return res.status(400).send('Invalid download token.');
    }

    const verified = verifyDownloadToken(decodeURIComponent(rawToken));
    if (!verified) {
      return res.status(403).send('Download link is invalid or has expired (links stay valid for 5–10 minutes).');
    }

    // 1. Check if admin attached a real uploaded PDF file or external HTTPS PDF URL
    const attachedPdf = pdfRegistry.get(verified.productId);
    if (attachedPdf) {
      if (attachedPdf.sourceType === 'upload' && attachedPdf.storagePath) {
        const resolvedFile = resolveConfinedUploadPath(attachedPdf.storagePath);
        if (resolvedFile && fs.existsSync(resolvedFile)) {
          const safeName = sanitizePdfFileName(attachedPdf.fileName);
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
          res.setHeader('Cache-Control', 'no-store, max-age=0');
          return res.sendFile(resolvedFile);
        }
      } else if (attachedPdf.sourceType === 'url' && attachedPdf.externalUrl) {
        const check = validateExternalPdfUrl(attachedPdf.externalUrl);
        if (check.ok && check.normalizedUrl) {
          res.setHeader('Cache-Control', 'no-store, max-age=0');
          return res.redirect(302, check.normalizedUrl);
        }
      }
    }

    const product = SERVER_CATALOG.find((p) => p.id === verified.productId);
    if (!product) {
      return res.status(404).send('Digital file not found.');
    }

    try {
      const pdfBytes = await generateBrandedA4Pdf({
        title: product.title,
        subtitle: `${product.category} — ${product.fileFormat} (${product.pages} planned pages)`,
        category: product.category,
        version: product.version,
        orderId: verified.orderId,
        watermarkRef: verified.watermarkRef,
        tableOfContents: product.tableOfContents,
        isSample: STORE_MODE === 'demo' || product.version.includes('demo'),
        sections: [
          {
            heading: 'Edition Preview Notice',
            body: product.samplePreviewNote,
          },
          {
            heading: 'Syllabus & Verification Workflow',
            body: 'Before releasing paid examinations, MCQs, or current affairs digests to customers, NEToday Digital Store requires editorial source checks, duplicate detection, and manual sign-off inside the Product Review Queue.',
          },
        ],
        mcqs:
          product.id === 'prod-tripura-gk-500'
            ? [
                {
                  q: '[Sample Format] Which city is the state capital of Tripura?',
                  options: ['Dharmanagar', 'Agartala', 'Udaipur', 'Ambassa'],
                  answerIndex: 1,
                  explanation: 'Agartala is the capital city of Tripura in West Tripura district.',
                  source: 'Official Tripura State Portal (Demo Sample)',
                },
              ]
            : undefined,
      });

      const safeFilename = `${product.slug}-${product.version}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '-');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      console.error('PDF generation failed:', err);
      res.status(500).send('Unable to generate PDF document.');
    }
  });

  // Preview generator for AI Product Studio drafts (downloads real PDF draft)
  const previewPdfSchema = z.object({
    title: z.string().min(2).max(160),
    category: z.string().min(2).max(100),
    content: z.string().min(10).max(20000),
  });

  app.post('/api/pdf/preview', async (req: Request, res: Response) => {
    const parsed = previewPdfSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Invalid PDF preview payload.' });
    }
    try {
      const paragraphs = parsed.data.content
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 12);

      const pdfBytes = await generateBrandedA4Pdf({
        title: parsed.data.title,
        subtitle: 'AI Product Studio Draft — Requires Human Editorial Verification Before Publication',
        category: parsed.data.category,
        version: 'draft-preview',
        orderId: 'ADMIN-PREVIEW',
        watermarkRef: 'INTERNAL DRAFT | NOT FOR SALE',
        tableOfContents: paragraphs.slice(0, 6).map((_, i) => `Section ${i + 1}: Draft Content`),
        sections: paragraphs.map((p, i) => ({
          heading: `Section ${i + 1}`,
          body: p.replace(/[#*`]/g, ''),
        })),
        isSample: true,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="netoday-draft-preview.pdf"');
      res.send(Buffer.from(pdfBytes));
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to render PDF preview.' });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Product Studio (Server-Side Google Gemini Interactions API)
  // ---------------------------------------------------------------------------
  const aiStudioSchema = z.object({
    contentType: z.enum([
      'ebook_outline',
      'mcq_set',
      'study_notes',
      'resume_template',
      'exam_guide',
      'product_description',
      'seo_metadata',
      'blog_article',
      'social_caption',
      'promo_email',
      'cover_prompt',
    ]),
    topic: z.string().min(3).max(200),
    syllabus: z.string().max(1000).optional(),
    audience: z.string().max(160).optional(),
    language: z.enum(['English', 'Bengali', 'Hindi', 'Kokborok']).optional(),
  });

  app.post('/api/ai/generate', async (req: Request, res: Response) => {
    if (!checkRateLimit(`ai:${getClientIp(req)}`, 15, 60_000)) {
      return res.status(429).json({ ok: false, error: 'AI generation rate limit reached. Try again shortly.' });
    }

    const parsed = aiStudioSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid topic and product type.' });
    }

    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const { contentType, topic, syllabus, audience, language = 'English' } = parsed.data;
    const typeLabels: Record<string, string> = {
      ebook_outline: 'Structured E-Book Chapter Outline',
      mcq_set: '5 Clearly Marked Draft Practice MCQs with Answer Keys, Explanations, and Source Notes to Verify',
      study_notes: 'Concise Revision Study Notes',
      resume_template: 'ATS-Friendly Resume Template Outline & Bullet Tips',
      exam_guide: 'Complete Exam Preparation Guide Roadmap',
      product_description: 'E-Commerce Product Short & Full Description',
      seo_metadata: 'SEO Title (<=60 chars), Meta Description (<=155 chars), Slug & Keywords',
      blog_article: 'Original Informational Blog Article Draft',
      social_caption: 'Social Media Launch Caption (professional, no hype)',
      promo_email: 'Consent-Based Promotional Email Draft (with unsubscribe reminder)',
      cover_prompt: 'Minimalist Editorial Book Cover Design Prompt',
    };

    const prompt = [
      `Content type: ${typeLabels[contentType]}`,
      `Topic: ${topic}`,
      `Target audience: ${audience || 'Tripura, Northeast India, and Indian competitive exam aspirants'}`,
      `Language: ${language}`,
      syllabus ? `Syllabus / requirements: ${syllabus}` : '',
      'Include a clear "Editorial Verification Checklist" at the end listing factual claims and official sources that a human reviewer must verify before publishing.',
      'Do NOT copy copyrighted books or fabricate official government recruitment dates.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the editorial assistant for NEToday Digital Store (operated by BorokFy Technologies, Agartala, Tripura). Write clear, accurate, structured educational drafts in plain prose and markdown headings. Always flag facts, exam patterns, and dates for human review.',
        input: prompt,
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        return res.status(502).json({ ok: false, error: 'Model returned an empty draft. Please retry.' });
      }

      // Simple duplicate line check for MCQs
      const lines = text.split('\n').map((l) => l.trim().toLowerCase()).filter((l) => l.startsWith('q') && l.length > 20);
      const uniqueLines = new Set(lines);
      const duplicateWarnings = lines.length - uniqueLines.size;

      return res.json({
        ok: true,
        draft: text,
        duplicateWarnings,
        status: 'under_review',
        requiresHumanApproval: true,
        modelUsed: 'gemini-helium',
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gemini request failed.';
      return res.status(502).json({ ok: false, error: msg });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Customer Support Assistant (Grounded in Approved Store Policies)
  // ---------------------------------------------------------------------------
  const aiSupportSchema = z.object({
    question: z.string().min(3).max(500),
  });

  app.post('/api/ai/support', async (req: Request, res: Response) => {
    if (!checkRateLimit(`support:${getClientIp(req)}`, 20, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Please wait a moment before sending another question.' });
    }
    const parsed = aiSupportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please enter a short question.' });
    }
    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Support assistant is unavailable until GEMINI_API_KEY is configured.',
      });
    }

    const qLower = parsed.data.question.toLowerCase();
    const escalate =
      qLower.includes('refund') ||
      qLower.includes('chargeback') ||
      qLower.includes('legal') ||
      qLower.includes('deducted') ||
      qLower.includes('scam');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the customer support guide for NEToday Digital Store by BorokFy Technologies (support@netoday.in, Agartala, Tripura). Answer concisely (2–4 sentences) using ONLY these approved facts: (1) Downloads unlock immediately inside Account -> My Downloads after verified payment. (2) Signed links expire in 5–10 minutes with a default limit of 5 downloads. (3) Paid PDFs are never sent as email attachments. (4) Demo Mode simulates checkout without real charges. (5) Downloaded PDFs cannot be remotely deleted; refunds revoke future access. (6) You CANNOT approve refunds, change prices, or make financial promises — always tell customers to open a support ticket for human review on payment/refund/legal issues.',
        input: parsed.data.question,
        store: false,
      });

      return res.json({
        ok: true,
        reply: interaction.output_text?.trim() || 'Please submit a support ticket so our team can help you directly.',
        escalateToHuman: escalate,
      });
    } catch (error) {
      return res.status(502).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to reach support assistant.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Frontend Serving with SSR, 301 Redirects & True HTTP 404 Responses
  // ---------------------------------------------------------------------------
  const isDev = NODE_ENV !== 'production';
  const vite = isDev
    ? await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'custom',
        plugins: [
          {
            name: 'disable-hmr-websocket-connect',
            apply: 'serve',
            enforce: 'post',
            transform(code, id) {
              if (id.includes('vite/dist/client/client.mjs')) {
                return code
                  .replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR WebSocket disabled in middleware mode */'
                  )
                  .replace(
                    'else throw new SendBeforeConnectError("send was called before connect");',
                    'else return;'
                  )
                  .replace(
                    'else throw new SendBeforeConnectError("invoke was called before connect");',
                    'else return;'
                  );
              }
              return null;
            },
          },
        ],
      })
    : null;

  if (vite) {
    // Serve generated PWA files from dist/ before vite.middlewares so manifest & SW never 404 in dev mode
    const distDir = path.resolve(process.cwd(), 'dist');
    app.get(/^\/(manifest\.webmanifest|sw\.js|workbox-[a-z0-9]+\.js)$/i, (req: Request, res: Response, next: NextFunction) => {
      const filePath = path.join(distDir, path.basename(req.path));
      if (!fs.existsSync(filePath)) return next();
      if (req.path.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600');
      } else {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      return res.sendFile(filePath);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
  }

  const knownProductSlugs = new Set(SERVER_CATALOG.map((p) => p.slug));

  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const pathname = req.path;

    // Never intercept API endpoints, Vite internals, or missing static asset files
    if (
      pathname.startsWith('/api/') ||
      pathname.startsWith('/@vite/') ||
      pathname.startsWith('/@fs/') ||
      pathname.startsWith('/@id/') ||
      pathname.startsWith('/src/') ||
      pathname.startsWith('/node_modules/')
    ) {
      return next();
    }

    if (STATIC_ASSET_EXT_RE.test(pathname)) {
      return res.status(404).type('text/plain').send('Asset not found');
    }

    const qIdx = req.originalUrl.indexOf('?');
    const search = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';

    // 1. Permanent 301 redirects for trailing slashes, legacy aliases, & changed slugs
    const redirectTarget = resolveRedirect(
      pathname,
      search,
      Object.fromEntries(dynamicProductRedirects),
      Object.fromEntries(dynamicCategoryRedirects),
      knownProductSlugs
    );
    if (redirectTarget) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.redirect(301, redirectTarget);
    }

    // 2. Render HTTP 410 Gone or full SSR HTML with unique title, meta, self-referencing canonical, & JSON-LD
    try {
      const templatePath = vite
        ? path.resolve(process.cwd(), 'index.html')
        : path.resolve(process.cwd(), 'dist', 'index.html');
      let template = fs.readFileSync(templatePath, 'utf-8');
      if (vite) {
        template = await vite.transformIndexHtml(req.originalUrl, template);
      }

      const baseUrl = getRequestBaseUrl(req);
      if (isRouteGone(pathname, dynamicGonePaths)) {
        const gone = renderGoneHtml(template, pathname, baseUrl);
        res.status(410);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return req.method === 'HEAD' ? res.end() : res.send(gone.html);
      }

      const route = parsePathToRoute(pathname, search);
      const { html, status } = renderSsrHtml(template, route, baseUrl);

      res.status(status);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      if (req.method === 'HEAD') {
        return res.end();
      }
      return res.send(html);
    } catch (err) {
      if (vite && err instanceof Error) {
        vite.ssrFixStacktrace(err);
      }
      return next(err);
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEToday Digital Store server listening on http://localhost:${PORT} (mode: ${STORE_MODE})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
