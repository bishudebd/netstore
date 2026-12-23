/**
 * NETDigital — Phase 7 Shared Verification Centre Types, State Machine,
 * RBAC Matrix, Quality Validators, Diff Helper & Asia/Kolkata Scheduler Utils.
 * Pure TypeScript — safe for Node.js, Cloudflare Workers, and React bundles.
 */

export type VerificationModule =
  | 'product'
  | 'pdf_file'
  | 'question'
  | 'mock_test'
  | 'website_page'
  | 'website_config'
  | 'navigation_menu'
  | 'customer'
  | 'payment'
  | 'membership'
  | 'coupon'
  | 'staff_role';

export type UnifiedVerificationStatus =
  | 'draft'
  | 'pending_review'
  | 'under_review'
  | 'verified'
  | 'approved'
  | 'published'
  | 'correction_required'
  | 'rejected'
  | 'scheduled'
  | 'unpublished'
  | 'archived';

export type VerificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export type StaffVerificationRole =
  | 'super_admin'
  | 'content_editor'
  | 'question_editor'
  | 'reviewer'
  | 'product_manager'
  | 'finance_manager'
  | 'customer_support';

export type VerificationPermission =
  | 'create'
  | 'edit'
  | 'delete'
  | 'restore'
  | 'submit_for_review'
  | 'verify'
  | 'approve'
  | 'reject'
  | 'publish'
  | 'unpublish'
  | 'export';

export const ALL_VERIFICATION_MODULES: VerificationModule[] = [
  'product',
  'pdf_file',
  'question',
  'mock_test',
  'website_page',
  'website_config',
  'navigation_menu',
  'customer',
  'payment',
  'membership',
  'coupon',
  'staff_role',
];

export const ALL_VERIFICATION_PERMISSIONS: VerificationPermission[] = [
  'create',
  'edit',
  'delete',
  'restore',
  'submit_for_review',
  'verify',
  'approve',
  'reject',
  'publish',
  'unpublish',
  'export',
];

export const ALL_STAFF_ROLES: StaffVerificationRole[] = [
  'super_admin',
  'content_editor',
  'question_editor',
  'reviewer',
  'product_manager',
  'finance_manager',
  'customer_support',
];

export const MODULE_LABELS: Record<VerificationModule, string> = {
  product: 'Digital Product',
  pdf_file: 'PDF File',
  question: 'Question Bank',
  mock_test: 'Mock Test',
  website_page: 'Website Page',
  website_config: 'Homepage / Site Builder',
  navigation_menu: 'Navigation Menu',
  customer: 'Customer Account',
  payment: 'Razorpay Payment',
  membership: 'Membership Plan',
  coupon: 'Coupon / Discount',
  staff_role: 'Staff & Permissions',
};

export const STATUS_LABELS_V7: Record<UnifiedVerificationStatus, string> = {
  draft: 'Draft',
  pending_review: 'Pending Review',
  under_review: 'Under Review',
  verified: 'Verified',
  approved: 'Approved',
  published: 'Published',
  correction_required: 'Correction Required',
  rejected: 'Rejected',
  scheduled: 'Scheduled',
  unpublished: 'Unpublished',
  archived: 'Archived',
};

/**
 * Strict server-enforced workflow transition table:
 * Draft -> Pending Review -> Under Review -> Verified -> Approved -> Published
 * plus Correction Required, Rejected, Scheduled, Unpublished, Archived.
 */
export const VALID_WORKFLOW_TRANSITIONS: Record<UnifiedVerificationStatus, UnifiedVerificationStatus[]> = {
  draft: ['pending_review', 'archived'],
  pending_review: ['under_review', 'correction_required', 'rejected', 'archived'],
  under_review: ['verified', 'correction_required', 'rejected', 'pending_review'],
  verified: ['approved', 'correction_required', 'rejected'],
  approved: ['published', 'scheduled', 'correction_required', 'unpublished', 'archived'],
  published: ['unpublished', 'archived', 'correction_required'],
  correction_required: ['pending_review', 'under_review', 'draft', 'archived'],
  rejected: ['draft', 'pending_review', 'archived'],
  scheduled: ['published', 'approved', 'unpublished', 'archived'],
  unpublished: ['pending_review', 'approved', 'published', 'archived'],
  archived: ['draft', 'pending_review'],
};

