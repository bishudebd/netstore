// Phase 9 shared pure-TS security helpers (Cloudflare Worker & Node compatible).
// Standard RFC 6238 TOTP (HMAC-SHA1 + Base32), redaction, CORS/header builders,
// Turnstile verification, and progressive login delay calculation.

export interface MaintenanceSettings {
  storefrontMaintenance: boolean;
  disableRegistrations: boolean;
  disableNewPurchases: boolean;
  pauseMarketingAutomation: boolean;
  pauseScheduledPublishing: boolean;
  restrictDownloads: boolean;
  maintenanceMessage: string;
  keepWebhooksActive: boolean;
  keepAdminActive: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface AdminSecuritySettings {
  enforceAdmin2fa: boolean;
  reauthMaxAgeMinutes: number;
  sessionTtlHours: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  turnstileEnabledLogin: boolean;
  turnstileEnabledRegister: boolean;
  turnstileEnabledPublicForms: boolean;
  cspMode: 'report_only' | 'enforce';
  hstsEnabled: boolean;
  backupRetentionDays: number;
  updatedBy: string;
  updatedAt: string;
}

export type SecurityAlertCategory =
  | 'failed_admin_login'
  | 'suspicious_account'
  | 'unauthorized_admin_request'
  | 'payment_verification_failure'
  | 'unexpected_entitlement_change'
  | 'backup_failure'
  | 'database_failure'
  | 'storage_failure'
  | 'scheduled_job_failure'
  | 'critical_app_error'
  | 'payment_webhook_failure';

export interface SecurityAlertRecord {
  id: string;
  dedupKey: string;
  category: SecurityAlertCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  summary: string;
  occurrenceCount: number;
  status: 'open' | 'acknowledged' | 'resolved';
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface ApplicationErrorLogRecord {
  id: string;
  requestId?: string;
  source:
    | 'api'
    | 'database'
    | 'auth'
    | 'payment'
    | 'webhook'
    | 'pdf_delivery'
    | 'exam'
    | 'cron'
    | 'backup'
    | 'deployment'
    | 'csp_report';
  severity: 'warning' | 'error' | 'critical';
  routePath?: string;
  errorCode?: string;
  message: string;
  redactedContext: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  backupType:
    | 'database_snapshot'
    | 'database_manual_export'
    | 'file_manifest'
    | 'pre_restore_checkpoint'
    | 'provider_time_travel';
  provider: string;
  status: 'completed' | 'failed' | 'requires_manual_cli' | 'verified';
  storageRef?: string;
  isEncrypted: boolean;
  integritySha256?: string;
  sizeBytes: number;
  recordCounts: Record<string, number>;
  dbSchemaVersion: string;
  retentionUntil: string;
  notes: string;
  triggeredBy: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface BackupManifestEntry {
  fileId: string;
  relativePath: string;
  category: 'paid_pdf' | 'sample_pdf' | 'public_media' | 'support_attachment' | 'other';
  sizeBytes: number;
  sha256: string;
  modifiedAt: string;
}

export interface BackupManifestRecord {
  id: string;
  backupId: string;
  totalFiles: number;
  totalBytes: number;
  manifestSha256: string;
  entries: BackupManifestEntry[];
  storageBucket: string;
  notes: string;
  createdAt: string;
}

export interface RecoveryHistoryRecord {
  id: string;
  backupId?: string;
  environment: 'isolated_staging' | 'local_verification' | 'production_manual_runbook';
  status: 'planned' | 'dry_run_passed' | 'completed' | 'failed' | 'aborted';
  preRestoreBackupId?: string;
  reauthenticatedWith2fa: boolean;
  initiatedBy: string;
  confirmationPhrase?: string;
  summary: string;
  createdAt: string;
}

export interface DeploymentRecord {
  id: string;
  appVersion: string;
  gitCommit?: string;
  branch: string;
  environment: 'preview' | 'staging' | 'production';
  workerName: string;
  migrationVersion: string;
  status: 'deployed' | 'verified' | 'rolled_back' | 'failed';
  notes: string;
  deployedBy: string;
  createdAt: string;
}

export interface AdminSessionRecord {
  id: string;
  adminEmail: string;
  tokenHash: string;
  deviceLabel: string;
  browserLabel: string;
  ipMasked: string;
  approxLocation: string;
  securityStatus: 'active' | 'revoked' | 'expired';
  twoFactorVerified: boolean;
  reauthenticatedAt?: string;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export const APP_VERSION = '1.9.0-phase9';
export const CURRENT_MIGRATION_VERSION = '0015_phase9_security_backup_dr.sql';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function buildOtpAuthUri(accountEmail: string, base32Secret: string, issuer = 'NETDigital'): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${base32Secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function formatManualTotpKey(base32Secret: string): string {
  return base32Secret.replace(/(.{4})/g, '$1 ').trim();
}

export function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Pure Web-Crypto RFC 6238 HOTP/TOTP code generator (works in both Node >=20 and Cloudflare Workers).
 */
export async function generateTotpCodeForStep(base32Secret: string, step: number): Promise<string> {
  const keyBytes = base32Decode(base32Secret);
  const msg = new Uint8Array(8);
  let counter = BigInt(step);
  for (let i = 7; i >= 0; i--) {
    msg[i] = Number(counter & 0xffn);
    counter >>= 8n;
  }
  const keyBuffer = keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer;
  const cryptoKey = await crypto.subtle.importKey('raw', keyBuffer, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, msg));
  const offset = sig[sig.length - 1] & 0x0f;
  const binCode =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

/**
 * Verifies a 6-digit TOTP token with ±1 step clock skew tolerance AND replay protection.
 */
export async function verifyTotpToken(
  base32Secret: string,
  submittedCode: string,
  lastUsedStep: number | null | undefined,
  nowMs = Date.now()
): Promise<{ valid: boolean; matchedStep?: number; replayed?: boolean }> {
  const clean = (submittedCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return { valid: false };
  const currentStep = Math.floor(nowMs / 30_000);
  for (const delta of [0, -1, 1]) {
    const candidateStep = currentStep + delta;
    const expected = await generateTotpCodeForStep(base32Secret, candidateStep);
    if (timingSafeEqualAscii(expected, clean)) {
      if (typeof lastUsedStep === 'number' && candidateStep <= lastUsedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, matchedStep: candidateStep };
    }
  }
  return { valid: false };
}

export function computeProgressiveDelayMs(failedAttempts: number, maxFailedLogins = 5): {
  delayMs: number;
  shouldLock: boolean;
} {
  if (failedAttempts <= 1) return { delayMs: 0, shouldLock: false };
  if (failedAttempts >= maxFailedLogins) {
    return { delayMs: 15_000, shouldLock: true };
  }
  return { delayMs: Math.min(8_000, Math.pow(2, failedAttempts - 1) * 500), shouldLock: false };
}

const REDACT_KEYS = /(password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|webhook[-_]?secret|card|cvv|upi[-_]?pin|pan|aadhaar|totp|recovery[-_]?code|session)/i;
const SENSITIVE_TEXT_PATTERNS = [
  /sk_(live|test)_[A-Za-z0-9]+/g,
  /rzp_(live|test)_[A-Za-z0-9]+/g,
  /ghp_[A-Za-z0-9]+/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
];

export function redactTextSecrets(text: string): string {
  let out = String(text || '').slice(0, 600);
  for (const rx of SENSITIVE_TEXT_PATTERNS) {
    out = out.replace(rx, '[REDACTED]');
  }
  return out;
}

export function redactSensitiveObject(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (REDACT_KEYS.test(k)) {
      out[k.slice(0, 40)] = '[REDACTED]';
      continue;
    }
    if (typeof v === 'number' && Number.isFinite(v)) out[k.slice(0, 40)] = v;
    else if (typeof v === 'boolean') out[k.slice(0, 40)] = v;
    else if (typeof v === 'string') out[k.slice(0, 40)] = redactTextSecrets(v).slice(0, 200);
  }
  return out;
}

export function isOriginAllowedForCors(origin: string | undefined, requestHost: string | undefined): boolean {
  if (!origin) return true; // Same-origin non-CORS or server-to-server webhook
  try {
    const u = new URL(origin);
    if (requestHost && u.host.toLowerCase() === requestHost.toLowerCase()) return true;
    const allowlist = [
      'https://shop.netoday.in',
      'https://store.netoday.in',
      'https://netdigi.ai.studio',
    ];
    if (allowlist.includes(u.origin)) return true;
    if (u.hostname.endsWith('.run.app') || u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function buildCspPolicy(isPreview: boolean): string {
  const frameAncestors = isPreview
    ? "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.run.app"
    : "frame-ancestors 'self'";
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://challenges.cloudflare.com https://apis.google.com https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://challenges.cloudflare.com https://*.googleapis.com https://*.firebaseio.com https://*.supabase.co",
    "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com https://*.firebaseapp.com",
    "object-src 'none'",
    "base-uri 'self'",
    frameAncestors,
  ].join('; ');
}

export async function verifyTurnstileToken(
  secretKey: string | undefined,
  token: string | undefined,
  remoteIp?: string
): Promise<{ ok: boolean; skipped: boolean; reason?: string }> {
  const key = (secretKey || '').trim();
  if (!key) {
    return { ok: true, skipped: true, reason: 'TURNSTILE_SECRET_KEY not configured; challenge not enforced yet.' };
  }
  if (!token || !token.trim()) {
    return { ok: false, skipped: false, reason: 'Missing Turnstile verification token.' };
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', key);
    form.set('response', token.trim());
    if (remoteIp) form.set('remoteip', remoteIp);
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const data = (await resp.json().catch(() => ({}))) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) return { ok: true, skipped: false };
    return { ok: false, skipped: false, reason: (data['error-codes'] || ['verification_failed']).join(', ') };
  } catch (err) {
    return { ok: false, skipped: false, reason: err instanceof Error ? err.message : 'Turnstile network error' };
  }
}

export interface CloudflareSecurityChecklistItem {
  id: string;
  title: string;
  layer: 'application' | 'cloudflare_dashboard_manual';
  freeTierAvailable: boolean;
  statusNote: string;
  instructions: string;
}

export const CLOUDFLARE_SECURITY_CHECKLIST: CloudflareSecurityChecklistItem[] = [
  {
    id: 'cf-headers',
    title: 'HTTP Security Headers & CSP',
    layer: 'application',
    freeTierAvailable: true,
    statusNote: 'Active in Express & Cloudflare Worker (CSP starts in Report-Only to protect Razorpay checkout).',
    instructions: 'Review CSP violation reports before switching CSP Mode from report_only to enforce.',
  },
  {
    id: 'cf-turnstile',
    title: 'Cloudflare Turnstile (Bot Verification)',
    layer: 'application',
    freeTierAvailable: true,
    statusNote: 'Server-side verifier ready; never applied to Razorpay webhooks.',
    instructions: 'Create a Turnstile widget in Cloudflare Dashboard, set PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY via Wrangler secrets.',
  },
  {
    id: 'cf-https',
    title: 'HTTPS Enforcement & Always Use HTTPS',
    layer: 'cloudflare_dashboard_manual',
    freeTierAvailable: true,
    statusNote: 'Requires manual confirmation in Cloudflare SSL/TLS settings.',
    instructions: 'Cloudflare Dashboard -> SSL/TLS -> Edge Certificates -> Enable "Always Use HTTPS" and TLS 1.2+.',
  },
  {
    id: 'cf-waf',
    title: 'WAF Custom Rules & Managed Rules',
    layer: 'cloudflare_dashboard_manual',
    freeTierAvailable: true,
    statusNote: 'Free plan provides limited custom WAF rules; full Managed Rulesets may require Pro+.',
    instructions: 'Cloudflare Dashboard -> Security -> WAF -> Add rules protecting /api/admin/* and login endpoints while excluding /api/webhooks/razorpay.',
  },
  {
    id: 'cf-ddos',
    title: 'DDoS Protection',
    layer: 'cloudflare_dashboard_manual',
    freeTierAvailable: true,
    statusNote: 'Automatic baseline L3/L4/L7 DDoS protection on proxied Cloudflare DNS records.',
    instructions: 'Ensure shop.netoday.in DNS record is Proxied (orange cloud) in Cloudflare.',
  },
  {
    id: 'cf-ratelimit',
    title: 'Edge Rate Limiting Rules',
    layer: 'cloudflare_dashboard_manual',
    freeTierAvailable: true,
    statusNote: 'Application rate limiting is active; Cloudflare edge rate limiting adds extra protection.',
    instructions: 'Cloudflare Dashboard -> Security -> WAF -> Rate limiting rules (exempt /api/webhooks/razorpay).',
  },
];

export const SECRET_INVENTORY_NAMES = [
  { key: 'SUPABASE_URL', purpose: 'Production PostgreSQL/Auth API endpoint', rotateGuide: 'Update in Cloudflare Worker Secrets and redeploy.' },
  { key: 'SUPABASE_SERVICE_ROLE_KEY', purpose: 'Server-only privileged DB/Storage access', rotateGuide: 'Rotate in Supabase Dashboard -> API Keys, then run `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`.' },
  { key: 'RAZORPAY_KEY_ID', purpose: 'Razorpay checkout key ID', rotateGuide: 'Regenerate in Razorpay Dashboard -> API Keys.' },
  { key: 'RAZORPAY_KEY_SECRET', purpose: 'Razorpay server-side order/signature secret', rotateGuide: 'Regenerate in Razorpay Dashboard, run `npx wrangler secret put RAZORPAY_KEY_SECRET`.' },
  { key: 'RAZORPAY_WEBHOOK_SECRET', purpose: 'HMAC-SHA256 webhook signature verifier', rotateGuide: 'Update simultaneously in Razorpay Webhook settings and Wrangler secret.' },
  { key: 'ADMIN_2FA_ENCRYPTION_KEY', purpose: 'AES-256-GCM key encrypting TOTP secrets at rest', rotateGuide: 'Keep backed up securely; changing it requires re-enrolling admin TOTP devices.' },
  { key: 'TURNSTILE_SECRET_KEY', purpose: 'Cloudflare Turnstile server-side verification', rotateGuide: 'Rotate in Cloudflare Turnstile dashboard and update Wrangler secret.' },
  { key: 'RESEND_API_KEY', purpose: 'Transactional & security alert email provider', rotateGuide: 'Create a new key in Resend, update Wrangler secret, revoke old key.' },
  { key: 'CRON_SECRET', purpose: 'Protects manual scheduled-job trigger endpoint', rotateGuide: 'Generate 32 random bytes and update `npx wrangler secret put CRON_SECRET`.' },
];
