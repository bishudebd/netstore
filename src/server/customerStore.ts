/**
 * NETDigital — Phase 6 Persistent Customer CRM, Password Hashing (scrypt),
 * Opaque Sessions, Memberships, Support Tickets, Notifications, Privacy & Audit Store.
 * Stored in gitignored `private_uploads/customer_crm_state.json`. Zero fake customer records!
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CustomerAdminNote,
  CustomerAuditLog,
  CustomerLoginEvent,
  CustomerNotificationRecord,
  CustomerNotificationType,
  CustomerProfileRecord,
  CustomerSessionRecord,
  MembershipPlanRecord,
  MembershipRecord,
  NotificationPreferenceRecord,
  PrivacyRequestRecord,
  SavedQuestionRecord,
  SupportAttachmentRecord,
  SupportTicketRecord,
} from '../shared/customerCrm.ts';

const PRIVATE_DIR = path.join(process.cwd(), 'private_uploads');
const CRM_STATE_FILE = path.join(PRIVATE_DIR, 'customer_crm_state.json');
export const SUPPORT_ATTACHMENTS_DIR = path.join(PRIVATE_DIR, 'support_attachments');

export interface StoredCustomerSession extends CustomerSessionRecord {
  tokenHash: string;
}

export interface StoredVerificationToken {
  id: string;
  userId: string;
  channel: 'email' | 'password_reset';
  tokenHash: string;
  targetValue: string;
  expiresAt: string;
  consumedAt?: string | null;
  createdAt: string;
}

export interface StoredSupportAttachment extends SupportAttachmentRecord {
  storageFileName: string;
}

export interface CustomerCrmState {
  version: number;
  customers: CustomerProfileRecord[];
  passwordHashes: Record<string, string>; // userId -> "salt:scryptHex" (never exposed to clients!)
  sessions: StoredCustomerSession[];
  verifications: StoredVerificationToken[];
  loginEvents: CustomerLoginEvent[];
  adminNotes: CustomerAdminNote[];
  auditLogs: CustomerAuditLog[];
  membershipPlans: MembershipPlanRecord[];
  memberships: MembershipRecord[];
  savedQuestions: SavedQuestionRecord[];
  notificationPrefs: Record<string, NotificationPreferenceRecord>;
  notifications: CustomerNotificationRecord[];
  tickets: SupportTicketRecord[];
  attachmentFiles: Record<string, StoredSupportAttachment>;
  privacyRequests: PrivacyRequestRecord[];
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function defaultPlans(): MembershipPlanRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'plan-free-starter',
      slug: 'free-starter',
      name: 'Free Aspirant Access',
      description: 'Complimentary account tier for free mock tests, syllabus guides, and progress tracking.',
      billingCycle: 'free',
      durationDays: 3650,
      pricePaise: 0,
      downloadLimit: 3,
      eligibleProductIds: [],
      eligibleMockTestIds: [],
      includedBenefits: [
        'Attempt published free mock tests',
        'Track study progress & weak subjects',
        'Bookmark questions for revision',
      ],
      trialDays: 0,
      visible: true,
      renewable: false,
      autoRecurringEnabled: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'plan-monthly-pass',
      slug: 'exam-pass-monthly',
      name: 'NETDigital Exam Pass (30 Days)',
      description: 'Configurable 30-day access pass for eligible mock tests and downloadable study notes. Manual renewal only.',
      billingCycle: 'monthly',
      durationDays: 30,
      pricePaise: 19900,
      downloadLimit: 10,
      eligibleProductIds: [],
      eligibleMockTestIds: [],
      includedBenefits: [
        'Access plan-eligible mock tests for 30 days',
        'Detailed answer explanations & subject analytics',
        'Priority support ticket handling',
      ],
      trialDays: 0,
      visible: true,
      renewable: true,
      autoRecurringEnabled: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createInitialState(): CustomerCrmState {
  return {
    version: 1,
    customers: [], // Strictly zero fake customers!
    passwordHashes: {},
    sessions: [],
    verifications: [],
    loginEvents: [],
    adminNotes: [],
    auditLogs: [],
    membershipPlans: defaultPlans(),
    memberships: [],
    savedQuestions: [],
    notificationPrefs: {},
    notifications: [],
    tickets: [],
    attachmentFiles: {},
    privacyRequests: [],
  };
}

function ensureDirs(): void {
  if (!fs.existsSync(PRIVATE_DIR)) fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  if (!fs.existsSync(SUPPORT_ATTACHMENTS_DIR)) fs.mkdirSync(SUPPORT_ATTACHMENTS_DIR, { recursive: true });
}

export function loadCustomerCrmState(): CustomerCrmState {
  ensureDirs();
  if (!fs.existsSync(CRM_STATE_FILE)) {
    const fresh = createInitialState();
    saveCustomerCrmState(fresh);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(CRM_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CustomerCrmState>;
    const base = createInitialState();
    return {
      ...base,
      ...parsed,
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      passwordHashes: parsed.passwordHashes || {},
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      verifications: Array.isArray(parsed.verifications) ? parsed.verifications : [],
      loginEvents: Array.isArray(parsed.loginEvents) ? parsed.loginEvents : [],
      adminNotes: Array.isArray(parsed.adminNotes) ? parsed.adminNotes : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      membershipPlans: Array.isArray(parsed.membershipPlans) && parsed.membershipPlans.length > 0 ? parsed.membershipPlans : defaultPlans(),
      memberships: Array.isArray(parsed.memberships) ? parsed.memberships : [],
      savedQuestions: Array.isArray(parsed.savedQuestions) ? parsed.savedQuestions : [],
      notificationPrefs: parsed.notificationPrefs || {},
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      attachmentFiles: parsed.attachmentFiles || {},
      privacyRequests: Array.isArray(parsed.privacyRequests) ? parsed.privacyRequests : [],
    };
  } catch {
    return createInitialState();
  }
}

export function saveCustomerCrmState(state: CustomerCrmState): void {
  ensureDirs();
  const tmpPath = `${CRM_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, CRM_STATE_FILE);
}

export function appendCustomerAudit(
  state: CustomerCrmState,
  entry: {
    customerId?: string;
    actorEmail: string;
    action: string;
    reason: string;
    metadata?: Record<string, unknown>;
  }
): void {
  state.auditLogs.unshift({
    id: `caud-${crypto.randomBytes(4).toString('hex')}`,
    customerId: entry.customerId,
    actorEmail: entry.actorEmail,
    action: entry.action,
    reason: entry.reason,
    metadata: entry.metadata,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLogs.length > 500) state.auditLogs.length = 500;
}

export function appendCustomerLoginEvent(
  state: CustomerCrmState,
  entry: Omit<CustomerLoginEvent, 'id' | 'createdAt'>
): void {
  state.loginEvents.unshift({
    ...entry,
    id: `clog-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  });
  if (state.loginEvents.length > 500) state.loginEvents.length = 500;
}

export function getNotificationPrefs(
  state: CustomerCrmState,
  userId: string
): NotificationPreferenceRecord {
  return (
    state.notificationPrefs[userId] || {
      userId,
      inAppEnabled: true,
      orderUpdates: true,
      examReminders: true,
      membershipAlerts: true,
      supportReplies: true,
      marketingOptIn: false,
      updatedAt: new Date().toISOString(),
    }
  );
}

export function pushCustomerNotification(
  state: CustomerCrmState,
  input: {
    userId: string;
    userEmail?: string;
    type: CustomerNotificationType;
    title: string;
    message: string;
    actionUrl?: string;
    sentByEmail?: string;
    isMarketing?: boolean;
  }
): CustomerNotificationRecord | null {
  if (input.userId !== '*') {
    const prefs = getNotificationPrefs(state, input.userId);
    if (!prefs.inAppEnabled) return null;
    if (input.isMarketing && !prefs.marketingOptIn) return null;
  }
  const notif: CustomerNotificationRecord = {
    id: `notif-${crypto.randomBytes(4).toString('hex')}`,
    userId: input.userId,
    userEmail: input.userEmail,
    type: input.type,
    title: input.title,
    message: input.message,
    actionUrl: input.actionUrl,
    readBy: [],
    sentByEmail: input.sentByEmail,
    createdAt: new Date().toISOString(),
  };
  state.notifications.unshift(notif);
  if (state.notifications.length > 500) state.notifications.length = 500;
  return notif;
}

/**
 * Idempotent membership expiry sweep (safe to invoke from Cron Triggers or API).
 * IMPORTANT: Never revokes separately purchased permanent product entitlements!
 */
