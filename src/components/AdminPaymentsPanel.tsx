import React, { useMemo, useState } from 'react';
import { CreditCard, FileDown } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const AdminPaymentsPanel: React.FC = () => {
  const { orders, integrationStatus, notify } = useStore();
  const [statusFilter, setStatusFilter] = useState<'all' | 'captured' | 'failed' | 'refunded' | 'pending'>('all');

  const stats = useMemo(() => {
    const captured = orders.filter((o) => o.paymentStatus === 'captured');
    const failed = orders.filter((o) => o.paymentStatus === 'failed');
    const refunded = orders.filter((o) => o.paymentStatus === 'refunded');
    const grossPaise = captured.reduce((s, o) => s + o.totalPaise, 0);
    const feesPaise = Math.round(grossPaise * 0.02);
    const refundedPaise = refunded.reduce((s, o) => s + o.totalPaise, 0);
    return {
      capturedCount: captured.length,
      failedCount: failed.length,
      refundedCount: refunded.length,
      grossPaise,
      feesPaise,
      netPaise: Math.max(0, grossPaise - feesPaise),
      refundedPaise,
    };
  }, [orders]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.paymentStatus === statusFilter);
  }, [orders, statusFilter]);

  const exportLedgerCsv = () => {
    const headers = ['Order ID', 'Payment ID', 'Date', 'Customer', 'Email', 'Amount (INR)', 'Status'];
    const rows = filtered.map((o) => [
      o.invoiceNumber || o.id,
      o.razorpayPaymentId || 'N/A',
      o.createdAt.slice(0, 10),
      o.userName,
      o.userEmail,
      (o.totalPaise / 100).toFixed(2),
      o.paymentStatus,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netdigital-payments-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Payments ledger CSV exported.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Payments Ledger
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Real transaction ledger derived from order records. Razorpay mode:{' '}
              <span className="font-semibold uppercase text-[#8C6D14] dark:text-[#D4AF37]">
                {integrationStatus?.razorpayMode || 'test'}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={exportLedgerCsv}
          className="inline-flex min-h-[42px] items-center gap-2 border border-[#0B132B]/20 bg-[#FAF9F6] px-4 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
        >
          <FileDown className="h-4 w-4" aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Captured Volume', val: formatINR(stats.grossPaise), sub: `${stats.capturedCount} payments` },
          { label: 'Est. Gateway Fees (~2%)', val: formatINR(stats.feesPaise), sub: 'Razorpay estimate' },
          { label: 'Est. Net Payout', val: formatINR(stats.netPaise), sub: 'After est. fees' },
          { label: 'Refunded / Failed', val: formatINR(stats.refundedPaise), sub: `${stats.refundedCount} refunded · ${stats.failedCount} failed` },
        ].map((card) => (
          <div
            key={card.label}
            className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]"
          >
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{card.label}</p>
            <p className="font-editorial mt-2 text-2xl font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
              {card.val}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'captured', 'pending', 'failed', 'refunded'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`min-h-[38px] border px-3.5 text-xs font-semibold capitalize ${
              statusFilter === status
                ? 'border-[#0B132B] bg-[#0B132B] text-[#FAF9F6] dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'border-[#0B132B]/15 bg-white text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:bg-[#0E1833] dark:text-[#E6DFCE]'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
            <tr>
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Payment Ref</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                  No payment records match this status.
                </td>
              </tr>
            ) : (
              filtered.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-mono font-medium">{o.invoiceNumber || o.id}</td>
                  <td className="px-4 py-3 font-mono text-[#64748B] dark:text-[#94A3B8]">
                    {o.razorpayPaymentId || '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {o.createdAt.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{o.userName}</div>
                    <div className="text-[11px] text-[#64748B]">{o.userEmail}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{formatINR(o.totalPaise)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-semibold capitalize ${
                        o.paymentStatus === 'captured'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : o.paymentStatus === 'failed'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#8C6D14] dark:text-[#D4AF37]'
                      }`}
                    >
                      {o.paymentStatus}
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
