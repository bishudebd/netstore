import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookmarkCheck,
  CheckCheck,
  Crown,
  Download,
  LifeBuoy,
  Paperclip,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createCustomerTicket,
  exportCustomerData,
  fetchCustomerMemberships,
  fetchCustomerNotifications,
  fetchCustomerTickets,
  fetchSavedQuestions,
  markAllNotificationsRead,
  markNotificationRead,
  removeSavedQuestion,
  reopenCustomerTicket,
  replyCustomerTicket,
  requestAccountDeletion,
  subscribeMembership,
  updateNotificationPreferences,
  uploadTicketAttachment,
} from '../lib/customerApi';
import type {
  CustomerNotificationRecord,
  MembershipPlanRecord,
  MembershipRecord,
  NotificationPreferenceRecord,
  SavedQuestionRecord,
  StudyRecommendation,
  SupportTicketCategory,
  SupportTicketRecord,
} from '../shared/customerCrm';
import { useStore } from '../context/StoreContext';

function fmtINR(paise: number): string {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export const StudentRecommendationsCard: React.FC<{
  recommendations: StudyRecommendation[];
  onNavigatePath?: (path: string) => void;
}> = ({ recommendations, onNavigatePath }) => {
  if (recommendations.length === 0) return null;
  return (
    <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#8C6D14] dark:text-[#D4AF37]" />
          <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Recommended Next Steps
          </h2>
        </div>
        <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          Based on your activity
        </span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className="flex flex-col justify-between border border-[#0B132B]/10 bg-[#FAF9F6] p-4 dark:border-white/10 dark:bg-[#0B132B]"
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C6D14] dark:text-[#D4AF37]">
                {rec.type.replace('_', ' ')}
              </p>
              <p className="mt-1 font-editorial text-base font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                {rec.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
                {rec.reason}
              </p>
            </div>
            {rec.targetUrl && onNavigatePath && (
              <button
                type="button"
                onClick={() => onNavigatePath(rec.targetUrl!)}
                className="mt-3 self-start text-xs font-semibold text-[#0B132B] underline decoration-[#D4AF37] underline-offset-4 hover:text-[#8C6D14] dark:text-[#D4AF37]"
              >
                Open
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
        Suggestions are rule-based from your profile, saved questions, and mock test accuracy to help structure revision. They do not guarantee examination outcomes.
      </p>
    </div>
  );
};

export const StudentSavedQuestionsCard: React.FC<{
  userId: string;
  userEmail: string;
}> = ({ userId, userEmail }) => {
  const { notify } = useStore();
  const [items, setItems] = useState<SavedQuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchSavedQuestions(userId, userEmail);
    if (res.ok) setItems(res.savedQuestions);
    setLoading(false);
  }, [userId, userEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRemove = async (questionId: string) => {
    const res = await removeSavedQuestion(userId, userEmail, questionId);
    if (!res.ok) {
      notify(res.error || 'Could not remove bookmark.', 'error');
      return;
    }
    setItems((prev) => prev.filter((q) => q.questionId !== questionId));
    notify('Bookmark removed.', 'success');
  };

  return (
    <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
      <div className="flex items-center gap-2">
        <BookmarkCheck className="h-4 w-4 text-[#8C6D14] dark:text-[#D4AF37]" />
        <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Saved Questions ({items.length})
        </h2>
      </div>
      {loading ? (
        <p className="mt-3 text-xs text-[#64748B]">Loading saved questions...</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
          No bookmarked questions yet. Save tricky questions during mock tests to revise them here.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[#0B132B]/10 dark:divide-white/10">
          {items.map((q) => (
            <li key={q.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                  {q.subject} · {q.topic}
                </p>
                <p className="mt-0.5 text-sm text-[#0B132B] dark:text-[#FAF9F6]">{q.questionText}</p>
                {q.note && (
                  <p className="mt-1 text-xs italic text-[#64748B] dark:text-[#94A3B8]">Note: {q.note}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleRemove(q.questionId)}
                className="shrink-0 p-1.5 text-[#64748B] hover:text-rose-600"
                title="Remove saved question"
                aria-label="Remove saved question"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const StudentMembershipsPanel: React.FC<{
  userId: string;
  userEmail: string;
}> = ({ userId, userEmail }) => {
  const { notify } = useStore();
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [plans, setPlans] = useState<MembershipPlanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchCustomerMemberships(userId, userEmail);
    if (res.ok) {
      setMemberships(res.memberships);
      setPlans(res.plans);
    }
    setLoading(false);
  }, [userId, userEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleActivate = async (planId: string, startTrial = false) => {
    setBusyPlanId(planId);
    const res = await subscribeMembership(userId, userEmail, planId, startTrial);
    setBusyPlanId(null);
    if (!res.ok) {
      notify(res.error || 'Could not activate membership.', 'error');
      return;
    }
    if (res.requiresPayment) {
      notify(
        res.message || 'Paid plans use manual checkout — no automatic recurring charge will be created.',
        'info'
      );
      return;
    }
    notify(res.trial ? 'Trial membership activated.' : 'Membership activated.', 'success');
    void load();
  };

  return (
    <div className="space-y-6">
      <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
              Memberships
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Your Membership Status
            </h2>
          </div>
          <Crown className="h-5 w-5 text-[#D4AF37]" />
        </div>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          All memberships use manual renewal only — no automatic recurring charges. Any PDF guides you purchased separately stay permanently in your Digital Library even if a membership expires.
        </p>

        {loading ? (
          <p className="mt-4 text-xs text-[#64748B]">Loading memberships...</p>
        ) : memberships.length === 0 ? (
          <p className="mt-4 text-sm text-[#64748B] dark:text-[#94A3B8]">
            You do not have an active membership yet. Explore available plans below.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#0B132B]/10 dark:divide-white/10">
            {memberships.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <p className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    {m.planName}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Source: {m.source.replace('_', ' ')} · Valid {m.startsAt.slice(0, 10)} to {m.expiresAt.slice(0, 10)}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 text-xs font-semibold capitalize ${
                    m.status === 'active' || m.status === 'trial'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {m.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {plans.map((p) => (
          <div
            key={p.id}
            className="flex flex-col justify-between border border-[#0B132B]/12 bg-white p-6 dark:border-white/12 dark:bg-[#0E1833]"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  {p.name}
                </h3>
                <span className="text-right font-editorial text-xl font-semibold tabular-nums text-[#8C6D14] dark:text-[#D4AF37]">
                  {p.pricePaise === 0 ? 'Free' : fmtINR(p.pricePaise)}
                </span>
              </div>
              <p className="mt-1 text-xs capitalize text-[#64748B]">
                {p.billingCycle} · {p.durationDays} days · Manual renewal
              </p>
              <p className="mt-2.5 text-sm text-[#64748B] dark:text-[#B0BBD0]">{p.description}</p>
              {p.includedBenefits.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-xs text-[#0B132B] dark:text-[#E6DFCE]">
                  {p.includedBenefits.map((b, i) => (
                    <li key={i}>• {b}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {p.pricePaise === 0 ? (
                <button
                  type="button"
                  disabled={busyPlanId === p.id}
                  onClick={() => handleActivate(p.id, false)}
                  className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  {busyPlanId === p.id ? 'Activating...' : 'Activate Free Plan'}
                </button>
              ) : (
                <>
                  {p.trialDays > 0 && (
                    <button
                      type="button"
                      disabled={busyPlanId === p.id}
                      onClick={() => handleActivate(p.id, true)}
                      className="border border-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#8C6D14] hover:bg-[#D4AF37]/10 dark:text-[#D4AF37]"
                    >
                      Start {p.trialDays}-Day Trial
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyPlanId === p.id}
                    onClick={() => handleActivate(p.id, false)}
                    className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]"
                  >
                    Request Plan Access
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const StudentNotificationsPanel: React.FC<{
  userId: string;
  userEmail: string;
}> = ({ userId, userEmail }) => {
  const { notify } = useStore();
  const [items, setItems] = useState<Array<CustomerNotificationRecord & { isRead: boolean }>>([]);
  const [prefs, setPrefs] = useState<NotificationPreferenceRecord | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchCustomerNotifications(userId, userEmail);
    if (res.ok) {
      setItems(res.notifications);
      if (res.preferences) setPrefs(res.preferences);
    }
    setLoading(false);
  }, [userId, userEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    const res = await markNotificationRead(userId, userEmail, id);
    if (res.ok) {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    }
  };

  const handleMarkAll = async () => {
    const res = await markAllNotificationsRead(userId, userEmail);
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      notify('All notifications marked as read.', 'success');
    }
  };

  const togglePref = async (key: keyof NotificationPreferenceRecord) => {
    if (!prefs || key === 'userId' || key === 'updatedAt') return;
    const next = { ...prefs, [key]: !prefs[key] };
    const res = await updateNotificationPreferences(userId, userEmail, { [key]: next[key] });
    if (res.ok && res.preferences) {
      setPrefs(res.preferences);
      notify('Notification preferences updated.', 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#8C6D14] dark:text-[#D4AF37]" />
            <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Notifications
            </h2>
          </div>
          {items.some((i) => !i.isRead) && (
            <button
              type="button"
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-xs text-[#64748B]">Loading notifications...</p>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-[#64748B] dark:text-[#94A3B8]">
            You are all caught up — no notifications yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#0B132B]/10 dark:divide-white/10">
            {items.map((n) => (
              <li
                key={n.id}
                className={`flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-start ${
                  n.isRead ? 'opacity-75' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-[#D4AF37]" />}
                    <p className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      {n.title}
                    </p>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#B0BBD0]">{n.message}</p>
                  <p className="font-mono text-[11px] text-[#64748B]">
                    {n.type.replace(/_/g, ' ')} · {n.createdAt.slice(0, 10)}
                  </p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="shrink-0 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {prefs && (
        <div className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
          <h3 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Communication Preferences
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                ['inAppEnabled', 'In-app notifications'],
                ['orderUpdates', 'Order & invoice updates'],
                ['examReminders', 'Upcoming exam reminders'],
                ['membershipAlerts', 'Membership expiry notices'],
                ['supportReplies', 'Support ticket replies'],
                ['marketingOptIn', 'New edition & promotional notices (opt-in)'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between border border-[#0B132B]/10 bg-[#FAF9F6] px-4 py-3 text-xs font-medium dark:border-white/10 dark:bg-[#0B132B]"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[key])}
                  onChange={() => togglePref(key)}
                  className="h-4 w-4 accent-[#0B132B] dark:accent-[#D4AF37]"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const TICKET_CATEGORIES: Array<{ value: SupportTicketCategory; label: string }> = [
  { value: 'payment_issue', label: 'Payment Issue' },
  { value: 'pdf_download_issue', label: 'PDF Download Issue' },
  { value: 'mock_test_issue', label: 'Mock Test Issue' },
  { value: 'account_issue', label: 'Account Issue' },
  { value: 'membership_issue', label: 'Membership Issue' },
  { value: 'content_correction', label: 'Content Correction' },
  { value: 'refund_request', label: 'Refund Request' },
  { value: 'general_enquiry', label: 'General Enquiry' },
];

export const StudentSupportPanel: React.FC<{
  userId: string;
  userEmail: string;
}> = ({ userId, userEmail }) => {
  const { notify } = useStore();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [category, setCategory] = useState<SupportTicketCategory>('general_enquiry');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [replyText, setReplyText] = useState('');
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetchCustomerTickets(userId, userEmail);
    if (res.ok) setTickets(res.tickets);
  }, [userId, userEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = tickets.find((t) => t.id === selectedId) || null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createCustomerTicket(userId, userEmail, {
      category,
      subject: subject.trim(),
      description: description.trim(),
    });
    if (!res.ok) {
      notify(res.error || 'Could not create ticket.', 'error');
      return;
    }
    notify('Support ticket submitted.', 'success');
    setSubject('');
    setDescription('');
    setCreating(false);
    await load();
    if (res.ticket) setSelectedId(res.ticket.id);
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    const res = await replyCustomerTicket(userId, userEmail, selected.id, replyText.trim());
    if (!res.ok) {
      notify(res.error || 'Could not post reply.', 'error');
      return;
    }
    setReplyText('');
    notify('Reply added.', 'success');
    void load();
  };

  const handleReopen = async (ticketId: string) => {
    const res = await reopenCustomerTicket(userId, userEmail, ticketId);
    if (!res.ok) {
      notify(res.error || 'Could not reopen ticket.', 'error');
      return;
    }
    notify('Ticket reopened.', 'success');
    void load();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    if (file.size > 5 * 1024 * 1024) {
      notify('Attachment must be 5 MB or smaller (PNG, JPEG, WebP, or PDF).', 'error');
      return;
    }
    setUploading(true);
    const res = await uploadTicketAttachment(userId, userEmail, selected.id, file);
    setUploading(false);
    e.target.value = '';
    if (!res.ok) {
      notify(res.error || 'Upload failed.', 'error');
      return;
    }
    notify('Attachment uploaded securely.', 'success');
    void load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <LifeBuoy className="h-5 w-5 text-[#8C6D14] dark:text-[#D4AF37]" />
          <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Support Centre
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          {creating ? 'Cancel' : 'New Support Ticket'}
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="border border-[#0B132B]/12 bg-white p-6 space-y-4 dark:border-white/12 dark:bg-[#0E1833]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Subject</label>
              <input
                type="text"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your issue"
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea
              required
              rows={4}
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include your order ID or test name if applicable..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <button
            type="submit"
            className="bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            Submit Ticket
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="divide-y divide-[#0B132B]/10 border border-[#0B132B]/10 bg-white lg:col-span-5 dark:divide-white/10 dark:border-white/10 dark:bg-[#0E1833]">
          {tickets.length === 0 ? (
            <p className="p-6 text-xs text-[#64748B]">No support tickets yet.</p>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full p-4 text-left transition-colors ${
                  selectedId === t.id
                    ? 'bg-[#0B132B]/5 dark:bg-[#D4AF37]/10'
                    : 'hover:bg-[#FAF9F6] dark:hover:bg-[#162440]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[11px] text-[#64748B]">{t.id}</p>
                  <span className="text-[11px] font-semibold capitalize text-[#8C6D14] dark:text-[#D4AF37]">
                    {t.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{t.subject}</p>
                <p className="mt-0.5 text-xs capitalize text-[#64748B]">{t.category.replace('_', ' ')}</p>
              </button>
            ))
          )}
        </div>

        <div className="border border-[#0B132B]/10 bg-white p-5 lg:col-span-7 dark:border-white/10 dark:bg-[#0E1833]">
          {!selected ? (
            <p className="py-10 text-center text-xs text-[#64748B]">
              Select a ticket to view conversation history, reply, or upload a screenshot.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#0B132B]/10 pb-3 dark:border-white/10">
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    {selected.subject}
                  </h3>
                  <p className="text-xs text-[#64748B] capitalize">
                    {selected.id} · {selected.category.replace('_', ' ')} · {selected.status.replace('_', ' ')}
                  </p>
                </div>
                {(selected.status === 'resolved' || selected.status === 'closed') && (
                  <button
                    type="button"
                    onClick={() => handleReopen(selected.id)}
                    className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-3 py-1 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reopen</span>
                  </button>
                )}
              </div>

              <div className="bg-[#FAF9F6] p-3 text-sm text-[#0B132B] dark:bg-[#0B132B] dark:text-[#E6DFCE]">
                {selected.description}
              </div>

              {selected.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selected.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={`/api/support/attachments/${encodeURIComponent(att.id)}?uid=${encodeURIComponent(userId)}`}
                      className="inline-flex items-center gap-1.5 border border-[#0B132B]/15 px-2.5 py-1 text-xs hover:border-[#D4AF37] dark:border-white/15"
                    >
                      <Paperclip className="h-3 w-3" />
                      <span>{att.fileName}</span>
                    </a>
                  ))}
                </div>
              )}

              <div className="max-h-64 space-y-2.5 overflow-y-auto subtle-scroll">
                {selected.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 text-xs ${
                      m.authorRole === 'staff'
                        ? 'border-l-2 border-[#D4AF37] bg-[#D4AF37]/10'
                        : 'bg-[#FAF9F6] dark:bg-[#0B132B]'
                    }`}
                  >
                    <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      {m.authorRole === 'staff' ? 'NETDigital Support' : 'You'} ·{' '}
                      <span className="font-mono font-normal text-[#64748B]">{m.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[#0B132B] dark:text-[#E6DFCE]">{m.message}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleReply} className="space-y-2 border-t border-[#0B132B]/10 pt-3 dark:border-white/10">
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply..."
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-medium hover:border-[#D4AF37] dark:border-white/20">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Attach Screenshot/PDF (max 5 MB)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploading}
                      onChange={handleFileChange}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={!replyText.trim()}
                    className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-1.5 text-xs font-semibold text-[#FAF9F6] disabled:opacity-40 dark:bg-[#D4AF37] dark:text-[#0B132B]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Reply</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const StudentPrivacyCard: React.FC<{
  userId: string;
  userEmail: string;
}> = ({ userId, userEmail }) => {
  const { notify } = useStore();
  const [reason, setReason] = useState('');
  const [exporting, setExporting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    const res = await exportCustomerData(userId, userEmail);
    setExporting(false);
    if (!res.ok) {
      notify(res.error || 'Could not export data.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netdigital-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Your personal data export has been downloaded.', 'success');
  };

  const handleDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      notify('Please provide a short reason (at least 5 characters).', 'error');
      return;
    }
    setSubmitting(true);
    const res = await requestAccountDeletion(userId, userEmail, reason.trim());
    setSubmitting(false);
    if (!res.ok) {
      notify(res.error || 'Could not submit deletion request.', 'error');
      return;
    }
    setReason('');
    notify('Account deletion request submitted for review.', 'success');
  };

  return (
    <div className="border-t border-[#0B132B]/10 pt-6 space-y-5 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            Data Privacy &amp; Export
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Download a JSON copy of your profile, saved questions, memberships, and tickets (excludes password hashes).
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold hover:border-[#D4AF37] disabled:opacity-50 dark:border-white/20"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{exporting ? 'Preparing...' : 'Download My Data'}</span>
        </button>
      </div>

      <form onSubmit={handleDeletion} className="space-y-3 border border-rose-200 bg-rose-50/40 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
          <div>
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Request Account Deletion</p>
            <p className="text-xs text-[#64748B] dark:text-[#B0BBD0]">
              Once reviewed and approved, your personal details will be anonymized and sessions revoked. Required financial order/invoice records remain preserved for tax and accounting compliance.
            </p>
          </div>
        </div>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for deletion request (required)"
          className="w-full border border-rose-200 bg-white px-3 py-2 text-xs dark:border-rose-900/60 dark:bg-[#0B132B]"
        />
        <button
          type="submit"
          disabled={submitting}
          className="border border-rose-400 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/50"
        >
          {submitting ? 'Submitting...' : 'Submit Deletion Request'}
        </button>
      </form>
    </div>
  );
};
