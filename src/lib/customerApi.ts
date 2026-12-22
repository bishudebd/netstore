/**
 * NETDigital — Phase 6 Typed Client API Helpers for Customer CRM, Auth,
 * Student Dashboard Summary, Saved Questions, Memberships, Support Tickets,
 * Notifications, Privacy Requests & Customer Analytics.
 */
import type {
  CustomerAccountStatus,
  CustomerAdminNote,
  CustomerAnalyticsSummary,
  CustomerAuditLog,
  CustomerLoginEvent,
  CustomerNotificationRecord,
  CustomerNotificationType,
  CustomerProfileRecord,
  MembershipPlanRecord,
  MembershipRecord,
  NotificationPreferenceRecord,
  PrivacyRequestRecord,
  SavedQuestionRecord,
  StudyRecommendation,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../shared/customerCrm';

function adminHeaders(actorEmail?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-requested-with': 'NETodayAdmin',
    ...(actorEmail ? { 'x-actor-email': actorEmail } : {}),
  };
}

function customerHeaders(userId?: string, email?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(userId ? { 'x-customer-uid': userId } : {}),
    ...(email ? { 'x-customer-email': email } : {}),
  };
}

async function readJson<T>(res: Response): Promise<T & { ok: boolean; error?: string }> {
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  return { ...data, ok: res.ok && data.ok !== false } as T & { ok: boolean; error?: string };
}

export interface AdminCustomerListItem extends CustomerProfileRecord {
  ordersCount: number;
  totalSpentPaise: number;
  activeMembership: string | null;
  completedTestsCount: number;
}

export interface StudentDashboardSummary {
  ok: boolean;
  profile?: CustomerProfileRecord;
  completion?: { percent: number; missingFields: string[] };
  stats?: {
    purchasedItemsCount: number;
    downloadsCount: number;
    completedTestsCount: number;
    savedQuestionsCount: number;
    activeMembershipsCount: number;
    unreadNotificationsCount: number;
    openTicketsCount: number;
  };
  activeMemberships?: MembershipRecord[];
  subjectPerformance?: Array<{ subject: string; correct: number; incorrect: number; attempted: number; accuracyPercent: number }>;
  weakSubjects?: Array<{ subject: string; accuracyPercent: number; incorrectCount: number }>;
  recentResults?: Array<{ id: string; testTitle: string; totalScore: number; submittedAt?: string }>;
  upcomingExams?: Array<{ id: string; slug: string; title: string; scheduleStart?: string | null }>;
  recommendations?: StudyRecommendation[];
}

// Student Dashboard & Profile
export async function fetchStudentSummary(userId: string, email: string): Promise<StudentDashboardSummary & { error?: string }> {
  const res = await fetch('/api/customer/dashboard-summary', { headers: customerHeaders(userId, email) });
  return readJson<StudentDashboardSummary>(res);
}

export async function fetchCustomerProfile(userId: string, email: string) {
  const res = await fetch('/api/customer/profile', { headers: customerHeaders(userId, email) });
  return readJson<{
    profile?: CustomerProfileRecord;
    completion?: { percent: number; missingFields: string[] };
    notificationPrefs?: NotificationPreferenceRecord;
  }>(res);
}

export async function updateCustomerCrmProfile(
  userId: string,
  email: string,
  patch: Partial<CustomerProfileRecord>
) {
  const res = await fetch('/api/customer/profile', {
    method: 'PUT',
    headers: customerHeaders(userId, email),
    body: JSON.stringify(patch),
  });
  return readJson<{ profile?: CustomerProfileRecord; completion?: { percent: number; missingFields: string[] } }>(res);
}

// Saved Questions
export async function fetchSavedQuestions(userId: string, email: string) {
  const res = await fetch('/api/customer/saved-questions', { headers: customerHeaders(userId, email) });
  const data = await readJson<{ savedQuestions?: SavedQuestionRecord[] }>(res);
  return { ok: data.ok, savedQuestions: data.savedQuestions || [] };
}

export async function removeSavedQuestion(userId: string, email: string, questionId: string) {
  const res = await fetch(`/api/customer/saved-questions/${encodeURIComponent(questionId)}`, {
    method: 'DELETE',
    headers: customerHeaders(userId, email),
  });
  return readJson(res);
}

// Memberships
export async function fetchCustomerMemberships(userId: string, email: string) {
  const res = await fetch('/api/customer/memberships', { headers: customerHeaders(userId, email) });
  const data = await readJson<{ memberships?: MembershipRecord[]; plans?: MembershipPlanRecord[] }>(res);
  return { ok: data.ok, memberships: data.memberships || [], plans: data.plans || [] };
}

export async function subscribeMembership(userId: string, email: string, planId: string, startTrial = false) {
  const res = await fetch('/api/memberships/subscribe', {
    method: 'POST',
    headers: customerHeaders(userId, email),
    body: JSON.stringify({ planId, startTrial }),
  });
  return readJson<{
    membership?: MembershipRecord;
    free?: boolean;
    trial?: boolean;
    requiresPayment?: boolean;
    message?: string;
  }>(res);
}