export function canTransitionStatus(
  from: UnifiedVerificationStatus,
  to: UnifiedVerificationStatus
): boolean {
  if (from === to) return false;
  return (VALID_WORKFLOW_TRANSITIONS[from] || []).includes(to);
}

export function requiresReasonForStatus(status: UnifiedVerificationStatus): boolean {
  return status === 'rejected' || status === 'correction_required';
}

export const DEFAULT_VERIFICATION_PERMISSIONS: Record<StaffVerificationRole, VerificationPermission[]> = {
  super_admin: [...ALL_VERIFICATION_PERMISSIONS],
  content_editor: ['create', 'edit', 'submit_for_review', 'restore'],
  question_editor: ['create', 'edit', 'submit_for_review', 'restore'],
  reviewer: ['verify', 'reject', 'export'],
  product_manager: ['create', 'edit', 'delete', 'restore', 'submit_for_review', 'export'],
  finance_manager: ['verify', 'approve', 'reject', 'export'],
  customer_support: ['export'],
};

export function hasVerificationPermission(
  matrix: Record<string, VerificationPermission[]>,
  role: string,
  perm: VerificationPermission
): boolean {
  if (role === 'super_admin') return true;
  const list = matrix[role] || DEFAULT_VERIFICATION_PERMISSIONS[role as StaffVerificationRole] || [];
  return list.includes(perm);
}

export const MATERIAL_FIELDS_BY_MODULE: Record<VerificationModule, string[]> = {
  product: ['title', 'regularPricePaise', 'discountedPricePaise', 'description', 'fileVersion', 'downloadLimit', 'categoryId', 'copyrightInfo'],
  pdf_file: ['sha256', 'sizeBytes', 'fileName', 'pageCount'],
  question: ['questionText', 'options', 'correctOptionIndices', 'numericalAnswer', 'explanation', 'sourceReference', 'positiveMarks', 'negativeMarks'],
  mock_test: ['title', 'durationMinutes', 'marksPerQuestion', 'negativeMarks', 'questionRefs', 'sections', 'examPatternId', 'isFree', 'pricePaise'],
  website_page: ['title', 'slug', 'content', 'seoTitle', 'seoDescription'],
  website_config: ['sections', 'hero', 'announcementBar', 'footer', 'header'],
  navigation_menu: ['headerItems', 'footerColumns'],
  customer: ['email', 'mobileNumber'],
  payment: ['amountPaise', 'status', 'razorpayPaymentId'],
  membership: ['name', 'pricePaise', 'durationDays', 'includedBenefits', 'eligibleProductIds'],
  coupon: ['code', 'discountType', 'discountValue', 'minOrderPaise', 'maxUses', 'expiresAt'],
  staff_role: ['role', 'permissions'],
};

// Records
export interface VerificationPolicyConfig {
  allowSelfVerifyAndApprove: boolean;
  requireIndependentReviewerForSensitive: boolean;
  sensitiveModules: VerificationModule[];
  requireChecklistBeforeApprove: boolean;
  requireHumanReviewForEducationalContent: boolean;
  overdueThresholdHours: number;
}

export interface VerificationChecklistItem {
  id: string;
  label: string;
  helpText: string;
  isMandatory: boolean;
  sortOrder: number;
}

