import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Send, Crown, RefreshCw } from 'lucide-react';
import {
  createAdminMembershipPlan,
  fetchAdminMembershipPlans,
  fetchAdminNotifications,
  runMembershipExpirySweep,
  sendAdminNotification,
} from '../lib/customerApi';
import type {
  CustomerNotificationRecord,
  CustomerNotificationType,
  MembershipPlanRecord,
  MembershipRecord,
} from '../shared/customerCrm';
import { useStore } from '../context/StoreContext';

export const AdminNotificationsPanel: React.FC = () => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [tab, setTab] = useState<'notifications' | 'memberships'>('notifications');

  // Notifications state
  const [items, setItems] = useState<CustomerNotificationRecord[]>([]);
  const [targetUserId, setTargetUserId] = useState('*');
  const [type, setType] = useState<CustomerNotificationType>('admin_announcement');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isMarketing, setIsMarketing] = useState(false);

  // Memberships state
  const [plans, setPlans] = useState<MembershipPlanRecord[]>([]);
  const [activeMems, setActiveMems] = useState<MembershipRecord[]>([]);
  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCycle, setPCycle] = useState<'free' | 'monthly' | 'quarterly' | 'yearly' | 'custom'>('monthly');
  const [pDays, setPDays] = useState('30');
  const [pPriceRs, setPPriceRs] = useState('199');
  const [pTrial, setPTrial] = useState('0');
  const [pBenefits, setPBenefits] = useState('');

  const load = useCallback(async () => {
    const [nRes, mRes] = await Promise.all([
      fetchAdminNotifications(actorEmail),
      fetchAdminMembershipPlans(actorEmail),
    ]);
    if (nRes.ok) setItems(nRes.notifications);
    if (mRes.ok) {
      setPlans(mRes.plans);
      setActiveMems(mRes.activeMemberships);
    }
  }, [actorEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await sendAdminNotification(
      { userId: targetUserId.trim() || '*', type, title: title.trim(), message: message.trim(), isMarketing },
      actorEmail
    );
    if (!res.ok) {
      notify(res.reason || res.error || 'Notification skipped.', 'error');
      return;
    }
    notify('In-app notification sent.', 'success');
    setTitle('');
    setMessage('');
    void load();
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createAdminMembershipPlan(
      {
        name: pName.trim(),
        description: pDesc.trim(),
        billingCycle: pCycle,
        durationDays: Number(pDays || 30),
        pricePaise: pCycle === 'free' ? 0 : Math.round(Number(pPriceRs || 0) * 100),
        downloadLimit: 10,
        trialDays: Number(pTrial || 0),
        includedBenefits: pBenefits.split('\n').map((s) => s.trim()).filter(Boolean),
        visible: true,
        renewable: pCycle !== 'free',
      },
      actorEmail
    );
    if (!res.ok) {
      notify(res.error || 'Could not create plan.', 'error');
      return;
    }
    notify('Membership plan created (manual renewal only).', 'success');
    setPName('');
    setPDesc('');
    setPBenefits('');
    void load();
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[#0B132B]/10 pb-1 dark:border-white/10">
        <button
          type="button"
          onClick={() => setTab('notifications')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-semibold ${
            tab === 'notifications' ? 'border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]' : 'border-transparent text-[#64748B]'
          }`}
        >
          <Bell className="h-3.5 w-3.5" /> Notification Centre
        </button>
        <button
          type="button"
          onClick={() => setTab('memberships')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-semibold ${
            tab === 'memberships' ? 'border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]' : 'border-transparent text-[#64748B]'
          }`}
        >
          <Crown className="h-3.5 w-3.5" /> Membership Plans ({plans.length})
        </button>
      </div>

      {tab === 'notifications' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleSend} className="space-y-3 border border-[#0B132B]/10 bg-white p-6 text-xs lg:col-span-5 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="text-sm font-semibold">Dispatch In-App Notification</h3>
            <p className="text-[11px] text-[#64748B]">Respects customer notification preferences &amp; marketing opt-in consent. Zero paid services required.</p>
            <input value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)} placeholder="Customer ID or * for all" className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 font-mono dark:bg-[#0B132B]" />
            <select value={type} onChange={(e) => setType(e.target.value as CustomerNotificationType)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]">
              <option value="admin_announcement">Announcement</option>
              <option value="new_product_release">New Product Release</option>
              <option value="product_update">Product Update</option>
              <option value="upcoming_exam">Upcoming Exam</option>
              <option value="membership_expiry">Membership Alert</option>
            </select>
            <input required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <textarea required rows={3} placeholder="Message body..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={isMarketing} onChange={(e) => setIsMarketing(e.target.checked)} />
              <span>Marketing message (requires user opt-in)</span>
            </label>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 bg-[#0B132B] px-4 py-2.5 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">
              <Send className="h-3.5 w-3.5" /> Send Notification
            </button>
          </form>

          <div className="divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white lg:col-span-7 dark:divide-white/8 dark:border-white/10 dark:bg-[#0E1833]">
            {items.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#64748B]">No notifications dispatched yet.</p>
            ) : (
              items.map((n) => (
                <div key={n.id} className="p-4 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{n.title}</span>
                    <span className="text-[10px] text-[#64748B]">{n.userId === '*' ? 'Broadcast' : n.userId}</span>
                  </div>
                  <p className="mt-0.5 text-[#64748B]">{n.message}</p>
                  <p className="mt-1 text-[10px] text-[#64748B]">{n.type.replace('_', ' ')} · {n.createdAt.slice(0, 16).replace('T', ' ')}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                const r = await runMembershipExpirySweep(actorEmail);
                notify(`Expiry sweep complete. Expired ${r.expiredCount ?? 0} due membership(s).`, 'success');
                void load();
              }}
              className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 bg-white px-3.5 py-2 text-xs font-semibold dark:border-white/20 dark:bg-[#0E1833]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Run Expiry Sweep
            </button>
          </div>

          <form onSubmit={handleCreatePlan} className="grid grid-cols-1 gap-3 border border-[#0B132B]/10 bg-white p-5 text-xs sm:grid-cols-3 dark:border-white/10 dark:bg-[#0E1833]">
            <input required placeholder="Plan Name" value={pName} onChange={(e) => setPName(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <select value={pCycle} onChange={(e) => setPCycle(e.target.value as typeof pCycle)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]">
              <option value="free">Free</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
              <option value="custom">Custom Duration</option>
            </select>
            <input type="number" min={1} placeholder="Duration (days)" value={pDays} onChange={(e) => setPDays(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <input type="number" min={0} disabled={pCycle === 'free'} placeholder="Price (₹)" value={pPriceRs} onChange={(e) => setPPriceRs(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <input type="number" min={0} placeholder="Trial days (optional)" value={pTrial} onChange={(e) => setPTrial(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <input placeholder="Short description" value={pDesc} onChange={(e) => setPDesc(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:bg-[#0B132B]" />
            <textarea placeholder="Benefits (one per line)" rows={2} value={pBenefits} onChange={(e) => setPBenefits(e.target.value)} className="border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 sm:col-span-2 dark:bg-[#0B132B]" />
            <button type="submit" className="bg-[#0B132B] px-4 py-2 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">Create Plan</button>
          </form>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {plans.map((p) => (
              <div key={p.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-2 text-xs dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold">{p.name}</h4>
                    <p className="text-[#64748B] capitalize">{p.billingCycle} · {p.durationDays} days · Manual renewal only</p>
                  </div>
                  <span className="font-editorial text-lg font-bold">
                    {p.pricePaise === 0 ? 'Free' : `₹${(p.pricePaise / 100).toFixed(0)}`}
                  </span>
                </div>
                <p className="text-[#64748B]">{p.description}</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[#64748B]">
                  {p.includedBenefits.map((b) => <li key={b}>{b}</li>)}
                </ul>
              </div>
            ))}
          </div>

          {activeMems.length > 0 && (
            <div className="border border-[#0B132B]/10 bg-white p-5 text-xs space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
              <h4 className="text-sm font-semibold">Issued Memberships ({activeMems.length})</h4>
              <div className="divide-y divide-[#0B132B]/8">
                {activeMems.slice(0, 20).map((m) => (
                  <div key={m.id} className="flex justify-between py-2">
                    <span>{m.userEmail} — {m.planName} ({m.status})</span>
                    <span className="text-[#64748B]">Exp {m.expiresAt.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
