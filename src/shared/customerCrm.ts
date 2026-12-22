/**
 * NETDigital — Phase 6 Shared Customer CRM, Student Dashboard, Membership,
 * Support Centre, Notification, Privacy & Rule-Based Study Recommendation Types.
 * Pure TypeScript — safe for Node.js, Cloudflare Workers, and React bundles.
 */

export type CustomerAccountStatus =
  | 'active'
  | 'pending_verification'
  | 'suspended'
  | 'restricted'
  | 'deactivated'
  | 'deletion_requested';

export type MembershipBillingCycle = 'free' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export type MembershipStatus = 'active' | 'expired' | 'cancelled' | 'trial' | 'pending';

export type SupportTicketCategory =
  | 'payment_issue'
  | 'pdf_download_issue'
  | 'mock_test_issue'
  | 'account_issue'
  | 'membership_issue'
  | 'content_correction'
  | 'refund_request'
  | 'general_enquiry';

export type SupportTicketStatus = 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed' | 'reopened';
export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export type CustomerNotificationType =
  | 'purchase_confirmation'
  | 'new_product_release'
  | 'product_update'
  | 'upcoming_exam'
  | 'mock_test_result'
  | 'membership_expiry'
  | 'support_reply'
  | 'security_alert'
  | 'admin_announcement';

