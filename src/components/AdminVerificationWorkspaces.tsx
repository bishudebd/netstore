import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSearch,
  Flag,
  Monitor,
  Smartphone,
  Tablet,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  fetchVerifyCustomers,
  fetchVerifyMembershipsCoupons,
  fetchVerifyMockTests,
  fetchVerifyPayments,
  fetchVerifyProducts,
  fetchVerifyQuestions,
  fetchVerifyWebsite,
  inspectProductPdf,
  updateVerifyQuestion,
} from '../lib/verificationApi';
import { useStore } from '../context/StoreContext';

function fmtINR(paise: number): string {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const ProductsAndPdfWorkspace: React.FC<{
  onSubmitForReview: (module: 'product' | 'pdf_file', recordId: string, title: string) => void;
}> = ({ onSubmitForReview }) => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [products, setProducts] = useState<Awaited<ReturnType<typeof fetchVerifyProducts>>['products']>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchVerifyProducts(actorEmail);
    if (res.ok) setProducts(res.products || []);
  }, [actorEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInspect = async (productId: string) => {
    setBusyId(productId);
    const res = await inspectProductPdf(productId, actorEmail);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error || 'Could not inspect PDF.', 'error');
      return;
    }
    notify('Structural PDF check completed. Remember: human review is still required for factual accuracy.', 'success');
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="border border-amber-500/30 bg-amber-50/70 p-4 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>Human review required:</strong> Automated PDF structural checks verify file signature, size, SHA-256 hash, duplicates, and page markers only. They never certify factual or educational accuracy.
      </div>
      <div className="grid grid-cols-1 gap-4">
        {(products || []).map((p) => (
          <div key={p.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{p.title}</h3>
                <p className="text-xs text-[#64748B]">
                  ID: <span className="font-mono">{p.id}</span> · {fmtINR(p.discountedPricePaise)} (reg {fmtINR(p.regularPricePaise)}) · Status: <span className="font-semibold capitalize">{p.verificationStatus}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {p.currentFile && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => handleInspect(p.id)}
                      className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
                    >
                      <FileSearch className="h-3.5 w-3.5" />
                      <span>{busyId === p.id ? 'Checking...' : 'Run PDF Check'}</span>
                    </button>
                    <a
                      href={`/api/admin/verification/pdfs/${encodeURIComponent(p.id)}/preview`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Private Preview</span>
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onSubmitForReview('product', p.id, p.title)}
                  className="bg-[#0B132B] px-3 py-1.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  Submit to Queue
                </button>
              </div>
            </div>

            {p.readinessIssues.length > 0 ? (
              <div className="flex flex-wrap gap-2 text-xs text-rose-700 dark:text-rose-300">
                {p.readinessIssues.map((iss, i) => (
                  <span key={i} className="inline-flex items-center gap-1 bg-rose-50 px-2.5 py-1 dark:bg-rose-950/50">
                    <AlertTriangle className="h-3 w-3" />
                    {iss}
                  </span>
                ))}
              </div>
            ) : (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Metadata &amp; pricing completeness checks passed.
              </p>
            )}

            {p.inspection && (
              <div className="border-t border-[#0B132B]/10 pt-3 text-xs space-y-1 dark:border-white/10">
                <p className="font-mono text-[#64748B]">
                  PDF: {p.inspection.fileName} · {(p.inspection.sizeBytes / 1024).toFixed(1)} KB · Est. Pages: {p.inspection.estimatedPageCount ?? 'N/A'} · SHA-256: {p.inspection.sha256.slice(0, 16)}…
                </p>
                {p.inspection.isDuplicate && (
                  <p className="font-semibold text-rose-600">
                    Duplicate file hash matches: {p.inspection.duplicateProductIds.join(', ')}
                  </p>
                )}
                {p.inspection.issues.map((iss, i) => (
                  <p key={i} className="text-amber-700 dark:text-amber-300">• {iss}</p>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const QuestionsAndMockTestsWorkspace: React.FC<{
  onSubmitForReview: (module: 'question' | 'mock_test', recordId: string, title: string) => void;
}> = ({ onSubmitForReview }) => {
  const { session, notify } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [sub, setSub] = useState<'questions' | 'mock_tests'>('questions');
  const [questions, setQuestions] = useState<Awaited<ReturnType<typeof fetchVerifyQuestions>>['questions']>([]);
  const [tests, setTests] = useState<Awaited<ReturnType<typeof fetchVerifyMockTests>>['tests']>([]);

  const load = useCallback(async () => {
    const [qRes, tRes] = await Promise.all([
      fetchVerifyQuestions(actorEmail),
      fetchVerifyMockTests(actorEmail),
    ]);
    if (qRes.ok) setQuestions(qRes.questions || []);
    if (tRes.ok) setTests(tRes.tests || []);
  }, [actorEmail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFlag = async (id: string) => {
    const res = await updateVerifyQuestion(id, { flagAmbiguous: true, reason: 'Flagged as ambiguous in Verification Centre' }, actorEmail);
    if (res.ok) {
      notify('Question flagged for correction.', 'success');
      void load();
    }
  };

  const handleHumanVerify = async (id: string) => {
    const res = await updateVerifyQuestion(id, { humanVerified: true, reason: 'Human factual review completed' }, actorEmail);
    if (res.ok) {
      notify('Question marked factually verified by human reviewer.', 'success');
      void load();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSub('questions')}
          className={`px-4 py-2 text-xs font-semibold ${sub === 'questions' ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15 bg-white dark:border-white/15 dark:bg-[#0E1833]'}`}
        >
          Question Bank ({(questions || []).length})
        </button>
        <button
          type="button"
          onClick={() => setSub('mock_tests')}
          className={`px-4 py-2 text-xs font-semibold ${sub === 'mock_tests' ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15 bg-white dark:border-white/15 dark:bg-[#0E1833]'}`}
        >
          Mock Tests ({(tests || []).length})
        </button>
      </div>

      {sub === 'questions' ? (
        <div className="space-y-3">
          {(questions || []).slice(0, 40).map((q) => (
            <div key={q.id} className="border border-[#0B132B]/10 bg-white p-4 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-mono text-[#8C6D14] dark:text-[#D4AF37]">
                    {q.questionCode} · {q.subjectName} · {q.difficulty} · {q.verificationStatus}
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#0B132B] dark:text-[#FAF9F6]">{q.questionText}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => handleFlag(q.id)} className="inline-flex items-center gap-1 border border-amber-400 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    <Flag className="h-3 w-3" /> Flag
                  </button>
                  <button type="button" onClick={() => handleHumanVerify(q.id)} className="inline-flex items-center gap-1 bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white">
                    <ShieldCheck className="h-3 w-3" /> Verify (Human)
                  </button>
                  <button type="button" onClick={() => onSubmitForReview('question', q.id, q.questionCode + ' — ' + q.questionText.slice(0, 60))} className="bg-[#0B132B] px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">
                    Queue
                  </button>
                </div>
              </div>
              {q.validation.errors.length > 0 && (
                <p className="text-xs text-rose-600">Errors: {q.validation.errors.join(' | ')}</p>
              )}
              {q.validation.warnings.length > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-300">Warnings: {q.validation.warnings.join(' | ')}</p>
              )}
              {q.duplicateIds.length > 0 && (
                <p className="text-xs font-semibold text-rose-600">Duplicate wording matches: {q.duplicateIds.join(', ')}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {(tests || []).map((t) => (
            <div key={t.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-lg font-semibold">{t.title}</h3>
                  <p className="text-xs text-[#64748B]">
                    {t.questionRefs.length} questions · {t.durationMinutes} min · +{t.marksPerQuestion}/−{t.negativeMarks} · Status: <strong className="capitalize">{t.verificationStatus}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSubmitForReview('mock_test', t.id, t.title)}
                  className="bg-[#0B132B] px-3 py-1.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  Submit to Queue
                </button>
              </div>
              {t.validation.ok ? (
                <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Ready for verification — all linked questions verified and valid.
                </p>
              ) : (
                <div className="space-y-1 text-xs text-rose-600">
                  {t.validation.errors.map((err, i) => (
                    <p key={i} className="flex items-center gap-1"><XCircle className="h-3.5 w-3.5" /> {err}</p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const WebsiteDraftsWorkspace: React.FC<{
  onSubmitForReview: (module: 'website_config' | 'website_page', recordId: string, title: string) => void;
}> = ({ onSubmitForReview }) => {
  const { session } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchVerifyWebsite>> | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  useEffect(() => {
    void fetchVerifyWebsite(actorEmail).then(setData);
  }, [actorEmail]);

  const widthClass = viewport === 'desktop' ? 'w-full' : viewport === 'tablet' ? 'max-w-[768px] mx-auto' : 'max-w-[375px] mx-auto';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div>
          <h3 className="font-editorial text-lg font-semibold">Website Draft vs Live Preview</h3>
          <p className="text-xs text-[#64748B]">
            Published content stays active until a draft revision is approved and published. Changed fields: {data?.changedFields?.length ?? 0}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {([['desktop', Monitor], ['tablet', Tablet], ['mobile', Smartphone]] as const).map(([mode, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewport(mode)}
              className={`p-2 ${viewport === mode ? 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15'}`}
              title={mode}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSubmitForReview('website_config', 'site-builder-draft', 'Homepage / Site Builder Draft')}
            className="bg-[#0B132B] px-3 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            Submit Draft
          </button>
        </div>
      </div>

      {data?.diff && data.diff.length > 0 && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:border-white/10 dark:bg-[#0B132B]">
              <tr>
                <th className="px-4 py-2.5">Changed Field</th>
                <th className="px-4 py-2.5">Currently Published</th>
                <th className="px-4 py-2.5">Draft</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
              {data.diff.slice(0, 12).map((d) => (
                <tr key={d.field}>
                  <td className="px-4 py-2.5 font-mono font-semibold">{d.field}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-[#64748B]">{JSON.stringify(d.before)}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-emerald-700 dark:text-emerald-300">{JSON.stringify(d.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="border border-[#0B132B]/15 bg-slate-100 p-4 dark:border-white/15 dark:bg-[#070E1F]">
        <div className={`${widthClass} overflow-hidden border border-[#0B132B]/20 bg-white transition-all`}>
          <iframe src="/" title="Website responsive preview" className="h-[460px] w-full" />
        </div>
      </div>
    </div>
  );
};

export const CustomersPaymentsOffersWorkspace: React.FC = () => {
  const { session } = useStore();
  const actorEmail = session?.email || 'bishudeb@netoday.in';
  const [tab, setTab] = useState<'customers' | 'payments' | 'offers'>('customers');
  const [customers, setCustomers] = useState<Awaited<ReturnType<typeof fetchVerifyCustomers>>['customers']>([]);
  const [payments, setPayments] = useState<Awaited<ReturnType<typeof fetchVerifyPayments>>['payments']>([]);
  const [offers, setOffers] = useState<Awaited<ReturnType<typeof fetchVerifyMembershipsCoupons>> | null>(null);

  useEffect(() => {
    void Promise.all([
      fetchVerifyCustomers(actorEmail).then((r) => setCustomers(r.customers || [])),
      fetchVerifyPayments(actorEmail).then((r) => setPayments(r.payments || [])),
      fetchVerifyMembershipsCoupons(actorEmail).then(setOffers),
    ]);
  }, [actorEmail]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([['customers', 'Customer Verification (Read-Only)'], ['payments', 'Payment Reconciliation'], ['offers', 'Memberships & Coupons']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-xs font-semibold ${tab === id ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15 bg-white dark:border-white/15 dark:bg-[#0E1833]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'customers' && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <p className="border-b border-[#0B132B]/10 px-4 py-3 text-xs text-[#64748B]">
            Read-only ownership verification status. No unrestricted manual bypass is permitted.
          </p>
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:bg-[#0B132B]">
              <tr>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Email Verified</th>
                <th className="px-4 py-2.5">Mobile Verified</th>
                <th className="px-4 py-2.5">Account Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
              {(customers || []).length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-[#64748B]">No registered customers yet.</td></tr>
              ) : (
                (customers || []).map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5"><p className="font-semibold">{c.fullName}</p><p className="text-[#64748B]">{c.email}</p></td>
                    <td className="px-4 py-2.5">{c.emailVerified ? 'Verified' : 'Unverified'}</td>
                    <td className="px-4 py-2.5">{c.mobileVerified ? 'Verified' : 'Unverified (SMS OTP off)'}</td>
                    <td className="px-4 py-2.5 capitalize">{c.accountStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <p className="border-b border-[#0B132B]/10 px-4 py-3 text-xs text-[#64748B]">
            Payment verification is strictly separate from editorial approval. Unpaid orders can never be marked paid through review approvals.
          </p>
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] dark:bg-[#0B132B]">
              <tr>
                <th className="px-4 py-2.5">Local / Razorpay Order</th>
                <th className="px-4 py-2.5">Expected</th>
                <th className="px-4 py-2.5">Captured</th>
                <th className="px-4 py-2.5">Signature</th>
                <th className="px-4 py-2.5">Webhook</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/8">
              {(payments || []).length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">No payment transactions recorded yet.</td></tr>
              ) : (
                (payments || []).map((p) => (
                  <tr key={p.localOrderId}>
                    <td className="px-4 py-2.5 font-mono">{p.localOrderId}<div className="text-[11px] text-[#64748B]">{p.razorpayOrderId || '—'}</div></td>
                    <td className="px-4 py-2.5 tabular-nums">{fmtINR(p.expectedAmountPaise)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{fmtINR(p.capturedAmountPaise)}</td>
                    <td className="px-4 py-2.5">{p.signatureVerified ? 'Verified' : 'Unverified'}</td>
                    <td className="px-4 py-2.5 capitalize">{p.webhookStatus}</td>
                    <td className="px-4 py-2.5 capitalize">{p.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'offers' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="font-editorial text-lg font-semibold">Membership Pricing Checks</h3>
            {(offers?.memberships || []).map((m) => (
              <div key={m.id} className="border border-[#0B132B]/10 p-3 text-xs">
                <p className="font-semibold">{m.name} — {fmtINR(m.pricePaise)} / {m.durationDays}d</p>
                {m.validation.ok ? (
                  <p className="text-emerald-700 dark:text-emerald-400">Valid pricing &amp; duration</p>
                ) : (
                  <p className="text-rose-600">{m.validation.errors.join(' | ')}</p>
                )}
              </div>
            ))}
          </div>
          <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="font-editorial text-lg font-semibold">Coupon Guardrail Checks</h3>
            {(offers?.coupons || []).map((c) => (
              <div key={c.id} className="border border-[#0B132B]/10 p-3 text-xs">
                <p className="font-mono font-semibold">{c.code} — {c.type === 'percentage' ? `${c.value}%` : fmtINR(c.value)} (min {fmtINR(c.minOrderPaise)})</p>
                {c.validation.ok ? (
                  <p className="text-emerald-700 dark:text-emerald-400">Safe — cannot yield negative payable amount</p>
                ) : (
                  <p className="text-rose-600">{c.validation.errors.join(' | ')}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
