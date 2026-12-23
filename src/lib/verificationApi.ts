/**
 * NETDigital — Phase 7 Typed Client API Helpers for the Centralized Verification Centre.
 */
import type {
  AdminAuditLogEntry,
  ContentRevisionRecord,
  FieldDiffEntry,
  PdfInspectionResult,
  PublishingHistoryEntry,
  PublishingJobRecord,
  UnifiedVerificationStatus,
  VerificationChecklistTemplate,
  VerificationDashboardStats,
  VerificationHistoryEntry,
  VerificationModule,
  VerificationPermission,
  VerificationPolicyConfig,
  VerificationPriority,
  VerificationRequestRecord,
} from '../shared/verificationCentre';

function headers(actorEmail?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-requested-with': 'NETodayAdmin',
    ...(actorEmail ? { 'x-actor-email': actorEmail } : {}),
  };
}

async function readJson<T>(res: Response): Promise<T & { ok: boolean; error?: string }> {
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  return { ...data, ok: res.ok && data.ok !== false } as T & { ok: boolean; error?: string };
}

export async function fetchVerificationDashboard(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/dashboard', { headers: headers(actorEmail) });
  return readJson<{
    stats?: VerificationDashboardStats;
    byModule?: Record<string, number>;
    policy?: VerificationPolicyConfig;
    recentActivity?: AdminAuditLogEntry[];
    inventorySummary?: Record<string, number>;
  }>(res);
}

export async function fetchVerificationRequests(
  params?: { module?: string; status?: string; priority?: string; reviewer?: string; search?: string; from?: string; to?: string },
  actorEmail?: string
) {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v && v !== 'all') qs.set(k, v);
  });
  const res = await fetch(`/api/admin/verification/requests?${qs.toString()}`, { headers: headers(actorEmail) });
  const data = await readJson<{ items?: VerificationRequestRecord[]; total?: number }>(res);
  return { ok: data.ok, items: data.items || [], total: data.total || 0 };
}

export async function createUnifiedVerificationRequest(
  payload: {
    module: VerificationModule;
    recordId: string;
    title: string;
    summary?: string;
    priority?: VerificationPriority;
    assignedReviewer?: string;
    snapshot?: Record<string, unknown>;
  },
  actorEmail?: string
) {
  const res = await fetch('/api/admin/verification/requests', {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ item?: VerificationRequestRecord }>(res);
}

export async function fetchVerificationRequestDetail(id: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/verification/requests/${encodeURIComponent(id)}`, {
    headers: headers(actorEmail),
  });
  return readJson<{
    item?: VerificationRequestRecord;
    history?: VerificationHistoryEntry[];
    checklists?: VerificationChecklistTemplate[];
    revisions?: ContentRevisionRecord[];
    missingMandatory?: string[];
  }>(res);
}

export async function transitionVerificationRequest(
  id: string,
  payload: { toStatus: UnifiedVerificationStatus; reason?: string; versionLock?: number },
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/verification/requests/${encodeURIComponent(id)}/transition`, {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ item?: VerificationRequestRecord; missingMandatory?: string[] }>(res);
}

export async function saveRequestChecklistResults(
  id: string,
  results: Array<{ checklistId: string; itemId: string; passed: boolean; note?: string }>,
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/verification/requests/${encodeURIComponent(id)}/checklist`, {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify({ results }),
  });
  return readJson<{ missingMandatory?: string[] }>(res);
}

export async function runBulkVerification(
  payload: {
    ids: string[];
    action: 'assign_reviewer' | 'set_priority' | 'approve' | 'reject' | 'correction_required';
    reason?: string;
    assignedReviewer?: string;
    priority?: VerificationPriority;
  },
  actorEmail?: string
) {
  const res = await fetch('/api/admin/verification/bulk', {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ succeeded?: string[]; failed?: Array<{ id: string; title: string; error: string }> }>(res);
}

// Module workspaces
export async function fetchVerifyProducts(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/products', { headers: headers(actorEmail) });
  return readJson<{
    products?: Array<{
      id: string;
      title: string;
      status: string;
      verificationStatus: string;
      regularPricePaise: number;
      discountedPricePaise: number;
      coverImage: string;
      currentFile: { id: string; fileName: string; sizeBytes: number; sha256?: string; version: string } | null;
      inspection: PdfInspectionResult | null;
      readinessIssues: string[];
      canPublish: boolean;
    }>;
  }>(res);
}

export async function inspectProductPdf(productId: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/verification/pdfs/${encodeURIComponent(productId)}/inspect`, {
    method: 'POST',
    headers: headers(actorEmail),
  });
  return readJson<{ inspection?: PdfInspectionResult }>(res);
}

