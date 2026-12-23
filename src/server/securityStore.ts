import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  CURRENT_MIGRATION_VERSION,
  redactSensitiveObject,
  redactTextSecrets,
  type AdminSecuritySettings,
  type AdminSessionRecord,
  type ApplicationErrorLogRecord,
  type BackupManifestEntry,
  type BackupManifestRecord,
  type BackupRecord,
  type DeploymentRecord,
  type MaintenanceSettings,
  type RecoveryHistoryRecord,
  type SecurityAlertCategory,
  type SecurityAlertRecord,
} from '../shared/securityHardening.ts';

export interface StoredAdminTwoFactor {
  adminEmail: string;
  issuer: string;
  encryptedSecret: string;
  secretIv: string;
  secretTag: string;
  isEnabled: boolean;
  verifiedAt?: string;
  lastUsedStep: number | null;
  lastVerifiedAt?: string;
  updatedAt: string;
}

export interface StoredRecoveryCode {
  id: string;
  adminEmail: string;
  codeHash: string; // scrypt salt:hash
  usedAt?: string;
  createdAt: string;
}

export interface StoredLoginAttempt {
  emailHash: string;
  ipHash: string;
  failedCount: number;
  lockedUntil?: string;
  lastAttemptAt: string;
}

export interface StoredSecurityEvent {
  id: string;
  requestId?: string;
  eventType: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  actorEmail?: string;
  routePath?: string;
  statusCode?: number;
  details: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface SecurityDrState {
  version: number;
  settings: AdminSecuritySettings;
  maintenance: MaintenanceSettings;
  twoFactorByEmail: Record<string, StoredAdminTwoFactor>;
  recoveryCodes: StoredRecoveryCode[];
  adminSessions: AdminSessionRecord[];
  loginAttempts: StoredLoginAttempt[];
  securityEvents: StoredSecurityEvent[];
  securityAlerts: SecurityAlertRecord[];
  errorLogs: ApplicationErrorLogRecord[];
  backups: BackupRecord[];
  manifests: BackupManifestRecord[];
  recoveryHistory: RecoveryHistoryRecord[];
  deployments: DeploymentRecord[];
  blockedRequestsCount: number;
  updatedAt: string;
}

const PRIVATE_DIR = path.join(process.cwd(), 'private_uploads');
export const SECURITY_STATE_FILE = path.join(PRIVATE_DIR, 'security_dr_state.json');
export const BACKUPS_DIR = path.join(PRIVATE_DIR, 'backups');

// In-memory fallback key for preview only (never written to disk or committed).
const EPHEMERAL_PREVIEW_KEY = crypto.randomBytes(32);

export function isEncryptionKeyConfigured(): boolean {
  return Boolean((process.env.ADMIN_2FA_ENCRYPTION_KEY || '').trim().length >= 16);
}

function getEncryptionKey(): Buffer {
  const raw = (process.env.ADMIN_2FA_ENCRYPTION_KEY || '').trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return EPHEMERAL_PREVIEW_KEY;
}

export function encryptSensitiveString(plaintext: string): { ciphertext: string; iv: string; tag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

export function decryptSensitiveString(ciphertext: string, ivB64: string, tagB64: string): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(ivB64, 'base64')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function hashSecretScrypt(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(value, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifySecretScrypt(value: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(value, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(input: Buffer | string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function createDefaultSecurityState(): SecurityDrState {
  const now = new Date().toISOString();
  return {
    version: 1,
    settings: {
      enforceAdmin2fa: false,
      reauthMaxAgeMinutes: 15,
      sessionTtlHours: 12,
      maxFailedLogins: 5,
      lockoutMinutes: 15,
      turnstileEnabledLogin: false,
      turnstileEnabledRegister: false,
      turnstileEnabledPublicForms: false,
      cspMode: 'report_only',
      hstsEnabled: true,
      backupRetentionDays: 30,
      updatedBy: 'system',
      updatedAt: now,
    },
    maintenance: {
      storefrontMaintenance: false,
      disableRegistrations: false,
      disableNewPurchases: false,
      pauseMarketingAutomation: false,
      pauseScheduledPublishing: false,
      restrictDownloads: false,
      maintenanceMessage: 'NETDigital is undergoing scheduled maintenance. Existing orders and payment webhooks continue safely.',
      keepWebhooksActive: true,
      keepAdminActive: true,
      updatedBy: 'system',
      updatedAt: now,
    },
    twoFactorByEmail: {},
    recoveryCodes: [],
    adminSessions: [],
    loginAttempts: [],
    securityEvents: [],
    securityAlerts: [],
    errorLogs: [],
    backups: [],
    manifests: [],
    recoveryHistory: [],
    deployments: [
      {
        id: 'dep-initial-phase9',
        appVersion: APP_VERSION,
        branch: 'main',
        environment: 'production',
        workerName: 'netstore',
        migrationVersion: CURRENT_MIGRATION_VERSION,
        status: 'verified',
        notes: 'Initial Phase 9 security & disaster recovery baseline.',
        deployedBy: 'system',
        createdAt: now,
      },
    ],
    blockedRequestsCount: 0,
    updatedAt: now,
  };
}

export function loadSecurityState(): SecurityDrState {
  try {
    if (!fs.existsSync(SECURITY_STATE_FILE)) return createDefaultSecurityState();
    const raw = fs.readFileSync(SECURITY_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SecurityDrState>;
    const defaults = createDefaultSecurityState();
    return {
      ...defaults,
      ...parsed,
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      maintenance: { ...defaults.maintenance, ...(parsed.maintenance || {}) },
      deployments: Array.isArray(parsed.deployments) && parsed.deployments.length > 0
        ? parsed.deployments
        : defaults.deployments,
    };
  } catch {
    return createDefaultSecurityState();
  }
}

export function saveSecurityState(state: SecurityDrState): void {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  const tmp = `${SECURITY_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, SECURITY_STATE_FILE);
}

export function appendSecurityEvent(
  state: SecurityDrState,
  event: Omit<StoredSecurityEvent, 'id' | 'createdAt' | 'details'> & { details?: unknown }
): StoredSecurityEvent {
  const rec: StoredSecurityEvent = {
    id: `sev-${crypto.randomUUID()}`,
    requestId: event.requestId,
    eventType: event.eventType,
    severity: event.severity,
    actorEmail: event.actorEmail,
    routePath: event.routePath,
    statusCode: event.statusCode,
    details: redactSensitiveObject(event.details),
    createdAt: new Date().toISOString(),
  };
  state.securityEvents.unshift(rec);
  if (state.securityEvents.length > 1000) state.securityEvents.length = 1000;
  return rec;
}

export function raiseOrDeduplicateAlert(
  state: SecurityDrState,
  params: {
    dedupKey: string;
    category: SecurityAlertCategory;
    severity: SecurityAlertRecord['severity'];
    title: string;
    summary: string;
  }
): SecurityAlertRecord {
  const now = new Date().toISOString();
  const existing = state.securityAlerts.find((a) => a.dedupKey === params.dedupKey && a.status !== 'resolved');
  if (existing) {
    existing.occurrenceCount += 1;
    existing.lastSeenAt = now;
    existing.summary = redactTextSecrets(params.summary);
    return existing;
  }
  const alert: SecurityAlertRecord = {
    id: `alrt-${crypto.randomUUID()}`,
    dedupKey: params.dedupKey,
    category: params.category,
    severity: params.severity,
    title: params.title.slice(0, 120),
    summary: redactTextSecrets(params.summary),
    occurrenceCount: 1,
    status: 'open',
    firstSeenAt: now,
    lastSeenAt: now,
  };
  state.securityAlerts.unshift(alert);
  if (state.securityAlerts.length > 500) state.securityAlerts.length = 500;
  return alert;
}

export function appendAppErrorLog(
  state: SecurityDrState,
  entry: Omit<ApplicationErrorLogRecord, 'id' | 'createdAt' | 'redactedContext' | 'message'> & {
    message: string;
    context?: unknown;
  }
): ApplicationErrorLogRecord {
  const rec: ApplicationErrorLogRecord = {
    id: `err-${crypto.randomUUID()}`,
    requestId: entry.requestId,
    source: entry.source,
    severity: entry.severity,
    routePath: entry.routePath,
    errorCode: entry.errorCode,
    message: redactTextSecrets(entry.message),
    redactedContext: redactSensitiveObject(entry.context),
    createdAt: new Date().toISOString(),
  };
  state.errorLogs.unshift(rec);
  if (state.errorLogs.length > 1000) state.errorLogs.length = 1000;
  return rec;
}

function walkFilesConfined(baseDir: string, rootLabel: string, skipDirNames: Set<string>, out: BackupManifestEntry[]): void {
  if (!fs.existsSync(baseDir)) return;
  const resolvedBase = path.resolve(baseDir);
  const stack = [resolvedBase];
  while (stack.length > 0 && out.length < 500) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (skipDirNames.has(ent.name)) continue;
      const full = path.resolve(cur, ent.name);
      if (!full.startsWith(resolvedBase + path.sep)) continue;
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile()) {
        try {
          const stat = fs.statSync(full);
          const buf = fs.readFileSync(full);
          const rel = `${rootLabel}/${path.relative(resolvedBase, full).replace(/\\/g, '/')}`;
          const lower = rel.toLowerCase();
          const category: BackupManifestEntry['category'] = lower.includes('sample')
            ? 'sample_pdf'
            : lower.endsWith('.pdf')
              ? 'paid_pdf'
              : lower.includes('support')
                ? 'support_attachment'
                : lower.startsWith('public/')
                  ? 'public_media'
                  : 'other';
          out.push({
            fileId: sha256Hex(rel).slice(0, 16),
            relativePath: rel,
            category,
            sizeBytes: stat.size,
            sha256: sha256Hex(buf),
            modifiedAt: stat.mtime.toISOString(),
          });
        } catch {
          // Skip unreadable files
        }
      }
    }
  }
}

export function buildRealFileManifest(backupId: string): BackupManifestRecord {
  const entries: BackupManifestEntry[] = [];
  walkFilesConfined(PRIVATE_DIR, 'private_uploads', new Set(['backups']), entries);
  walkFilesConfined(path.join(process.cwd(), 'public', 'media'), 'public/media', new Set(), entries);
  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
  const manifestSha256 = sha256Hex(JSON.stringify(entries));
  return {
    id: `man-${crypto.randomUUID()}`,
    backupId,
    totalFiles: entries.length,
    totalBytes,
    manifestSha256,
    entries,
    storageBucket: process.env.SUPABASE_PRIVATE_BUCKET || 'paid-pdfs',
    notes: 'Local filesystem integrity manifest generated for available files. Remote Supabase/R2 bucket objects must be backed up separately via provider APIs or rclone/CLI.',
    createdAt: new Date().toISOString(),
  };
}
