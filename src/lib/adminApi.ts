import type { User } from '../lib/firebase';
import {
  DEFAULT_ROLE_MATRIX,
  DEFAULT_SITE_CONFIG,
  ALL_PERMISSIONS,
  type MarketingCampaign,
  type ParsedCsvQuestionRow,
  type PermissionKey,
  type RoleMatrix,
  type SecurityEventLog,
  type SiteConfig,
  type SiteRevisionRecord,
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
