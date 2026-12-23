import type {
  AdminSecuritySettings,
  AdminSessionRecord,
  ApplicationErrorLogRecord,
  BackupRecord,
  CloudflareSecurityChecklistItem,
  DeploymentRecord,
  MaintenanceSettings,
  RecoveryHistoryRecord,
  SecurityAlertRecord,
} from '../shared/securityHardening';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const { headers, ...rest } = init || {};
  const res = await fetch(url, {
    credentials: 'include',
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'NETodayAdmin',
      ...(headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface SecurityDashboardResponse {
  ok: boolean;
  appVersion: string;
  migrationVersion: string;
  storeMode: string;
  encryptionKeyConfigured: boolean;
  metrics: {
    authStatus: string;
    admin2faEnabled: boolean;
    enforceAdmin2fa: boolean;
    activeAdminSessions: number;
    failedLogins24h: number;
    blockedRequests: number;
    suspiciousActivities: number;
    openSecurityAlerts: number;
    applicationErrors: number;
    paymentWebhookFailures: number;
    scheduledJobFailures: number;
    totalBackups: number;
    lastSuccessfulBackupAt: string | null;
  };
  health: {
    database: string;
    storage: string;
    razorpayConfigured: boolean;
    webhookSecretConfigured: boolean;
    turnstileConfigured: boolean;
    resendConfigured: boolean;
  };
  settings: AdminSecuritySettings;
  maintenance: MaintenanceSettings;
  cloudflareChecklist: CloudflareSecurityChecklistItem[];
  recentEvents: Array<{ id: string; eventType: string; severity: string; actorEmail?: string; createdAt: string }>;
  openAlerts: SecurityAlertRecord[];
}

export const fetchSecurityDashboard = () => apiJson<SecurityDashboardResponse>('/api/admin/security/dashboard');
export const saveSecuritySettings = (patch: Partial<AdminSecuritySettings>) =>
  apiJson<{ ok: boolean; settings: AdminSecuritySettings }>('/api/admin/security/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });

export const start2faSetup = () =>
  apiJson<{ ok: boolean; manualKey: string; otpAuthUri: string; account: string; note: string }>(
    '/api/admin/security/2fa/setup',
    { method: 'POST' }
  );
export const confirm2faSetup = (code: string) =>
  apiJson<{ ok: boolean; isEnabled: boolean; recoveryCodesOnce: string[]; message: string }>(
    '/api/admin/security/2fa/confirm',
    { method: 'POST', body: JSON.stringify({ code }) }
  );
export const verify2faCode = (code: string) =>
  apiJson<{ ok: boolean; method: string; verifiedAt: string }>('/api/admin/security/2fa/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
export const disable2fa = () =>
  apiJson<{ ok: boolean; isEnabled: boolean }>('/api/admin/security/2fa/disable', { method: 'POST' });

export const fetchAdminSessions = () =>
  apiJson<{ ok: boolean; sessions: Omit<AdminSessionRecord, 'tokenHash'>[] }>('/api/admin/security/sessions');
export const registerCurrentAdminSession = () =>
  apiJson<{ ok: boolean; session: Omit<AdminSessionRecord, 'tokenHash'> }>('/api/admin/security/sessions/register', {
    method: 'POST',
  });
export const revokeAdminSession = (id: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/security/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
export const revokeAllAdminSessions = () =>
  apiJson<{ ok: boolean; revokedCount: number }>('/api/admin/security/sessions/revoke-all', { method: 'POST' });

export const fetchSecurityAlerts = () =>
  apiJson<{ ok: boolean; alerts: SecurityAlertRecord[] }>('/api/admin/security/alerts');
export const acknowledgeSecurityAlert = (id: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/security/alerts/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' });
export const resolveSecurityAlert = (id: string, note: string) =>
  apiJson<{ ok: boolean }>(`/api/admin/security/alerts/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });

export const fetchErrorLogs = () =>
  apiJson<{ ok: boolean; logs: ApplicationErrorLogRecord[] }>('/api/admin/security/error-logs');

export const fetchBackups = () =>
  apiJson<{ ok: boolean; backups: BackupRecord[]; encryptionKeyConfigured: boolean; runbookNote: string }>(
    '/api/admin/backups'
  );
export const createDatabaseSnapshot = () =>
  apiJson<{ ok: boolean; backup: BackupRecord }>('/api/admin/backups/database', { method: 'POST' });
export const createFileManifest = () =>
  apiJson<{ ok: boolean; manifest: { id: string; totalFiles: number; totalBytes: number; manifestSha256: string } }>(
    '/api/admin/backups/file-manifest',
    { method: 'POST' }
  );
export const verifyBackupIntegrity = (id: string) =>
  apiJson<{ ok: boolean; verified: boolean; checksum?: string }>(`/api/admin/backups/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
  });

export const fetchRecoveryInfo = () =>
  apiJson<{ ok: boolean; recoveryPoints: BackupRecord[]; history: RecoveryHistoryRecord[]; manualRunbookPath: string }>(
    '/api/admin/recovery'
  );
export const runIsolatedRecoveryDryRun = (backupId: string, confirmationPhrase: string) =>
  apiJson<{ ok: boolean; recovery: RecoveryHistoryRecord; preRestoreCheckpointId: string }>(
    '/api/admin/recovery/dry-run',
    { method: 'POST', body: JSON.stringify({ backupId, confirmationPhrase }) }
  );

export const updateMaintenanceMode = (payload: Partial<MaintenanceSettings> & { confirmCriticalAction?: boolean }) =>
  apiJson<{ ok: boolean; maintenance: MaintenanceSettings }>('/api/admin/maintenance', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const fetchSecretsInventory = () =>
  apiJson<{ ok: boolean; secrets: Array<{ key: string; purpose: string; rotateGuide: string; configured: boolean; maskedValue: string }> }>(
    '/api/admin/security/secrets-inventory'
  );
export const fetchDeployments = () =>
  apiJson<{ ok: boolean; deployments: DeploymentRecord[]; appVersion: string }>('/api/admin/deployments');
