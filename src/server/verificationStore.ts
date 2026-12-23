/**
 * NETDigital — Phase 7 Persistent Verification Centre Store.
 * Stores workflow requests, checklists, revisions, publishing jobs,
 * publishing history, and append-only audit logs in
 * `private_uploads/verification_centre_state.json` (gitignored, atomic writes).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DEFAULT_VERIFICATION_PERMISSIONS,
  sanitizeAuditMetadata,
  type AdminAuditLogEntry,
  type ContentRevisionRecord,
  type PdfInspectionResult,
  type PublishingHistoryEntry,
  type PublishingJobRecord,
  type VerificationChecklistTemplate,
  type VerificationHistoryEntry,
  type VerificationModule,
  type VerificationPermission,
  type VerificationPolicyConfig,
  type VerificationRequestRecord,
} from '../shared/verificationCentre.ts';

const PRIVATE_DIR = path.resolve(process.cwd(), 'private_uploads');
const STORE_PATH = path.join(PRIVATE_DIR, 'verification_centre_state.json');

export interface VerificationCentreState {
  policy: VerificationPolicyConfig;
  permissionMatrix: Record<string, VerificationPermission[]>;
  requests: VerificationRequestRecord[];
  checklists: VerificationChecklistTemplate[];
  history: VerificationHistoryEntry[];
  revisions: ContentRevisionRecord[];
  publishingJobs: PublishingJobRecord[];
  publishingHistory: PublishingHistoryEntry[];
  auditLogs: AdminAuditLogEntry[];
  pdfInspections: Record<string, PdfInspectionResult>;
  updatedAt: string;
}

function buildDefaultChecklists(now: string): VerificationChecklistTemplate[] {
  const mk = (
    id: string,
    module: VerificationModule,
    name: string,
    description: string,
    items: Array<{ id: string; label: string; helpText: string; isMandatory: boolean }>
  ): VerificationChecklistTemplate => ({
    id,
    module,
    name,
    description,
    enabled: true,
    items: items.map((it, i) => ({ ...it, sortOrder: i })),
    createdBy: 'system',
    createdAt: now,
    updatedAt: now,
  });

  return [
    mk('chk-product-default', 'product', 'Digital Product Release Checklist', 'Required before publishing any paid or free digital edition.', [
      { id: 'prd-1', label: 'Product title, category & syllabus description reviewed', helpText: 'Confirm zero misleading or guaranteed-success claims.', isMandatory: true },
      { id: 'prd-2', label: 'Regular price & sale price verified', helpText: 'Check INR pricing and discount display.', isMandatory: true },
      { id: 'prd-3', label: 'Product cover image & copyright notice confirmed', helpText: 'Verify publishing rights and branding.', isMandatory: true },
      { id: 'prd-4', label: 'PDF file integrity & download rules checked', helpText: 'Confirm attached file, version, and access validity.', isMandatory: true },
      { id: 'prd-5', label: 'SEO metadata & free sample preview reviewed', helpText: 'Optional check for discoverability.', isMandatory: false },
    ]),
    mk('chk-pdf-default', 'pdf_file', 'PDF Quality & Rights Checklist', 'Human review required — structural checks alone do not verify factual accuracy.', [
      { id: 'pdf-1', label: 'Pages checked for missing or blank pages', helpText: 'Inspect start, middle, and ending pages.', isMandatory: true },
      { id: 'pdf-2', label: 'Formatting, fonts & readability verified', helpText: 'Check mobile & desktop readability.', isMandatory: true },
      { id: 'pdf-3', label: 'Educational questions, answers & facts reviewed by human', helpText: 'Required human accuracy check.', isMandatory: true },
      { id: 'pdf-4', label: 'Source references & copyright permissions confirmed', helpText: 'Ensure proper attribution and rights.', isMandatory: true },
    ]),
    mk('chk-question-default', 'question', 'Question Bank Quality Checklist', 'Ensure unambiguous wording, valid key, and cited explanation.', [
      { id: 'q-1', label: 'Question wording & answer options unambiguous', helpText: 'No duplicate or misleading options.', isMandatory: true },
      { id: 'q-2', label: 'Correct answer key manually verified by human', helpText: 'Cross-check official key or standard textbook.', isMandatory: true },
      { id: 'q-3', label: 'Explanation accurate & source reference cited', helpText: 'Include year/source when available.', isMandatory: true },
    ]),
    mk('chk-mock-default', 'mock_test', 'Mock Test Pre-Publish Checklist', 'Validate official pattern alignment and verified question coverage.', [
      { id: 'mt-1', label: 'Exam pattern, duration & marking scheme verified', helpText: 'Confirm positive & negative marking.', isMandatory: true },
      { id: 'mt-2', label: 'All linked questions verified & no duplicates', helpText: 'Run automated validator before approval.', isMandatory: true },
      { id: 'mt-3', label: 'Instructions & access restrictions reviewed', helpText: 'Confirm free vs paid access rules.', isMandatory: true },
    ]),
    mk('chk-web-default', 'website_config', 'Website Content Approval Checklist', 'Review desktop, tablet, and mobile preview before replacing live content.', [
      { id: 'web-1', label: 'Desktop, tablet & mobile layout checked', helpText: 'Ensure no horizontal overflow or clipped CTAs.', isMandatory: true },
      { id: 'web-2', label: 'External links, images & SEO metadata checked', helpText: 'Confirm valid HTTPS links and alt text.', isMandatory: true },
    ]),
    mk('chk-membership-default', 'membership', 'Membership & Coupon Pricing Checklist', 'Prevent negative payable amounts or conflicting access rules.', [
      { id: 'mem-1', label: 'Pricing, duration & manual-renewal terms verified', helpText: 'No unintended auto-recurring charges.', isMandatory: true },
      { id: 'mem-2', label: 'Included benefits & product access rules validated', helpText: 'Confirm permanent PDFs stay unaffected.', isMandatory: true },
    ]),
    mk('chk-coupon-default', 'coupon', 'Coupon Guardrail Checklist', 'Verify discount caps, expiry, and minimum purchase amounts.', [
      { id: 'cpn-1', label: 'Discount cannot produce zero/negative order total', helpText: 'Verify min order exceeds fixed discount.', isMandatory: true },
      { id: 'cpn-2', label: 'Expiry date, usage limit & eligible items verified', helpText: 'Check IST expiry window.', isMandatory: true },
    ]),
  ];
}

function defaultState(): VerificationCentreState {
  const now = new Date().toISOString();
  return {
    policy: {
      allowSelfVerifyAndApprove: true,
      requireIndependentReviewerForSensitive: true,
      sensitiveModules: ['payment', 'staff_role'],
      requireChecklistBeforeApprove: true,
      requireHumanReviewForEducationalContent: true,
      overdueThresholdHours: 48,
    },
    permissionMatrix: Object.fromEntries(
      Object.entries(DEFAULT_VERIFICATION_PERMISSIONS).map(([role, perms]) => [role, [...perms]])
    ),
    requests: [],
    checklists: buildDefaultChecklists(now),
    history: [],
    revisions: [],
    publishingJobs: [],
    publishingHistory: [],
    auditLogs: [],
    pdfInspections: {},
    updatedAt: now,
  };
}

export function loadVerificationState(): VerificationCentreState {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return defaultState();
    }
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<VerificationCentreState>;
    const base = defaultState();
    return {
      policy: { ...base.policy, ...(raw.policy || {}) },
      permissionMatrix: raw.permissionMatrix || base.permissionMatrix,
      requests: Array.isArray(raw.requests) ? raw.requests : [],
      checklists: Array.isArray(raw.checklists) && raw.checklists.length > 0 ? raw.checklists : base.checklists,
      history: Array.isArray(raw.history) ? raw.history : [],
      revisions: Array.isArray(raw.revisions) ? raw.revisions : [],
      publishingJobs: Array.isArray(raw.publishingJobs) ? raw.publishingJobs : [],
      publishingHistory: Array.isArray(raw.publishingHistory) ? raw.publishingHistory : [],
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
      pdfInspections: raw.pdfInspections && typeof raw.pdfInspections === 'object' ? raw.pdfInspections : {},
      updatedAt: raw.updatedAt || base.updatedAt,
    };
  } catch {
    return defaultState();
  }
}

export function saveVerificationState(state: VerificationCentreState): void {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true, mode: 0o700 });
  state.updatedAt = new Date().toISOString();
  const tmp = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, STORE_PATH);
}

/**
 * Append-only immutable audit event (strips passwords, secrets, tokens, keys).
 */