export function expireDueMemberships(state: CustomerCrmState): number {
  const nowMs = Date.now();
  let expiredCount = 0;
  for (const m of state.memberships) {
    if ((m.status === 'active' || m.status === 'trial') && new Date(m.expiresAt).getTime() <= nowMs) {
      m.status = 'expired';
      m.updatedAt = new Date().toISOString();
      expiredCount++;
      pushCustomerNotification(state, {
        userId: m.userId,
        userEmail: m.userEmail,
        type: 'membership_expiry',
        title: 'Membership expired',
        message: `Your ${m.planName} membership has expired. Separately purchased permanent PDFs remain accessible in your library.`,
        actionUrl: '/dashboard/memberships',
      });
    }
  }
  return expiredCount;
}

export function grantMembershipRecord(
  state: CustomerCrmState,
  input: {
    userId: string;
    userEmail: string;
    plan: MembershipPlanRecord;
    source: MembershipRecord['source'];
    orderId?: string;
    reason?: string;
    grantedByEmail?: string;
  }
): MembershipRecord {
  const now = new Date();
  const startsAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + input.plan.durationDays * 86_400_000).toISOString();

  // Check for existing active/expired record for renewal count
  const prev = state.memberships.find((m) => m.userId === input.userId && m.planId === input.plan.id);
  const renewalCount = prev ? prev.renewalCount + 1 : 0;

  const rec: MembershipRecord = {
    id: `mem-${crypto.randomBytes(4).toString('hex')}`,
    userId: input.userId,
    userEmail: input.userEmail.toLowerCase(),
    planId: input.plan.id,
    planName: input.plan.name,
    status: input.source === 'trial' ? 'trial' : 'active',
    source: input.source,
    orderId: input.orderId,
    startsAt,
    expiresAt,
    renewalCount,
    reason: input.reason,
    grantedByEmail: input.grantedByEmail,
    createdAt: startsAt,
    updatedAt: startsAt,
  };
  state.memberships.unshift(rec);

  pushCustomerNotification(state, {
    userId: input.userId,
    userEmail: input.userEmail,
    type: 'membership_expiry',
    title: `${input.plan.name} activated`,
    message: `Active until ${expiresAt.slice(0, 10)}. Manual renewal only — no automatic charges.`,
    actionUrl: '/dashboard/memberships',
  });
  return rec;
}