export async function fetchVerifyQuestions(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/questions', { headers: headers(actorEmail) });
  return readJson<{
    questions?: Array<{
      id: string;
      questionCode: string;
      subjectName: string;
      topicName?: string;
      difficulty: string;
      questionText: string;
      options: Array<{ id: string; index: number; text: string; isCorrect: boolean }>;
      explanation: string;
      sourceReference: string;
      verificationStatus: string;
      factualReviewByHuman: boolean;
      validation: { ok: boolean; errors: string[]; warnings: string[] };
      duplicateIds: string[];
    }>;
  }>(res);
}

export async function updateVerifyQuestion(
  id: string,
  payload: {
    questionText?: string;
    explanation?: string;
    sourceReference?: string;
    reviewerNotes?: string;
    flagAmbiguous?: boolean;
    humanVerified?: boolean;
    reason?: string;
  },
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/verification/questions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: headers(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function fetchVerifyMockTests(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/mock-tests', { headers: headers(actorEmail) });
  return readJson<{
    tests?: Array<{
      id: string;
      title: string;
      durationMinutes: number;
      marksPerQuestion: number;
      negativeMarks: number;
      verificationStatus: string;
      questionRefs: Array<{ questionId: string }>;
      validation: {
        ok: boolean;
        errors: string[];
        warnings: string[];
        unverifiedQuestionIds: string[];
        duplicateQuestionIds: string[];
      };
    }>;
  }>(res);
}

export async function fetchVerifyWebsite(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/website', { headers: headers(actorEmail) });
  return readJson<{
    workflow?: { status: string; version: number };
    changedFields?: string[];
    diff?: FieldDiffEntry[];
    pages?: Array<{ id: string; title: string; slug: string; status: string }>;
  }>(res);
}

export async function fetchVerifyCustomers(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/customers', { headers: headers(actorEmail) });
  return readJson<{
    customers?: Array<{
      id: string;
      fullName: string;
      email: string;
      mobileNumber: string;
      emailVerified: boolean;
      mobileVerified: boolean;
      accountStatus: string;
      authProvider: string;
      lastLoginAt?: string | null;
      createdAt: string;
    }>;
    pendingPrivacyRequests?: Array<{ id: string; userEmail: string; requestType: string; reason: string }>;
    note?: string;
  }>(res);
}

export async function fetchVerifyPayments(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/payments', { headers: headers(actorEmail) });
  return readJson<{
    payments?: Array<{
      localOrderId: string;
      razorpayOrderId: string | null;
      razorpayPaymentId: string | null;
      expectedAmountPaise: number;
      capturedAmountPaise: number;
      currency: string;
      status: string;
      signatureVerified: boolean;
      webhookStatus: string;
      fulfillmentStatus: string;
      refundedPaise: number;
      createdAt: string;
    }>;
    note?: string;
  }>(res);
}

export async function fetchVerifyMembershipsCoupons(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/memberships-coupons', { headers: headers(actorEmail) });
  return readJson<{
    memberships?: Array<{ id: string; name: string; pricePaise: number; durationDays: number; billingCycle: string; validation: { ok: boolean; errors: string[] } }>;
    coupons?: Array<{ id: string; code: string; type: string; value: number; minOrderPaise: number; maxUses: number; usedCount: number; validation: { ok: boolean; errors: string[] } }>;
  }>(res);
}

// Checklists, Policy, Publishing & Audit
export async function fetchVerificationChecklists(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/checklists', { headers: headers(actorEmail) });
  return readJson<{ checklists?: VerificationChecklistTemplate[] }>(res);
}

export async function saveVerificationChecklist(
  payload: { id?: string; module: VerificationModule; name: string; description: string; enabled: boolean; items: Array<{ id?: string; label: string; helpText?: string; isMandatory: boolean }> },
  actorEmail?: string
) {
  const url = payload.id
    ? `/api/admin/verification/checklists/${encodeURIComponent(payload.id)}`
    : '/api/admin/verification/checklists';
  const res = await fetch(url, {
    method: payload.id ? 'PUT' : 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ checklist?: VerificationChecklistTemplate }>(res);
}

export async function fetchVerificationPolicy(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/policy', { headers: headers(actorEmail) });
  return readJson<{ policy?: VerificationPolicyConfig; permissionMatrix?: Record<string, VerificationPermission[]> }>(res);
}

export async function updateVerificationPolicy(patch: Partial<VerificationPolicyConfig>, actorEmail?: string) {
  const res = await fetch('/api/admin/verification/policy', {
    method: 'PUT',
    headers: headers(actorEmail),
    body: JSON.stringify(patch),
  });
  return readJson<{ policy?: VerificationPolicyConfig }>(res);
}

export async function updateVerificationPermissions(
  permissionMatrix: Record<string, VerificationPermission[]>,
  actorEmail?: string
) {
  const res = await fetch('/api/admin/verification/permissions', {
    method: 'PUT',
    headers: headers(actorEmail),
    body: JSON.stringify({ permissionMatrix }),
  });
  return readJson<{ permissionMatrix?: Record<string, VerificationPermission[]> }>(res);
}

export async function fetchPublishingData(actorEmail?: string) {
  const [jRes, hRes] = await Promise.all([
    fetch('/api/admin/verification/publishing/jobs', { headers: headers(actorEmail) }),
    fetch('/api/admin/verification/publishing/history', { headers: headers(actorEmail) }),
  ]);
  const j = await readJson<{ jobs?: PublishingJobRecord[] }>(jRes);
  const h = await readJson<{ history?: PublishingHistoryEntry[] }>(hRes);
  return { ok: j.ok && h.ok, jobs: j.jobs || [], history: h.history || [] };
}

export async function schedulePublication(requestId: string, scheduledForIst: string, actorEmail?: string) {
  const res = await fetch('/api/admin/verification/publishing/schedule', {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify({ requestId, scheduledForIst }),
  });
  return readJson<{ job?: PublishingJobRecord }>(res);
}

export async function cancelPublishingJob(jobId: string, reason: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/verification/publishing/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    headers: headers(actorEmail),
    body: JSON.stringify({ reason }),
  });
  return readJson(res);
}

export async function runDuePublications(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/publishing/run-due', {
    method: 'POST',
    headers: headers(actorEmail),
  });
  return readJson<{ published?: number; invalidated?: number; failed?: number }>(res);
}