export interface CustomerProfileRecord {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  emailVerified: boolean;
  mobileVerified: boolean; // Kept strictly separate — never bypassed by email or admin toggle!
  accountStatus: CustomerAccountStatus;
  statusReason?: string;
  statusChangedBy?: string;
  statusChangedAt?: string;
  profilePhotoUrl?: string;
  preferredLanguage: string;
  targetExam: string;
  studyPreferences: {
    dailyMinutes: number;
    preferredSlot: 'morning' | 'afternoon' | 'evening' | 'night';
    focusSubjects: string[];
  };
  stateName?: string;
  role: 'customer' | 'student';
  authProvider: 'password' | 'google' | 'admin_created';
  lastLoginAt?: string | null;
  anonymizedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSessionRecord {
  id: string;
  userId: string;
  deviceLabel: string;
  ipSummary: string;
  rememberMe: boolean;
  expiresAt: string;
  revokedAt?: string | null;
  lastSeenAt: string;
  createdAt: string;
}

export interface CustomerLoginEvent {
  id: string;
  userId: string;
  email: string;
  outcome: 'success' | 'failed' | 'logout' | 'blocked_status' | 'password_reset';
  deviceLabel: string;
  ipSummary: string;
  note?: string;
  createdAt: string;
}

export interface CustomerAdminNote {
  id: string;
  customerId: string;
  authorEmail: string;
  note: string;
  createdAt: string;
}

export interface CustomerAuditLog {
  id: string;
  customerId?: string;
  actorEmail: string;
  action: string;
  reason: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface MembershipPlanRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  billingCycle: MembershipBillingCycle;
  durationDays: number;
  pricePaise: number;
  downloadLimit: number;
  eligibleProductIds: string[];
  eligibleMockTestIds: string[];
  includedBenefits: string[];
  trialDays: number;
  visible: boolean;
  renewable: boolean;
  autoRecurringEnabled: boolean; // Always false unless separate recurring integration authorized
  createdAt: string;
  updatedAt: string;
}

export interface MembershipRecord {
  id: string;
  userId: string;
  userEmail: string;
  planId: string;
  planName: string;
  status: MembershipStatus;
  source: 'paid_order' | 'free_plan' | 'trial' | 'admin_complimentary';
  orderId?: string;
  startsAt: string;
  expiresAt: string;
  cancelledAt?: string | null;
  renewalCount: number;
  reason?: string;
  grantedByEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedQuestionRecord {
  id: string;
  userId: string;
  questionId: string;
  subject: string;
  topic: string;
  questionText: string;
  note?: string;
  createdAt: string;
}

export interface NotificationPreferenceRecord {
  userId: string;
  inAppEnabled: boolean;
  orderUpdates: boolean;
  examReminders: boolean;
  membershipAlerts: boolean;
  supportReplies: boolean;
  marketingOptIn: boolean;
  updatedAt: string;
}

export interface CustomerNotificationRecord {
  id: string;
  userId: string; // specific customer id or '*' for broadcast
  userEmail?: string;
  type: CustomerNotificationType;
  title: string;
  message: string;
  actionUrl?: string;
  readBy: string[];
  sentByEmail?: string;
  createdAt: string;
}

export interface SupportMessageRecord {
  id: string;
  ticketId: string;
  authorId: string;
  authorEmail: string;
  authorRole: 'customer' | 'staff';
  isInternalNote: boolean;
  message: string;
  createdAt: string;
}

export interface SupportAttachmentRecord {
  id: string;
  ticketId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedTo?: string;
  reopenedCount: number;
  resolvedAt?: string | null;
  messages: SupportMessageRecord[];
  attachments: SupportAttachmentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyRequestRecord {
  id: string;
  userId: string;
  userEmail: string;
  requestType: 'data_export' | 'account_deletion';
  status: 'pending' | 'approved' | 'completed' | 'rejected';
  reason: string;
  reviewerEmail?: string;
  reviewNote?: string;
  financialRecordsRetained: boolean;
  requestedAt: string;
  processedAt?: string | null;
}

export interface StudyRecommendation {
  id: string;
  title: string;
  type: 'practice_test' | 'product' | 'revision' | 'profile_action';
  targetId?: string;
  targetUrl?: string;
  reason: string; // Always explain WHY a recommendation is shown; never guarantee exam success!
  priority: 'high' | 'medium' | 'low';
}

export interface CustomerAnalyticsSummary {
  totalRegistered: number;
  verifiedEmailCount: number;
  activeCustomers: number;
  suspendedOrRestricted: number;
  premiumMembers: number;
  newRegistrationsInRange: number;
  returningCustomers: number;
  repeatPurchasers: number;
  averageOrderValuePaise: number;
  retentionPercent: number | null; // null if insufficient data — never invent estimates!
  examParticipants: number;
  totalDownloads: number;
  membershipRenewals: number;
  openSupportTickets: number;
  resolvedSupportTickets: number;
  dataNote: string;
}

export function computeProfileCompletion(profile: Partial<CustomerProfileRecord>): {
  percent: number;
  missingFields: string[];
} {
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: Boolean(profile.fullName && profile.fullName.trim().length >= 2), label: 'Full name' },
    { ok: Boolean(profile.email && profile.email.includes('@')), label: 'Email address' },
    { ok: Boolean(profile.emailVerified), label: 'Verified email' },
    { ok: Boolean(profile.mobileNumber && profile.mobileNumber.trim().length >= 7), label: 'Mobile number' },
    { ok: Boolean(profile.targetExam && profile.targetExam.trim().length > 0), label: 'Target examination' },
    { ok: Boolean(profile.preferredLanguage && profile.preferredLanguage.trim().length > 0), label: 'Preferred language' },
  ];
  const done = checks.filter((c) => c.ok).length;
  return {
    percent: Math.round((done / checks.length) * 100),
    missingFields: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

/**
 * Pure rule-based personalized study recommendations (zero external AI / paid APIs).
 * Never claims guaranteed examination success.
 */
export function buildStudyRecommendations(input: {
  profile: Partial<CustomerProfileRecord>;
  completedTestsCount: number;
  weakSubjects: Array<{ subject: string; accuracyPercent: number; incorrectCount: number }>;
  savedQuestionsCount: number;
  purchasedProductIds: string[];
  availableProducts: Array<{ id: string; slug: string; title: string; examName?: string }>;
  availableTests: Array<{ id: string; slug: string; title: string; isFree: boolean; examName?: string }>;
}): StudyRecommendation[] {
  const recs: StudyRecommendation[] = [];

  if (!input.profile.targetExam) {
    recs.push({
      id: 'rec-target-exam',
      title: 'Set your target examination',
      type: 'profile_action',
      targetUrl: '/dashboard/profile',
      reason: 'Adding a target exam helps tailor relevant guides and mock tests to your preparation.',
      priority: 'medium',
    });
  }

  for (const ws of input.weakSubjects.slice(0, 2)) {
    recs.push({
      id: `rec-weak-${ws.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: `Revise ${ws.subject}`,
      type: 'revision',
      targetUrl: '/dashboard/exams',
      reason: `Based on your recent accuracy (${ws.accuracyPercent}%) and ${ws.incorrectCount} incorrect answer(s) in ${ws.subject}.`,
      priority: 'high',
    });
  }

  if (input.savedQuestionsCount > 0) {
    recs.push({
      id: 'rec-saved-q',
      title: `Review ${input.savedQuestionsCount} bookmarked question(s)`,
      type: 'revision',
      targetUrl: '/dashboard/exams',
      reason: 'Re-attempting bookmarked questions helps strengthen recall before timed tests.',
      priority: 'medium',
    });
  }

  const targetLower = (input.profile.targetExam || '').toLowerCase();
  const matchedTest = input.availableTests.find(
    (t) =>
      (targetLower && (t.title.toLowerCase().includes(targetLower) || (t.examName || '').toLowerCase().includes(targetLower))) ||
      (input.completedTestsCount === 0 && t.isFree)
  );
  if (matchedTest) {
    recs.push({
      id: `rec-test-${matchedTest.id}`,
      title: `Practice: ${matchedTest.title}`,
      type: 'practice_test',
      targetId: matchedTest.id,
      targetUrl: `/mock-test/${matchedTest.slug}`,
      reason:
        input.completedTestsCount === 0
          ? 'You have not attempted a mock test yet — starting with a free test helps benchmark your pace.'
          : `Matches your selected target examination (${input.profile.targetExam}).`,
      priority: 'high',
    });
  }

  const matchedProd = input.availableProducts.find(
    (p) =>
      !input.purchasedProductIds.includes(p.id) &&
      (!targetLower ||
        p.title.toLowerCase().includes(targetLower) ||
        (p.examName || '').toLowerCase().includes(targetLower))
  );
  if (matchedProd) {
    recs.push({
      id: `rec-prod-${matchedProd.id}`,
      title: matchedProd.title,
      type: 'product',
      targetId: matchedProd.id,
      targetUrl: `/product/${matchedProd.slug}`,
      reason: targetLower
        ? `Recommended study material aligned with ${input.profile.targetExam} that you do not own yet.`
        : 'Popular published edition not yet in your Digital Library.',
      priority: 'low',
    });
  }

  return recs.slice(0, 6);
}

export function validatePasswordStrength(password: string): { ok: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, error: 'Password must include both letters and numbers.' };
  }
  return { ok: true };
}