// Notifications
export async function fetchCustomerNotifications(userId: string, email: string) {
  const res = await fetch('/api/customer/notifications', { headers: customerHeaders(userId, email) });
  const data = await readJson<{
    notifications?: Array<CustomerNotificationRecord & { isRead: boolean }>;
    preferences?: NotificationPreferenceRecord;
  }>(res);
  return { ok: data.ok, notifications: data.notifications || [], preferences: data.preferences };
}

export async function markNotificationRead(userId: string, email: string, notifId: string) {
  const res = await fetch(`/api/customer/notifications/${encodeURIComponent(notifId)}/read`, {
    method: 'POST',
    headers: customerHeaders(userId, email),
  });
  return readJson(res);
}

export async function markAllNotificationsRead(userId: string, email: string) {
  const res = await fetch('/api/customer/notifications/read-all', {
    method: 'POST',
    headers: customerHeaders(userId, email),
  });
  return readJson(res);
}

export async function updateNotificationPreferences(
  userId: string,
  email: string,
  patch: Partial<NotificationPreferenceRecord>
) {
  const res = await fetch('/api/customer/notification-preferences', {
    method: 'PUT',
    headers: customerHeaders(userId, email),
    body: JSON.stringify(patch),
  });
  return readJson<{ preferences?: NotificationPreferenceRecord }>(res);
}

// Support Tickets (Customer)
export async function fetchCustomerTickets(userId: string, email: string) {
  const res = await fetch('/api/customer/tickets', { headers: customerHeaders(userId, email) });
  const data = await readJson<{ tickets?: SupportTicketRecord[] }>(res);
  return { ok: data.ok, tickets: data.tickets || [] };
}

export async function createCustomerTicket(
  userId: string,
  email: string,
  payload: { category: SupportTicketCategory; subject: string; description: string }
) {
  const res = await fetch('/api/customer/tickets', {
    method: 'POST',
    headers: customerHeaders(userId, email),
    body: JSON.stringify(payload),
  });
  return readJson<{ ticket?: SupportTicketRecord }>(res);
}

export async function replyCustomerTicket(userId: string, email: string, ticketId: string, message: string) {
  const res = await fetch(`/api/customer/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: 'POST',
    headers: customerHeaders(userId, email),
    body: JSON.stringify({ message }),
  });
  return readJson(res);
}

export async function reopenCustomerTicket(userId: string, email: string, ticketId: string) {
  const res = await fetch(`/api/customer/tickets/${encodeURIComponent(ticketId)}/reopen`, {
    method: 'POST',
    headers: customerHeaders(userId, email),
  });
  return readJson(res);
}

export async function uploadTicketAttachment(
  userId: string,
  email: string,
  ticketId: string,
  file: File
) {
  const res = await fetch(`/api/customer/tickets/${encodeURIComponent(ticketId)}/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'x-file-name': file.name,
      'x-customer-uid': userId,
      'x-customer-email': email,
    },
    body: file,
  });
  return readJson(res);
}

// Privacy
export async function exportCustomerData(userId: string, email: string) {
  const res = await fetch('/api/customer/privacy/export', {
    method: 'POST',
    headers: customerHeaders(userId, email),
  });
  return readJson<{ exportedAt?: string; data?: unknown; note?: string }>(res);
}

export async function requestAccountDeletion(userId: string, email: string, reason: string) {
  const res = await fetch('/api/customer/privacy/delete-request', {
    method: 'POST',
    headers: customerHeaders(userId, email),
    body: JSON.stringify({ reason }),
  });
  return readJson<{ request?: PrivacyRequestRecord }>(res);
}

// Admin Customer CRM
export async function fetchAdminCustomers(
  params?: { search?: string; status?: string; page?: number },
  actorEmail?: string
) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.status) qs.set('status', params.status);
  if (params?.page) qs.set('page', String(params.page));
  const res = await fetch(`/api/admin/customers?${qs.toString()}`, { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ customers?: AdminCustomerListItem[]; total?: number }>(res);
  return { ok: data.ok, customers: data.customers || [], total: data.total || 0 };
}

export async function createAdminCustomer(
  payload: { fullName: string; email: string; mobileNumber?: string; targetExam?: string; preferredLanguage?: string },
  actorEmail?: string
) {
  const res = await fetch('/api/admin/customers', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ customer?: CustomerProfileRecord }>(res);
}

export async function fetchAdminCustomerDetail(customerId: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
    headers: adminHeaders(actorEmail),
  });
  return readJson<{
    customer?: CustomerProfileRecord;
    completion?: { percent: number; missingFields: string[] };
    orders?: Array<Record<string, unknown>>;
    entitlements?: Array<Record<string, unknown>>;
    downloads?: Array<Record<string, unknown>>;
    examAttempts?: Array<Record<string, unknown>>;
    subjectPerformance?: Array<{ subject: string; correct: number; incorrect: number; accuracyPercent: number }>;
    memberships?: MembershipRecord[];
    notifications?: CustomerNotificationRecord[];
    tickets?: SupportTicketRecord[];
    loginActivity?: CustomerLoginEvent[];
    adminNotes?: CustomerAdminNote[];
    auditHistory?: CustomerAuditLog[];
  }>(res);
}

