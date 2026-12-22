/**
 * NETDigital — Phase 6 Customer Auth, Profile, Student Dashboard, Recommendations,
 * Saved Questions, Premium Memberships, Support Tickets (with secure attachments),
 * Notification Centre, Privacy Export/Deletion, Super Admin CRM & Analytics APIs.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  buildStudyRecommendations,
  computeProfileCompletion,
  validatePasswordStrength,
  type CustomerAccountStatus,
  type CustomerAnalyticsSummary,
  type CustomerProfileRecord,
  type MembershipPlanRecord,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../shared/customerCrm.ts';
import { loadCommerceState } from './commerceStore.ts';
import { loadProductState } from './productStore.ts';
import { loadExamState } from './examStore.ts';
import { SERVER_CATALOG } from './pricing.ts';
import {
  anonymizeCustomerRecord,
  appendCustomerAudit,
  appendCustomerLoginEvent,
  createCustomerSession,
  expireDueMemberships,
  generateOpaqueToken,
  getNotificationPrefs,
  grantMembershipRecord,
  hashPassword,
  loadCustomerCrmState,
  pushCustomerNotification,
  saveCustomerCrmState,
  sha256Hex,
  SUPPORT_ATTACHMENTS_DIR,
  verifyPassword,
} from './customerStore.ts';

export interface Phase6RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, maxRequests: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  maskEmail: (email: string) => string;
}

const ALLOWED_ATTACHMENT_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

function getActorEmail(req: Request): string {
  const h = req.headers['x-actor-email'];
  if (typeof h === 'string' && h.includes('@') && h.length < 160) return h.trim().toLowerCase();
  return 'bishudeb@netoday.in';
}

function escapeCsv(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const hdr = req.headers['x-customer-session'];
  if (typeof hdr === 'string' && hdr.trim().length >= 16) return hdr.trim();
  return null;
}

function resolveSessionCustomer(
  req: Request,
  state: ReturnType<typeof loadCustomerCrmState>
): { customer: CustomerProfileRecord; sessionId?: string } | null {
  const token = getBearerToken(req);
  if (token) {
    const tokenHash = sha256Hex(token);
    const nowMs = Date.now();
    const sess = state.sessions.find(
      (s) => s.tokenHash === tokenHash && !s.revokedAt && new Date(s.expiresAt).getTime() > nowMs
    );
    if (sess) {
      const cust = state.customers.find((c) => c.id === sess.userId);
      if (cust) {
        sess.lastSeenAt = new Date().toISOString();
        return { customer: cust, sessionId: sess.id };
      }
    }
    return null;
  }
  // Support existing Firebase/demo session headers cleanly
  const uid = typeof req.headers['x-customer-uid'] === 'string' ? req.headers['x-customer-uid'].trim() : '';
  const email = typeof req.headers['x-customer-email'] === 'string' ? req.headers['x-customer-email'].trim().toLowerCase() : '';
  if (!uid && !email) return null;
  const existing = state.customers.find((c) => (uid && c.id === uid) || (email && c.email.toLowerCase() === email));
  if (existing) return { customer: existing };
  // Lightweight virtual profile object when coming from an existing Firebase/demo account
  return {
    customer: {
      id: uid || `email:${email}`,
      fullName: email ? email.split('@')[0] : 'Reader',
      email,
      mobileNumber: '',
      emailVerified: true,
      mobileVerified: false,
      accountStatus: 'active',
      preferredLanguage: 'English',
      targetExam: '',
      studyPreferences: { dailyMinutes: 60, preferredSlot: 'morning', focusSubjects: [] },
      role: 'student',
      authProvider: 'google',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

function buildStudentMetrics(userId: string, userEmail: string, state: ReturnType<typeof loadCustomerCrmState>) {
  const eState = loadExamState();
  const cState = loadCommerceState();
  const pState = loadProductState();

  const emailLower = userEmail.toLowerCase();
  const myAttempts = eState.attempts.filter(
    (a) => a.userId === userId || (emailLower && a.userEmail.toLowerCase() === emailLower)
  );
  const completedAttempts = myAttempts.filter((a) => a.status === 'submitted' || a.status === 'auto_submitted');

  const subjectMap = new Map<string, { correct: number; incorrect: number; total: number }>();
  for (const att of completedAttempts) {
    for (const sr of att.result?.subjectBreakdown || []) {
      const prev = subjectMap.get(sr.subjectName) || { correct: 0, incorrect: 0, total: 0 };
      prev.correct += Number(sr.correct || 0);
      prev.incorrect += Number(sr.incorrect || 0);
      prev.total += Number(sr.correct || 0) + Number(sr.incorrect || 0) + Number(sr.unattempted || 0);
      subjectMap.set(sr.subjectName, prev);
    }
  }
  const subjectPerformance = Array.from(subjectMap.entries()).map(([subject, s]) => ({
    subject,
    correct: s.correct,
    incorrect: s.incorrect,
    attempted: s.correct + s.incorrect,
    accuracyPercent: s.correct + s.incorrect > 0 ? Math.round((s.correct / (s.correct + s.incorrect)) * 100) : 0,
  }));

  const weakSubjects = subjectPerformance
    .filter((s) => s.attempted > 0 && s.accuracyPercent < 70)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
    .map((s) => ({ subject: s.subject, accuracyPercent: s.accuracyPercent, incorrectCount: s.incorrect }));

  const myOrders = cState.orders.filter(
    (o) => o.userId === userId || (emailLower && o.customerEmail.toLowerCase() === emailLower)
  );
  const purchasedProductIds = myOrders
    .filter((o) => o.status === 'paid' || o.status === 'partially_refunded')
    .flatMap((o) => o.items.filter((i) => i.itemType === 'product').map((i) => i.itemId));

  const myEnts = pState.entitlements.filter(
    (e) => e.userId === userId || (emailLower && e.userEmail.toLowerCase() === emailLower)
  );
  const myDownloads = pState.downloadLogs.filter(
    (d) => d.userId === userId || (emailLower && d.userEmail.toLowerCase() === emailLower)
  );
  const activeMemberships = state.memberships.filter(
    (m) => (m.userId === userId || (emailLower && m.userEmail.toLowerCase() === emailLower)) && (m.status === 'active' || m.status === 'trial')
  );
  const savedQuestions = state.savedQuestions.filter((q) => q.userId === userId);

  return {
    myAttempts,
    completedAttempts,
    subjectPerformance,
    weakSubjects,
    myOrders,
    purchasedProductIds,
    myEnts,
    myDownloads,
    activeMemberships,
    savedQuestions,
  };
}

/**
 * Binary support attachment upload route — MUST be mounted before express.json()!
 */
