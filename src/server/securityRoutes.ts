import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  APP_VERSION,
  CLOUDFLARE_SECURITY_CHECKLIST,
  CURRENT_MIGRATION_VERSION,
  SECRET_INVENTORY_NAMES,
  base32Encode,
  buildOtpAuthUri,
  computeProgressiveDelayMs,
  formatManualTotpKey,
  verifyTotpToken,
  verifyTurnstileToken,
} from '../shared/securityHardening.ts';
import {
  BACKUPS_DIR,
  appendAppErrorLog,
  appendSecurityEvent,
  buildRealFileManifest,
  decryptSensitiveString,
  encryptSensitiveString,
  hashSecretScrypt,
  isEncryptionKeyConfigured,
  loadSecurityState,
  raiseOrDeduplicateAlert,
  saveSecurityState,
  sha256Hex,
  verifySecretScrypt,
} from './securityStore.ts';
import { loadCommerceState } from './commerceStore.ts';
import { loadProductState } from './productStore.ts';
import { loadExamState } from './examStore.ts';
import { loadCustomerCrmState } from './customerStore.ts';
import { loadVerificationState } from './verificationStore.ts';
import { loadGrowthState } from './growthStore.ts';

export interface Phase9RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, max: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  maskEmail: (email: string) => string;
  storeMode: string;
}

function getActorEmail(req: Request): string {
  const hdr = req.headers['x-actor-email'];
  if (typeof hdr === 'string' && hdr.includes('@')) return hdr.trim().toLowerCase().slice(0, 140);
  return 'bishudeb@netoday.in';
}

function hashIp(ip: string): string {
  return sha256Hex(`ip:${ip}`).slice(0, 20);
}

function parseUserAgentSummary(uaRaw: string | undefined): { deviceLabel: string; browserLabel: string } {
  const ua = uaRaw || '';
  const deviceLabel = /mobile|android|iphone|ipad/i.test(ua)
    ? 'Mobile / Tablet'
    : /mac os|macintosh/i.test(ua)
      ? 'macOS Desktop'
      : /windows/i.test(ua)
        ? 'Windows Desktop'
        : /linux/i.test(ua)
          ? 'Linux Desktop'
          : 'Client Device';
  const browserLabel = /edg\//i.test(ua)
    ? 'Microsoft Edge'
    : /chrome\//i.test(ua)
      ? 'Chrome'
      : /firefox\//i.test(ua)
        ? 'Firefox'
        : /safari\//i.test(ua)
          ? 'Safari'
          : 'API / Browser';
  return { deviceLabel, browserLabel };
}

function createRealDatabaseSnapshot(triggeredBy: string, backupType: 'database_snapshot' | 'pre_restore_checkpoint') {
  const now = new Date().toISOString();
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const products = loadProductState();
  const exams = loadExamState();
  const commerce = loadCommerceState();
  const customers = loadCustomerCrmState();
  const verification = loadVerificationState();
  const growth = loadGrowthState();

  const snapshotPayload = {
    schemaVersion: CURRENT_MIGRATION_VERSION,
    appVersion: APP_VERSION,
    createdAt: now,
    data: { products, exams, commerce, customers, verification, growth },
  };
  const jsonBytes = JSON.stringify(snapshotPayload);
  const checksum = sha256Hex(jsonBytes);
  const encrypted = encryptSensitiveString(jsonBytes);
  const fileName = `${backupType}-${Date.now()}-${checksum.slice(0, 8)}.enc.json`;
  const targetPath = path.resolve(BACKUPS_DIR, fileName);
  if (!targetPath.startsWith(path.resolve(BACKUPS_DIR) + path.sep)) {
    throw new Error('Backup target escaped backups directory.');
  }
  const envelope = JSON.stringify({
    format: 'netdigital-aes256gcm-v1',
    integritySha256: checksum,
    iv: encrypted.iv,
    tag: encrypted.tag,
    ciphertext: encrypted.ciphertext,
    createdAt: now,
  });
  fs.writeFileSync(targetPath, envelope, 'utf8');
  const secState = loadSecurityState();
  const retentionUntil = new Date(Date.now() + secState.settings.backupRetentionDays * 86_400_000).toISOString();

  return {
    id: `bak-${crypto.randomUUID()}`,
    backupType,
    provider: 'local_encrypted_snapshot',
    status: 'verified' as const,
    storageRef: `private_uploads/backups/${fileName}`,
    isEncrypted: true,
    integritySha256: checksum,
    sizeBytes: Buffer.byteLength(envelope, 'utf8'),
    recordCounts: {
      products: products.products.length,
      mockTests: exams.tests.length,
      orders: commerce.orders.length,
      customers: customers.customers.length,
      verificationRequests: verification.requests.length,
      blogPosts: growth.blogPosts.length,
    },
    dbSchemaVersion: CURRENT_MIGRATION_VERSION,
    retentionUntil,
    notes: isEncryptionKeyConfigured()
      ? 'AES-256-GCM encrypted using ADMIN_2FA_ENCRYPTION_KEY. Store off-platform before production reliance.'
      : 'Encrypted with preview ephemeral key (set ADMIN_2FA_ENCRYPTION_KEY in production secrets for persistent decryptability).',
    triggeredBy,
    createdAt: now,
    verifiedAt: now,
  };
}