export async function updateAdminCustomerProfile(
  customerId: string,
  patch: { fullName?: string; preferredLanguage?: string; targetExam?: string; stateName?: string; reason?: string },
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
    method: 'PUT',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(patch),
  });
  return readJson<{ customer?: CustomerProfileRecord }>(res);
}

export async function updateAdminCustomerStatus(
  customerId: string,
  status: CustomerAccountStatus,
  reason: string,
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}/status`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify({ status, reason }),
  });
  return readJson<{ customer?: CustomerProfileRecord }>(res);
}

export async function addAdminCustomerNote(customerId: string, note: string, actorEmail?: string) {
  const res = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}/notes`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify({ note }),
  });
  return readJson(res);
}

export async function manageAdminCustomerMembership(
  customerId: string,
  payload: { action: 'grant' | 'cancel'; planId?: string; membershipId?: string; reason: string },
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}/membership`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function fetchAdminCustomerAnalytics(params?: { from?: string; to?: string }, actorEmail?: string) {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const res = await fetch(`/api/admin/analytics/customers?${qs.toString()}`, { headers: adminHeaders(actorEmail) });
  return readJson<{ analytics?: CustomerAnalyticsSummary }>(res);
}

export async function exportAdminCustomersCsv(actorEmail?: string) {
  const res = await fetch('/api/admin/customers/export/csv', { headers: adminHeaders(actorEmail) });
  if (!res.ok) return { ok: false, error: 'Failed to export customers CSV.' };
  return { ok: true, csv: await res.text() };
}

// Admin Memberships, Support, Notifications & Privacy
export async function fetchAdminMembershipPlans(actorEmail?: string) {
  const res = await fetch('/api/admin/memberships/plans', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ plans?: MembershipPlanRecord[]; activeMemberships?: MembershipRecord[] }>(res);
  return { ok: data.ok, plans: data.plans || [], activeMemberships: data.activeMemberships || [] };
}

export async function createAdminMembershipPlan(
  payload: {
    name: string;
    description: string;
    billingCycle: 'free' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
    durationDays: number;
    pricePaise: number;
    downloadLimit: number;
    trialDays: number;
    includedBenefits: string[];
    visible: boolean;
    renewable: boolean;
  },
  actorEmail?: string
) {
  const res = await fetch('/api/admin/memberships/plans', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ plan?: MembershipPlanRecord }>(res);
}

export async function runMembershipExpirySweep(actorEmail?: string) {
  const res = await fetch('/api/admin/memberships/expire-sweep', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
  });
  return readJson<{ expiredCount?: number }>(res);
}

export async function fetchAdminSupportTickets(
  params?: { status?: string; category?: string },
  actorEmail?: string
) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.category) qs.set('category', params.category);
  const res = await fetch(`/api/admin/support/tickets?${qs.toString()}`, { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ tickets?: SupportTicketRecord[] }>(res);
  return { ok: data.ok, tickets: data.tickets || [] };
}

export async function updateAdminTicket(
  ticketId: string,
  patch: { status?: SupportTicketStatus; priority?: SupportTicketPriority; assignedTo?: string },
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/support/tickets/${encodeURIComponent(ticketId)}`, {
    method: 'PUT',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(patch),
  });
  return readJson(res);
}

export async function replyAdminTicket(
  ticketId: string,
  message: string,
  isInternalNote: boolean,
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify({ message, isInternalNote }),
  });
  return readJson(res);
}

export async function fetchAdminNotifications(actorEmail?: string) {
  const res = await fetch('/api/admin/notifications', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ notifications?: CustomerNotificationRecord[] }>(res);
  return { ok: data.ok, notifications: data.notifications || [] };
}

export async function sendAdminNotification(
  payload: {
    userId: string;
    type: CustomerNotificationType;
    title: string;
    message: string;
    actionUrl?: string;
    isMarketing?: boolean;
  },
  actorEmail?: string
) {
  const res = await fetch('/api/admin/notifications/send', {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify(payload),
  });
  return readJson<{ skipped?: boolean; reason?: string }>(res);
}

export async function fetchAdminPrivacyRequests(actorEmail?: string) {
  const res = await fetch('/api/admin/privacy/requests', { headers: adminHeaders(actorEmail) });
  const data = await readJson<{ requests?: PrivacyRequestRecord[] }>(res);
  return { ok: data.ok, requests: data.requests || [] };
}

export async function processAdminPrivacyRequest(
  requestId: string,
  decision: 'approve' | 'reject',
  note: string,
  actorEmail?: string
) {
  const res = await fetch(`/api/admin/privacy/requests/${encodeURIComponent(requestId)}/process`, {
    method: 'POST',
    headers: adminHeaders(actorEmail),
    body: JSON.stringify({ decision, note }),
  });
  return readJson(res);
}
