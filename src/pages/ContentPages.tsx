import React, { useState } from 'react';
import { Send, ArrowLeft, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { LEGAL_POLICIES, formatINR } from '../data/catalog';
import type { TicketCategory } from '../types/store';
import { AppLink } from '../components/AppLink';
import { CmsCustomPage } from '../components/CmsCustomPage';
import { POLICY_PATH_MAP } from '../shared/routes';
import { NotFoundPage } from './NotFoundPage';

const HelpCentreOriginal: React.FC<{hideIntro?: boolean}> = ({hideIntro}) => {
  const { createSupportTicket, notify } = useStore();
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReply, setAiReply] = useState<{ text: string; escalate: boolean } | null>(null);
  const [asking, setAsking] = useState(false);

  const [category, setCategory] = useState<TicketCategory>('download_issue');
  const [orderId, setOrderId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const askSupportAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAsking(true);
    setAiReply(null);
    try {
      const res = await fetch('/api/ai/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: aiQuestion.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.reply) {
        setAiReply({ text: data.reply, escalate: Boolean(data.escalateToHuman) });
      } else {
        notify(data.error || 'Support assistant unavailable.', 'error');
      }
    } catch {
      notify('Unable to reach support assistant right now.', 'error');
    } finally {
      setAsking(false);
    }
  };

  const handleTicketSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 3 || message.trim().length < 5) {
      notify('Please enter a subject and detailed description.', 'error');
      return;
    }
    createSupportTicket({
      category,
      orderId: orderId.trim() || undefined,
      subject: subject.trim(),
      message: message.trim(),
    });
    setOrderId('');
    setSubject('');
    setMessage('');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      {!hideIntro && <div className="border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Reader Care
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Help Centre
        </h1>
        <p className="mt-2 text-sm text-[#64748B] dark:text-[#B0BBD0]">
          Ask a quick policy question or submit a support ticket for human review on payments, downloads, or refunds.
        </p>
      </div>}

      <section className="border border-[#0B132B]/12 bg-white p-7 dark:border-white/12 dark:bg-[#0E1833]">
        <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Instant Policy Helper
        </h2>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Answers strictly from approved NEToday policies. Refund and billing disputes are always reviewed by our team.
        </p>
        <form onSubmit={askSupportAssistant} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            placeholder="e.g., How long do signed PDF download links stay valid?"
            className="flex-1 border border-[#0B132B]/20 bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
          />
          <button
            type="submit"
            disabled={asking}
            className="flex min-h-[42px] items-center justify-center gap-2 bg-[#0B132B] px-5 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B] whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>{asking ? 'Checking...' : 'Ask'}</span>
          </button>
        </form>
        {aiReply && (
          <div className="mt-4 border border-[#0B132B]/10 bg-[#FAF9F6] p-4 text-sm text-[#0B132B] dark:border-white/10 dark:bg-[#0B132B] dark:text-[#E6DFCE]">
            <p className="leading-relaxed">{aiReply.text}</p>
            {aiReply.escalate && (
              <p className="mt-2 text-xs font-medium text-[#8C6D14] dark:text-[#D4AF37]">
                Please submit the ticket form below so an administrator can review this request.
              </p>
            )}
          </div>
        )}
      </section>

      <section className="border border-[#0B132B]/12 bg-white p-7 dark:border-white/12 dark:bg-[#0E1833]">
        <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Submit a Support Request
        </h2>
        <form onSubmit={handleTicketSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TicketCategory)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            >
              <option value="download_issue">Download Issue / Reset Request</option>
              <option value="payment_issue">Payment Issue</option>
              <option value="product_error">Product Content Correction</option>
              <option value="refund_request">Refund Request</option>
              <option value="account_issue">Account Issue</option>
              <option value="general_enquiry">General Enquiry</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Order ID (optional)</label>
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="ORD-NT-2026-1042"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Short summary of your request"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Message</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the issue clearly so our team can resolve it promptly."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="bg-[#0B132B] px-6 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              Submit Ticket
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

const ContactOriginal: React.FC = () => {
  const { settings } = useStore();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
      <div className="border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Get in Touch
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Contact Us
        </h1>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="border border-[#0B132B]/12 bg-white p-7 space-y-2 dark:border-white/12 dark:bg-[#0E1833]">
          <p className="text-xs font-medium text-[#8C6D14] dark:text-[#D4AF37]">Operating Entity</p>
          <p className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            {settings.parentCompany}
          </p>
          <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">{settings.address}</p>
        </div>
        <div className="border border-[#0B132B]/12 bg-white p-7 space-y-2 dark:border-white/12 dark:bg-[#0E1833]">
          <p className="text-xs font-medium text-[#8C6D14] dark:text-[#D4AF37]">Reader Support</p>
          <p className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            {settings.supportEmail}
          </p>
          <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">
            Time zone: Asia/Kolkata (Mon–Sat, 09:30–18:30 IST)
          </p>
        </div>
      </div>
      <AppLink
        to={{ page: 'help' }}
        className="inline-block bg-[#0B132B] px-6 py-3 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
      >
        Open Help Centre &amp; Ticket Form
      </AppLink>
    </div>
  );
};