export async function fetchAuditLogs(params?: { module?: string; actor?: string }, actorEmail?: string) {
  const qs = new URLSearchParams();
  if (params?.module && params.module !== 'all') qs.set('module', params.module);
  if (params?.actor) qs.set('actor', params.actor);
  const res = await fetch(`/api/admin/verification/audit-logs?${qs.toString()}`, { headers: headers(actorEmail) });
  return readJson<{ logs?: AdminAuditLogEntry[]; total?: number }>(res);
}

export async function exportVerificationCsv(actorEmail?: string) {
  const res = await fetch('/api/admin/verification/export/csv', { headers: headers(actorEmail) });
  if (!res.ok) return { ok: false, error: 'Failed to export verification CSV.' };
  return { ok: true, csv: await res.text() };
}

export async function compareRevisions(fromId: string, toId: string, actorEmail?: string) {
  const res = await fetch(
    `/api/admin/verification/revisions/compare?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}`,
    { headers: headers(actorEmail) }
  );
  return readJson<{ from?: ContentRevisionRecord; to?: ContentRevisionRecord; diff?: FieldDiffEntry[] }>(res);
}

export async function restoreRevision(revisionId: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/verification/revisions/${encodeURIComponent(revisionId)}/restore`, {
    method: 'POST',
    headers: headers(actorEmail),
  });
  return readJson<{ revision?: ContentRevisionRecord }>(res);
}