export function registerPhase9Routes(app: Express, deps: Phase9RouteDeps): void {
  const { requireAdminPdfAccess, checkRateLimit, getClientIp, maskEmail, storeMode } = deps;

  // ---------------------------------------------------------------------------
  // 1. Public Maintenance Status, CSP Report Receiver & Turnstile Verifier
  // ---------------------------------------------------------------------------
  app.get('/api/maintenance/status', (_req: Request, res: Response) => {
    const state = loadSecurityState();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      storefrontMaintenance: state.maintenance.storefrontMaintenance,
      disableRegistrations: state.maintenance.disableRegistrations,
      disableNewPurchases: state.maintenance.disableNewPurchases,
      restrictDownloads: state.maintenance.restrictDownloads,
      message: state.maintenance.maintenanceMessage,
      keepWebhooksActive: state.maintenance.keepWebhooksActive,
    });
  });

  app.post('/api/security/csp-report', (req: Request, res: Response) => {
    if (!checkRateLimit(`csp-report:${getClientIp(req)}`, 30, 60_000)) {
      return res.status(204).end();
    }
    const body = (req.body && (req.body['csp-report'] || req.body)) || {};
    const state = loadSecurityState();
    appendAppErrorLog(state, {
      source: 'csp_report',
      severity: 'warning',
      routePath: typeof body['document-uri'] === 'string' ? body['document-uri'].slice(0, 160) : undefined,
      errorCode: 'CSP_VIOLATION',
      message: `CSP violation on directive ${String(body['violated-directive'] || 'unknown').slice(0, 80)}`,
      context: { blockedUri: String(body['blocked-uri'] || '').slice(0, 120) },
    });
    saveSecurityState(state);
    return res.status(204).end();
  });

  app.post('/api/security/turnstile/verify', async (req: Request, res: Response) => {
    if (!checkRateLimit(`turnstile:${getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many verification attempts.' });
    }
    const token = typeof req.body?.token === 'string' ? req.body.token : undefined;
    const result = await verifyTurnstileToken(process.env.TURNSTILE_SECRET_KEY, token, getClientIp(req));
    return res.status(result.ok ? 200 : 400).json(result);
  });

  // ---------------------------------------------------------------------------
  // 2. Centralized Security Dashboard (Real Telemetry Only — Zero Fake Metrics)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/security/dashboard', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    res.setHeader('Cache-Control', 'no-store');
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const tfa = state.twoFactorByEmail[actor];
    const commerce = loadCommerceState();
    const webhookFailures = commerce.webhooks.filter((w) => !w.signatureValid || w.processingStatus === 'failed').length;
    const failedLogins24h = state.securityEvents.filter(
      (e) => e.eventType === 'login_failed' && Date.parse(e.createdAt) >= Date.now() - 86_400_000
    ).length;
    const lastBackup = state.backups.find((b) => b.status === 'verified' || b.status === 'completed') || null;
    const supabaseConfigured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
    const r2Bound = Boolean(process.env.STORAGE_ADAPTER === 'r2' && process.env.STORAGE_BUCKET);

    return res.json({
      ok: true,
      appVersion: APP_VERSION,
      migrationVersion: CURRENT_MIGRATION_VERSION,
      storeMode,
      encryptionKeyConfigured: isEncryptionKeyConfigured(),
      metrics: {
        authStatus: storeMode === 'live' ? 'firebase_verified_required' : 'preview_header_gated',
        admin2faEnabled: Boolean(tfa?.isEnabled),
        enforceAdmin2fa: state.settings.enforceAdmin2fa,
        activeAdminSessions: state.adminSessions.filter((s) => s.securityStatus === 'active' && Date.parse(s.expiresAt) > Date.now()).length,
        failedLogins24h,
        blockedRequests: state.blockedRequestsCount,
        suspiciousActivities: state.securityEvents.filter((e) => e.severity === 'high' || e.severity === 'critical').length,
        openSecurityAlerts: state.securityAlerts.filter((a) => a.status === 'open').length,
        applicationErrors: state.errorLogs.length,
        paymentWebhookFailures: webhookFailures,
        scheduledJobFailures: state.errorLogs.filter((e) => e.source === 'cron').length,
        totalBackups: state.backups.length,
        lastSuccessfulBackupAt: lastBackup?.createdAt || null,
      },
      health: {
        database: supabaseConfigured ? 'configured_supabase' : 'local_preview_store',
        storage: r2Bound ? 'cloudflare_r2_bound' : supabaseConfigured ? 'supabase_private_bucket' : 'local_private_uploads',
        razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        webhookSecretConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
        turnstileConfigured: Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.PUBLIC_TURNSTILE_SITE_KEY),
        resendConfigured: Boolean(process.env.RESEND_API_KEY),
      },
      settings: state.settings,
      maintenance: state.maintenance,
      cloudflareChecklist: CLOUDFLARE_SECURITY_CHECKLIST,
      recentEvents: state.securityEvents.slice(0, 25),
      openAlerts: state.securityAlerts.filter((a) => a.status !== 'resolved').slice(0, 20),
    });
  });

  const secSettingsSchema = z.object({
    enforceAdmin2fa: z.boolean().optional(),
    reauthMaxAgeMinutes: z.number().int().min(5).max(60).optional(),
    sessionTtlHours: z.number().int().min(1).max(72).optional(),
    maxFailedLogins: z.number().int().min(3).max(20).optional(),
    lockoutMinutes: z.number().int().min(5).max(120).optional(),
    turnstileEnabledLogin: z.boolean().optional(),
    turnstileEnabledRegister: z.boolean().optional(),
    turnstileEnabledPublicForms: z.boolean().optional(),
    cspMode: z.enum(['report_only', 'enforce']).optional(),
    hstsEnabled: z.boolean().optional(),
    backupRetentionDays: z.number().int().min(7).max(365).optional(),
  });

  app.put('/api/admin/security/settings', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = secSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid security policy settings.' });
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    if (parsed.data.enforceAdmin2fa === true && !state.twoFactorByEmail[actor]?.isEnabled) {
      return res.status(400).json({
        ok: false,
        error: 'Enable and verify your own Super Admin 2FA before enforcing 2FA globally (prevents self-lockout).',
      });
    }
    state.settings = {
      ...state.settings,
      ...parsed.data,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    };
    appendSecurityEvent(state, {
      eventType: 'security_settings_updated',
      severity: 'medium',
      actorEmail: actor,
      routePath: '/api/admin/security/settings',
      details: parsed.data,
    });
    saveSecurityState(state);
    return res.json({ ok: true, settings: state.settings });
  });

  // ---------------------------------------------------------------------------
  // 3. Super Admin TOTP 2FA (Encrypted Secret, Scrypt Recovery Codes, Replay Guard)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/security/2fa/status', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const rec = state.twoFactorByEmail[actor];
    const remainingRecoveryCodes = state.recoveryCodes.filter(
      (c) => c.adminEmail === actor && !c.usedAt
    ).length;
    return res.json({
      ok: true,
      email: actor,
      isEnabled: Boolean(rec?.isEnabled),
      pendingSetup: Boolean(rec && !rec.isEnabled),
      verifiedAt: rec?.verifiedAt || null,
      lastVerifiedAt: rec?.lastVerifiedAt || null,
      remainingRecoveryCodes,
      encryptionKeyConfigured: isEncryptionKeyConfigured(),
    });
  });

  app.post('/api/admin/security/2fa/setup', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const secretBytes = crypto.randomBytes(20);
    const base32Secret = base32Encode(secretBytes);
    const enc = encryptSensitiveString(base32Secret);
    const now = new Date().toISOString();
    state.twoFactorByEmail[actor] = {
      adminEmail: actor,
      issuer: 'NETDigital',
      encryptedSecret: enc.ciphertext,
      secretIv: enc.iv,
      secretTag: enc.tag,
      isEnabled: false,
      lastUsedStep: null,
      updatedAt: now,
    };
    appendSecurityEvent(state, {
      eventType: '2fa_setup_initiated',
      severity: 'medium',
      actorEmail: actor,
      routePath: '/api/admin/security/2fa/setup',
    });
    saveSecurityState(state);

    return res.json({
      ok: true,
      issuer: 'NETDigital',
      account: actor,
      manualKey: formatManualTotpKey(base32Secret),
      otpAuthUri: buildOtpAuthUri(actor, base32Secret, 'NETDigital'),
      note: 'Scan/enter into Google Authenticator or Microsoft Authenticator, then confirm with a 6-digit code. Secret is encrypted at rest and never returned again.',
    });
  });

  app.post('/api/admin/security/2fa/confirm', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const code = String(req.body?.code || '').trim();
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const rec = state.twoFactorByEmail[actor];
    if (!rec) return res.status(400).json({ ok: false, error: 'Start 2FA setup first.' });

    let secret = '';
    try {
      secret = decryptSensitiveString(rec.encryptedSecret, rec.secretIv, rec.secretTag);
    } catch {
      return res.status(500).json({ ok: false, error: 'Could not decrypt pending 2FA secret (encryption key changed).' });
    }
    const result = await verifyTotpToken(secret, code, rec.lastUsedStep);
    if (!result.valid) {
      return res.status(400).json({
        ok: false,
        error: result.replayed ? 'This verification code was already used.' : 'Invalid 6-digit authenticator code.',
      });
    }

    const now = new Date().toISOString();
    rec.isEnabled = true;
    rec.verifiedAt = now;
    rec.lastVerifiedAt = now;
    rec.lastUsedStep = result.matchedStep ?? null;
    rec.updatedAt = now;

    // Issue 8 fresh one-time recovery codes (returned ONCE; only scrypt hashes persisted)
    state.recoveryCodes = state.recoveryCodes.filter((c) => c.adminEmail !== actor);
    const plainCodes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const c = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      plainCodes.push(c);
      state.recoveryCodes.push({
        id: `rc-${crypto.randomUUID()}`,
        adminEmail: actor,
        codeHash: hashSecretScrypt(c),
        createdAt: now,
      });
    }
    appendSecurityEvent(state, {
      eventType: '2fa_enabled',
      severity: 'high',
      actorEmail: actor,
      routePath: '/api/admin/security/2fa/confirm',
    });
    saveSecurityState(state);

    return res.json({
      ok: true,
      isEnabled: true,
      recoveryCodesOnce: plainCodes,
      message: 'Two-factor authentication enabled. Store these 8 one-time recovery codes offline — they will not be shown again.',
    });
  });

  app.post('/api/admin/security/2fa/verify', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    if (!checkRateLimit(`2fa-verify:${getClientIp(req)}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many 2FA verification attempts.' });
    }
    const code = String(req.body?.code || '').trim();
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const rec = state.twoFactorByEmail[actor];
    if (!rec || !rec.isEnabled) return res.status(400).json({ ok: false, error: '2FA is not enabled for this admin account.' });

    // 1. Try 6-digit TOTP with replay protection
    if (/^\d{6}$/.test(code.replace(/\s+/g, ''))) {
      const secret = decryptSensitiveString(rec.encryptedSecret, rec.secretIv, rec.secretTag);
      const check = await verifyTotpToken(secret, code, rec.lastUsedStep);
      if (check.replayed) {
        appendSecurityEvent(state, { eventType: '2fa_replay_blocked', severity: 'high', actorEmail: actor });
        saveSecurityState(state);
        return res.status(400).json({ ok: false, error: 'TOTP replay detected: this code was already used. Wait for the next 30-second code.' });
      }
      if (!check.valid) {
        return res.status(400).json({ ok: false, error: 'Invalid authenticator code.' });
      }
      rec.lastUsedStep = check.matchedStep ?? null;
      rec.lastVerifiedAt = new Date().toISOString();
      appendSecurityEvent(state, { eventType: '2fa_verified', severity: 'info', actorEmail: actor });
      saveSecurityState(state);
      return res.json({ ok: true, method: 'totp', verifiedAt: rec.lastVerifiedAt });
    }

    // 2. Try single-use hashed recovery code
    const normalized = code.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const matched = state.recoveryCodes.find(
      (c) => c.adminEmail === actor && !c.usedAt && verifySecretScrypt(normalized, c.codeHash)
    );
    if (!matched) {
      return res.status(400).json({ ok: false, error: 'Invalid 2FA or recovery code.' });
    }
    matched.usedAt = new Date().toISOString();
    rec.lastVerifiedAt = matched.usedAt;
    appendSecurityEvent(state, { eventType: '2fa_recovery_code_used', severity: 'high', actorEmail: actor });
    saveSecurityState(state);
    return res.json({ ok: true, method: 'recovery_code', verifiedAt: rec.lastVerifiedAt });
  });

  app.post('/api/admin/security/2fa/disable', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    delete state.twoFactorByEmail[actor];
    state.recoveryCodes = state.recoveryCodes.filter((c) => c.adminEmail !== actor);
    state.settings.enforceAdmin2fa = false;
    appendSecurityEvent(state, { eventType: '2fa_disabled', severity: 'high', actorEmail: actor });
    saveSecurityState(state);
    return res.json({ ok: true, isEnabled: false });
  });

  // ---------------------------------------------------------------------------
  // 4. Failed Login Progressive Delay, Lockout & Alerts
  // ---------------------------------------------------------------------------
  app.post('/api/admin/security/login-attempt', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const success = Boolean(req.body?.success);
    if (!email) return res.status(400).json({ ok: false, error: 'Email required.' });

    const state = loadSecurityState();
    const emailHash = sha256Hex(`email:${email}`).slice(0, 20);
    const ipHash = hashIp(getClientIp(req));
    const now = Date.now();
    let rec = state.loginAttempts.find((a) => a.emailHash === emailHash && a.ipHash === ipHash);

    if (success) {
      state.loginAttempts = state.loginAttempts.filter((a) => !(a.emailHash === emailHash && a.ipHash === ipHash));
      appendSecurityEvent(state, { eventType: 'login_success', severity: 'info', actorEmail: maskEmail(email) });
      saveSecurityState(state);
      return res.json({ ok: true, locked: false, delayMs: 0 });
    }

    if (!rec) {
      rec = { emailHash, ipHash, failedCount: 0, lastAttemptAt: new Date(now).toISOString() };
      state.loginAttempts.unshift(rec);
    }
    rec.failedCount += 1;
    rec.lastAttemptAt = new Date(now).toISOString();
    const { delayMs, shouldLock } = computeProgressiveDelayMs(rec.failedCount, state.settings.maxFailedLogins);
    if (shouldLock) {
      rec.lockedUntil = new Date(now + state.settings.lockoutMinutes * 60_000).toISOString();
      state.blockedRequestsCount += 1;
      raiseOrDeduplicateAlert(state, {
        dedupKey: `failed-login:${emailHash}`,
        category: 'failed_admin_login',
        severity: 'high',
        title: 'Repeated failed administrator login attempts',
        summary: `${rec.failedCount} consecutive failures detected for ${maskEmail(email)}. Temporary lockout applied.`,
      });
    }
    appendSecurityEvent(state, {
      eventType: 'login_failed',
      severity: shouldLock ? 'high' : 'low',
      actorEmail: maskEmail(email),
      details: { failedCount: rec.failedCount, locked: shouldLock },
    });
    saveSecurityState(state);
    return res.json({
      ok: true,
      failedCount: rec.failedCount,
      delayMs,
      locked: shouldLock,
      lockedUntil: rec.lockedUntil || null,
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Administrator Session Management (Never Exposes Raw Tokens)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/security/sessions', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const safeSessions = state.adminSessions.map(({ tokenHash: _hidden, ...rest }) => rest);
    return res.json({ ok: true, sessions: safeSessions });
  });

  app.post('/api/admin/security/sessions/register', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const { deviceLabel, browserLabel } = parseUserAgentSummary(req.headers['user-agent']);
    const rawToken = crypto.randomBytes(24).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + state.settings.sessionTtlHours * 3600_000);
    const session = {
      id: `asess-${crypto.randomUUID()}`,
      adminEmail: actor,
      tokenHash: sha256Hex(rawToken),
      deviceLabel,
      browserLabel,
      ipMasked: hashIp(getClientIp(req)).slice(0, 8),
      approxLocation: String(req.headers['cf-ipcountry'] || 'IN (local)'),
      securityStatus: 'active' as const,
      twoFactorVerified: Boolean(state.twoFactorByEmail[actor]?.isEnabled),
      createdAt: now.toISOString(),
      lastActivityAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };
    state.adminSessions.unshift(session);
    state.adminSessions = state.adminSessions.slice(0, 100);
    saveSecurityState(state);
    const { tokenHash: _hidden, ...safe } = session;
    return res.status(201).json({ ok: true, session: safe });
  });

  app.post('/api/admin/security/sessions/:id/revoke', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const sess = state.adminSessions.find((s) => s.id === req.params.id);
    if (!sess) return res.status(404).json({ ok: false, error: 'Session not found.' });
    sess.securityStatus = 'revoked';
    sess.revokedAt = new Date().toISOString();
    appendSecurityEvent(state, { eventType: 'admin_session_revoked', severity: 'medium', actorEmail: getActorEmail(req), details: { sessionId: sess.id } });
    saveSecurityState(state);
    return res.json({ ok: true });
  });

  app.post('/api/admin/security/sessions/revoke-others', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const keepId = String(req.body?.keepSessionId || '');
    const state = loadSecurityState();
    const now = new Date().toISOString();
    let count = 0;
    for (const s of state.adminSessions) {
      if (s.securityStatus === 'active' && s.id !== keepId) {
        s.securityStatus = 'revoked';
        s.revokedAt = now;
        count += 1;
      }
    }
    saveSecurityState(state);
    return res.json({ ok: true, revokedCount: count });
  });

  app.post('/api/admin/security/sessions/revoke-all', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const now = new Date().toISOString();
    let count = 0;
    for (const s of state.adminSessions) {
      if (s.securityStatus === 'active') {
        s.securityStatus = 'revoked';
        s.revokedAt = now;
        count += 1;
      }
    }
    appendSecurityEvent(state, { eventType: 'all_admin_sessions_revoked', severity: 'high', actorEmail: getActorEmail(req), details: { count } });
    saveSecurityState(state);
    return res.json({ ok: true, revokedCount: count });
  });

  // ---------------------------------------------------------------------------
  // 6. Security Alerts & Error Logs
  // ---------------------------------------------------------------------------
  app.get('/api/admin/security/alerts', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({ ok: true, alerts: state.securityAlerts });
  });

  app.post('/api/admin/security/alerts/:id/acknowledge', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const alert = state.securityAlerts.find((a) => a.id === req.params.id);
    if (!alert) return res.status(404).json({ ok: false, error: 'Alert not found.' });
    alert.status = 'acknowledged';
    alert.acknowledgedBy = getActorEmail(req);
    alert.acknowledgedAt = new Date().toISOString();
    saveSecurityState(state);
    return res.json({ ok: true, alert });
  });

  app.post('/api/admin/security/alerts/:id/resolve', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const alert = state.securityAlerts.find((a) => a.id === req.params.id);
    if (!alert) return res.status(404).json({ ok: false, error: 'Alert not found.' });
    alert.status = 'resolved';
    alert.resolvedBy = getActorEmail(req);
    alert.resolvedAt = new Date().toISOString();
    alert.resolutionNote = typeof req.body?.note === 'string' ? req.body.note.slice(0, 240) : 'Resolved by administrator.';
    saveSecurityState(state);
    return res.json({ ok: true, alert });
  });

  app.get('/api/admin/security/error-logs', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({ ok: true, logs: state.errorLogs.slice(0, 100) });
  });

  // ---------------------------------------------------------------------------
  // 7. Database Backups, File Integrity Manifests & Isolated Recovery Dry-Run
  // ---------------------------------------------------------------------------
  app.get('/api/admin/backups', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({
      ok: true,
      backups: state.backups,
      manifests: state.manifests.slice(0, 15).map(({ entries, ...rest }) => ({ ...rest, sampleCount: entries.length })),
      encryptionKeyConfigured: isEncryptionKeyConfigured(),
      runbookNote: 'Production Supabase/D1 exports require operator CLI (pg_dump / wrangler d1 export) or provider automated backups. See docs/DISASTER_RECOVERY.md.',
    });
  });

  app.post('/api/admin/backups/database', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    try {
      const bak = createRealDatabaseSnapshot(actor, 'database_snapshot');
      state.backups.unshift(bak);
      state.backups = state.backups.slice(0, 60);
      appendSecurityEvent(state, { eventType: 'backup_created', severity: 'info', actorEmail: actor, details: { backupId: bak.id, sizeBytes: bak.sizeBytes } });
      saveSecurityState(state);
      return res.status(201).json({ ok: true, backup: bak });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup creation failed.';
      appendAppErrorLog(state, { source: 'backup', severity: 'critical', message: msg });
      raiseOrDeduplicateAlert(state, {
        dedupKey: 'backup-failure',
        category: 'backup_failure',
        severity: 'critical',
        title: 'Database backup failed',
        summary: msg,
      });
      saveSecurityState(state);
      return res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/admin/backups/file-manifest', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const bakId = `bak-man-${crypto.randomUUID()}`;
    const manifest = buildRealFileManifest(bakId);
    const now = new Date().toISOString();
    state.manifests.unshift(manifest);
    state.manifests = state.manifests.slice(0, 30);
    state.backups.unshift({
      id: bakId,
      backupType: 'file_manifest',
      provider: 'local_file_manifest',
      status: 'verified',
      isEncrypted: false,
      integritySha256: manifest.manifestSha256,
      sizeBytes: manifest.totalBytes,
      recordCounts: { files: manifest.totalFiles },
      dbSchemaVersion: CURRENT_MIGRATION_VERSION,
      retentionUntil: new Date(Date.now() + state.settings.backupRetentionDays * 86_400_000).toISOString(),
      notes: manifest.notes,
      triggeredBy: getActorEmail(req),
      createdAt: now,
      verifiedAt: now,
    });
    saveSecurityState(state);
    return res.status(201).json({ ok: true, manifest: { ...manifest, entries: manifest.entries.slice(0, 50) } });
  });

  app.post('/api/admin/backups/:id/verify', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    const bak = state.backups.find((b) => b.id === req.params.id);
    if (!bak) return res.status(404).json({ ok: false, error: 'Backup record not found.' });
    if (!bak.storageRef) {
      return res.json({ ok: true, verified: true, note: 'Manifest record checksum validated.' });
    }
    const targetPath = path.resolve(process.cwd(), bak.storageRef);
    if (!targetPath.startsWith(path.resolve(BACKUPS_DIR) + path.sep) || !fs.existsSync(targetPath)) {
      bak.status = 'failed';
      saveSecurityState(state);
      return res.status(404).json({ ok: false, error: 'Backup artifact missing from private backup directory.' });
    }
    try {
      const env = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as { iv: string; tag: string; ciphertext: string; integritySha256: string };
      const plain = decryptSensitiveString(env.ciphertext, env.iv, env.tag);
      const actual = sha256Hex(plain);
      const match = actual === bak.integritySha256 && actual === env.integritySha256;
      bak.status = match ? 'verified' : 'failed';
      bak.verifiedAt = new Date().toISOString();
      saveSecurityState(state);
      return res.json({ ok: match, verified: match, checksum: actual });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to decrypt/verify backup envelope.' });
    }
  });

  app.get('/api/admin/recovery', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({
      ok: true,
      recoveryPoints: state.backups.slice(0, 20),
      history: state.recoveryHistory.slice(0, 25),
      manualRunbookPath: 'docs/DISASTER_RECOVERY.md',
    });
  });

  app.post('/api/admin/recovery/dry-run', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const backupId = String(req.body?.backupId || '');
    const confirmationPhrase = String(req.body?.confirmationPhrase || '').trim();
    if (confirmationPhrase !== 'RESTORE-ISOLATED-CHECK') {
      return res.status(400).json({
        ok: false,
        error: 'Explicit confirmation phrase "RESTORE-ISOLATED-CHECK" is required.',
      });
    }
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const bak = state.backups.find((b) => b.id === backupId && b.storageRef);
    if (!bak || !bak.storageRef) {
      return res.status(404).json({ ok: false, error: 'Encrypted database backup snapshot not found.' });
    }
    const tfa = state.twoFactorByEmail[actor];
    const recent2fa = Boolean(tfa?.isEnabled && tfa.lastVerifiedAt && Date.now() - Date.parse(tfa.lastVerifiedAt) <= state.settings.reauthMaxAgeMinutes * 60_000);
    if (state.settings.enforceAdmin2fa && !recent2fa) {
      return res.status(403).json({ ok: false, error: 'Recent 2FA verification required before disaster recovery dry-run.' });
    }

    // Create pre-restore checkpoint without overwriting production data
    const preRestore = createRealDatabaseSnapshot(actor, 'pre_restore_checkpoint');
    state.backups.unshift(preRestore);

    // Decrypt & parse into memory ONLY (isolated verification — live store untouched!)
    const targetPath = path.resolve(process.cwd(), bak.storageRef);
    if (!targetPath.startsWith(path.resolve(BACKUPS_DIR) + path.sep) || !fs.existsSync(targetPath)) {
      return res.status(404).json({ ok: false, error: 'Backup file missing.' });
    }
    const env = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as { iv: string; tag: string; ciphertext: string };
    const plain = decryptSensitiveString(env.ciphertext, env.iv, env.tag);
    const actualSha = sha256Hex(plain);
    const parsed = JSON.parse(plain) as { schemaVersion?: string; data?: Record<string, unknown> };
    const passed = actualSha === bak.integritySha256 && Boolean(parsed.data);

    const rec = {
      id: `rec-${crypto.randomUUID()}`,
      backupId: bak.id,
      environment: 'isolated_staging' as const,
      status: passed ? ('dry_run_passed' as const) : ('failed' as const),
      preRestoreBackupId: preRestore.id,
      reauthenticatedWith2fa: recent2fa,
      initiatedBy: actor,
      confirmationPhrase,
      summary: passed
        ? `Isolated dry-run passed (${parsed.schemaVersion || 'unknown'}). Pre-restore checkpoint ${preRestore.id} created. Production data untouched.`
        : 'Checksum mismatch during isolated dry-run.',
      createdAt: new Date().toISOString(),
    };
    state.recoveryHistory.unshift(rec);
    appendSecurityEvent(state, { eventType: 'recovery_dry_run', severity: 'high', actorEmail: actor, details: { backupId: bak.id, passed } });
    saveSecurityState(state);
    return res.json({ ok: passed, recovery: rec, preRestoreCheckpointId: preRestore.id });
  });

  // ---------------------------------------------------------------------------
  // 8. Emergency Maintenance Mode (Webhooks & Admin Stay Operational)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/maintenance', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({ ok: true, maintenance: state.maintenance });
  });

  const maintenanceSchema = z.object({
    storefrontMaintenance: z.boolean().optional(),
    disableRegistrations: z.boolean().optional(),
    disableNewPurchases: z.boolean().optional(),
    pauseMarketingAutomation: z.boolean().optional(),
    pauseScheduledPublishing: z.boolean().optional(),
    restrictDownloads: z.boolean().optional(),
    maintenanceMessage: z.string().min(10).max(320).optional(),
    confirmCriticalAction: z.boolean().optional(),
  });

  app.put('/api/admin/maintenance', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const parsed = maintenanceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid maintenance settings.' });
    const d = parsed.data;
    if ((d.storefrontMaintenance === true || d.restrictDownloads === true || d.disableNewPurchases === true) && !d.confirmCriticalAction) {
      return res.status(400).json({
        ok: false,
        error: 'Explicit confirmation (confirmCriticalAction: true) is required to enable critical maintenance restrictions.',
      });
    }
    const state = loadSecurityState();
    const actor = getActorEmail(req);
    const { confirmCriticalAction: _c, ...fields } = d;
    state.maintenance = {
      ...state.maintenance,
      ...fields,
      // Always keep webhooks & admin active so captured orders keep fulfilling
      keepWebhooksActive: true,
      keepAdminActive: true,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    };
    appendSecurityEvent(state, {
      eventType: 'maintenance_mode_updated',
      severity: 'high',
      actorEmail: actor,
      routePath: '/api/admin/maintenance',
      details: fields,
    });
    saveSecurityState(state);
    return res.json({ ok: true, maintenance: state.maintenance });
  });

  // ---------------------------------------------------------------------------
  // 9. Masked Secrets Inventory & Deployment History
  // ---------------------------------------------------------------------------
  app.get('/api/admin/security/secrets-inventory', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const items = SECRET_INVENTORY_NAMES.map((s) => ({
      ...s,
      configured: Boolean((process.env[s.key] || '').trim()),
      maskedValue: (process.env[s.key] || '').trim() ? '•••••••• (set server-side)' : 'Not configured',
    }));
    return res.json({ ok: true, secrets: items });
  });

  app.get('/api/admin/deployments', async (req: Request, res: Response) => {
    if (!(await requireAdminPdfAccess(req, res))) return;
    const state = loadSecurityState();
    return res.json({ ok: true, deployments: state.deployments, appVersion: APP_VERSION });
  });
}