const AboutOriginal: React.FC = () => {
  const { settings } = useStore();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Our Publishing House
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          About {settings.storeName}
        </h1>
      </div>
      <p className="text-base leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
        {settings.storeName} is a digital educational publishing platform crafted and managed by {settings.parentCompany} in Agartala, Tripura.
        Our commitment is to publish well-structured competitive exam study materials, syllabus checklists, MCQ practice packs, and executive career templates that remain affordable and accessible on every smartphone.
      </p>
      <p className="text-base leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
        Every paid publication is designed to pass editorial verification with clear source references prior to sale, backed by server-verified Razorpay payments and short-lived watermarked PDF downloads delivered inside your private library.
      </p>
    </div>
  );
};

export const BlogPage: React.FC<{ slug?: string }> = ({ slug }) => {
  const { blogArticles } = useStore();
  if (slug) {
    const post = blogArticles.find((b) => b.slug === slug);
    if (!post) return <NotFoundPage path={`/blog/${slug}`} />;
    return (
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
        <AppLink
          to={{ page: 'blog' }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All Articles</span>
        </AppLink>
        <p className="text-xs text-[#8C6D14] dark:text-[#D4AF37]">
          {post.category} · {post.publishedAt} · {post.readTime}
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          {post.title}
        </h1>
        <p className="text-base leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">{post.content}</p>
      </article>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
        Editorial Essays
      </p>
      <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
        Study Journal
      </h1>
      <p className="mt-2 text-sm text-[#64748B] dark:text-[#B0BBD0]">
        Exam strategies, career formatting guides, and platform releases.
      </p>
      <div className="mt-8 divide-y divide-[#0B132B]/10 border-y border-[#0B132B]/10 dark:divide-white/10 dark:border-white/10">
        {blogArticles.map((art) => (
          <div key={art.id} className="py-7">
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              {art.category} · {art.publishedAt} · {art.readTime}
            </p>
            <AppLink
              to={{ page: 'blog', slug: art.slug }}
              className="font-editorial mt-1.5 block text-left text-2xl font-semibold text-[#0B132B] hover:text-[#8C6D14] dark:text-[#FAF9F6] dark:hover:text-[#D4AF37]"
            >
              {art.title}
            </AppLink>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">{art.excerpt}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

const PolicyOriginal: React.FC<{
  type: keyof typeof LEGAL_POLICIES;
}> = ({ type }) => {
  const policy = LEGAL_POLICIES[type];
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
      <div className="border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Legal &amp; Governance
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          {policy.title}
        </h1>
        <p className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8]">{policy.updated}</p>
      </div>
      <div className="space-y-6">
        {policy.sections.map((s) => (
          <section key={s.heading} className="space-y-2">
            <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              {s.heading}
            </h2>
            <p className="text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
};

export const OrderVerificationPage: React.FC = () => {
  const { orders } = useStore();
  const [orderInput, setOrderInput] = useState('');
  const [checked, setChecked] = useState(false);

  const match = orders.find((o) => o.id.toLowerCase() === orderInput.trim().toLowerCase());

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
      <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
        Authenticity Check
      </p>
      <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
        Verify Order Status
      </h1>
      <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">
        Confirm the payment status of a NEToday Digital Store order ID without exposing personal customer data.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setChecked(true);
        }}
        className="flex gap-3"
      >
        <input
          type="text"
          value={orderInput}
          onChange={(e) => {
            setOrderInput(e.target.value);
            setChecked(false);
          }}
          placeholder="e.g., ORD-NT-2026-1042"
          className="flex-1 border border-[#0B132B]/20 bg-white px-4 py-2.5 text-sm font-mono text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0E1833] dark:text-[#FAF9F6]"
        />
        <button
          type="submit"
          className="flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-5 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <Search className="h-4 w-4" />
          <span>Verify</span>
        </button>
      </form>

      {checked && (
        <div className="border border-[#0B132B]/12 bg-white p-6 dark:border-white/12 dark:bg-[#0E1833]">
          {match ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#059669] dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>Order Found — Status: {match.paymentStatus}</span>
              </div>
              <p className="text-sm font-mono text-[#0B132B] dark:text-[#FAF9F6]">
                {match.id} · {match.invoiceNumber}
              </p>
              <p className="text-sm text-[#64748B] tabular-nums dark:text-[#B0BBD0]">
                Total: {formatINR(match.totalPaise)} · Items: {match.items.length} · Mode: {match.mode}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-[#64748B] dark:text-[#B0BBD0]">
              <AlertCircle className="h-4 w-4 text-[#8C6D14] dark:text-[#D4AF37]" />
              <span>No matching order ID found. Check the receipt number and try again.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};


export const AboutPage: React.FC = () => <CmsCustomPage slug="about" fallback={<AboutOriginal />} />;
export const ContactPage: React.FC = () => <CmsCustomPage slug="contact" fallback={<ContactOriginal />} />;
export const HelpCentrePage: React.FC = () => <CmsCustomPage slug="help" fallback={<HelpCentreOriginal />} after={<HelpCentreOriginal hideIntro />} />;
export const PolicyPage: React.FC<{type: keyof typeof LEGAL_POLICIES}> = ({type}) => <CmsCustomPage key={type} slug={POLICY_PATH_MAP[type].slice(1)} fallback={<PolicyOriginal type={type} />} />;
