import React from 'react';
import { Printer, X, CheckCircle2, RotateCcw } from 'lucide-react';
import type { InvoiceRecord } from '../shared/commerce';

function formatINRPaise(paise: number): string {
  const rupees = (Number(paise || 0) / 100).toFixed(2);
  return `₹${Number(rupees).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const InvoiceModal: React.FC<{
  invoice: InvoiceRecord;
  onClose: () => void;
}> = ({ invoice, onClose }) => {
  const issuedDate = new Date(invoice.issuedAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const hasGstin = Boolean(invoice.merchantGstin && invoice.merchantGstin.trim().length > 0);
  const statusLabel =
    invoice.status === 'refunded'
      ? 'Refunded'
      : invoice.status === 'partially_refunded'
        ? 'Partially Refunded'
        : 'Paid & Issued';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/70 p-4 backdrop-blur-xs print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice ${invoice.invoiceNumber}`}
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto border border-[#D4AF37]/40 bg-white shadow-2xl print:max-h-none print:border-0 print:shadow-none dark:bg-[#0E1833]">
        <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-6 py-4 print:hidden dark:border-white/10">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
            Digital Purchase Receipt
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center border border-[#0B132B]/15 text-[#0B132B] hover:bg-[#FAF9F6] dark:border-white/20 dark:text-[#FAF9F6] dark:hover:bg-[#162440]"
              aria-label="Close invoice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-7 text-[#0B132B] dark:text-[#FAF9F6] print:p-6 print:text-black">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0B132B]/15 pb-6 dark:border-white/15">
            <div>
              <p className="font-editorial text-2xl font-bold tracking-tight">
                {invoice.merchantName || 'NETDigital'}
              </p>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                {invoice.merchantLegalLine || 'BorokFy Technologies · shop.netoday.in'}
              </p>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Support: {invoice.merchantSupportEmail}
              </p>
              {hasGstin && (
                <p className="mt-1 font-mono text-xs font-semibold text-[#0B132B] dark:text-[#E6DFCE]">
                  GSTIN: {invoice.merchantGstin}
                </p>
              )}
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs uppercase tracking-[0.14em] text-[#8C6D14] dark:text-[#D4AF37]">
                {hasGstin && invoice.taxPaise > 0 ? 'Tax Invoice' : 'Payment Receipt'}
              </p>
              <p className="mt-1 font-mono text-base font-bold">{invoice.invoiceNumber}</p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">{issuedDate} IST</p>
              <span
                className={`mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold ${
                  invoice.status === 'issued'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {invoice.status === 'issued' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <RotateCcw className="h-3 w-3" />
                )}
                {statusLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Billed To
              </p>
              <p className="mt-1 text-sm font-semibold">{invoice.customerName}</p>
              <p className="text-xs text-[#64748B] dark:text-[#B0BBD0]">{invoice.customerEmail}</p>
              {invoice.customerPhone && invoice.customerPhone !== 'N/A' && (
                <p className="text-xs text-[#64748B] dark:text-[#B0BBD0]">{invoice.customerPhone}</p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Order &amp; Payment Reference
              </p>
              <p className="mt-1 font-mono text-xs font-semibold">{invoice.orderId}</p>
              {invoice.paymentReference && (
                <p className="mt-0.5 font-mono text-xs text-[#64748B] dark:text-[#B0BBD0]">
                  Ref: {invoice.paymentReference}
                </p>
              )}
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#B0BBD0]">Currency: {invoice.currency}</p>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#0B132B]/12 dark:border-white/12">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#0B132B]/12 bg-[#FAF9F6] text-[#64748B] dark:border-white/12 dark:bg-[#0B132B] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 text-center font-semibold">Qty</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
                {invoice.lineItems.map((item) => (
                  <tr key={`${item.itemType}-${item.itemId}`}>
                    <td className="px-4 py-3 font-medium">{item.title}</td>
                    <td className="px-4 py-3 capitalize text-[#64748B] dark:text-[#B0BBD0]">
                      {item.itemType.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{item.quantity}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatINRPaise(item.unitPricePaise * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-full max-w-xs space-y-2 text-xs tabular-nums">
              <div className="flex justify-between text-[#64748B] dark:text-[#B0BBD0]">
                <span>Subtotal</span>
                <span>{formatINRPaise(invoice.subtotalPaise)}</span>
              </div>
              {invoice.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Discount</span>
                  <span>-{formatINRPaise(invoice.discountPaise)}</span>
                </div>
              )}
              {invoice.taxPaise > 0 && (
                <div className="flex justify-between text-[#64748B] dark:text-[#B0BBD0]">
                  <span>GST ({invoice.taxRatePercent}%)</span>
                  <span>{formatINRPaise(invoice.taxPaise)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#0B132B]/15 pt-2.5 text-sm font-bold dark:border-white/15">
                <span>Total Paid</span>
                <span>{formatINRPaise(invoice.totalPaise)}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-[#0B132B]/10 pt-4 text-[11px] leading-relaxed text-[#64748B] dark:border-white/10 dark:text-[#94A3B8]">
            <p>
              This is a computer-generated digital delivery receipt issued by {invoice.merchantName || 'NETDigital'}. No physical shipping applies.
              {!hasGstin && ' GST is not charged on this receipt because no merchant GSTIN is currently configured.'}
            </p>
            <p className="mt-1">
              Questions or billing support? Contact {invoice.merchantSupportEmail} with Order ID {invoice.orderId}.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
