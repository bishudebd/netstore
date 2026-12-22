import type { User } from '../lib/firebase';
import {
  DEFAULT_ROLE_MATRIX,
  DEFAULT_SITE_CONFIG,
  ALL_PERMISSIONS,
  type AdminProfileRecord,
  type AdminSessionRecord,
  type LoginHistoryEntry,
  type MarketingCampaign,
  type ParsedCsvQuestionRow,
  type PermissionKey,
  type RoleMatrix,
  type SecurityEventLog,
  type SiteConfig,
  type SiteRevisionRecord,
  type VerificationEntityType,
  type VerificationRequest,
  type VerificationStatus,
} from '../shared/siteBuilder';

export async function buildAdminHeaders(
  firebaseUser: User | null,
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'NETodayAdmin',
    ...(extra || {}),
  };
  if (firebaseUser) {
    try {
      const token = await firebaseUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Allow server to return explicit 401/403 status when token refresh fails
    }
  }
  return headers;
}

export async function fetchPublicSiteConfig(): Promise<{
  config: SiteConfig;
  campaigns: MarketingCampaign[];
}> {
  try {
    const res = await fetch('/api/site/config');
    if (!res.ok) return { config: DEFAULT_SITE_CONFIG, campaigns: [] };
    const data = (await res.json()) as {
      ok?: boolean;
      config?: SiteConfig;
      campaigns?: MarketingCampaign[];
    };
    if (data.ok && data.config) {
      return {
        config: data.config,
        campaigns: Array.isArray(data.campaigns) ? data.campaigns : [],
      };
    }
  } catch {
    // Graceful fallback to defaults when offline or before server boots
  }
  return { config: DEFAULT_SITE_CONFIG, campaigns: [] };
}

export async function fetchAdminSiteConfig(firebaseUser: User | null): Promise<{
  ok: boolean;
  published?: SiteConfig;
  draft?: SiteConfig;
  revisions?: SiteRevisionRecord[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/site/config', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    published?: SiteConfig;
    draft?: SiteConfig;
    revisions?: SiteRevisionRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not load site configuration.' };
  }
  return {
    ok: true,
    published: data.published,
    draft: data.draft,
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
  };
}

export async function saveSiteDraft(
  firebaseUser: User | null,
  config: SiteConfig,
  actorEmail?: string
): Promise<{ ok: boolean; draft?: SiteConfig; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/site/draft', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ config, actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    draft?: SiteConfig;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to save draft.' };
  }
  return { ok: true, draft: data.draft };
}

