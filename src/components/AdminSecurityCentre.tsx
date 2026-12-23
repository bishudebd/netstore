import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  HardDriveDownload,
  KeyRound,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  acknowledgeSecurityAlert,
  confirm2faSetup,
  createDatabaseSnapshot,
  createFileManifest,
  disable2fa,
  fetchAdminSessions,
  fetchBackups,
  fetchDeployments,
  fetchErrorLogs,
  fetchRecoveryInfo,
  fetchSecretsInventory,
  fetchSecurityDashboard,
  registerCurrentAdminSession,
  resolveSecurityAlert,
  revokeAdminSession,
  revokeAllAdminSessions,
  runIsolatedRecoveryDryRun,
  saveSecuritySettings,
  start2faSetup,
  updateMaintenanceMode,
  verifyBackupIntegrity,
  type SecurityDashboardResponse,
} from '../lib/securityApi';
import type { AdminSessionRecord, ApplicationErrorLogRecord, BackupRecord, DeploymentRecord, RecoveryHistoryRecord } from '../shared/securityHardening';

const cardCls = 'border border-[#0B132B]/12 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]';
const inputCls = 'w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm text-[#0B132B] dark:border-white/20 dark:bg-[#0B132B] dark:text-white';
const btnGold = 'inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#0B132B] hover:bg-[#c6a02c] disabled:opacity-50';
const btnOutline = 'inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 disabled:opacity-50';

type SecurityTab = 'overview' | '2fa' | 'backups' | 'maintenance' | 'cloudflare';