export interface VerificationChecklistTemplate {
  id: string;
  module: VerificationModule;
  name: string;
  description: string;
  enabled: boolean;
  items: VerificationChecklistItem[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationChecklistResult {
  checklistId: string;
  itemId: string;
  revisionId: string;
  passed: boolean;
  note: string;
  checkedBy: string;
  checkedAt: string;
}

export interface VerificationReviewEntry {
  id: string;
  requestId: string;
  revisionId?: string;
  reviewerEmail: string;
  reviewerRole: string;
  decision: 'comment' | 'verify' | 'approve' | 'reject' | 'correction_required' | 'flag_ambiguous';
  comment: string;
  isInternal: boolean;
  createdAt: string;
}

export interface VerificationHistoryEntry {
  id: string;
  requestId: string;
  revisionId?: string;
  actorEmail: string;
  actorRole: string;
  previousStatus: UnifiedVerificationStatus | null;
  newStatus: UnifiedVerificationStatus;
  action: string;
  reason: string;
  createdAt: string;
}

export interface VerificationRequestRecord {
  id: string;
  module: VerificationModule;
  recordId: string;
  revisionId: string;
  title: string;
  summary: string;
  status: UnifiedVerificationStatus;
  priority: VerificationPriority;
  submittedBy: string;
  assignedReviewer?: string | null;
  requiresIndependentReviewer: boolean;
  dueAt?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  publishedAt?: string | null;
  lastReason: string;
  validationErrors: string[];
  checklistResults: VerificationChecklistResult[];
  reviews: VerificationReviewEntry[];
  metadata: Record<string, unknown>;
  versionLock: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContentRevisionRecord {
  id: string;
  module: VerificationModule;
  recordId: string;
  revisionNumber: number;
  label: string;
  snapshot: Record<string, unknown>;
  changedFields: string[];
  isMaterialChange: boolean;
  statusAtSave: UnifiedVerificationStatus;
  authorEmail: string;
  createdAt: string;
}

export interface PublishingJobRecord {
  id: string;
  requestId?: string | null;
  module: VerificationModule;
  recordId: string;
  revisionId: string;
  title: string;
  scheduledForIst: string;
  scheduledForUtc: string;
  idempotencyKey: string;
  status: 'scheduled' | 'published' | 'cancelled' | 'failed' | 'invalidated';
  message: string;
  createdBy: string;
  executedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingHistoryEntry {
  id: string;
  jobId?: string | null;
  module: VerificationModule;
  recordId: string;
  revisionId?: string | null;
  action: 'published' | 'scheduled' | 'cancelled' | 'unpublished' | 'archived' | 'restored' | 'failed';
  actorEmail: string;
  note: string;
  createdAt: string;
}

export interface AdminAuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: string;
  module: VerificationModule | 'system' | 'policy' | 'publishing';
  recordId: string;
  revisionId?: string | null;
  action: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  reason: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PdfInspectionResult {
  productId: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  hasValidPdfHeader: boolean;
  estimatedPageCount: number | null;
  isDuplicate: boolean;
  duplicateProductIds: string[];
  hasEncryptionMarker: boolean;
  hasEmbeddedJavaScript: boolean;
  issues: string[];
  inspectedAt: string;
  disclaimer: string;
}

export interface VerificationDashboardStats {
  totalPendingReviews: number;
  underReviewCount: number;
  verifiedCount: number;
  approvedCount: number;
  rejectedCount: number;
  correctionRequiredCount: number;
  publishedCount: number;
  scheduledPublicationsCount: number;
  overdueReviewsCount: number;
  totalRequestsCount: number;
  recentActivityCount: number;
}

// ============================================================================
// Pure Validators (Zero external AI required; never auto-certify factual truth)
// ============================================================================

export function validateQuestionQuality(q: {
  questionText?: string;
  questionType?: string;
  options?: Array<{ text?: string }>;
  correctOptionIndices?: number[];
  numericalAnswer?: number | null;
  explanation?: string;
  sourceReference?: string;
  positiveMarks?: number;
  negativeMarks?: number;
  subjectName?: string;
  topicName?: string;
}): { ok: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!q.questionText || q.questionText.trim().length < 8) {
    errors.push('Question text is missing or too short (minimum 8 characters).');
  }
  if (!q.subjectName || !q.subjectName.trim()) {
    errors.push('Subject is required.');
  }
  if (typeof q.positiveMarks === 'number' && q.positiveMarks <= 0) {
    errors.push('Positive marks must be greater than zero.');
  }
  if (typeof q.negativeMarks === 'number' && q.negativeMarks < 0) {
    errors.push('Negative marks cannot be negative.');
  }
  if (
    typeof q.positiveMarks === 'number' &&
    typeof q.negativeMarks === 'number' &&
    q.negativeMarks > q.positiveMarks
  ) {
    warnings.push('Negative marking exceeds positive marks — please double-check official exam pattern.');
  }

  const isNumerical = q.questionType === 'numerical';
  if (isNumerical) {
    if (typeof q.numericalAnswer !== 'number' || Number.isNaN(q.numericalAnswer)) {
      errors.push('Numerical question requires a valid numeric answer.');
    }
  } else {
    const opts = q.options || [];
    if (opts.length < 2) {
      errors.push('At least 2 answer options are required.');
    }
    const normalized = opts.map((o) => String(o.text || '').trim().toLowerCase());
    if (normalized.some((t) => !t)) {
      errors.push('One or more answer options are empty.');
    }
    if (new Set(normalized.filter(Boolean)).size !== normalized.filter(Boolean).length) {
      errors.push('Duplicate answer options detected.');
    }
    const correct = q.correctOptionIndices || [];
    if (correct.length === 0) {
      errors.push('No correct answer key selected.');
    } else if (correct.some((idx) => idx < 0 || idx >= opts.length)) {
      errors.push('Correct answer index is out of range for the provided options.');
    }
  }

  if (!q.explanation || q.explanation.trim().length < 10) {
    warnings.push('Explanation is missing or brief — add reasoning for students.');
  }
  if (!q.sourceReference || !q.sourceReference.trim()) {
    warnings.push('Source reference is missing — cite textbook, official paper, or syllabus source.');
  }
  if (!q.topicName || !q.topicName.trim()) {
    warnings.push('Topic tag is missing.');
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateMockTestConfig(input: {
  title?: string;
  durationMinutes?: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  examPatternId?: string;
  instructions?: string;
  questionRefs: Array<{ questionId: string; sectionId?: string }>;
  sections?: Array<{ id: string; name: string; targetCount?: number }>;
  questionVerificationMap: Record<string, string>;
}): { ok: boolean; errors: string[]; warnings: string[]; unverifiedQuestionIds: string[]; duplicateQuestionIds: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!input.title || input.title.trim().length < 4) {
    errors.push('Mock test title is missing or too short.');
  }
  if (!input.durationMinutes || input.durationMinutes <= 0) {
    errors.push('Examination duration must be greater than 0 minutes.');
  }
  if (typeof input.marksPerQuestion !== 'number' || input.marksPerQuestion <= 0) {
    errors.push('Positive marks per question must be greater than zero.');
  }
  if (typeof input.negativeMarks === 'number' && input.negativeMarks < 0) {
    errors.push('Negative marks cannot be negative.');
  }
  if (input.questionRefs.length === 0) {
    errors.push('Mock test must include at least one question before publishing.');
  }

  const seen = new Set<string>();
  const duplicateQuestionIds: string[] = [];
  const unverifiedQuestionIds: string[] = [];
  for (const ref of input.questionRefs) {
    if (seen.has(ref.questionId)) duplicateQuestionIds.push(ref.questionId);
    seen.add(ref.questionId);
    const vStatus = input.questionVerificationMap[ref.questionId] || 'missing';
    if (vStatus !== 'verified' && vStatus !== 'approved' && vStatus !== 'published') {
      unverifiedQuestionIds.push(ref.questionId);
    }
  }
  if (duplicateQuestionIds.length > 0) {
    errors.push(`Duplicate question(s) detected: ${duplicateQuestionIds.length}.`);
  }
  if (unverifiedQuestionIds.length > 0) {
    errors.push(`${unverifiedQuestionIds.length} linked question(s) are not yet verified/approved.`);
  }
  if (!input.examPatternId) {
    warnings.push('No official exam pattern template linked.');
  }
  if (!input.instructions || input.instructions.trim().length < 15) {
    warnings.push('Examination instructions are brief or missing.');
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    unverifiedQuestionIds,
    duplicateQuestionIds,
  };
}

export function validateMembershipPricing(plan: {
  name?: string;
  pricePaise?: number;
  durationDays?: number;
  billingCycle?: string;
  includedBenefits?: string[];
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!plan.name || plan.name.trim().length < 2) errors.push('Plan name is required.');
  if (typeof plan.pricePaise !== 'number' || plan.pricePaise < 0) errors.push('Price cannot be negative.');
  if (plan.billingCycle === 'free' && (plan.pricePaise || 0) > 0) {
    errors.push('Free billing cycle must have price ₹0.');
  }
  if (typeof plan.durationDays !== 'number' || plan.durationDays <= 0) {
    errors.push('Duration must be at least 1 day.');
  }
  if (!plan.includedBenefits || plan.includedBenefits.length === 0) {
    errors.push('List at least one included benefit for transparency.');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCouponConfig(coupon: {
  code?: string;
  type?: 'percentage' | 'fixed';
  value?: number;
  minOrderPaise?: number;
  maxUses?: number;
  expiresAt?: string;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!coupon.code || coupon.code.trim().length < 3) errors.push('Coupon code must be at least 3 characters.');
  if (typeof coupon.value !== 'number' || coupon.value <= 0) errors.push('Discount value must be greater than zero.');
  if (coupon.type === 'percentage' && (coupon.value || 0) > 95) {
    errors.push('Percentage discount exceeds 95% safety limit.');
  }
  if (coupon.type === 'fixed' && typeof coupon.minOrderPaise === 'number' && coupon.minOrderPaise > 0) {
    if ((coupon.value || 0) >= coupon.minOrderPaise) {
      errors.push('Fixed discount would yield a zero or negative payable amount at minimum order.');
    }
  }
  if (typeof coupon.maxUses === 'number' && coupon.maxUses <= 0) {
    errors.push('Maximum usage limit must be at least 1.');
  }
  if (coupon.expiresAt && Number.isNaN(Date.parse(coupon.expiresAt))) {
    errors.push('Coupon expiry date is invalid.');
  }
  return { ok: errors.length === 0, errors };
}

export interface FieldDiffEntry {
  field: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

export function computeFieldDiff(
  beforeObj: Record<string, unknown> | null | undefined,
  afterObj: Record<string, unknown> | null | undefined
): FieldDiffEntry[] {
  const a = beforeObj || {};
  const b = afterObj || {};
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  return keys.map((field) => {
    const before = a[field];
    const after = b[field];
    const changed = JSON.stringify(before) !== JSON.stringify(after);
    return { field, before, after, changed };
  });
}

/**
 * Convert an Asia/Kolkata datetime string ("YYYY-MM-DDTHH:mm" or ISO) into UTC ISO string.
 */
export function parseIstToUtcIso(istInput: string): string | null {
  const trimmed = String(istInput || '').trim();
  if (!trimmed) return null;
  if (/[Zz]$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const normalized = trimmed.length === 16 ? `${trimmed}:00+05:30` : `${trimmed}+05:30`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function formatIstFromUtc(utcIso?: string | null): string {
  if (!utcIso) return '—';
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return utcIso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d) + ' IST';
}

export function sanitizeAuditMetadata(input?: Record<string, unknown>): Record<string, unknown> {
  if (!input || typeof input !== 'object') return {};
  const BLOCKED = /password|secret|token|key|cvv|pin|signature|authorization|cookie/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (BLOCKED.test(k)) continue;
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = typeof v === 'string' ? v.slice(0, 300) : v;
    }
  }
  return out;
}
