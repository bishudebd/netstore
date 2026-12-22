import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  Loader2,
  LogOut,
  MonitorSmartphone,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  fetchAdminProfile,
  recordAdminLogoutEvent,
  revokeAdminSession,
  updateAdminProfile,
} from '../lib/adminApi';
import { updatePassword } from '../lib/firebase';
import {
  isSafeHrefOrUrl,
  type AdminProfileRecord,
  type AdminSessionRecord,
  type LoginHistoryEntry,
} from '../shared/siteBuilder';

const TIMEOUT_OPTIONS = [15, 30, 60, 120, 480];

export const AdminProfilePanel: React.FC = () => {
  const { firebaseUser, session, resetPassword, logout, navigate, notify } = useStore();
  const actorEmail = session?.email || firebaseUser?.email || 'bishudeb@netoday.in';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<AdminProfileRecord | null>(null);
  const [sessions, setSessions] = useState<AdminSessionRecord[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);

  // Form fields
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(60);

  // Password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  // Session & logout state
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminProfile(firebaseUser)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.profile) {
          setProfile(res.profile);
          setDisplayName(res.profile.displayName || '');
          setPhone(res.profile.phone || '');
          setBio(res.profile.bio || '');
          setAvatarUrl(res.profile.avatarUrl || '');
          setTwoFactorEnabled(Boolean(res.profile.twoFactorEnabled));
          setSessionTimeoutMinutes(res.profile.sessionTimeoutMinutes || 60);
        }
        setSessions(res.sessions);
        setLoginHistory(res.loginHistory);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedAvatar = avatarUrl.trim();
    if (trimmedAvatar && !isSafeHrefOrUrl(trimmedAvatar)) {
      notify('Profile photo URL must be a valid https:// URL or relative path.', 'error');
      return;
    }
    setSaving(true);
    const res = await updateAdminProfile(firebaseUser, {
      displayName: displayName.trim(),
      phone: phone.trim(),
      bio: bio.trim(),
      avatarUrl: trimmedAvatar,
      twoFactorEnabled,
      sessionTimeoutMinutes,
    });
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not update profile.', 'error');
      return;
    }
    if (res.profile) setProfile(res.profile);
    notify('Profile and security preferences saved.', 'success');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      notify('Password updates require an active signed-in Auth account.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      notify('New password must be at least 8 characters long.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Passwords do not match.', 'error');
      return;
    }
    setPwBusy(true);
    try {
      await updatePassword(firebaseUser, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated successfully.', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/requires-recent-login') {
        notify('For security, please sign out and sign back in before changing your password, or use the reset email option.', 'error');
      } else if (code === 'auth/operation-not-allowed') {
        notify('Your account signs in via Google. Manage your password in your Google account security settings.', 'error');
      } else {
        notify('Could not update password. Try sending a password reset email instead.', 'error');
      }
    } finally {
      setPwBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    setResetBusy(true);
    try {
      await resetPassword(actorEmail);
    } finally {
      setResetBusy(false);
    }
  };

  const handleRevoke = async (sessionId: string) => {
    setRevokingId(sessionId);
    const res = await revokeAdminSession(firebaseUser, sessionId);
    setRevokingId(null);
    if (!res.ok) {
      notify(res.error || 'Could not revoke session.', 'error');
      return;
    }
    if (res.sessions) setSessions(res.sessions);
    notify(
      sessionId === 'others'
        ? 'All other active sessions were revoked.'
        : 'Session revoked and logged.',
      'success'
    );
  };

  const handleSecureLogout = async () => {
    setLoggingOut(true);
    await recordAdminLogoutEvent(firebaseUser, actorEmail);
    await logout();
    navigate({ page: 'home' });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Admin Profile & Security Settings...</span>
      </div>
    );
  }

  const safeAvatarPreview = avatarUrl.trim() && isSafeHrefOrUrl(avatarUrl.trim()) ? avatarUrl.trim() : '';
  const initials = (displayName || actorEmail).slice(0, 2).toUpperCase();
  const activeOtherSessions = sessions.filter((s) => !s.revokedAt && !s.isCurrent).length;

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-center gap-4">
          {safeAvatarPreview ? (
            <img
              src={safeAvatarPreview}
              alt={displayName || 'Admin portrait'}
              className="h-14 w-14 border border-[#D4AF37]/50 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center border border-[#D4AF37]/50 bg-[#0B132B] font-editorial text-lg font-semibold text-[#D4AF37]">
              {initials}
            </div>
          )}
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              {displayName || profile?.displayName || 'Super Admin'}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              {profile?.email || actorEmail} ·{' '}
              <span className="capitalize font-medium text-[#8C6D14] dark:text-[#D4AF37]">
                {(profile?.role || session?.role || 'super_admin').replace('_', ' ')}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleSecureLogout}
          className="inline-flex min-h-[42px] items-center gap-2 border border-rose-600/40 bg-rose-600/10 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-600/20 disabled:opacity-50 dark:text-rose-400"
        >
          {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
          <span>Secure Logout</span>
        </button>
      </div>

      {/* Profile + Security Preferences Form */}
      <form
        onSubmit={handleSaveProfile}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="lg:col-span-7 border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
          <div className="flex items-center gap-2 border-b border-[#0B132B]/8 pb-3 dark:border-white/10">
            <UserCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Profile Information</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Display Name
              </label>
              <input
                type="text"
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Phone Number
              </label>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 ..."
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Profile Photo URL (HTTPS or relative path)
              </label>
              <input
                type="url"
                maxLength={500}
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Editorial Bio / Role Note
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short administrative bio"
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 border border-[#0B132B]/10 bg-white p-6 space-y-4 flex flex-col justify-between dark:border-white/10 dark:bg-[#0E1833]">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#0B132B]/8 pb-3 dark:border-white/10">
              <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Security Settings</h3>
            </div>

            <label className="flex items-start gap-3 border border-[#0B132B]/10 bg-[#FAF9F6] p-3.5 text-xs dark:border-white/10 dark:bg-[#0B132B] cursor-pointer">
              <input
                type="checkbox"
                checked={twoFactorEnabled}
                onChange={(e) => setTwoFactorEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#0B132B] dark:accent-[#D4AF37]"
              />
              <div>
                <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  Two-Factor Authentication Preference
                </p>
                <p className="mt-0.5 text-[#64748B] dark:text-[#94A3B8]">
                  Mark this account as 2FA-enforced. Configure MFA inside your identity provider (Firebase/Supabase Auth or Google Account) for hardware/TOTP prompts.
                </p>
              </div>
            </label>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Session Idle Timeout
              </label>
              <select
                value={sessionTimeoutMinutes}
                onChange={(e) => setSessionTimeoutMinutes(Number(e.target.value))}
                className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                {TIMEOUT_OPTIONS.map((mins) => (
                  <option key={mins} value={mins}>
                    {mins < 60 ? `${mins} minutes` : `${mins / 60} hour${mins === 60 ? '' : 's'}`}
                  </option>
                ))}
              </select>
            </div>

            {profile?.passwordLastChangedAt && (
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Last profile update: {new Date(profile.updatedAt).toLocaleString()}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            <span>Save Profile & Security Settings</span>
          </button>
        </div>
      </form>

      {/* Change Password */}
      <div className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0B132B]/8 pb-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Change Password</h3>
          </div>
          <button
            type="button"
            disabled={resetBusy}
            onClick={handleSendResetEmail}
            className="min-h-[38px] border border-[#0B132B]/20 px-3.5 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] disabled:opacity-50 dark:border-white/20 dark:text-[#FAF9F6]"
          >
            {resetBusy ? 'Sending...' : 'Send Password Reset Email'}
          </button>
        </div>
        {!firebaseUser ? (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            You are currently viewing the demo admin preview. Direct password changes activate automatically once signed in with your live Firebase or Supabase Auth account.
          </p>
        ) : (
          <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              autoComplete="new-password"
              className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
            <button
              type="submit"
              disabled={pwBusy}
              className="min-h-[42px] bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              {pwBusy ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>

      {/* Active Sessions */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0B132B]/10 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Session Management</h3>
          </div>
          {activeOtherSessions > 0 && (
            <button
              type="button"
              disabled={revokingId === 'others'}
              onClick={() => handleRevoke('others')}
              className="min-h-[38px] border border-rose-600/40 bg-rose-600/10 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-600/20 disabled:opacity-50 dark:text-rose-400"
            >
              {revokingId === 'others' ? 'Revoking...' : 'Revoke All Other Sessions'}
            </button>
          )}
        </div>
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-5 py-3 font-medium">Device</th>
              <th className="px-5 py-3 font-medium">IP / Location</th>
              <th className="px-5 py-3 font-medium">Last Active</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {sessions.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-6 text-center text-[#64748B]">
                  No active sessions recorded yet.
                </td>
              </tr>
            ) : (
              sessions.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3 font-medium">
                    {s.deviceLabel}
                    {s.isCurrent && (
                      <span className="ml-2 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                        Current
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 font-mono text-[#64748B] dark:text-[#94A3B8]">{s.ipSummary}</td>
                  <td className="px-5 py-3 tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {new Date(s.lastSeenAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3">
                    {s.revokedAt ? (
                      <span className="font-semibold text-rose-600 dark:text-rose-400">Revoked</span>
                    ) : (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">Active</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {!s.revokedAt && !s.isCurrent ? (
                      <button
                        type="button"
                        disabled={revokingId === s.id}
                        onClick={() => handleRevoke(s.id)}
                        className="text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400"
                      >
                        {revokingId === s.id ? 'Revoking...' : 'Revoke'}
                      </button>
                    ) : (
                      <span className="text-[#94A3B8]">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Login History */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <div className="border-b border-[#0B132B]/10 px-5 py-4 dark:border-white/10">
          <h3 className="text-sm font-semibold">Login History</h3>
        </div>
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-5 py-3 font-medium">Timestamp</th>
              <th className="px-5 py-3 font-medium">Account</th>
              <th className="px-5 py-3 font-medium">Device</th>
              <th className="px-5 py-3 font-medium">IP</th>
              <th className="px-5 py-3 font-medium">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {loginHistory.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-6 text-center text-[#64748B]">
                  No sign-in or sign-out history recorded yet.
                </td>
              </tr>
            ) : (
              loginHistory.map((h) => (
                <tr key={h.id}>
                  <td className="px-5 py-3 tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {new Date(h.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 font-medium">{h.actorEmail}</td>
                  <td className="px-5 py-3 text-[#64748B] dark:text-[#CBD5E1]">{h.deviceLabel}</td>
                  <td className="px-5 py-3 font-mono text-[#64748B] dark:text-[#94A3B8]">{h.ipSummary}</td>
                  <td className="px-5 py-3">
                    <span
                      className={`font-semibold capitalize ${
                        h.outcome === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : h.outcome === 'blocked'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#8C6D14] dark:text-[#D4AF37]'
                      }`}
                    >
                      {h.outcome}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
