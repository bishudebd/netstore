import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Zap,
  ShieldCheck,
  BookOpenCheck,
  Headphones,
  CheckCircle2,
  Search,
  Timer,
} from 'lucide-react';
import {
  HERO_IMAGE,
  HERO_IMAGE_SM,
  INITIAL_FAQS,
  formatINR,
  discountPercent,
} from '../data/catalog';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { ProductCover } from '../components/ProductCover';
import { AppLink } from '../components/AppLink';
import { CmsSectionRenderer } from '../components/CmsSectionRenderer';
import { isSafeHrefOrUrl, type SiteSection } from '../shared/siteBuilder';

export const HomePage: React.FC = () => {
  const { products, categories, mockTests, blogArticles, siteConfig, navigate, addToCart, notify } = useStore();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeTab, setActiveTab] = useState<'featured' | 'bestsellers' | 'latest'>('featured');
  const [dispatchEmail, setDispatchEmail] = useState('');
  const [dispatchConsent, setDispatchConsent] = useState(false);
  const [mobileQuery, setMobileQuery] = useState('');

  const published = products.filter((p) => p.status === 'published');
  const displayProducts =
    activeTab === 'featured'
      ? published.filter((p) => p.featured).slice(0, 6)
      : activeTab === 'bestsellers'
        ? published.filter((p) => p.bestseller).slice(0, 6)
        : [...published].reverse().slice(0, 6);

  const megaBundle = published.find((p) => p.isBundle);
  const freeGuide = published.find((p) => p.isFree);
  const popularCategories = categories.filter((c) => c.status === 'active').slice(0, 8);
  const latestArticles = blogArticles.slice(0, 3);

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchEmail.trim() || !dispatchConsent) {
      notify('Enter your email and confirm consent to receive release notices.', 'error');
      return;
    }
    if (IS_PRODUCTION_STORE) { notify('Email subscriptions are not available yet.', 'info'); return; }
    notify('Added to the NEToday Study Dispatch (Demo Mode — no emails sent).', 'success');
    setDispatchEmail('');
    setDispatchConsent(false);
  };

  return (
    <div className="space-y-14 sm:space-y-20">
      {/* Compact Mobile Search Bar */}
      <div className="border-b border-[#101828]/10 bg-white px-3 py-2.5 md:hidden dark:border-white/10 dark:bg-[#071426]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ page: 'search', query: mobileQuery.trim() });
          }}
          className="flex min-h-[44px] items-center gap-2 rounded-lg border border-[#101828]/15 bg-[#F7F8FC] px-3 focus-within:border-[#E8B73E] dark:border-white/20 dark:bg-[#102B50]"
        >
          <Search className="h-4 w-4 shrink-0 text-[#8A6208] dark:text-[#F9D978]" aria-hidden="true" />
          <input
            type="search"
            value={mobileQuery}
            onChange={(e) => setMobileQuery(e.target.value)}
            placeholder="Search Tripura GK, JRBT, LDC, Banking..."
            aria-label="Search digital study materials"
            className="w-full min-w-0 bg-transparent text-sm text-[#101828] placeholder:text-[#667085] focus:outline-none dark:text-[#FFFFFF] dark:placeholder:text-slate-300"
          />
          <button
            type="submit"
            className="btn-gold-gradient shrink-0 rounded-md px-3.5 py-1.5 text-xs font-bold cursor-pointer"
          >
            Go
          </button>
        </form>
      </div>

      {/* Dynamic Sections Driven by Super Admin Website Builder */}
      {siteConfig.sections
        .filter((s) => s.enabled)
        .map((section: SiteSection) => {
          const safeHref = section.ctaHref && isSafeHrefOrUrl(section.ctaHref) ? section.ctaHref : '';
          const safeSecondaryHref =
            section.secondaryCtaHref && isSafeHrefOrUrl(section.secondaryCtaHref) ? section.secondaryCtaHref : '';
          const safeImg = section.imageUrl && isSafeHrefOrUrl(section.imageUrl) ? section.imageUrl : '';

          if (section.type === 'hero') {
            return (
              <section
                key={section.id}
                className="relative overflow-hidden bg-gradient-to-br from-[#071426] via-[#0A1F3B] to-[#102B50] text-[#FFFFFF]"
              >
                <div
                  className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#E8B73E]/10 blur-3xl"
                  aria-hidden="true"
                />
                <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
                  <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
                    <div className="space-y-5 lg:col-span-6">
                      <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F9D978]">
                        {section.badgeText || 'NEToday Store · Tripura & Northeast India'}
                      </p>
                      <h1 className="font-editorial text-3xl font-extrabold leading-[1.12] tracking-tight text-[#FFFFFF] sm:text-5xl lg:text-[3.25rem]">
                        {section.title || 'Premium Study Materials for Govt. & Competitive Exams'}
                      </h1>
                      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-sm text-[#E2E8F0]">
                        {[
                          'Exam-focused PDF bundles',
                          'Topic-wise notes and MCQs',
                          'Updated study materials',
                          'Instant download after successful payment',
                        ].map((point) => (
                          <li key={point} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F9D978]" aria-hidden="true" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        {safeHref.startsWith('http') ? (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-gold-gradient flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{section.ctaLabel || 'Explore Study Bundles'}</span>
                            <ArrowRight className="h-4 w-4" />
                          </a>
                        ) : (
                          <AppLink
                            to={{ page: 'products', filter: 'bundles' }}
                            className="btn-gold-gradient flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{section.ctaLabel || 'Explore Study Bundles'}</span>
                            <ArrowRight className="h-4 w-4" />
                          </AppLink>
                        )}
                        {safeSecondaryHref.startsWith('http') ? (
                          <a
                            href={safeSecondaryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex min-h-[48px] flex-1 sm:flex-none items-center justify-center rounded-lg border border-[#F9D978]/50 bg-white/5 px-6 py-3 text-sm font-semibold text-[#FFFFFF] transition-colors hover:border-[#F9D978] hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {section.secondaryCtaLabel || 'Get Free Sample'}
                          </a>
                        ) : (
                          <AppLink
                            to={{ page: 'products', filter: 'free' }}
                            className="flex min-h-[48px] flex-1 sm:flex-none items-center justify-center rounded-lg border border-[#F9D978]/50 bg-white/5 px-6 py-3 text-sm font-semibold text-[#FFFFFF] transition-colors hover:border-[#F9D978] hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {section.secondaryCtaLabel || 'Get Free Sample'}
                          </AppLink>
                        )}
                      </div>
                      <p className="text-xs text-[#CBD5E1]">
                        By BorokFy Technologies · INR (₹){!IS_PRODUCTION_STORE && ' · Demo preview listings clearly labeled'}
                      </p>
                    </div>

                    <div className="lg:col-span-6">
                      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#E8B73E]/30 bg-[#071426] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]">
                        <img
                          src={safeImg || HERO_IMAGE_SM}
                          srcSet={safeImg ? undefined : `${HERO_IMAGE_SM} 640w, ${HERO_IMAGE} 1200w`}
                          sizes="(max-width: 768px) 100vw, 580px"
                          width={1200}
                          height={896}
                          alt="NEToday Store navy and gold digital study materials, exam guides, and PDF bundles"
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="sync"
                          fetchPriority="high"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          if (section.type === 'benefits') {
            return (
              <section key={section.id} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 -mt-6 sm:-mt-10 relative z-10">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { icon: Zap, title: 'Instant PDF Delivery', desc: 'Short-lived signed download links unlock inside your library right after verified payment.' },
                    { icon: ShieldCheck, title: 'Secure Payment', desc: 'Server-validated INR pricing with Razorpay HMAC signature verification.' },
                    { icon: BookOpenCheck, title: 'Exam-Specific Content', desc: 'Organized for TPSC, JRBT, LDC & UDC, Tripura GK, Banking, SSC, and Teaching exams.' },
                    { icon: Headphones, title: 'Dedicated Support', desc: 'Help centre, ticket support, and clear download reset assistance from our team.' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex items-start gap-3.5 rounded-xl border border-[#101828]/10 bg-[#FFFFFF] p-5 shadow-[0_10px_28px_-16px_rgba(7,20,38,0.16)] dark:border-white/10 dark:bg-[#102B50]/85"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#071426] text-[#F9D978] dark:bg-[#E8B73E] dark:text-[#071426]">
                          <Icon className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div>
                          <h2 className="font-editorial text-sm font-bold text-[#101828] dark:text-[#FFFFFF]">
                            {item.title}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          }

          if (section.type === 'featured_catalog') {
            return (
              <section key={section.id} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6208] dark:text-[#F9D978]">
                      {section.badgeText || 'Digital Library'}
                    </p>
                    <h2 className="font-editorial mt-1.5 text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-[#FFFFFF]">
                      {section.title || 'Curated Study Materials'}
                    </h2>
                    <p className="mt-1.5 text-sm text-[#667085] dark:text-[#CBD5E1]">
                      {IS_PRODUCTION_STORE && (!section.subtitle || /sample demonstration|demo preview/i.test(section.subtitle)) ? 'Explore published study materials and exam resources.' : (section.subtitle || 'Explore published study materials and exam resources.')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[#101828]/12 bg-white p-1 self-start sm:self-auto dark:border-white/12 dark:bg-[#102B50]/70">
                    {([
                      { id: 'featured', label: 'Featured' },
                      { id: 'bestsellers', label: 'Popular' },
                      { id: 'latest', label: 'Latest' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeTab === tab.id
                            ? 'bg-[#071426] text-[#F9D978] dark:bg-[#E8B73E] dark:text-[#071426]'
                            : 'text-[#667085] hover:text-[#101828] dark:text-[#CBD5E1] dark:hover:text-[#FFFFFF]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {popularCategories.map((cat) => (
                    <AppLink
                      key={cat.id}
                      to={{ page: 'products', categorySlug: cat.slug }}
                      className="rounded-md border border-[#101828]/12 bg-white px-3 py-1.5 text-xs font-medium text-[#101828] transition-colors hover:border-[#E8B73E] hover:text-[#8A6208] dark:border-white/15 dark:bg-[#102B50]/50 dark:text-[#F7F8FC] dark:hover:border-[#F9D978] dark:hover:text-[#F9D978]"
                    >
                      {cat.name}
                    </AppLink>
                  ))}
                </div>

                {displayProducts.length === 0 && <p className="mt-6 rounded-xl border border-[#101828]/10 bg-white p-6 text-sm text-[#667085] dark:bg-[#102B50] dark:text-[#CBD5E1]">New study materials will appear here when published.</p>}
                <div className="mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-7">
                  {displayProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                <div className="mt-8 flex justify-end">
                  <AppLink
                    to={{ page: 'products' }}
                    className="flex items-center gap-1.5 text-sm font-bold text-[#071426] underline decoration-[#E8B73E] decoration-2 underline-offset-8 transition-colors hover:text-[#8A6208] dark:text-[#F9D978] dark:hover:text-[#FFFFFF]"
                  >
                    <span>View complete catalogue ({published.length} editions)</span>
                    <ArrowRight className="h-4 w-4" />
                  </AppLink>
                </div>
              </section>
            );
          }

          if (section.type === 'bundle_spotlight' && (megaBundle || freeGuide)) {
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
                  {megaBundle && (
                    <div className="flex flex-col justify-between gap-7 rounded-2xl border border-[#E8B73E]/35 bg-gradient-to-br from-[#071426] to-[#102B50] p-7 sm:p-8 text-[#FFFFFF] sm:flex-row sm:items-center shadow-[0_18px_40px_-20px_rgba(7,20,38,0.45)]">
                      <div className="w-36 shrink-0 sm:w-40">
                        <ProductCover product={megaBundle} />
                      </div>
                      <div className="flex-1 space-y-4">
                        <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F9D978]">
                          Study Bundle Spotlight
                        </p>
                        <h3 className="font-editorial text-2xl font-extrabold leading-snug">
                          {megaBundle.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-[#CBD5E1]">
                          {megaBundle.shortDescription}
                        </p>
                        <div className="flex items-baseline gap-2.5 tabular-nums">
                          <span className="font-editorial text-2xl font-extrabold text-[#FFFFFF]">
                            {formatINR(megaBundle.discountedPricePaise)}
                          </span>
                          <span className="text-sm text-[#94A3B8] line-through">
                            {formatINR(megaBundle.regularPricePaise)}
                          </span>
                          <span className="text-xs font-bold text-[#F9D978]">
                            Save {discountPercent(megaBundle.regularPricePaise, megaBundle.discountedPricePaise)}%
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => addToCart(megaBundle.id)}
                            className="btn-gold-gradient rounded-md px-5 py-2.5 text-xs font-bold cursor-pointer"
                          >
                            Add Bundle
                          </button>
                          <AppLink
                            to={{ page: 'product', slug: megaBundle.slug }}
                            className="inline-flex items-center rounded-md border border-white/25 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#F9D978] hover:text-[#F9D978]"
                          >
                            Inspect Contents
                          </AppLink>
                        </div>
                      </div>
                    </div>
                  )}

                  {freeGuide && (
                    <div className="flex flex-col justify-between gap-7 rounded-2xl border border-[#101828]/10 bg-[#FFFFFF] p-7 sm:p-8 sm:flex-row sm:items-center shadow-[0_8px_28px_-16px_rgba(7,20,38,0.14)] dark:border-white/10 dark:bg-[#102B50]/65">
                      <div className="w-36 shrink-0 sm:w-40">
                        <ProductCover product={freeGuide} />
                      </div>
                      <div className="flex-1 space-y-4">
                        <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#16A34A] dark:text-emerald-400">
                          Free Resource
                        </p>
                        <h3 className="font-editorial text-2xl font-extrabold leading-snug text-[#101828] dark:text-[#FFFFFF]">
                          {freeGuide.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                          {freeGuide.shortDescription}
                        </p>
                        <p className="text-xs font-semibold text-[#16A34A] dark:text-emerald-400">
                          Complimentary · Instant PDF Access
                        </p>
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => addToCart(freeGuide.id)}
                            className="rounded-md bg-[#16A34A] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 cursor-pointer"
                          >
                            Claim Free PDF
                          </button>
                          <AppLink
                            to={{ page: 'product', slug: freeGuide.slug }}
                            className="inline-flex items-center rounded-md border border-[#101828]/20 px-5 py-2.5 text-xs font-semibold text-[#101828] transition-colors hover:border-[#E8B73E] dark:border-white/25 dark:text-[#FFFFFF]"
                          >
                            View Details
                          </AppLink>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          if (section.type === 'mock_tests' && mockTests.some((t) => t.published)) {
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="rounded-2xl border border-[#E8B73E]/35 bg-gradient-to-br from-[#071426] via-[#0B1D36] to-[#102B50] p-7 sm:p-10 text-[#FFFFFF] shadow-[0_18px_40px_-20px_rgba(7,20,38,0.45)]">
                  <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <div className="max-w-2xl space-y-2.5">
                      <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F9D978]">
                        {section.badgeText || 'Timed Practice Arena'}
                      </p>
                      <h2 className="font-editorial text-2xl font-extrabold tracking-tight sm:text-3xl">
                        {section.title || 'Free Online Mock Tests'}
                      </h2>
                      <p className="text-sm leading-relaxed text-[#CBD5E1]">
                        {section.subtitle || 'Test your exam readiness with countdown timers, negative marking, instant scorecards, subject-wise accuracy, and detailed answer explanations.'}
                      </p>
                    </div>
                    <AppLink
                      to={{ page: 'mock-tests' }}
                      className="btn-gold-gradient inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-lg px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 lg:self-auto"
                    >
                      <span>{section.ctaLabel || 'Browse All Mock Tests'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </AppLink>
                  </div>
                  <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {mockTests
                      .filter((t) => t.published)
                      .slice(0, 4)
                      .map((test) => (
                        <AppLink
                          key={test.id}
                          to={{ page: 'mock-test', slug: test.slug }}
                          className="group flex flex-col justify-between rounded-xl border border-white/12 bg-white/5 p-5 transition-colors hover:border-[#F9D978]/70 hover:bg-white/10"
                        >
                          <div>
                            <p className="text-[11px] font-medium text-[#F9D978] tabular-nums">
                              {test.examCategory} · {test.questions.length} MCQs
                            </p>
                            <h3 className="font-editorial mt-2 text-base font-bold leading-snug text-[#FFFFFF] group-hover:text-[#F9D978]">
                              {test.title}
                            </h3>
                          </div>
                          <div className="mt-4 flex items-center justify-between text-xs text-[#CBD5E1] tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <Timer className="h-3.5 w-3.5 text-[#F9D978]" aria-hidden="true" />
                              <span>{test.durationMinutes} min</span>
                            </span>
                            <span className="font-semibold text-[#F9D978]">Start →</span>
                          </div>
                        </AppLink>
                      ))}
                  </div>
                </div>
              </section>
            );
          }

          if (section.type === 'journal' && latestArticles.length > 0) {
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6208] dark:text-[#F9D978]">
                      {section.badgeText || 'Study Journal'}
                    </p>
                    <h2 className="font-editorial mt-1.5 text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-[#FFFFFF]">
                      {section.title || 'Latest Educational Articles'}
                    </h2>
                  </div>
                  <AppLink
                    to={{ page: 'blog' }}
                    className="flex items-center gap-1.5 text-sm font-semibold text-[#071426] hover:text-[#8A6208] dark:text-[#F9D978] dark:hover:text-[#FFFFFF]"
                  >
                    <span>{section.ctaLabel || 'All articles'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </AppLink>
                </div>
                <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
                  {latestArticles.map((art) => (
                    <article
                      key={art.id}
                      className="flex flex-col justify-between rounded-xl border border-[#101828]/10 bg-white p-6 shadow-[0_2px_10px_-6px_rgba(7,20,38,0.08)] transition-colors hover:border-[#E8B73E]/60 dark:border-white/10 dark:bg-[#102B50]/65"
                    >
                      <div>
                        <p className="text-xs font-medium text-[#667085] dark:text-[#CBD5E1]">
                          {art.category} · {art.readTime}
                        </p>
                        <h3 className="font-editorial mt-2 text-lg font-bold leading-snug text-[#101828] dark:text-[#FFFFFF]">
                          <AppLink to={{ page: 'blog', slug: art.slug }} className="hover:text-[#8A6208] dark:hover:text-[#F9D978]">
                            {art.title}
                          </AppLink>
                        </h3>
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                          {art.excerpt}
                        </p>
                      </div>
                      <AppLink
                        to={{ page: 'blog', slug: art.slug }}
                        className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-[#071426] hover:text-[#8A6208] dark:text-[#F9D978]"
                      >
                        <span>Read article</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </AppLink>
                    </article>
                  ))}
                </div>
              </section>
            );
          }

          if (section.type === 'categories_faq') {
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6208] dark:text-[#F9D978]">
                      Preparation Tracks
                    </p>
                    <h2 className="font-editorial mt-1.5 text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-[#FFFFFF]">
                      Exam Categories
                    </h2>
                    <p className="mt-1.5 text-sm text-[#667085] dark:text-[#CBD5E1]">
                      {section.subtitle || 'Organized across Tripura state boards, Northeast India recruitment, and national competitive tests.'}
                    </p>
                    <div className="mt-6 divide-y divide-[#101828]/10 border-y border-[#101828]/10 dark:divide-white/10 dark:border-white/10">
                      {popularCategories.map((cat) => (
                        <AppLink
                          key={cat.id}
                          to={{ page: 'products', categorySlug: cat.slug }}
                          className="flex w-full items-center justify-between py-3.5 text-left text-sm font-medium text-[#101828] transition-colors hover:text-[#8A6208] dark:text-[#F7F8FC] dark:hover:text-[#F9D978]"
                        >
                          <span>{cat.name}</span>
                          <ArrowRight className="h-4 w-4 text-[#E8B73E]" />
                        </AppLink>
                      ))}
                    </div>
                    <AppLink
                      to={{ page: 'categories' }}
                      className="mt-5 inline-block text-sm font-bold text-[#071426] underline decoration-[#E8B73E] decoration-2 underline-offset-8 hover:text-[#8A6208] dark:text-[#F9D978]"
                    >
                      Browse all {categories.filter((c) => c.status === 'active').length} categories
                    </AppLink>
                  </div>

                  <div className="lg:col-span-7 space-y-10">
                    <div>
                      <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6208] dark:text-[#F9D978]">
                        Reader Information
                      </p>
                      <h2 className="font-editorial mt-1.5 text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-[#FFFFFF]">
                        Frequently Asked Questions
                      </h2>
                      <div className="mt-6 divide-y divide-[#101828]/10 border-y border-[#101828]/10 dark:divide-white/10 dark:border-white/10">
                        {INITIAL_FAQS.filter((faq) => !IS_PRODUCTION_STORE || !/demo mode/i.test(faq.q + ' ' + faq.a)).map((faq, idx) => {
                          const isOpen = openFaq === idx;
                          return (
                            <div key={faq.q} className="py-4">
                              <button
                                type="button"
                                onClick={() => setOpenFaq(isOpen ? null : idx)}
                                aria-expanded={isOpen}
                                className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-[#101828] dark:text-[#FFFFFF] cursor-pointer"
                              >
                                <span>{faq.q}</span>
                                <ChevronDown
                                  className={`h-4 w-4 shrink-0 text-[#8A6208] dark:text-[#F9D978] transition-transform duration-200 ${
                                    isOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              {isOpen && (
                                <p className="mt-2.5 text-sm leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                                  {faq.a}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#101828]/10 bg-white p-7 shadow-[0_2px_10px_-6px_rgba(7,20,38,0.08)] dark:border-white/10 dark:bg-[#102B50]/65">
                      <h3 className="font-editorial text-xl font-extrabold text-[#101828] dark:text-[#FFFFFF]">
                        Receive the Study Dispatch
                      </h3>
                      <p className="mt-1.5 text-sm text-[#667085] dark:text-[#CBD5E1]">
                        Release alerts when new verified exam guides, mock sets, and free revision planners are published.
                      </p>
                      <form onSubmit={handleDispatch} className="mt-5 space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row">
                          <input
                            type="email"
                            value={dispatchEmail}
                            onChange={(e) => setDispatchEmail(e.target.value)}
                            placeholder="Enter your email address"
                            className="flex-1 rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-4 py-2.5 text-sm text-[#101828] placeholder:text-[#667085] focus:border-[#E8B73E] focus:outline-none dark:border-white/20 dark:bg-[#071426] dark:text-[#FFFFFF]"
                          />
                          <button
                            type="submit"
                            className="btn-gold-gradient rounded-md px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Join Dispatch
                          </button>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-[#667085] dark:text-[#CBD5E1]">
                          <input
                            type="checkbox"
                            checked={dispatchConsent}
                            onChange={(e) => setDispatchConsent(e.target.checked)}
                            className="accent-[#071426] dark:accent-[#E8B73E]"
                          />
                          <span>I consent to receive occasional exam study updates. Unsubscribe anytime.</span>
                        </label>
                      </form>
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          if (section.type === 'promo_banner' || section.type === 'custom_callout') {
            const tone =
              section.bgVariant === 'navy'
                ? 'bg-[#071426] text-[#FFFFFF] border-[#E8B73E]/35'
                : section.bgVariant === 'gold'
                  ? 'bg-[#FEF3C7] text-[#0B132B] border-[#D4AF37]/60 dark:bg-[#D4AF37]/20 dark:text-[#FAF9F6]'
                  : 'bg-white text-[#101828] border-[#101828]/12 dark:bg-[#102B50] dark:text-[#FAF9F6]';
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className={`flex flex-col items-start justify-between gap-6 rounded-2xl border p-7 sm:p-10 md:flex-row md:items-center ${tone}`}>
                  <div className="max-w-2xl space-y-2">
                    {section.badgeText && (
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6208] dark:text-[#F9D978]">
                        {section.badgeText}
                      </p>
                    )}
                    <h2 className="font-editorial text-2xl font-extrabold sm:text-3xl">{section.title}</h2>
                    {section.subtitle && <p className="text-sm opacity-85">{section.subtitle}</p>}
                  </div>
                  {section.ctaLabel && safeHref && (
                    safeHref.startsWith('http') ? (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-gold-gradient inline-flex min-h-[44px] items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0"
                      >
                        <span>{section.ctaLabel}</span>
                        <ArrowRight className="h-4 w-4" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (safeHref === '/mock-tests') navigate({ page: 'mock-tests' });
                          else if (safeHref === '/bundles') navigate({ page: 'products', filter: 'bundles' });
                          else if (safeHref === '/free-resources') navigate({ page: 'products', filter: 'free' });
                          else navigate({ page: 'products' });
                        }}
                        className="btn-gold-gradient inline-flex min-h-[44px] items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{section.ctaLabel}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )
                  )}
                </div>
              </section>
            );
          }

          if (section.type === 'testimonials' && !IS_PRODUCTION_STORE) {
            return (
              <section key={section.id} className="cv-auto mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mb-6">
                  {section.badgeText && (
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6208] dark:text-[#F9D978]">
                      {section.badgeText}
                    </p>
                  )}
                  <h2 className="font-editorial mt-1 text-2xl font-extrabold text-[#101828] sm:text-3xl dark:text-[#FFFFFF]">
                    {section.title}
                  </h2>
                  {section.subtitle && (
                    <p className="mt-1 text-sm text-[#667085] dark:text-[#CBD5E1]">{section.subtitle}</p>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {(section.items || []).map((item) => (
                    <blockquote
                      key={item.id}
                      className="rounded-xl border border-[#101828]/10 bg-white p-6 dark:border-white/10 dark:bg-[#102B50]/65"
                    >
                      <p className="text-sm leading-relaxed text-[#101828] dark:text-[#E2E8F0]">“{item.body}”</p>
                      <footer className="mt-4">
                        <p className="text-sm font-bold text-[#071426] dark:text-[#FFFFFF]">{item.title}</p>
                        {item.meta && <p className="text-xs text-[#8A6208] dark:text-[#F9D978]">{item.meta}</p>}
                      </footer>
                    </blockquote>
                  ))}
                </div>
              </section>
            );
          }

          return <CmsSectionRenderer key={section.id} section={section} />;
        })}
    </div>
  );
};