export async function publishSiteConfig(
  firebaseUser: User | null,
  config: SiteConfig,
  label: string,
  actorEmail?: string
): Promise<{
  ok: boolean;
  published?: SiteConfig;
  draft?: SiteConfig;
  revisions?: SiteRevisionRecord[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/site/publish', {
    method: 'POST',
    headers,
    body: JSON.stringify({ config, label, actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    published?: SiteConfig;
    draft?: SiteConfig;
    revisions?: SiteRevisionRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to publish site changes.' };
  }
  return {
    ok: true,
    published: data.published,
    draft: data.draft,
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
  };
}

export async function restoreSiteRevision(
  firebaseUser: User | null,
  revisionId: string,
  actorEmail?: string
): Promise<{
  ok: boolean;
  published?: SiteConfig;
  draft?: SiteConfig;
  revisions?: SiteRevisionRecord[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/site/revisions/${encodeURIComponent(revisionId)}/restore`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    published?: SiteConfig;
    draft?: SiteConfig;
    revisions?: SiteRevisionRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not restore revision.' };
  }
  return {
    ok: true,
    published: data.published,
    draft: data.draft,
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
  };
}

export async function fetchRbacMatrix(firebaseUser: User | null): Promise<{
  ok: boolean;
  permissions: { key: PermissionKey; label: string; group: string }[];
  roleMatrix: RoleMatrix;
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/rbac/matrix', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    permissions?: { key: PermissionKey; label: string; group: string }[];
    roleMatrix?: RoleMatrix;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      permissions: ALL_PERMISSIONS,
      roleMatrix: DEFAULT_ROLE_MATRIX,
      error: data.error || 'Could not load RBAC permissions.',
    };
  }
  return {
    ok: true,
    permissions: data.permissions || ALL_PERMISSIONS,
    roleMatrix: data.roleMatrix || DEFAULT_ROLE_MATRIX,
  };
}

export async function saveRbacMatrix(
  firebaseUser: User | null,
  roleMatrix: RoleMatrix,
  actorEmail?: string
): Promise<{ ok: boolean; roleMatrix?: RoleMatrix; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/rbac/matrix', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ roleMatrix, actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    roleMatrix?: RoleMatrix;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to update role permissions.' };
  }
  return { ok: true, roleMatrix: data.roleMatrix };
}

export async function fetchSecurityLogs(firebaseUser: User | null): Promise<{
  ok: boolean;
  logs: SecurityEventLog[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/security/logs', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    logs?: SecurityEventLog[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, logs: [], error: data.error || 'Could not load security logs.' };
  }
  return { ok: true, logs: Array.isArray(data.logs) ? data.logs : [] };
}

export async function fetchMarketingCampaigns(firebaseUser: User | null): Promise<{
  ok: boolean;
  campaigns: MarketingCampaign[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/marketing', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    campaigns?: MarketingCampaign[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, campaigns: [], error: data.error || 'Could not load campaigns.' };
  }
  return { ok: true, campaigns: Array.isArray(data.campaigns) ? data.campaigns : [] };
}

export async function saveMarketingCampaign(
  firebaseUser: User | null,
  campaign: Partial<MarketingCampaign>
): Promise<{ ok: boolean; campaigns?: MarketingCampaign[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/marketing', {
    method: 'POST',
    headers,
    body: JSON.stringify(campaign),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    campaigns?: MarketingCampaign[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not save campaign.' };
  }
  return { ok: true, campaigns: data.campaigns };
}

export async function deleteMarketingCampaign(
  firebaseUser: User | null,
  id: string
): Promise<{ ok: boolean; campaigns?: MarketingCampaign[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch(`/api/admin/marketing/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    campaigns?: MarketingCampaign[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Could not delete campaign.' };
  }
  return { ok: true, campaigns: data.campaigns };
}

export async function importMockQuestionsCsv(
  firebaseUser: User | null,
  csv: string,
  existingQuestions: string[]
): Promise<{
  ok: boolean;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  valid: ParsedCsvQuestionRow[];
  duplicates: { rowNumber: number; question: string }[];
  errors: { rowNumber: number; error: string }[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/mock-tests/import-csv', {
    method: 'POST',
    headers,
    body: JSON.stringify({ csv, existingQuestions }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    validCount?: number;
    duplicateCount?: number;
    errorCount?: number;
    valid?: ParsedCsvQuestionRow[];
    duplicates?: { rowNumber: number; question: string }[];
    errors?: { rowNumber: number; error: string }[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
      valid: [],
      duplicates: [],
      errors: [],
      error: data.error || 'CSV validation failed.',
    };
  }
  return {
    ok: true,
    validCount: data.validCount || 0,
    duplicateCount: data.duplicateCount || 0,
    errorCount: data.errorCount || 0,
    valid: data.valid || [],
    duplicates: data.duplicates || [],
    errors: data.errors || [],
  };
}

export async function fetchVerifications(firebaseUser: User | null): Promise<{
  ok: boolean;
  items: VerificationRequest[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/verifications', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: VerificationRequest[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, items: [], error: data.error || 'Could not load verification queue.' };
  }
  return { ok: true, items: Array.isArray(data.items) ? data.items : [] };
}

export async function createVerificationRequest(
  firebaseUser: User | null,
  input: { entityType: VerificationEntityType; entityId: string; title: string; summary: string; requestedBy?: string }
): Promise<{ ok: boolean; items?: VerificationRequest[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/verifications', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: VerificationRequest[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Failed to submit verification.' };
  return { ok: true, items: data.items };
}

export async function reviewVerificationRequest(
  firebaseUser: User | null,
  id: string,
  status: VerificationStatus,
  reviewNote: string,
  reviewerEmail?: string
): Promise<{ ok: boolean; items?: VerificationRequest[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/verifications/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status, reviewNote, reviewerEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: VerificationRequest[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Failed to update verification.' };
  return { ok: true, items: data.items };
}

export async function fetchAdminProfile(firebaseUser: User | null): Promise<{
  ok: boolean;
  profile?: AdminProfileRecord;
  sessions: AdminSessionRecord[];
  loginHistory: LoginHistoryEntry[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/profile', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    profile?: AdminProfileRecord;
    sessions?: AdminSessionRecord[];
    loginHistory?: LoginHistoryEntry[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, sessions: [], loginHistory: [], error: data.error || 'Could not load admin profile.' };
  }
  return {
    ok: true,
    profile: data.profile,
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    loginHistory: Array.isArray(data.loginHistory) ? data.loginHistory : [],
  };
}

export async function updateAdminProfile(
  firebaseUser: User | null,
  patch: Partial<Pick<AdminProfileRecord, 'displayName' | 'phone' | 'bio' | 'avatarUrl' | 'twoFactorEnabled' | 'sessionTimeoutMinutes'>>
): Promise<{ ok: boolean; profile?: AdminProfileRecord; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/profile', {
    method: 'PUT',
    headers,
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    profile?: AdminProfileRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not save profile.' };
  return { ok: true, profile: data.profile };
}

export async function revokeAdminSession(
  firebaseUser: User | null,
  sessionId: string
): Promise<{ ok: boolean; sessions?: AdminSessionRecord[]; revokedCount?: number; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch(`/api/admin/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sessions?: AdminSessionRecord[];
    revokedCount?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not revoke session.' };
  return { ok: true, sessions: data.sessions, revokedCount: data.revokedCount };
}

export async function recordAdminLogoutEvent(
  firebaseUser: User | null,
  actorEmail?: string
): Promise<void> {
  try {
    const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
    await fetch('/api/admin/auth/logout-event', {
      method: 'POST',
      headers,
      body: JSON.stringify({ actorEmail }),
    });
  } catch {
    // Non-blocking audit event during logout
  }
}

// =============================================================================
// Phase 2 – CMS Pages, Navigation Menus, Media Library & Publish Workflow
// =============================================================================

import type {
  CmsMediaItem,
  CmsMenusConfig,
  CmsPageRecord,
  CmsPublishHistoryRecord,
  CmsWorkflowState,
} from '../shared/cmsBuilder';
import { DEFAULT_CMS_MENUS } from '../shared/cmsBuilder';

export async function fetchCmsWorkflowState(firebaseUser: User | null): Promise<{
  ok: boolean;
  workflow?: CmsWorkflowState;
  history: CmsPublishHistoryRecord[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/cms/history', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    workflow?: CmsWorkflowState;
    history?: CmsPublishHistoryRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, history: [], error: data.error || 'Could not load publish history.' };
  }
  return { ok: true, workflow: data.workflow, history: Array.isArray(data.history) ? data.history : [] };
}

export async function verifySiteDraft(
  firebaseUser: User | null,
  config: SiteConfig,
  actorEmail?: string
): Promise<{ ok: boolean; workflow?: CmsWorkflowState; draft?: SiteConfig; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/cms/workflow/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ config, actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    workflow?: CmsWorkflowState;
    draft?: SiteConfig;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Verification failed.' };
  return { ok: true, workflow: data.workflow, draft: data.draft };
}

export async function resetSiteToDefault(
  firebaseUser: User | null,
  actorEmail?: string
): Promise<{ ok: boolean; draft?: SiteConfig; published?: SiteConfig; revisions?: SiteRevisionRecord[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/cms/reset', {
    method: 'POST',
    headers,
    body: JSON.stringify({ actorEmail }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    draft?: SiteConfig;
    published?: SiteConfig;
    revisions?: SiteRevisionRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not reset design.' };
  return { ok: true, draft: data.draft, published: data.published, revisions: data.revisions };
}

export async function fetchCmsPages(firebaseUser: User | null): Promise<{
  ok: boolean;
  pages: CmsPageRecord[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/cms/pages', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    pages?: CmsPageRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, pages: [], error: data.error || 'Could not load pages.' };
  return { ok: true, pages: Array.isArray(data.pages) ? data.pages : [] };
}

export async function saveCmsPage(
  firebaseUser: User | null,
  page: Partial<CmsPageRecord>,
  isNew: boolean
): Promise<{ ok: boolean; page?: CmsPageRecord; pages?: CmsPageRecord[]; status?: number; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const url = isNew ? '/api/admin/cms/pages' : `/api/admin/cms/pages/${encodeURIComponent(page.id || '')}`;
  const res = await fetch(url, {
    method: isNew ? 'POST' : 'PUT',
    headers,
    body: JSON.stringify({ page, expectedVersion: page.version }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    page?: CmsPageRecord;
    pages?: CmsPageRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, status: res.status, error: data.error || 'Could not save page.' };
  }
  return { ok: true, page: data.page, pages: data.pages };
}

export async function duplicateCmsPage(
  firebaseUser: User | null,
  id: string
): Promise<{ ok: boolean; pages?: CmsPageRecord[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch(`/api/admin/cms/pages/${encodeURIComponent(id)}/duplicate`, { method: 'POST', headers });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; pages?: CmsPageRecord[]; error?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not duplicate page.' };
  return { ok: true, pages: data.pages };
}

export async function setCmsPageAction(
  firebaseUser: User | null,
  id: string,
  action: 'publish' | 'unpublish' | 'trash' | 'restore' | 'set-homepage'
): Promise<{ ok: boolean; pages?: CmsPageRecord[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/cms/pages/${encodeURIComponent(id)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; pages?: CmsPageRecord[]; error?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Page action failed.' };
  return { ok: true, pages: data.pages };
}

export async function fetchCmsMenus(firebaseUser: User | null): Promise<{
  ok: boolean;
  menus: CmsMenusConfig;
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/cms/menus', { headers });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; menus?: CmsMenusConfig; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, menus: DEFAULT_CMS_MENUS, error: data.error || 'Could not load menus.' };
  }
  return { ok: true, menus: data.menus || DEFAULT_CMS_MENUS };
}

export async function saveCmsMenus(
  firebaseUser: User | null,
  menus: CmsMenusConfig
): Promise<{ ok: boolean; menus?: CmsMenusConfig; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/cms/menus', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ menus }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; menus?: CmsMenusConfig; error?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not save navigation menus.' };
  return { ok: true, menus: data.menus };
}

export async function fetchCmsMedia(firebaseUser: User | null): Promise<{
  ok: boolean;
  items: CmsMediaItem[];
  error?: string;
}> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch('/api/admin/cms/media', { headers });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; items?: CmsMediaItem[]; error?: string };
  if (!res.ok || !data.ok) return { ok: false, items: [], error: data.error || 'Could not load media library.' };
  return { ok: true, items: Array.isArray(data.items) ? data.items : [] };
}

export async function uploadCmsMedia(
  firebaseUser: User | null,
  payload: { fileName: string; dataBase64: string; altText: string; category: CmsMediaItem['category']; replaceId?: string }
): Promise<{ ok: boolean; item?: CmsMediaItem; items?: CmsMediaItem[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/cms/media', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    item?: CmsMediaItem;
    items?: CmsMediaItem[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Media upload failed.' };
  return { ok: true, item: data.item, items: data.items };
}

export async function updateCmsMediaMeta(
  firebaseUser: User | null,
  id: string,
  patch: { altText?: string; category?: CmsMediaItem['category'] }
): Promise<{ ok: boolean; items?: CmsMediaItem[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/cms/media/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; items?: CmsMediaItem[]; error?: string };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not update media.' };
  return { ok: true, items: data.items };
}

export async function deleteCmsMedia(
  firebaseUser: User | null,
  id: string,
  force = false
): Promise<{ ok: boolean; items?: CmsMediaItem[]; usageRefs?: string[]; error?: string }> {
  const headers = await buildAdminHeaders(firebaseUser);
  const res = await fetch(`/api/admin/cms/media/${encodeURIComponent(id)}${force ? '?force=1' : ''}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: CmsMediaItem[];
    usageRefs?: string[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, usageRefs: data.usageRefs, error: data.error || 'Could not delete media.' };
  }
  return { ok: true, items: data.items };
}

export async function fetchPublicCmsMenus(): Promise<CmsMenusConfig> {
  try {
    const res = await fetch('/api/site/menus');
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; menus?: CmsMenusConfig };
      if (data.ok && data.menus) return data.menus;
    }
  } catch {
    // Graceful fallback to defaults
  }
  return DEFAULT_CMS_MENUS;
}

export async function fetchPublicCmsPage(slug: string): Promise<CmsPageRecord | null> {
  try {
    const res = await fetch(`/api/site/pages/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; page?: CmsPageRecord };
    return data.ok && data.page ? data.page : null;
  } catch {
    return null;
  }
}