export function appendVerificationAudit(
  state: VerificationCentreState,
  entry: Omit<AdminAuditLogEntry, 'id' | 'createdAt'>
): AdminAuditLogEntry {
  const rec: AdminAuditLogEntry = {
    id: `aud-${crypto.randomBytes(5).toString('hex')}`,
    actorEmail: String(entry.actorEmail || 'system').slice(0, 140),
    actorRole: String(entry.actorRole || 'unknown').slice(0, 60),
    module: entry.module,
    recordId: String(entry.recordId || '').slice(0, 120),
    revisionId: entry.revisionId || null,
    action: String(entry.action || 'action').slice(0, 80),
    previousStatus: entry.previousStatus || null,
    newStatus: entry.newStatus || null,
    reason: String(entry.reason || '').slice(0, 500),
    metadata: sanitizeAuditMetadata(entry.metadata),
    createdAt: new Date().toISOString(),
  };
  state.auditLogs.unshift(rec);
  if (state.auditLogs.length > 5000) state.auditLogs.length = 5000;
  return rec;
}

export function appendVerificationHistory(
  state: VerificationCentreState,
  entry: Omit<VerificationHistoryEntry, 'id' | 'createdAt'>
): VerificationHistoryEntry {
  const rec: VerificationHistoryEntry = {
    id: `vh-${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  state.history.unshift(rec);
  if (state.history.length > 5000) state.history.length = 5000;
  return rec;
}

export function appendPublishingHistory(
  state: VerificationCentreState,
  entry: Omit<PublishingHistoryEntry, 'id' | 'createdAt'>
): PublishingHistoryEntry {
  const rec: PublishingHistoryEntry = {
    id: `ph-${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  state.publishingHistory.unshift(rec);
  if (state.publishingHistory.length > 2000) state.publishingHistory.length = 2000;
  return rec;
}

/**
 * Pure structural PDF inspection (no external AI APIs, never claims factual accuracy).
 */
export function inspectPdfBuffer(
  productId: string,
  fileName: string,
  buf: Buffer,
  existingHashes: Array<{ productId: string; sha256: string }>
): PdfInspectionResult {
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const headerAscii = buf.subarray(0, 16).toString('ascii');
  const hasValidPdfHeader = headerAscii.startsWith('%PDF-');
  const textSample = buf.toString('latin1');
  const pageMatches = textSample.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  const estimatedPageCount = pageMatches ? pageMatches.length : null;
  const hasEncryptionMarker = /\/Encrypt\b/.test(textSample);
  const hasEmbeddedJavaScript = /\/JavaScript\b|\/JS\b/.test(textSample);

  const duplicateProductIds = existingHashes
    .filter((h) => h.sha256 === sha256 && h.productId !== productId)
    .map((h) => h.productId);

  const issues: string[] = [];
  if (!hasValidPdfHeader) issues.push('Invalid PDF signature (missing %PDF- header).');
  if (buf.length < 100) issues.push('File size is unusually small (< 100 bytes).');
  if (hasEncryptionMarker) issues.push('PDF appears encrypted/password-protected.');
  if (hasEmbeddedJavaScript) issues.push('PDF contains embedded JavaScript markers — inspect carefully.');
  if (duplicateProductIds.length > 0) {
    issues.push(`Duplicate file content detected (matches product: ${duplicateProductIds.join(', ')}).`);
  }
  if (estimatedPageCount === 0) issues.push('No readable page objects detected.');

  return {
    productId,
    fileName,
    sizeBytes: buf.length,
    sha256,
    hasValidPdfHeader,
    estimatedPageCount,
    isDuplicate: duplicateProductIds.length > 0,
    duplicateProductIds,
    hasEncryptionMarker,
    hasEmbeddedJavaScript,
    issues,
    inspectedAt: new Date().toISOString(),
    disclaimer:
      'Automated structural checks validate file signature, hash, size, and markers only. Human review is required for educational accuracy, formatting, and copyright compliance.',
  };
}

export function getMandatoryChecklistMissing(
  state: VerificationCentreState,
  reqItem: VerificationRequestRecord
): string[] {
  const activeLists = state.checklists.filter((c) => c.module === reqItem.module && c.enabled);
  const missing: string[] = [];
  for (const list of activeLists) {
    for (const item of list.items) {
      if (!item.isMandatory) continue;
      const result = reqItem.checklistResults.find(
        (r) => r.checklistId === list.id && r.itemId === item.id && r.revisionId === reqItem.revisionId
      );
      if (!result || !result.passed) {
        missing.push(item.label);
      }
    }
  }
  return missing;
}

export function invalidateApprovalsForRevision(
  state: VerificationCentreState,
  module: VerificationModule,
  recordId: string,
  newRevisionId: string,
  actorEmail: string,
  actorRole: string,
  reason: string
): number {
  let invalidated = 0;
  const now = new Date().toISOString();
  for (const vr of state.requests) {
    if (vr.module !== module || vr.recordId !== recordId) continue;
    if (['verified', 'approved', 'scheduled', 'published'].includes(vr.status)) {
      const prev = vr.status;
      vr.status = 'pending_review';
      vr.revisionId = newRevisionId;
      vr.verifiedAt = null;
      vr.verifiedBy = null;
      vr.approvedAt = null;
      vr.approvedBy = null;
      vr.lastReason = reason;
      vr.versionLock += 1;
      vr.updatedAt = now;
      appendVerificationHistory(state, {
        requestId: vr.id,
        revisionId: newRevisionId,
        actorEmail,
        actorRole,
        previousStatus: prev,
        newStatus: 'pending_review',
        action: 'approval_invalidated',
        reason,
      });
      appendVerificationAudit(state, {
        actorEmail,
        actorRole,
        module,
        recordId,
        revisionId: newRevisionId,
        action: 'approval_invalidated',
        previousStatus: prev,
        newStatus: 'pending_review',
        reason,
      });
      invalidated += 1;
    } else {
      vr.revisionId = newRevisionId;
      vr.updatedAt = now;
    }
  }

  for (const job of state.publishingJobs) {
    if (job.module === module && job.recordId === recordId && job.status === 'scheduled') {
      job.status = 'invalidated';
      job.message = `Invalidated due to material change: ${reason}`;
      job.updatedAt = now;
      appendPublishingHistory(state, {
        jobId: job.id,
        module,
        recordId,
        revisionId: job.revisionId,
        action: 'cancelled',
        actorEmail,
        note: job.message,
      });
    }
  }
  return invalidated;
}