export function createCustomerSession(
  state: CustomerCrmState,
  userId: string,
  opts: { deviceLabel: string; ipSummary: string; rememberMe: boolean }
): { token: string; session: CustomerSessionRecord } {
  const token = generateOpaqueToken(32);
  const tokenHash = sha256Hex(token);
  const now = new Date();
  const ttlMs = opts.rememberMe ? 30 * 86_400_000 : 24 * 3_600_000;
  const session: StoredCustomerSession = {
    id: `csess-${crypto.randomBytes(5).toString('hex')}`,
    userId,
    tokenHash,
    deviceLabel: opts.deviceLabel.slice(0, 80) || 'Web Browser',
    ipSummary: opts.ipSummary.slice(0, 48) || 'Unknown',
    rememberMe: opts.rememberMe,
    expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
    revokedAt: null,
    lastSeenAt: now.toISOString(),
    createdAt: now.toISOString(),
  };
  state.sessions.unshift(session);
  if (state.sessions.length > 500) state.sessions.length = 500;
  const { tokenHash: _omit, ...publicSession } = session;
  void _omit;
  return { token, session: publicSession };
}

export function sanitizeCustomerForClient(c: CustomerProfileRecord): CustomerProfileRecord {
  return { ...c };
}

export function anonymizeCustomerRecord(
  state: CustomerCrmState,
  customerId: string,
  actorEmail: string,
  reason: string
): CustomerProfileRecord | null {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) return null;
  const now = new Date().toISOString();
  const anonSuffix = crypto.randomBytes(4).toString('hex');

  customer.fullName = 'Deleted Account';
  customer.email = `deleted+${anonSuffix}@anonymized.invalid`;
  customer.mobileNumber = '';
  customer.emailVerified = false;
  customer.mobileVerified = false;
  customer.profilePhotoUrl = undefined;
  customer.stateName = '';
  customer.targetExam = '';
  customer.accountStatus = 'deactivated';
  customer.statusReason = `Account anonymized per deletion request: ${reason}`;
  customer.statusChangedBy = actorEmail;
  customer.statusChangedAt = now;
  customer.anonymizedAt = now;
  customer.updatedAt = now;

  // Remove password hash & revoke all sessions
  delete state.passwordHashes[customerId];
  for (const s of state.sessions) {
    if (s.userId === customerId && !s.revokedAt) s.revokedAt = now;
  }

  // Note: Financial orders & invoices in commerceStore are strictly preserved!
  appendCustomerAudit(state, {
    customerId,
    actorEmail,
    action: 'ACCOUNT_ANONYMIZED',
    reason: `${reason} (financial records retained for accounting)`,
  });
  return customer;
}
