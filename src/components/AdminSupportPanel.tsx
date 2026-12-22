import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Paperclip, Send, Lock } from 'lucide-react';
import { fetchAdminSupportTickets, replyAdminTicket, updateAdminTicket } from '../lib/customerApi';
import type { SupportTicketPriority, SupportTicketRecord, SupportTicketStatus } from '../shared/customerCrm';
import { useStore } from '../context/StoreContext';

export const AdminSupportPanel: React.FC = () => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selected, setSelected] = useState<SupportTicketRecord | null>(null);
  const [replyText, setReplyText] = useState('');
  const [internalOnly, setInternalOnly] = useState(false);

  const load = useCallback(async () => {
    const res = await fetchAdminSupportTickets({ status: statusFilter, category: categoryFilter }, actorEmail);
    if (res.ok) {
      setTickets(res.tickets);
      if (selected) {
        const updated = res.tickets.find((t) => t.id === selected.id);
        if (updated) setSelected(updated);
      }
    }
  }, [actorEmail, statusFilter, categoryFilter, selected?.id]);

  useEffect(() => {
    void load();
  }, [actorEmail, statusFilter, categoryFilter]);

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    const res = await replyAdminTicket(selected.id, replyText.trim(), internalOnly, actorEmail);
    if (!res.ok) {
      notify(res.error || 'Could not send reply.', 'error');
      return;
    }
    notify(internalOnly ? 'Internal staff note added.' : 'Reply sent & customer notified.', 'success');
    setReplyText('');
    void load();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="flex flex-wrap gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]">
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_customer">Waiting Customer</option>
            <option value="reopened">Reopened</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="border border-[#0B132B]/20 bg-white px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]">
            <option value="all">All categories</option>
            <option value="payment_issue">Payment issue</option>
            <option value="pdf_download_issue">PDF download</option>
            <option value="mock_test_issue">Mock test</option>
            <option value="account_issue">Account</option>
            <option value="membership_issue">Membership</option>
            <option value="content_correction">Content correction</option>
            <option value="refund_request">Refund request</option>
            <option value="general_enquiry">General enquiry</option>
          </select>
        </div>

        <div className="divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-[#0E1833]">
          {tickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              <LifeBuoy className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No support tickets found.
            </div>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelected(t)}
                className={`w-full p-4 text-left text-xs transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#162440] ${
                  selected?.id === t.id ? 'bg-[#D4AF37]/10' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">{t.id}</span>
                  <span className="capitalize text-[10px] font-semibold text-[#8C6D14]">{t.status.replace('_', ' ')}</span>
                </div>
                <p className="mt-1 font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{t.subject}</p>
                <p className="text-[11px] text-[#64748B]">{t.userEmail} · {t.category.replace('_', ' ')} · Priority: {t.priority}</p>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-7">
        {!selected ? (
          <div className="border border-[#0B132B]/10 bg-white p-10 text-center text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
            Select a ticket to inspect messages, attachments, and reply.
          </div>
        ) : (
          <div className="border border-[#0B132B]/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#0B132B]/10 pb-4">
              <div>
                <p className="font-mono text-xs text-[#8C6D14]">{selected.id} · {selected.category.replace('_', ' ')}</p>
                <h3 className="text-base font-semibold">{selected.subject}</h3>
                <p className="text-xs text-[#64748B]">{selected.userName} ({selected.userEmail})</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  value={selected.status}
                  onChange={async (e) => {
                    await updateAdminTicket(selected.id, { status: e.target.value as SupportTicketStatus }, actorEmail);
                    void load();
                  }}
                  className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 dark:bg-[#0B132B]"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="waiting_customer">Waiting Customer</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
                <select
                  value={selected.priority}
                  onChange={async (e) => {
                    await updateAdminTicket(selected.id, { priority: e.target.value as SupportTicketPriority }, actorEmail);
                    void load();
                  }}
                  className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 dark:bg-[#0B132B]"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            {selected.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {selected.attachments.map((att) => (
                  <span key={att.id} className="inline-flex items-center gap-1 border border-[#0B132B]/15 px-2.5 py-1 font-mono text-[11px]">
                    <Paperclip className="h-3 w-3" /> {att.fileName} ({Math.ceil(att.sizeBytes / 1024)} KB)
                  </span>
                ))}
              </div>
            )}

            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {selected.messages.map((m) => (
                <div
                  key={m.id}
                  className={`border p-3 text-xs ${
                    m.isInternalNote
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                      : m.authorRole === 'staff'
                        ? 'border-[#D4AF37]/40 bg-[#FAF9F6] dark:bg-[#0B132B]'
                        : 'border-[#0B132B]/10'
                  }`}
                >
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span className="font-semibold">
                      {m.isInternalNote ? <><Lock className="mr-1 inline h-3 w-3" />Internal Note · </> : null}
                      {m.authorEmail} ({m.authorRole})
                    </span>
                    <span>{m.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap">{m.message}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleReply} className="space-y-3 border-t border-[#0B132B]/10 pt-4">
              <textarea
                required
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={internalOnly ? 'Add private internal note...' : 'Write reply to customer...'}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] p-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={internalOnly} onChange={(e) => setInternalOnly(e.target.checked)} />
                  <span>Internal note only (hidden from customer)</span>
                </label>
                <button type="submit" className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">
                  <Send className="h-3.5 w-3.5" /> {internalOnly ? 'Save Note' : 'Send Reply'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