export function registerPhase6BinaryRoutes(app: Express, deps: Phase6RouteDeps): void {
  app.post(
    '/api/customer/tickets/:ticketId/attachments',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'application/octet-stream'], limit: '6mb' }),
    (req: Request, res: Response) => {
      if (!deps.checkRateLimit(`att-up:${deps.getClientIp(req)}`, 15, 60_000)) {
        return res.status(429).json({ ok: false, error: 'Too many uploads. Please wait a minute.' });
      }
      const state = loadCustomerCrmState();
      const identity = resolveSessionCustomer(req, state);
      if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

      const ticket = state.tickets.find((t) => t.id === req.params.ticketId);
      if (!ticket) return res.status(404).json({ ok: false, error: 'Ticket not found.' });
      if (ticket.userId !== identity.customer.id && ticket.userEmail.toLowerCase() !== identity.customer.email.toLowerCase()) {
        return res.status(403).json({ ok: false, error: 'Access denied to this support ticket.' });
      }

      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_ATTACHMENT_MIMES.has(mime)) {
        return res.status(400).json({ ok: false, error: 'Only PNG, JPEG, WebP images or PDF attachments are allowed.' });
      }
      if (!Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
        return res.status(400).json({ ok: false, error: 'Empty attachment.' });
      }
      if (req.body.byteLength > MAX_ATTACHMENT_BYTES) {
        return res.status(413).json({ ok: false, error: 'Attachment must be 5 MB or smaller.' });
      }

      const rawName = String(req.headers['x-file-name'] || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
      const attId = `att-${crypto.randomBytes(5).toString('hex')}`;
      const storageFileName = `${attId}${ext}`;
      fs.writeFileSync(path.join(SUPPORT_ATTACHMENTS_DIR, storageFileName), req.body);

      const meta = {
        id: attId,
        ticketId: ticket.id,
        uploadedBy: identity.customer.email,
        fileName: rawName || storageFileName,
        mimeType: mime,
        sizeBytes: req.body.byteLength,
        createdAt: new Date().toISOString(),
      };
      ticket.attachments.push(meta);
      ticket.updatedAt = meta.createdAt;
      state.attachmentFiles[attId] = { ...meta, storageFileName };
      saveCustomerCrmState(state);

      return res.status(201).json({ ok: true, attachment: meta });
    }
  );
}

