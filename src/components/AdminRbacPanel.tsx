import React, { useEffect, useState } from 'react';
import { Loader2, Lock, Save, ShieldCheck, UserPlus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_MATRIX,
  PHASE1_ACTION_PERMISSIONS,
  type PermissionKey,
  type RoleMatrix,
  type SecurityEventLog,
} from '../shared/siteBuilder';
import { buildAdminHeaders, fetchRbacMatrix, fetchSecurityLogs, saveRbacMatrix } from '../lib/adminApi';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  product_editor: 'Editor',
  content_reviewer: 'Reviewer',
  marketing_manager: 'Marketing',
  customer_support: 'Support',
  finance_manager: 'Finance',
};

type StaffRecord = {
  email: string; name: string; role: string; status: 'active' | 'disabled'; joined: boolean; createdAt: string;
};
const assignableRoles = Object.keys(ROLE_LABELS).filter(role => role !== 'super_admin');
const protectedPermissions = new Set<PermissionKey>(['manage_permissions','rbac.manage']);

export const AdminRbacPanel: React.FC = () => {
  const { firebaseUser, session, notify } = useStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [matrix, setMatrix] = useState<RoleMatrix>(DEFAULT_ROLE_MATRIX);
  const [logs, setLogs] = useState<SecurityEventLog[]>([]);
  const actorEmail = session?.email || firebaseUser?.email || '';
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [staffError, setStaffError] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('product_editor');
  const [matrixError, setMatrixError] = useState('');

  const reloadStaff = async () => {
    try {
      const headers = await buildAdminHeaders(firebaseUser);
      const res = await fetch('/api/admin/staff', { headers, cache: 'no-store' });
      const data = await res.json() as {ok?:boolean;staff?:StaffRecord[];error?:string};
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load staff.');
      setStaff(data.staff || []); setStaffError('');
    } catch (err) { setStaffError(err instanceof Error ? err.message : 'Could not load staff.'); }
  };

  const saveStaff = async (payload: {email:string;name?:string;role?:string;status?:string}, method: 'POST' | 'PATCH') => {
    setStaffBusy(true);
    try {
      const headers = await buildAdminHeaders(firebaseUser, {'Content-Type':'application/json'});
      const res = await fetch('/api/admin/staff', { method, headers, body: JSON.stringify(payload) });
      const data = await res.json() as {ok?:boolean;error?:string};
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save staff member.');
      notify(method === 'POST' ? 'Staff added. Ask them to sign in using this verified email.' : 'Staff access updated.', 'success');
      if (method === 'POST') { setStaffName(''); setStaffEmail(''); setStaffRole('product_editor'); setStaffFormOpen(false); }
      await reloadStaff();
    } catch (err) { notify(err instanceof Error ? err.message : 'Could not save staff.', 'error'); }
    finally { setStaffBusy(false); }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [mRes, lRes] = await Promise.all([
        fetchRbacMatrix(firebaseUser),
        fetchSecurityLogs(firebaseUser),
      ]);
      if (!mounted) return;
      if (mRes.ok) { setMatrix(mRes.roleMatrix); setMatrixError(''); } else setMatrixError(mRes.error || 'Unable to load permissions.');
      if (lRes.ok) setLogs(lRes.logs);
      setLoading(false);
      await reloadStaff();
    })().catch(() => { if (mounted) { setLoading(false); setMatrixError('Could not connect to the permissions API.'); } });
    return () => {
      mounted = false;
    };
  }, [firebaseUser]);

  const editableRoles = Object.keys(ROLE_LABELS);

  const togglePermission = (role: string, perm: PermissionKey) => {
    if (role === 'super_admin' || protectedPermissions.has(perm)) return;
    setMatrix((prev) => {
      const cur = new Set(prev[role] || []);
      if (cur.has(perm)) cur.delete(perm);
      else cur.add(perm);
      return { ...prev, [role]: Array.from(cur) };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await saveRbacMatrix(firebaseUser, matrix, actorEmail);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save permissions.', 'error');
      return;
    }
    if (res.roleMatrix) setMatrix(res.roleMatrix);
    const refreshed = await fetchSecurityLogs(firebaseUser);
    if (refreshed.ok) setLogs(refreshed.logs);
    notify('Role permissions updated and logged.', 'success');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Access Control & Security Logs...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Roles, Permissions & Security Audit Log
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Owner permissions are locked. Assigned category permissions are enforced by the production Worker; additional staff modules are not yet enabled.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || Boolean(matrixError)}
          className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>Save Matrix</span>
        </button>
      </div>

      {/* Staff directory — owner-only server API */}
      <div className="border border-[#0B132B]/10 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-editorial text-lg font-bold">Staff Members</h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Add a staff email, assign a role, or disable access. Staff must register or sign in using the same verified email. No invitation email is sent automatically.</p>
          </div>
          <button type="button" disabled={staffBusy || !!staffError} onClick={() => setStaffFormOpen(v => !v)} className="flex items-center gap-2 min-h-[40px] bg-[#D4AF37] text-[#0B132B] px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"><UserPlus className="h-4 w-4"/> Add Staff</button>
        </div>
        {staffError && <p className="text-xs text-rose-600">{staffError} <button type="button" onClick={() => void reloadStaff()} className="underline">Retry</button></p>}
        {staffFormOpen && (
          <form onSubmit={e => {e.preventDefault(); void saveStaff({email:staffEmail,name:staffName,role:staffRole},'POST');}} className="grid gap-3 sm:grid-cols-2 border border-[#0B132B]/10 p-4 dark:border-white/10">
            <label className="text-xs font-semibold">Full name<input required maxLength={120} value={staffName} onChange={e=>setStaffName(e.target.value)} className="block mt-1 w-full border border-slate-300 bg-transparent px-3 py-2 rounded" /></label>
            <label className="text-xs font-semibold">Email address<input type="email" required maxLength={160} value={staffEmail} onChange={e=>setStaffEmail(e.target.value)} className="block mt-1 w-full border border-slate-300 bg-transparent px-3 py-2 rounded" /></label>
            <label className="text-xs font-semibold">Role<select value={staffRole} onChange={e=>setStaffRole(e.target.value)} className="block mt-1 w-full border border-slate-300 bg-transparent px-3 py-2 rounded dark:bg-[#0E1833]">{assignableRoles.map(role=><option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select></label>
            <div className="flex items-end gap-2"><button type="submit" disabled={staffBusy} className="bg-[#0B132B] px-4 py-2 text-xs font-bold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">{staffBusy?'Saving…':'Save Staff'}</button><button type="button" onClick={()=>setStaffFormOpen(false)} className="border px-4 py-2 text-xs">Cancel</button></div>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs text-left">
            <thead className="border-b border-[#0B132B]/10 dark:border-white/10"><tr>{['Staff member','Role','Account','Access','Action'].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#0B132B]/10 dark:divide-white/10">
              <tr><td className="px-3 py-3 font-semibold">{actorEmail || 'Owner'}</td><td className="px-3 py-3">Super Admin</td><td className="px-3 py-3">Verified</td><td className="px-3 py-3">Active</td><td className="px-3 py-3"><Lock className="h-4 w-4"/></td></tr>
              {staff.map(person=><tr key={person.email}>
                <td className="px-3 py-3"><p className="font-semibold">{person.name}</p><p className="text-[#64748B]">{person.email}</p></td>
                <td className="px-3 py-3"><select aria-label={`Role for ${person.name}`} disabled={staffBusy} value={person.role} onChange={e=>void saveStaff({email:person.email,role:e.target.value},'PATCH')} className="border bg-transparent px-2 py-1 dark:bg-[#0E1833]">{assignableRoles.map(role=><option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select></td>
                <td className="px-3 py-3">{person.joined?'Verified sign-in':'Awaiting sign-in'}</td>
                <td className="px-3 py-3 capitalize">{person.status}</td>
                <td className="px-3 py-3"><button type="button" disabled={staffBusy} onClick={()=>void saveStaff({email:person.email,status:person.status==='active'?'disabled':'active'},'PATCH')} className="border px-2 py-1 text-xs font-semibold">{person.status==='active'?'Disable':'Enable'}</button></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </div>
      {matrixError && <p className="text-xs text-rose-600">{matrixError}</p>}

      {/* Role x Permission Matrix */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#0B132B] dark:border-white/10 dark:bg-[#0B132B] dark:text-[#FAF9F6]">
            <tr>
              <th className="px-4 py-3 font-semibold">Permission</th>
              {editableRoles.map((role) => (
                <th key={role} className="px-2 py-3 text-center font-semibold">
                  <span className="inline-flex items-center gap-1">
                    {role === 'super_admin' && <Lock className="h-3 w-3 text-[#D4AF37]" aria-hidden="true" />}
                    {ROLE_LABELS[role]}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {ALL_PERMISSIONS.map((perm) => {
              const isCore = PHASE1_ACTION_PERMISSIONS.some((p) => p.key === perm.key);
              return (
              <tr key={perm.key}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2 font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    <span>{perm.label}</span>
                    {isCore && (
                      <span className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#F9D978]">
                        Core
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#64748B]">{perm.group} · {perm.key}</div>
                </td>
                {editableRoles.map((role) => {
                  const locked = role === 'super_admin' || protectedPermissions.has(perm.key) || !!matrixError;
                  const checked = role === 'super_admin' || (!protectedPermissions.has(perm.key) && (matrix[role] || []).includes(perm.key));
                  return (
                    <td key={role} className="px-2 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={locked}
                        onChange={() => togglePermission(role, perm.key)}
                        aria-label={`${ROLE_LABELS[role]} ${perm.label}`}
                        className="h-4 w-4 accent-[#0B132B] disabled:opacity-60 cursor-pointer"
                      />
                    </td>
                  );
                })}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Security & Login Activity Log */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <div className="border-b border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
          <h3 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
            Recent Security & Admin Activity
          </h3>
        </div>
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-4 py-2.5 font-medium">Timestamp</th>
              <th className="px-4 py-2.5 font-medium">Actor</th>
              <th className="px-4 py-2.5 font-medium">Event</th>
              <th className="px-4 py-2.5 font-medium">Details</th>
              <th className="px-4 py-2.5 font-medium">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                  No administrative activity recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-2.5 tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium">{entry.actorEmail}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{entry.eventType}</td>
                  <td className="px-4 py-2.5 text-[#64748B] dark:text-[#CBD5E1]">{entry.details}</td>
                  <td className="px-4 py-2.5">
                    <span className={entry.success ? 'font-semibold text-[#059669]' : 'font-semibold text-rose-600'}>
                      {entry.success ? 'Allowed' : 'Blocked'}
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