export const AdminSecurityCentre: React.FC = () => {
  const [tab, setTab] = useState<SecurityTab>('overview');
  const [dash, setDash] = useState<SecurityDashboardResponse | null>(null);
  const [sessions, setSessions] = useState<Omit<AdminSessionRecord, 'tokenHash'>[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [recoveryHistory, setRecoveryHistory] = useState<RecoveryHistoryRecord[]>([]);
  const [errorLogs, setErrorLogs] = useState<ApplicationErrorLogRecord[]>([]);
  const [secrets, setSecrets] = useState<Array<{ key: string; purpose: string; rotateGuide: string; configured: boolean; maskedValue: string }>>([]);
  const [deployments, setDeployments] = useState<DeploymentRecord[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // 2FA setup state
  const [manualKey, setManualKey] = useState<string | null>(null);
  const [otpAuthUri, setOtpAuthUri] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState<string[] | null>(null);

  // Dry-run recovery confirmation
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [selectedBackupId, setSelectedBackupId] = useState('');

  // Maintenance confirmation
  const [maintConfirm, setMaintConfirm] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [d, s, b, r, e, sec, dep] = await Promise.all([
        fetchSecurityDashboard(),
        fetchAdminSessions(),
        fetchBackups(),
        fetchRecoveryInfo(),
        fetchErrorLogs(),
        fetchSecretsInventory(),
        fetchDeployments(),
      ]);
      setDash(d);
      setSessions(s.sessions);
      setBackups(b.backups);
      setRecoveryHistory(r.history);
      setErrorLogs(e.logs);
      setSecrets(sec.secrets);
      setDeployments(dep.deployments);
      if (!selectedBackupId) {
        const firstSnap = b.backups.find((x) => Boolean(x.storageRef));
        if (firstSnap) setSelectedBackupId(firstSnap.id);
      }
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to load Security Centre.' });
    }
  }, [selectedBackupId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/12 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div>
          <h2 className="font-editorial text-2xl font-semibold flex items-center gap-2">
            <Shield className="h-6 w-6 text-[#D4AF37]" />
            Security, Backup &amp; Disaster Recovery Centre
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Version {dash?.appVersion || 'loading'} · Migration {dash?.migrationVersion || '—'} · Real live diagnostics only (zero simulated telemetry).
          </p>
        </div>
        <button type="button" className={btnOutline} onClick={() => void loadAll()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {msg && (
        <div className={`border px-4 py-2.5 text-xs font-medium ${msg.kind === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'}`}>
          {msg.text}
        </div>
      )}

      {dash && !dash.encryptionKeyConfigured && (
        <div className="flex items-start gap-2 border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>ADMIN_2FA_ENCRYPTION_KEY</strong> is not configured in environment secrets. Preview uses an ephemeral in-memory key; set this secret before production deployment so encrypted 2FA secrets and backups remain decryptable across restarts.
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#0B132B]/12 pb-3 dark:border-white/10">
        {([
          { id: 'overview', label: 'Security Overview & Alerts' },
          { id: '2fa', label: '2FA & Sessions' },
          { id: 'backups', label: 'Backups & Recovery' },
          { id: 'maintenance', label: 'Maintenance Mode' },
          { id: 'cloudflare', label: 'Cloudflare, Secrets & CI' },
        ] as Array<{ id: SecurityTab; label: string }>).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-[#0B132B] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'border border-[#0B132B]/15 hover:border-[#D4AF37] dark:border-white/15'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && dash && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className={cardCls}><p className="text-[#64748B]">Admin 2FA</p><p className={`text-lg font-bold ${dash.metrics.admin2faEnabled ? 'text-emerald-600' : 'text-amber-600'}`}>{dash.metrics.admin2faEnabled ? 'Enabled' : 'Not enabled'}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Active Admin Sessions</p><p className="text-lg font-bold font-mono">{dash.metrics.activeAdminSessions}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Failed Logins (24h)</p><p className="text-lg font-bold font-mono">{dash.metrics.failedLogins24h}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Open Security Alerts</p><p className="text-lg font-bold font-mono">{dash.metrics.openSecurityAlerts}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Blocked Requests</p><p className="text-lg font-bold font-mono">{dash.metrics.blockedRequests}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Webhook Failures</p><p className="text-lg font-bold font-mono">{dash.metrics.paymentWebhookFailures}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">App Errors Logged</p><p className="text-lg font-bold font-mono">{dash.metrics.applicationErrors}</p></div>
            <div className={cardCls}><p className="text-[#64748B]">Last Verified Backup</p><p className="text-xs font-mono mt-1">{dash.metrics.lastSuccessfulBackupAt ? new Date(dash.metrics.lastSuccessfulBackupAt).toLocaleString('en-IN') : 'None yet'}</p></div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className={`${cardCls} space-y-3`}>
              <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-[#D4AF37]" /> Active Security Alerts</h3>
              <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
                {dash.openAlerts.length === 0 && <li className="py-2 text-[#64748B]">No open security alerts.</li>}
                {dash.openAlerts.map((a) => (
                  <li key={a.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{a.title} ({a.occurrenceCount}x)</span>
                      <span className="font-mono text-[10px] uppercase text-red-600">{a.severity} · {a.status}</span>
                    </div>
                    <p className="text-[#64748B]">{a.summary}</p>
                    <div className="flex gap-2">
                      {a.status === 'open' && <button type="button" className={btnOutline} onClick={async () => { await acknowledgeSecurityAlert(a.id); await loadAll(); }}>Acknowledge</button>}
                      <button type="button" className={btnOutline} onClick={async () => { await resolveSecurityAlert(a.id, 'Reviewed in Security Centre.'); await loadAll(); }}>Resolve</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className={`${cardCls} space-y-3`}>
              <h3 className="font-editorial text-lg font-semibold">Recent Error &amp; CSP Logs</h3>
              <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10 max-h-64 overflow-y-auto">
                {errorLogs.length === 0 && <li className="py-2 text-[#64748B]">No redacted error or CSP reports recorded.</li>}
                {errorLogs.slice(0, 20).map((l) => (
                  <li key={l.id} className="py-2">
                    <span className="font-mono text-[10px] uppercase text-amber-700 dark:text-amber-300">{l.source} · {l.severity}</span>
                    <p>{l.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB: 2FA & SESSIONS */}
      {tab === '2fa' && dash && (
        <div className="space-y-6">
          <div className={`${cardCls} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><KeyRound className="h-5 w-5 text-[#D4AF37]" /> Super Admin TOTP Two-Factor Authentication</h3>
              <span className={`text-xs font-semibold ${dash.metrics.admin2faEnabled ? 'text-emerald-600' : 'text-amber-600'}`}>
                {dash.metrics.admin2faEnabled ? 'Active' : 'Not Configured'}
              </span>
            </div>
            <p className="text-xs text-[#64748B]">Works with Google Authenticator and Microsoft Authenticator. No paid SMS OTP required. Secrets are encrypted at rest and protected against replay attacks.</p>

            {!dash.metrics.admin2faEnabled ? (
              <div className="space-y-3">
                <button
                  type="button"
                  className={btnGold}
                  onClick={async () => {
                    const res = await start2faSetup();
                    setManualKey(res.manualKey);
                    setOtpAuthUri(res.otpAuthUri);
                    setMsg({ kind: 'ok', text: res.note });
                  }}
                >
                  Start TOTP Setup
                </button>
                {manualKey && (
                  <div className="space-y-3 border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-4 text-xs">
                    <p className="font-semibold">Manual Setup Key (enter into your authenticator app):</p>
                    <p className="font-mono text-sm tracking-widest select-all">{manualKey}</p>
                    {otpAuthUri && <p className="font-mono text-[10px] break-all text-[#64748B]">{otpAuthUri}</p>}
                    <div className="flex flex-wrap gap-2">
                      <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6-digit code" className={`${inputCls} max-w-[160px]`} />
                      <button
                        type="button"
                        className={btnGold}
                        onClick={async () => {
                          try {
                            const res = await confirm2faSetup(totpCode);
                            setRecoveryCodesOnce(res.recoveryCodesOnce);
                            setManualKey(null); setOtpAuthUri(null); setTotpCode('');
                            setMsg({ kind: 'ok', text: res.message });
                            await loadAll();
                          } catch (e) {
                            setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Verification failed.' });
                          }
                        }}
                      >
                        Confirm &amp; Enable 2FA
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={dash.settings.enforceAdmin2fa}
                    onChange={async (e) => {
                      await saveSecuritySettings({ enforceAdmin2fa: e.target.checked });
                      await loadAll();
                    }}
                  />
                  <span>Enforce 2FA for sensitive recovery actions</span>
                </label>
                <button
                  type="button"
                  className={btnOutline}
                  onClick={async () => { await disable2fa(); setMsg({ kind: 'ok', text: '2FA disabled.' }); await loadAll(); }}
                >
                  Disable 2FA
                </button>
              </div>
            )}

            {recoveryCodesOnce && (
              <div className="border border-red-500/40 bg-red-500/10 p-4 space-y-2 text-xs">
                <p className="font-semibold">Save These 8 One-Time Recovery Codes Offline Now (Shown Once):</p>
                <div className="grid grid-cols-2 gap-2 font-mono sm:grid-cols-4">
                  {recoveryCodesOnce.map((c) => <span key={c} className="border border-[#0B132B]/15 bg-white px-2 py-1 text-center dark:bg-[#0B132B]">{c}</span>)}
                </div>
              </div>
            )}
          </div>

          <div className={`${cardCls} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><Lock className="h-5 w-5 text-[#D4AF37]" /> Administrator Sessions</h3>
              <div className="flex gap-2">
                <button type="button" className={btnOutline} onClick={async () => { await registerCurrentAdminSession(); await loadAll(); }}>Register This Session</button>
                <button type="button" className={btnOutline} onClick={async () => { await revokeAllAdminSessions(); setMsg({ kind: 'ok', text: 'All sessions revoked.' }); await loadAll(); }}>Revoke All</button>
              </div>
            </div>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {sessions.length === 0 && <li className="py-2 text-[#64748B]">No admin sessions registered yet.</li>}
              {sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">{s.deviceLabel} · {s.browserLabel} ({s.approxLocation})</p>
                    <p className="font-mono text-[11px] text-[#64748B]">{s.securityStatus} · 2FA: {s.twoFactorVerified ? 'yes' : 'no'} · expires {new Date(s.expiresAt).toLocaleString('en-IN')}</p>
                  </div>
                  {s.securityStatus === 'active' && (
                    <button type="button" className={btnOutline} onClick={async () => { await revokeAdminSession(s.id); await loadAll(); }}>Revoke</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* TAB: BACKUPS & DISASTER RECOVERY */}
      {tab === 'backups' && (
        <div className="space-y-6">
          <div className={`${cardCls} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><DatabaseBackup className="h-5 w-5 text-[#D4AF37]" /> Encrypted Backups &amp; File Integrity Manifests</h3>
                <p className="text-xs text-[#64748B]">Snapshots are encrypted with AES-256-GCM and stored in gitignored private storage. Remote Supabase/R2 exports require CLI or provider automation (see docs/DISASTER_RECOVERY.md).</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnGold}
                  onClick={async () => {
                    const res = await createDatabaseSnapshot();
                    setSelectedBackupId(res.backup.id);
                    setMsg({ kind: 'ok', text: `Created verified encrypted snapshot (${res.backup.sizeBytes} bytes).` });
                    await loadAll();
                  }}
                >
                  Create DB Snapshot
                </button>
                <button
                  type="button"
                  className={btnOutline}
                  onClick={async () => {
                    const res = await createFileManifest();
                    setMsg({ kind: 'ok', text: `Manifest generated for ${res.manifest.totalFiles} files (${res.manifest.manifestSha256.slice(0, 12)}...).` });
                    await loadAll();
                  }}
                >
                  <HardDriveDownload className="h-3.5 w-3.5" /> Scan File Manifest
                </button>
              </div>
            </div>

            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {backups.length === 0 && <li className="py-2 text-[#64748B]">No backups created yet.</li>}
              {backups.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">{b.backupType} · <span className="font-mono">{b.status}</span></p>
                    <p className="font-mono text-[11px] text-[#64748B]">{new Date(b.createdAt).toLocaleString('en-IN')} · {b.sizeBytes} bytes · SHA-256: {b.integritySha256?.slice(0, 16)}…</p>
                  </div>
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={async () => {
                      const res = await verifyBackupIntegrity(b.id);
                      setMsg({ kind: res.verified ? 'ok' : 'err', text: res.verified ? 'Checksum verified.' : 'Integrity check failed.' });
                      await loadAll();
                    }}
                  >
                    Verify Checksum
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${cardCls} space-y-3`}>
            <h3 className="font-editorial text-lg font-semibold">Isolated Disaster Recovery Dry-Run</h3>
            <p className="text-xs text-[#64748B]">Never overwrites production. Automatically creates a pre-restore checkpoint and validates decryption + SHA-256 integrity strictly in memory.</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
              <select value={selectedBackupId} onChange={(e) => setSelectedBackupId(e.target.value)} className={inputCls}>
                <option value="">Select encrypted snapshot…</option>
                {backups.filter((b) => Boolean(b.storageRef)).map((b) => <option key={b.id} value={b.id}>{b.backupType} ({new Date(b.createdAt).toLocaleString('en-IN')})</option>)}
              </select>
              <input value={confirmPhrase} onChange={(e) => setConfirmPhrase(e.target.value)} placeholder="Type RESTORE-ISOLATED-CHECK" className={inputCls} />
              <button
                type="button"
                className={btnGold}
                onClick={async () => {
                  try {
                    const res = await runIsolatedRecoveryDryRun(selectedBackupId, confirmPhrase);
                    setConfirmPhrase('');
                    setMsg({ kind: res.ok ? 'ok' : 'err', text: res.recovery.summary });
                    await loadAll();
                  } catch (e) {
                    setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Dry-run failed.' });
                  }
                }}
              >
                Run Isolated Dry-Run
              </button>
            </div>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {recoveryHistory.map((h) => (
                <li key={h.id} className="py-2"><span className="font-mono font-semibold">{h.status}</span> — {h.summary}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* TAB: MAINTENANCE */}
      {tab === 'maintenance' && dash && (
        <div className={`${cardCls} space-y-4`}>
          <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><Wrench className="h-5 w-5 text-[#D4AF37]" /> Emergency Maintenance Controls</h3>
          <p className="text-xs text-[#64748B]">Razorpay webhooks and Super Admin access remain active at all times so already captured orders continue fulfilling safely.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            {([
              ['storefrontMaintenance', 'Storefront Maintenance Banner'],
              ['disableRegistrations', 'Pause New Customer Registrations'],
              ['disableNewPurchases', 'Pause New Checkout Purchases'],
              ['pauseMarketingAutomation', 'Pause Marketing Automation'],
              ['pauseScheduledPublishing', 'Pause Scheduled Publishing'],
              ['restrictDownloads', 'Restrict Download Endpoints'],
            ] as Array<[keyof typeof dash.maintenance, string]>).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between border border-[#0B132B]/12 px-3 py-2.5 dark:border-white/12">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(dash.maintenance[key])}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    if (nextVal && !maintConfirm && ['storefrontMaintenance', 'disableNewPurchases', 'restrictDownloads'].includes(key)) {
                      setMsg({ kind: 'err', text: 'Check "Confirm critical maintenance action" below before enabling this switch.' });
                      return;
                    }
                    await updateMaintenanceMode({ [key]: nextVal, confirmCriticalAction: maintConfirm || !nextVal });
                    setMsg({ kind: 'ok', text: `${label} ${nextVal ? 'enabled' : 'disabled'}.` });
                    await loadAll();
                  }}
                />
              </label>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            <input type="checkbox" checked={maintConfirm} onChange={(e) => setMaintConfirm(e.target.checked)} />
            Confirm critical maintenance action (required before pausing purchases, downloads, or storefront)
          </label>
        </div>
      )}

      {/* TAB: CLOUDFLARE, SECRETS & CI */}
      {tab === 'cloudflare' && dash && (
        <div className="space-y-6">
          <div className={`${cardCls} space-y-3`}>
            <h3 className="font-editorial text-lg font-semibold">Cloudflare Security Controls (App vs Manual Dashboard)</h3>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {dash.cloudflareChecklist.map((item) => (
                <li key={item.id} className="py-2.5 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{item.title}</span>
                    <span className="font-mono text-[10px] uppercase text-[#8C6D14] dark:text-[#D4AF37]">
                      {item.layer === 'application' ? 'Active in App' : 'Manual Cloudflare Setup'}
                    </span>
                  </div>
                  <p className="text-[#64748B]">{item.statusNote}</p>
                  <p className="text-[11px]">{item.instructions}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${cardCls} space-y-3`}>
            <h3 className="font-editorial text-lg font-semibold">Masked Secrets Inventory (Read-Only)</h3>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {secrets.map((s) => (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-mono font-semibold">{s.key}</p>
                    <p className="text-[11px] text-[#64748B]">{s.purpose} — {s.rotateGuide}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 font-mono text-[11px] ${s.configured ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {s.configured ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                    {s.maskedValue}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${cardCls} space-y-2`}>
            <h3 className="font-editorial text-lg font-semibold">Deployment History</h3>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
              {deployments.map((d) => (
                <li key={d.id} className="flex flex-wrap justify-between gap-2 py-2 font-mono">
                  <span>{d.appVersion} ({d.workerName}/{d.branch}) · {d.migrationVersion}</span>
                  <span>{d.status}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