export function registerPhase6Routes(app: Express, deps: Phase6RouteDeps): void {
  // ---------------------------------------------------------------------------
  // 1. CUSTOMER AUTHENTICATION (scrypt + hashed sessions + rate limiting)
  // ---------------------------------------------------------------------------
  const registerSchema = z.object({
    fullName: z.string().min(2).max(120),
    email: z.string().email().max(160),
    mobileNumber: z.string().max(24).optional(),
    password: z.string().min(8).max(128),
    preferredLanguage: z.string().max(40).optional(),
    targetExam: z.string().max(80).optional(),
    rememberMe: z.boolean().optional(),
  });

  app.post('/api/auth/customer/register', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`cust-reg:${deps.getClientIp(req)}`, 15, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many registration attempts. Wait a minute.' });
    }
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Provide a valid full name, email, and password (8+ chars).' });
    }
    const pwCheck = validatePasswordStrength(parsed.data.password);
    if (!pwCheck.ok) return res.status(400).json({ ok: false, error: pwCheck.error });

    const state = loadCustomerCrmState();
    const emailNorm = parsed.data.email.trim().toLowerCase();
    if (state.customers.some((c) => c.email.toLowerCase() === emailNorm)) {
      return res.status(409).json({ ok: false, error: 'An account with this email already exists.' });
    }

    const now = new Date().toISOString();
    const id = `cust-${crypto.randomBytes(5).toString('hex')}`;
    const customer: CustomerProfileRecord = {
      id,
      fullName: parsed.data.fullName.trim(),
      email: emailNorm,
      mobileNumber: (parsed.data.mobileNumber || '').trim(),
      emailVerified: false,
      mobileVerified: false, // Clearly unverified until an OTP provider verifies ownership
      accountStatus: 'pending_verification',
      preferredLanguage: parsed.data.preferredLanguage || 'English',
      targetExam: parsed.data.targetExam || '',
      studyPreferences: { dailyMinutes: 60, preferredSlot: 'morning', focusSubjects: [] },
      role: 'customer',
      authProvider: 'password',
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };

    state.customers.unshift(customer);
    state.passwordHashes[id] = hashPassword(parsed.data.password);

    // Issue time-limited email verification token (SHA-256 hashed in store)
    const verifyToken = generateOpaqueToken(24);
    state.verifications.unshift({
      id: `ver-${crypto.randomBytes(4).toString('hex')}`,
      userId: id,
      channel: 'email',
      tokenHash: sha256Hex(verifyToken),
      targetValue: emailNorm,
      expiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      createdAt: now,
    });

    const { token, session } = createCustomerSession(state, id, {
      deviceLabel: String(req.headers['user-agent'] || 'Web Browser'),
      ipSummary: deps.getClientIp(req),
      rememberMe: Boolean(parsed.data.rememberMe),
    });

    pushCustomerNotification(state, {
      userId: id,
      userEmail: emailNorm,
      type: 'security_alert',
      title: 'Welcome to NETDigital — verify your email',
      message: 'Please verify your email address to unlock full digital library features. Mobile OTP verification is not currently enabled.',
      actionUrl: '/dashboard/profile',
    });
    appendCustomerLoginEvent(state, {
      userId: id,
      email: emailNorm,
      outcome: 'success',
      deviceLabel: session.deviceLabel,
      ipSummary: session.ipSummary,
      note: 'Initial registration',
    });
    saveCustomerCrmState(state);

    return res.status(201).json({
      ok: true,
      customer,
      sessionToken: token,
      session,
      // Returned strictly in non-production preview/test so email verification can be exercised without paid SMTP
      devVerificationToken: process.env.NODE_ENV === 'production' ? undefined : verifyToken,
    });
  });

  app.post('/api/auth/customer/login', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`cust-login:${deps.getClientIp(req)}`, 15, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait a minute.' });
    }
    const emailNorm = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.rememberMe);
    if (!emailNorm || !password) {
      return res.status(400).json({ ok: false, error: 'Email and password are required.' });
    }

    const state = loadCustomerCrmState();
    const customer = state.customers.find((c) => c.email.toLowerCase() === emailNorm);
    const pwOk = customer ? verifyPassword(password, state.passwordHashes[customer.id]) : false;

    if (!customer || !pwOk) {
      appendCustomerLoginEvent(state, {
        userId: customer?.id || 'unknown',
        email: emailNorm,
        outcome: 'failed',
        deviceLabel: String(req.headers['user-agent'] || 'Web Browser').slice(0, 80),
        ipSummary: deps.getClientIp(req),
        note: 'Invalid email or password',
      });
      saveCustomerCrmState(state);
      return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    }

    if (customer.accountStatus === 'suspended' || customer.accountStatus === 'deactivated') {
      appendCustomerLoginEvent(state, {
        userId: customer.id,
        email: emailNorm,
        outcome: 'blocked_status',
        deviceLabel: String(req.headers['user-agent'] || 'Web Browser').slice(0, 80),
        ipSummary: deps.getClientIp(req),
        note: `Login blocked: account is ${customer.accountStatus}`,
      });
      saveCustomerCrmState(state);
      return res.status(403).json({
        ok: false,
        error: `Account is ${customer.accountStatus}. ${customer.statusReason || 'Contact support for assistance.'}`,
      });
    }

    const now = new Date().toISOString();
    customer.lastLoginAt = now;
    customer.updatedAt = now;
    const { token, session } = createCustomerSession(state, customer.id, {
      deviceLabel: String(req.headers['user-agent'] || 'Web Browser'),
      ipSummary: deps.getClientIp(req),
      rememberMe,
    });
    appendCustomerLoginEvent(state, {
      userId: customer.id,
      email: emailNorm,
      outcome: 'success',
      deviceLabel: session.deviceLabel,
      ipSummary: session.ipSummary,
    });
    saveCustomerCrmState(state);

    return res.json({ ok: true, customer, sessionToken: token, session });
  });

  app.post('/api/auth/customer/logout', (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const state = loadCustomerCrmState();
    if (token) {
      const hash = sha256Hex(token);
      const sess = state.sessions.find((s) => s.tokenHash === hash);
      if (sess) {
        sess.revokedAt = new Date().toISOString();
        appendCustomerLoginEvent(state, {
          userId: sess.userId,
          email: state.customers.find((c) => c.id === sess.userId)?.email || '',
          outcome: 'logout',
          deviceLabel: sess.deviceLabel,
          ipSummary: deps.getClientIp(req),
        });
        saveCustomerCrmState(state);
      }
    }
    return res.json({ ok: true });
  });

  app.get('/api/auth/customer/me', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Invalid or expired session.' });
    return res.json({ ok: true, customer: identity.customer, sessionId: identity.sessionId });
  });

  app.post('/api/auth/customer/verify-email', (req: Request, res: Response) => {
    const rawToken = String(req.body?.token || '').trim();
    if (!rawToken) return res.status(400).json({ ok: false, error: 'Verification token required.' });
    const state = loadCustomerCrmState();
    const hash = sha256Hex(rawToken);
    const nowMs = Date.now();
    const rec = state.verifications.find(
      (v) => v.channel === 'email' && v.tokenHash === hash && !v.consumedAt && new Date(v.expiresAt).getTime() > nowMs
    );
    if (!rec) return res.status(400).json({ ok: false, error: 'Invalid or expired verification token.' });

    const customer = state.customers.find((c) => c.id === rec.userId);
    if (!customer) return res.status(404).json({ ok: false, error: 'Account not found.' });

    const now = new Date().toISOString();
    rec.consumedAt = now;
    customer.emailVerified = true;
    if (customer.accountStatus === 'pending_verification') {
      customer.accountStatus = 'active';
      customer.statusReason = 'Email ownership verified';
      customer.statusChangedAt = now;
    }
    customer.updatedAt = now;
    appendCustomerAudit(state, {
      customerId: customer.id,
      actorEmail: customer.email,
      action: 'EMAIL_VERIFIED',
      reason: 'Customer verified email via time-limited token',
    });
    saveCustomerCrmState(state);
    return res.json({ ok: true, customer });
  });

  app.post('/api/auth/customer/forgot-password', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`cust-fp:${deps.getClientIp(req)}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait.' });
    }
    const emailNorm = String(req.body?.email || '').trim().toLowerCase();
    const state = loadCustomerCrmState();
    const customer = state.customers.find((c) => c.email.toLowerCase() === emailNorm);
    let devResetToken: string | undefined;
    if (customer) {
      const token = generateOpaqueToken(24);
      state.verifications.unshift({
        id: `ver-${crypto.randomBytes(4).toString('hex')}`,
        userId: customer.id,
        channel: 'password_reset',
        tokenHash: sha256Hex(token),
        targetValue: emailNorm,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        createdAt: new Date().toISOString(),
      });
      saveCustomerCrmState(state);
      if (process.env.NODE_ENV !== 'production') devResetToken = token;
    }
    // Always return uniform message to prevent account enumeration
    return res.json({
      ok: true,
      message: 'If an account matches that email, password reset instructions have been issued.',
      devResetToken,
    });
  });

  app.post('/api/auth/customer/reset-password', (req: Request, res: Response) => {
    const rawToken = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.ok) return res.status(400).json({ ok: false, error: pwCheck.error });

    const state = loadCustomerCrmState();
    const hash = sha256Hex(rawToken);
    const rec = state.verifications.find(
      (v) => v.channel === 'password_reset' && v.tokenHash === hash && !v.consumedAt && new Date(v.expiresAt).getTime() > Date.now()
    );
    if (!rec) return res.status(400).json({ ok: false, error: 'Invalid or expired reset token.' });

    const now = new Date().toISOString();
    rec.consumedAt = now;
    state.passwordHashes[rec.userId] = hashPassword(newPassword);
    // Revoke all existing sessions on password reset
    for (const s of state.sessions) {
      if (s.userId === rec.userId && !s.revokedAt) s.revokedAt = now;
    }
    const customer = state.customers.find((c) => c.id === rec.userId);
    if (customer) {
      appendCustomerLoginEvent(state, {
        userId: customer.id,
        email: customer.email,
        outcome: 'password_reset',
        deviceLabel: String(req.headers['user-agent'] || 'Web Browser').slice(0, 80),
        ipSummary: deps.getClientIp(req),
      });
      pushCustomerNotification(state, {
        userId: customer.id,
        userEmail: customer.email,
        type: 'security_alert',
        title: 'Password changed',
        message: 'Your account password was reset and previous active sessions were signed out.',
        actionUrl: '/dashboard/profile',
      });
    }
    saveCustomerCrmState(state);
    return res.json({ ok: true, message: 'Password updated successfully. Please sign in.' });
  });

  app.post('/api/auth/customer/change-password', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!verifyPassword(currentPassword, state.passwordHashes[identity.customer.id])) {
      return res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
    }
    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.ok) return res.status(400).json({ ok: false, error: pwCheck.error });
    state.passwordHashes[identity.customer.id] = hashPassword(newPassword);
    saveCustomerCrmState(state);
    return res.json({ ok: true, message: 'Password updated.' });
  });

  app.get('/api/auth/customer/sessions', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const sessions = state.sessions
      .filter((s) => s.userId === identity.customer.id)
      .map(({ tokenHash: _omit, ...pub }) => {
        void _omit;
        return { ...pub, isCurrent: pub.id === identity.sessionId };
      });
    return res.json({ ok: true, sessions });
  });

  app.post('/api/auth/customer/sessions/:sessionId/revoke', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const sess = state.sessions.find((s) => s.id === req.params.sessionId && s.userId === identity.customer.id);
    if (!sess) return res.status(404).json({ ok: false, error: 'Session not found.' });
    sess.revokedAt = new Date().toISOString();
    saveCustomerCrmState(state);
    return res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 2. CUSTOMER PROFILE, DASHBOARD SUMMARY, RECOMMENDATIONS & SAVED QUESTIONS
  // ---------------------------------------------------------------------------
  app.get('/api/customer/profile', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const prefs = getNotificationPrefs(state, identity.customer.id);
    return res.json({
      ok: true,
      profile: identity.customer,
      completion: computeProfileCompletion(identity.customer),
      notificationPrefs: prefs,
    });
  });

  app.put('/api/customer/profile', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    let cust = state.customers.find((c) => c.id === identity.customer.id);
    if (!cust) {
      cust = { ...identity.customer };
      state.customers.unshift(cust);
    }

    const b = req.body || {};
    if (typeof b.fullName === 'string' && b.fullName.trim().length >= 2) cust.fullName = b.fullName.trim().slice(0, 120);
    if (typeof b.mobileNumber === 'string') {
      const nextMobile = b.mobileNumber.trim().slice(0, 24);
      if (nextMobile !== cust.mobileNumber) {
        cust.mobileNumber = nextMobile;
        // Changing mobile number resets mobileVerified — never fake ownership verification!
        cust.mobileVerified = false;
      }
    }
    if (typeof b.preferredLanguage === 'string') cust.preferredLanguage = b.preferredLanguage.trim().slice(0, 40);
    if (typeof b.targetExam === 'string') cust.targetExam = b.targetExam.trim().slice(0, 80);
    if (typeof b.stateName === 'string') cust.stateName = b.stateName.trim().slice(0, 80);
    if (typeof b.profilePhotoUrl === 'string' && (b.profilePhotoUrl === '' || b.profilePhotoUrl.startsWith('https://') || b.profilePhotoUrl.startsWith('/'))) {
      cust.profilePhotoUrl = b.profilePhotoUrl.slice(0, 500);
    }
    if (b.studyPreferences && typeof b.studyPreferences === 'object') {
      cust.studyPreferences = {
        dailyMinutes: Math.max(10, Math.min(480, Number(b.studyPreferences.dailyMinutes || 60))),
        preferredSlot: ['morning', 'afternoon', 'evening', 'night'].includes(b.studyPreferences.preferredSlot)
          ? b.studyPreferences.preferredSlot
          : 'morning',
        focusSubjects: Array.isArray(b.studyPreferences.focusSubjects)
          ? b.studyPreferences.focusSubjects.map(String).slice(0, 8)
          : [],
      };
    }
    cust.updatedAt = new Date().toISOString();
    saveCustomerCrmState(state);
    return res.json({ ok: true, profile: cust, completion: computeProfileCompletion(cust) });
  });

  app.get('/api/customer/dashboard-summary', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    expireDueMemberships(state);
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const metrics = buildStudentMetrics(identity.customer.id, identity.customer.email, state);
    const eState = loadExamState();
    const pState = loadProductState();

    const availableProducts = (pState.products.length > 0 ? pState.products : SERVER_CATALOG.map((p) => ({
      id: p.id, slug: p.slug, title: p.title, status: 'published', deletedAt: null, examName: p.category,
    }))).filter((p) => !p.deletedAt && p.status === 'published');

    const availableTests = eState.tests.filter((t) => !t.deletedAt && t.verificationStatus === 'published');
    const recommendations = buildStudyRecommendations({
      profile: identity.customer,
      completedTestsCount: metrics.completedAttempts.length,
      weakSubjects: metrics.weakSubjects,
      savedQuestionsCount: metrics.savedQuestions.length,
      purchasedProductIds: metrics.purchasedProductIds,
      availableProducts,
      availableTests,
    });

    const unreadNotifications = state.notifications.filter(
      (n) => (n.userId === identity.customer.id || n.userId === '*') && !n.readBy.includes(identity.customer.id)
    ).length;

    const openTickets = state.tickets.filter(
      (t) =>
        (t.userId === identity.customer.id || t.userEmail.toLowerCase() === identity.customer.email.toLowerCase()) &&
        t.status !== 'resolved' &&
        t.status !== 'closed'
    ).length;

    saveCustomerCrmState(state);
    return res.json({
      ok: true,
      profile: identity.customer,
      completion: computeProfileCompletion(identity.customer),
      stats: {
        purchasedItemsCount: metrics.myEnts.filter((e) => !e.revoked).length,
        downloadsCount: metrics.myDownloads.length,
        completedTestsCount: metrics.completedAttempts.length,
        savedQuestionsCount: metrics.savedQuestions.length,
        activeMembershipsCount: metrics.activeMemberships.length,
        unreadNotificationsCount: unreadNotifications,
        openTicketsCount: openTickets,
      },
      activeMemberships: metrics.activeMemberships,
      subjectPerformance: metrics.subjectPerformance,
      weakSubjects: metrics.weakSubjects,
      recentResults: metrics.completedAttempts.slice(0, 5).map((a) => ({
        id: a.id,
        testTitle: a.result?.mockTestTitle || a.mockTestId,
        totalScore: a.result?.obtainedMarks ?? 0,
        submittedAt: a.submittedAt || undefined,
      })),
      upcomingExams: availableTests.slice(0, 5).map((t) => ({ id: t.id, slug: t.slug, title: t.title, scheduleStart: t.scheduledPublishAt || null })),
      recommendations,
    });
  });

  // Saved Questions / Bookmarks
  app.get('/api/customer/saved-questions', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const items = state.savedQuestions.filter((q) => q.userId === identity.customer.id);
    return res.json({ ok: true, savedQuestions: items });
  });

  app.post('/api/customer/saved-questions', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const { questionId, subject, topic, questionText, note } = req.body || {};
    if (!questionId) return res.status(400).json({ ok: false, error: 'questionId is required.' });
    const exists = state.savedQuestions.find((q) => q.userId === identity.customer.id && q.questionId === String(questionId));
    if (exists) return res.json({ ok: true, savedQuestion: exists, duplicate: true });
    const rec = {
      id: `sq-${crypto.randomBytes(4).toString('hex')}`,
      userId: identity.customer.id,
      questionId: String(questionId),
      subject: String(subject || 'General'),
      topic: String(topic || ''),
      questionText: String(questionText || '').slice(0, 500),
      note: String(note || '').slice(0, 300),
      createdAt: new Date().toISOString(),
    };
    state.savedQuestions.unshift(rec);
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, savedQuestion: rec });
  });

  app.delete('/api/customer/saved-questions/:questionId', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    state.savedQuestions = state.savedQuestions.filter(
      (q) => !(q.userId === identity.customer.id && q.questionId === req.params.questionId)
    );
    saveCustomerCrmState(state);
    return res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 3. NOTIFICATIONS & PREFERENCES
  // ---------------------------------------------------------------------------
  app.get('/api/customer/notifications', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const list = state.notifications
      .filter((n) => n.userId === identity.customer.id || n.userId === '*')
      .map((n) => ({ ...n, isRead: n.readBy.includes(identity.customer.id) }));
    return res.json({
      ok: true,
      notifications: list,
      preferences: getNotificationPrefs(state, identity.customer.id),
    });
  });

  app.post('/api/customer/notifications/:id/read', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const n = state.notifications.find((x) => x.id === req.params.id);
    if (n && !n.readBy.includes(identity.customer.id)) {
      n.readBy.push(identity.customer.id);
      saveCustomerCrmState(state);
    }
    return res.json({ ok: true });
  });

  app.post('/api/customer/notifications/read-all', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    for (const n of state.notifications) {
      if ((n.userId === identity.customer.id || n.userId === '*') && !n.readBy.includes(identity.customer.id)) {
        n.readBy.push(identity.customer.id);
      }
    }
    saveCustomerCrmState(state);
    return res.json({ ok: true });
  });

  app.put('/api/customer/notification-preferences', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const prev = getNotificationPrefs(state, identity.customer.id);
    const b = req.body || {};
    state.notificationPrefs[identity.customer.id] = {
      userId: identity.customer.id,
      inAppEnabled: typeof b.inAppEnabled === 'boolean' ? b.inAppEnabled : prev.inAppEnabled,
      orderUpdates: typeof b.orderUpdates === 'boolean' ? b.orderUpdates : prev.orderUpdates,
      examReminders: typeof b.examReminders === 'boolean' ? b.examReminders : prev.examReminders,
      membershipAlerts: typeof b.membershipAlerts === 'boolean' ? b.membershipAlerts : prev.membershipAlerts,
      supportReplies: typeof b.supportReplies === 'boolean' ? b.supportReplies : prev.supportReplies,
      marketingOptIn: typeof b.marketingOptIn === 'boolean' ? b.marketingOptIn : prev.marketingOptIn,
      updatedAt: new Date().toISOString(),
    };
    saveCustomerCrmState(state);
    return res.json({ ok: true, preferences: state.notificationPrefs[identity.customer.id] });
  });

  // ---------------------------------------------------------------------------
  // 4. PREMIUM MEMBERSHIPS (Customer & Free/Test Activation — NO Auto-Recurring)
  // ---------------------------------------------------------------------------
  app.get('/api/memberships/plans', (_req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    return res.json({ ok: true, plans: state.membershipPlans.filter((p) => p.visible) });
  });

  app.get('/api/customer/memberships', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    expireDueMemberships(state);
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const mine = state.memberships.filter(
      (m) => m.userId === identity.customer.id || m.userEmail.toLowerCase() === identity.customer.email.toLowerCase()
    );
    saveCustomerCrmState(state);
    return res.json({ ok: true, memberships: mine, plans: state.membershipPlans.filter((p) => p.visible) });
  });

  app.post('/api/memberships/subscribe', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    if (identity.customer.accountStatus === 'suspended' || identity.customer.accountStatus === 'restricted') {
      return res.status(403).json({ ok: false, error: 'Account status prevents starting a new membership.' });
    }
    const plan = state.membershipPlans.find((p) => p.id === req.body?.planId && p.visible);
    if (!plan) return res.status(404).json({ ok: false, error: 'Membership plan not found.' });

    if (plan.pricePaise === 0 || plan.billingCycle === 'free') {
      const membership = grantMembershipRecord(state, {
        userId: identity.customer.id,
        userEmail: identity.customer.email,
        plan,
        source: 'free_plan',
        reason: 'Free membership activated by customer',
      });
      saveCustomerCrmState(state);
      return res.status(201).json({ ok: true, membership, free: true });
    }

    if (plan.trialDays > 0 && req.body?.startTrial) {
      const trialPlan = { ...plan, durationDays: plan.trialDays };
      const membership = grantMembershipRecord(state, {
        userId: identity.customer.id,
        userEmail: identity.customer.email,
        plan: trialPlan,
        source: 'trial',
        reason: `${plan.trialDays}-day trial started by customer`,
      });
      saveCustomerCrmState(state);
      return res.status(201).json({ ok: true, membership, trial: true });
    }

    // Paid memberships: never activate live auto-recurring without separate authorization
    return res.status(200).json({
      ok: true,
      requiresPayment: true,
      plan,
      message: 'Paid membership requires verified Razorpay payment. No automatic recurring charges are enabled.',
    });
  });

  // ---------------------------------------------------------------------------
  // 5. SUPPORT TICKET CENTRE (Customer & Ownership-Protected Attachments)
  // ---------------------------------------------------------------------------
  const ticketCats = new Set<SupportTicketCategory>([
    'payment_issue', 'pdf_download_issue', 'mock_test_issue', 'account_issue',
    'membership_issue', 'content_correction', 'refund_request', 'general_enquiry',
  ]);

  app.get('/api/customer/tickets', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const tickets = state.tickets
      .filter((t) => t.userId === identity.customer.id || t.userEmail.toLowerCase() === identity.customer.email.toLowerCase())
      .map((t) => ({
        ...t,
        // Strictly hide staff internal notes from customers!
        messages: t.messages.filter((m) => !m.isInternalNote),
      }));
    return res.json({ ok: true, tickets });
  });

  app.post('/api/customer/tickets', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const category = String(req.body?.category || 'general_enquiry') as SupportTicketCategory;
    const subject = String(req.body?.subject || '').trim().slice(0, 160);
    const description = String(req.body?.description || '').trim().slice(0, 4000);
    if (!ticketCats.has(category) || subject.length < 4 || description.length < 10) {
      return res.status(400).json({ ok: false, error: 'Valid category, subject (4+ chars), and description (10+ chars) required.' });
    }
    const now = new Date().toISOString();
    const id = `TKT-ND-${Math.floor(1000 + Math.random() * 8999)}`;
    const ticket = {
      id,
      userId: identity.customer.id,
      userEmail: identity.customer.email,
      userName: identity.customer.fullName,
      category,
      subject,
      description,
      status: 'open' as SupportTicketStatus,
      priority: 'normal' as SupportTicketPriority,
      reopenedCount: 0,
      messages: [
        {
          id: `msg-${crypto.randomBytes(4).toString('hex')}`,
          ticketId: id,
          authorId: identity.customer.id,
          authorEmail: identity.customer.email,
          authorRole: 'customer' as const,
          isInternalNote: false,
          message: description,
          createdAt: now,
        },
      ],
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };
    state.tickets.unshift(ticket);
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, ticket });
  });

  app.post('/api/customer/tickets/:id/messages', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const ticket = state.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, error: 'Ticket not found.' });
    if (ticket.userId !== identity.customer.id && ticket.userEmail.toLowerCase() !== identity.customer.email.toLowerCase()) {
      return res.status(403).json({ ok: false, error: 'Access denied.' });
    }
    const text = String(req.body?.message || '').trim().slice(0, 3000);
    if (text.length < 2) return res.status(400).json({ ok: false, error: 'Message cannot be empty.' });
    const now = new Date().toISOString();
    const msg = {
      id: `msg-${crypto.randomBytes(4).toString('hex')}`,
      ticketId: ticket.id,
      authorId: identity.customer.id,
      authorEmail: identity.customer.email,
      authorRole: 'customer' as const,
      isInternalNote: false,
      message: text,
      createdAt: now,
    };
    ticket.messages.push(msg);
    ticket.updatedAt = now;
    if (ticket.status === 'waiting_customer') ticket.status = 'open';
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, message: msg });
  });

  app.post('/api/customer/tickets/:id/reopen', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const ticket = state.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, error: 'Ticket not found.' });
    if (ticket.userId !== identity.customer.id && ticket.userEmail.toLowerCase() !== identity.customer.email.toLowerCase()) {
      return res.status(403).json({ ok: false, error: 'Access denied.' });
    }
    ticket.status = 'reopened';
    ticket.reopenedCount++;
    ticket.updatedAt = new Date().toISOString();
    saveCustomerCrmState(state);
    return res.json({ ok: true, ticket });
  });

  app.get('/api/support/attachments/:attId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, private');
    const state = loadCustomerCrmState();
    const att = state.attachmentFiles[req.params.attId];
    if (!att) return res.status(404).json({ ok: false, error: 'Attachment not found.' });
    const ticket = state.tickets.find((t) => t.id === att.ticketId);
    const identity = resolveSessionCustomer(req, state);
    const isOwner = ticket && identity && (ticket.userId === identity.customer.id || ticket.userEmail.toLowerCase() === identity.customer.email.toLowerCase());
    if (!isOwner) {
      if (!(await deps.requireAdminPdfAccess(req, res))) return;
    }
    const filePath = path.join(SUPPORT_ATTACHMENTS_DIR, att.storageFileName);
    if (!fs.existsSync(filePath)) return res.status(404).json({ ok: false, error: 'Attachment file missing.' });
    res.setHeader('Content-Type', att.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${att.fileName}"`);
    return res.sendFile(filePath);
  });

  // ---------------------------------------------------------------------------
  // 6. PRIVACY: DATA EXPORT & ACCOUNT DELETION REQUESTS
  // ---------------------------------------------------------------------------
  app.post('/api/customer/privacy/export', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const metrics = buildStudentMetrics(identity.customer.id, identity.customer.email, state);
    const reqRec = {
      id: `priv-${crypto.randomBytes(4).toString('hex')}`,
      userId: identity.customer.id,
      userEmail: identity.customer.email,
      requestType: 'data_export' as const,
      status: 'completed' as const,
      reason: 'Customer self-service data export',
      financialRecordsRetained: true,
      requestedAt: new Date().toISOString(),
      processedAt: new Date().toISOString(),
    };
    state.privacyRequests.unshift(reqRec);
    saveCustomerCrmState(state);

    return res.json({
      ok: true,
      exportedAt: reqRec.processedAt,
      note: 'No password hashes or private storage URLs are included in this export.',
      data: {
        profile: identity.customer,
        orders: metrics.myOrders,
        entitlements: metrics.myEnts,
        memberships: metrics.activeMemberships,
        examAttempts: metrics.completedAttempts.map((a) => ({
          id: a.id,
          testTitle: a.result?.mockTestTitle || a.mockTestId,
          score: a.result?.obtainedMarks ?? 0,
          status: a.status,
          submittedAt: a.submittedAt,
        })),
        savedQuestions: metrics.savedQuestions,
        notificationPreferences: getNotificationPrefs(state, identity.customer.id),
      },
    });
  });

  app.post('/api/customer/privacy/delete-request', (req: Request, res: Response) => {
    const state = loadCustomerCrmState();
    const identity = resolveSessionCustomer(req, state);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const reason = String(req.body?.reason || 'User requested account deletion').trim().slice(0, 500);
    const cust = state.customers.find((c) => c.id === identity.customer.id);
    if (cust) {
      cust.accountStatus = 'deletion_requested';
      cust.statusReason = reason;
      cust.statusChangedAt = new Date().toISOString();
      cust.updatedAt = cust.statusChangedAt;
    }
    const privReq = {
      id: `priv-${crypto.randomBytes(4).toString('hex')}`,
      userId: identity.customer.id,
      userEmail: identity.customer.email,
      requestType: 'account_deletion' as const,
      status: 'pending' as const,
      reason,
      financialRecordsRetained: true,
      requestedAt: new Date().toISOString(),
    };
    state.privacyRequests.unshift(privReq);
    appendCustomerAudit(state, {
      customerId: identity.customer.id,
      actorEmail: identity.customer.email,
      action: 'DELETION_REQUESTED',
      reason,
    });
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, request: privReq });
  });

  // ---------------------------------------------------------------------------
  // 7. SUPER ADMIN CUSTOMER MANAGEMENT, DETAIL PAGE, ANALYTICS & CSV EXPORT
  // ---------------------------------------------------------------------------
  app.get('/api/admin/customers', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    expireDueMemberships(state);
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));

    let list = state.customers;
    if (status !== 'all') list = list.filter((c) => c.accountStatus === status);
    if (search) {
      list = list.filter(
        (c) =>
          c.fullName.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search) ||
          (c.mobileNumber || '').includes(search) ||
          c.id.toLowerCase().includes(search)
      );
    }

    const total = list.length;
    const paged = list.slice((page - 1) * pageSize, page * pageSize).map((c) => {
      const m = buildStudentMetrics(c.id, c.email, state);
      const totalSpentPaise = m.myOrders
        .filter((o) => o.status === 'paid' || o.status === 'partially_refunded')
        .reduce((s, o) => s + o.totalPaise, 0);
      return {
        ...c,
        ordersCount: m.myOrders.length,
        totalSpentPaise,
        activeMembership: m.activeMemberships[0]?.planName || null,
        completedTestsCount: m.completedAttempts.length,
      };
    });

    return res.json({ ok: true, customers: paged, total, page, pageSize });
  });

  app.post('/api/admin/customers', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const emailNorm = String(b.email || '').trim().toLowerCase();
    const fullName = String(b.fullName || '').trim();
    if (!fullName || !emailNorm.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Full name and valid email address required.' });
    }
    const state = loadCustomerCrmState();
    if (state.customers.some((c) => c.email.toLowerCase() === emailNorm)) {
      return res.status(409).json({ ok: false, error: 'Customer with this email already exists.' });
    }
    const now = new Date().toISOString();
    const id = `cust-${crypto.randomBytes(5).toString('hex')}`;
    const customer: CustomerProfileRecord = {
      id,
      fullName: fullName.slice(0, 120),
      email: emailNorm,
      mobileNumber: String(b.mobileNumber || '').trim().slice(0, 24),
      emailVerified: false, // Admins CANNOT bypass actual ownership verification!
      mobileVerified: false,
      accountStatus: 'pending_verification',
      preferredLanguage: String(b.preferredLanguage || 'English'),
      targetExam: String(b.targetExam || ''),
      studyPreferences: { dailyMinutes: 60, preferredSlot: 'morning', focusSubjects: [] },
      stateName: String(b.stateName || ''),
      role: 'customer',
      authProvider: 'admin_created',
      createdAt: now,
      updatedAt: now,
    };
    state.customers.unshift(customer);
    appendCustomerAudit(state, {
      customerId: id,
      actorEmail: getActorEmail(req),
      action: 'CUSTOMER_CREATED',
      reason: 'Created by administrator (verification remains pending until owner confirms)',
    });
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, customer });
  });

  app.get('/api/admin/customers/export/csv', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const header = 'id,full_name,email,mobile,email_verified,mobile_verified,status,target_exam,language,created_at';
    const lines = state.customers.map((c) =>
      [
        escapeCsv(c.id), escapeCsv(c.fullName), escapeCsv(c.email), escapeCsv(c.mobileNumber),
        escapeCsv(c.emailVerified), escapeCsv(c.mobileVerified), escapeCsv(c.accountStatus),
        escapeCsv(c.targetExam), escapeCsv(c.preferredLanguage), escapeCsv(c.createdAt.slice(0, 10)),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="netdigital-customers.csv"');
    return res.send([header, ...lines].join('\n'));
  });

  app.get('/api/admin/customers/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    res.setHeader('Cache-Control', 'no-store');
    const state = loadCustomerCrmState();
    expireDueMemberships(state);
    const customer = state.customers.find((c) => c.id === req.params.id);
    if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    const metrics = buildStudentMetrics(customer.id, customer.email, state);
    const memberships = state.memberships.filter((m) => m.userId === customer.id || m.userEmail.toLowerCase() === customer.email.toLowerCase());
    const tickets = state.tickets.filter((t) => t.userId === customer.id || t.userEmail.toLowerCase() === customer.email.toLowerCase());
    const notifications = state.notifications.filter((n) => n.userId === customer.id || n.userId === '*').slice(0, 50);
    const loginActivity = state.loginEvents.filter((l) => l.userId === customer.id || l.email.toLowerCase() === customer.email.toLowerCase()).slice(0, 50);
    const adminNotes = state.adminNotes.filter((n) => n.customerId === customer.id);
    const auditHistory = state.auditLogs.filter((a) => a.customerId === customer.id).slice(0, 100);
    return res.json({
      ok: true,
      customer,
      completion: computeProfileCompletion(customer),
      orders: metrics.myOrders,
      entitlements: metrics.myEnts,
      downloads: metrics.myDownloads,
      examAttempts: metrics.myAttempts,
      subjectPerformance: metrics.subjectPerformance,
      memberships,
      notifications,
      tickets,
      loginActivity,
      adminNotes,
      auditHistory,
    });
  });

  app.put('/api/admin/customers/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const customer = state.customers.find((c) => c.id === req.params.id);
    if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    const b = req.body || {};
    // Permitted profile fields only — admins CANNOT flip emailVerified/mobileVerified flags!
    if (typeof b.fullName === 'string' && b.fullName.trim().length >= 2) customer.fullName = b.fullName.trim().slice(0, 120);
    if (typeof b.preferredLanguage === 'string') customer.preferredLanguage = b.preferredLanguage.trim().slice(0, 40);
    if (typeof b.targetExam === 'string') customer.targetExam = b.targetExam.trim().slice(0, 80);
    if (typeof b.stateName === 'string') customer.stateName = b.stateName.trim().slice(0, 80);
    customer.updatedAt = new Date().toISOString();
    appendCustomerAudit(state, {
      customerId: customer.id,
      actorEmail: getActorEmail(req),
      action: 'PROFILE_EDITED',
      reason: String(b.reason || 'Permitted profile fields updated by admin'),
    });
    saveCustomerCrmState(state);
    return res.json({ ok: true, customer });
  });

  app.post('/api/admin/customers/:id/status', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const validStatuses = new Set<CustomerAccountStatus>([
      'active', 'pending_verification', 'suspended', 'restricted', 'deactivated', 'deletion_requested',
    ]);
    const status = String(req.body?.status || '') as CustomerAccountStatus;
    const reason = String(req.body?.reason || '').trim();
    if (!validStatuses.has(status)) return res.status(400).json({ ok: false, error: 'Invalid account status.' });
    if (['suspended', 'restricted', 'deactivated'].includes(status) && reason.length < 5) {
      return res.status(400).json({ ok: false, error: 'A clear audit reason (5+ characters) is required for suspension, restriction, or deactivation.' });
    }
    const state = loadCustomerCrmState();
    const customer = state.customers.find((c) => c.id === req.params.id);
    if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    const now = new Date().toISOString();
    const prev = customer.accountStatus;
    customer.accountStatus = status;
    customer.statusReason = reason || `Status updated to ${status}`;
    customer.statusChangedBy = getActorEmail(req);
    customer.statusChangedAt = now;
    customer.updatedAt = now;

    if (status === 'suspended' || status === 'deactivated') {
      for (const s of state.sessions) {
        if (s.userId === customer.id && !s.revokedAt) s.revokedAt = now;
      }
    }
    appendCustomerAudit(state, {
      customerId: customer.id,
      actorEmail: getActorEmail(req),
      action: `STATUS_${status.toUpperCase()}`,
      reason: `${prev} -> ${status}: ${customer.statusReason}`,
    });
    saveCustomerCrmState(state);
    return res.json({ ok: true, customer });
  });

  app.post('/api/admin/customers/:id/notes', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const noteText = String(req.body?.note || '').trim().slice(0, 1500);
    if (noteText.length < 3) return res.status(400).json({ ok: false, error: 'Note text is required.' });
    const state = loadCustomerCrmState();
    if (!state.customers.some((c) => c.id === req.params.id)) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    const note = {
      id: `note-${crypto.randomBytes(4).toString('hex')}`,
      customerId: req.params.id,
      authorEmail: getActorEmail(req),
      note: noteText,
      createdAt: new Date().toISOString(),
    };
    state.adminNotes.unshift(note);
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, note });
  });

  app.post('/api/admin/customers/:id/membership', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const customer = state.customers.find((c) => c.id === req.params.id);
    if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
    const action = String(req.body?.action || 'grant');
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 5) return res.status(400).json({ ok: false, error: 'Audit reason (5+ chars) is required.' });

    if (action === 'cancel') {
      const m = state.memberships.find((x) => x.id === req.body?.membershipId && x.userId === customer.id);
      if (!m) return res.status(404).json({ ok: false, error: 'Membership not found.' });
      m.status = 'cancelled';
      m.cancelledAt = new Date().toISOString();
      m.updatedAt = m.cancelledAt;
      appendCustomerAudit(state, {
        customerId: customer.id,
        actorEmail: getActorEmail(req),
        action: 'MEMBERSHIP_CANCELLED',
        reason: `${m.planName}: ${reason} (permanent purchased products untouched)`,
      });
      saveCustomerCrmState(state);
      return res.json({ ok: true, membership: m });
    }

    const plan = state.membershipPlans.find((p) => p.id === req.body?.planId);
    if (!plan) return res.status(404).json({ ok: false, error: 'Membership plan not found.' });
    const membership = grantMembershipRecord(state, {
      userId: customer.id,
      userEmail: customer.email,
      plan,
      source: 'admin_complimentary',
      reason,
      grantedByEmail: getActorEmail(req),
    });
    appendCustomerAudit(state, {
      customerId: customer.id,
      actorEmail: getActorEmail(req),
      action: 'MEMBERSHIP_GRANTED',
      reason: `${plan.name}: ${reason}`,
    });
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, membership });
  });

  // ---------------------------------------------------------------------------
  // 8. ADMIN MEMBERSHIP PLANS, SUPPORT, NOTIFICATIONS, PRIVACY & ANALYTICS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/memberships/plans', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    return res.json({ ok: true, plans: state.membershipPlans, activeMemberships: state.memberships.slice(0, 100) });
  });

  app.post('/api/admin/memberships/plans', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (name.length < 3) return res.status(400).json({ ok: false, error: 'Plan name is required.' });
    const state = loadCustomerCrmState();
    const now = new Date().toISOString();
    const cycle = ['free', 'monthly', 'quarterly', 'yearly', 'custom'].includes(b.billingCycle) ? b.billingCycle : 'monthly';
    const plan: MembershipPlanRecord = {
      id: `plan-${crypto.randomBytes(4).toString('hex')}`,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60),
      name,
      description: String(b.description || '').trim(),
      billingCycle: cycle,
      durationDays: Math.max(1, Math.round(Number(b.durationDays || 30))),
      pricePaise: cycle === 'free' ? 0 : Math.max(0, Math.round(Number(b.pricePaise || 0))),
      downloadLimit: Math.max(1, Math.round(Number(b.downloadLimit || 10))),
      eligibleProductIds: Array.isArray(b.eligibleProductIds) ? b.eligibleProductIds.map(String) : [],
      eligibleMockTestIds: Array.isArray(b.eligibleMockTestIds) ? b.eligibleMockTestIds.map(String) : [],
      includedBenefits: Array.isArray(b.includedBenefits) ? b.includedBenefits.map(String).filter(Boolean) : [],
      trialDays: Math.max(0, Math.round(Number(b.trialDays || 0))),
      visible: b.visible !== false,
      renewable: b.renewable !== false,
      autoRecurringEnabled: false, // Never enable auto-recurring without separate subscription integration
      createdAt: now,
      updatedAt: now,
    };
    state.membershipPlans.push(plan);
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, plan });
  });

  app.post('/api/admin/memberships/expire-sweep', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const expiredCount = expireDueMemberships(state);
    saveCustomerCrmState(state);
    return res.json({ ok: true, expiredCount });
  });

  app.get('/api/admin/support/tickets', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const status = String(req.query.status || 'all');
    const category = String(req.query.category || 'all');
    let list = state.tickets;
    if (status !== 'all') list = list.filter((t) => t.status === status);
    if (category !== 'all') list = list.filter((t) => t.category === category);
    return res.json({ ok: true, tickets: list });
  });

  app.put('/api/admin/support/tickets/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const ticket = state.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, error: 'Ticket not found.' });
    const b = req.body || {};
    if (typeof b.status === 'string') {
      ticket.status = b.status as SupportTicketStatus;
      if (b.status === 'resolved') ticket.resolvedAt = new Date().toISOString();
    }
    if (typeof b.priority === 'string') ticket.priority = b.priority as SupportTicketPriority;
    if (typeof b.assignedTo === 'string') ticket.assignedTo = b.assignedTo.trim();
    ticket.updatedAt = new Date().toISOString();
    saveCustomerCrmState(state);
    return res.json({ ok: true, ticket });
  });

  app.post('/api/admin/support/tickets/:id/messages', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    const ticket = state.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, error: 'Ticket not found.' });
    const text = String(req.body?.message || '').trim().slice(0, 3000);
    const isInternalNote = Boolean(req.body?.isInternalNote);
    if (text.length < 2) return res.status(400).json({ ok: false, error: 'Reply cannot be empty.' });
    const now = new Date().toISOString();
    const msg = {
      id: `msg-${crypto.randomBytes(4).toString('hex')}`,
      ticketId: ticket.id,
      authorId: 'staff',
      authorEmail: getActorEmail(req),
      authorRole: 'staff' as const,
      isInternalNote,
      message: text,
      createdAt: now,
    };
    ticket.messages.push(msg);
    ticket.updatedAt = now;
    if (!isInternalNote) {
      ticket.status = 'waiting_customer';
      pushCustomerNotification(state, {
        userId: ticket.userId,
        userEmail: ticket.userEmail,
        type: 'support_reply',
        title: `Reply on ticket ${ticket.id}`,
        message: text.slice(0, 140),
        actionUrl: '/dashboard/support',
        sentByEmail: getActorEmail(req),
      });
    }
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, message: msg });
  });

  app.get('/api/admin/notifications', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    return res.json({ ok: true, notifications: state.notifications.slice(0, 150) });
  });

  app.post('/api/admin/notifications/send', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 140);
    const message = String(b.message || '').trim().slice(0, 1000);
    const userId = String(b.userId || '*').trim();
    if (!title || !message) return res.status(400).json({ ok: false, error: 'Title and message are required.' });
    const state = loadCustomerCrmState();
    const notif = pushCustomerNotification(state, {
      userId,
      type: b.type || 'admin_announcement',
      title,
      message,
      actionUrl: b.actionUrl ? String(b.actionUrl) : undefined,
      sentByEmail: getActorEmail(req),
      isMarketing: Boolean(b.isMarketing),
    });
    if (!notif) {
      return res.status(200).json({ ok: false, skipped: true, reason: 'Recipient has opted out of this notification channel.' });
    }
    saveCustomerCrmState(state);
    return res.status(201).json({ ok: true, notification: notif });
  });

  app.get('/api/admin/privacy/requests', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    return res.json({ ok: true, requests: state.privacyRequests });
  });

  app.post('/api/admin/privacy/requests/:id/process', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const decision = String(req.body?.decision || '');
    const note = String(req.body?.note || '').trim();
    if (!['approve', 'reject'].includes(decision) || note.length < 5) {
      return res.status(400).json({ ok: false, error: 'decision (approve|reject) and review note (5+ chars) required.' });
    }
    const state = loadCustomerCrmState();
    const priv = state.privacyRequests.find((r) => r.id === req.params.id);
    if (!priv) return res.status(404).json({ ok: false, error: 'Privacy request not found.' });
    priv.reviewerEmail = getActorEmail(req);
    priv.reviewNote = note;
    priv.processedAt = new Date().toISOString();

    if (decision === 'approve' && priv.requestType === 'account_deletion') {
      anonymizeCustomerRecord(state, priv.userId, getActorEmail(req), note);
      priv.status = 'completed';
    } else if (decision === 'approve') {
      priv.status = 'approved';
    } else {
      priv.status = 'rejected';
    }
    saveCustomerCrmState(state);
    return res.json({ ok: true, request: priv });
  });

  app.get('/api/admin/analytics/customers', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadCustomerCrmState();
    expireDueMemberships(state);
    const cState = loadCommerceState();
    const eState = loadExamState();
    const pState = loadProductState();

    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();

    const paidOrders = cState.orders.filter((o) => o.status === 'paid' || o.status === 'partially_refunded');
    const ordersByUser = new Map<string, number>();
    for (const o of paidOrders) ordersByUser.set(o.customerEmail.toLowerCase(), (ordersByUser.get(o.customerEmail.toLowerCase()) || 0) + 1);
    const repeatPurchasers = Array.from(ordersByUser.values()).filter((n) => n >= 2).length;
    const grossPaise = paidOrders.reduce((s, o) => s + o.totalPaise, 0);

    const newInRange = state.customers.filter((c) => {
      const dt = c.createdAt.slice(0, 10);
      if (from && dt < from) return false;
      if (to && dt > to) return false;
      return true;
    }).length;

    const uniqueExamUsers = new Set(eState.attempts.map((a) => a.userEmail.toLowerCase())).size;
    const analytics: CustomerAnalyticsSummary = {
      totalRegistered: state.customers.length,
      verifiedEmailCount: state.customers.filter((c) => c.emailVerified).length,
      activeCustomers: state.customers.filter((c) => c.accountStatus === 'active').length,
      suspendedOrRestricted: state.customers.filter((c) => c.accountStatus === 'suspended' || c.accountStatus === 'restricted').length,
      premiumMembers: new Set(state.memberships.filter((m) => m.status === 'active' || m.status === 'trial').map((m) => m.userId)).size,
      newRegistrationsInRange: newInRange,
      returningCustomers: state.customers.filter((c) => Boolean(c.lastLoginAt && c.lastLoginAt !== c.createdAt)).length,
      repeatPurchasers,
      averageOrderValuePaise: paidOrders.length > 0 ? Math.round(grossPaise / paidOrders.length) : 0,
      retentionPercent: ordersByUser.size > 0 ? Math.round((repeatPurchasers / ordersByUser.size) * 100) : null,
      examParticipants: uniqueExamUsers,
      totalDownloads: pState.downloadLogs.length,
      membershipRenewals: state.memberships.reduce((s, m) => s + m.renewalCount, 0),
      openSupportTickets: state.tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
      resolvedSupportTickets: state.tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
      dataNote: 'All metrics reflect actual server records only. Zero simulated customer statistics.',
    };
    return res.json({ ok: true, analytics });
  });
}
