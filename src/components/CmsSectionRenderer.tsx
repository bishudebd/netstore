import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  MapPin,
  Phone,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductCard } from './ProductCard';
import { isSafeHrefOrUrl, isValidHexColor, type SiteSection } from '../shared/siteBuilder';
import { normalizeVideoEmbedUrl } from '../shared/cmsBuilder';
import { formatINR } from '../data/catalog';

const PAD_Y_MAP = { none: 'py-0', sm: 'py-5', md: 'py-10 sm:py-12', lg: 'py-14 sm:py-16', xl: 'py-20' };
const PAD_X_MAP = { none: 'px-0', sm: 'px-3', md: 'px-4 sm:px-6 lg:px-8', lg: 'px-6 sm:px-10' };
const MAR_T_MAP = { none: 'mt-0', sm: 'mt-3', md: 'mt-6', lg: 'mt-12' };
const MAR_B_MAP = { none: 'mb-0', sm: 'mb-3', md: 'mb-6', lg: 'mb-12' };
const WIDTH_MAP = { narrow: 'max-w-3xl', standard: 'max-w-7xl', wide: 'max-w-[1440px]', full: 'max-w-none' };
const RADIUS_MAP = { none: 'rounded-none', sm: 'rounded', md: 'rounded-lg', lg: 'rounded-xl', xl: 'rounded-2xl' };
const FONT_SIZE_MAP = { sm: 'text-sm', base: 'text-base', lg: 'text-lg', xl: 'text-xl', '2xl': 'text-2xl' };
const FONT_WEIGHT_MAP = {
  normal: 'font-normal',
  medium: 'font-medium',
  semibold: 'font-semibold',
  bold: 'font-bold',
  extrabold: 'font-extrabold',
};
const ALIGN_MAP = { left: 'text-left', center: 'text-center', right: 'text-right' };

const BG_PRESETS = {
  navy: 'bg-gradient-to-br from-[#071426] via-[#0A1F3B] to-[#102B50] text-[#FFFFFF]',
  white: 'bg-white text-[#101828] dark:bg-[#0B132B] dark:text-[#F4F2EC]',
  ivory: 'bg-[#FAF9F6] text-[#101828] dark:bg-[#0E1833] dark:text-[#F4F2EC]',
  gold: 'bg-gradient-to-r from-[#FEF3C7] via-[#FDE68A] to-[#FEF3C7] text-[#071426]',
};

function gridColsClass(cols: number): string {
  if (cols === 1) return 'grid-cols-1';
  if (cols === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (cols === 4) return 'grid-cols-2 lg:grid-cols-4';
  return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
}

export const CmsSectionRenderer: React.FC<{
  section: SiteSection;
  previewDevice?: 'desktop' | 'tablet' | 'mobile';
}> = ({ section, previewDevice }) => {
  const { products, categories, mockTests, siteConfig, notify } = useStore();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [slideIdx, setSlideIdx] = useState(0);
  const [email, setEmail] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (section.type !== 'countdown_timer') return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [section.type]);

  const st = section.style || {};

  // Preview device visibility filtering
  if (previewDevice === 'desktop' && st.visibleDesktop === false) return null;
  if (previewDevice === 'tablet' && st.visibleTablet === false) return null;
  if (previewDevice === 'mobile' && st.visibleMobile === false) return null;

  const visClasses = [
    st.visibleMobile === false ? 'hidden md:block' : '',
    st.visibleTablet === false ? 'md:hidden lg:block' : '',
    st.visibleDesktop === false ? 'lg:hidden' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const padY = PAD_Y_MAP[st.paddingY || 'md'];
  const padX = PAD_X_MAP[st.paddingX || 'md'];
  const marT = MAR_T_MAP[st.marginTop || 'none'];
  const marB = MAR_B_MAP[st.marginBottom || 'none'];
  const widthCls = WIDTH_MAP[st.containerWidth || 'standard'];
  const radiusCls = RADIUS_MAP[st.borderRadius || 'md'];
  const alignCls = ALIGN_MAP[st.textAlign || 'left'];
  const fontSizeCls = FONT_SIZE_MAP[st.fontSize || 'base'];
  const fontWeightCls = FONT_WEIGHT_MAP[st.fontWeight || 'normal'];

  const safeBgColor = st.bgColor && isValidHexColor(st.bgColor) ? st.bgColor : undefined;
  const safeTextColor = st.textColor && isValidHexColor(st.textColor) ? st.textColor : undefined;
  const safeBorderColor = st.borderColor && isValidHexColor(st.borderColor) ? st.borderColor : undefined;
  const safeImg = section.imageUrl && isSafeHrefOrUrl(section.imageUrl) ? section.imageUrl : '';
  const safeHref = section.ctaHref && isSafeHrefOrUrl(section.ctaHref) ? section.ctaHref : '';
  const safeSecondaryHref =
    section.secondaryCtaHref && isSafeHrefOrUrl(section.secondaryCtaHref) ? section.secondaryCtaHref : '';
  const safeVideo = section.videoUrl ? normalizeVideoEmbedUrl(section.videoUrl) : '';

  const wrapperPreset = safeBgColor ? '' : BG_PRESETS[section.bgVariant] || BG_PRESETS.white;
  const isDarkSurface = section.bgVariant === 'navy' && !safeBgColor;

  const inlineStyle: React.CSSProperties = {
    ...(safeBgColor ? { backgroundColor: safeBgColor } : {}),
    ...(safeTextColor ? { color: safeTextColor } : {}),
    ...(safeBorderColor ? { borderColor: safeBorderColor, borderWidth: 1, borderStyle: 'solid' } : {}),
  };

  const publishedProducts = products.filter((p) => p.status === 'published');
  const featuredProducts = publishedProducts.filter((p) => p.featured).slice(0, 6);
  const activeCategories = categories.filter((c) => c.status === 'active').slice(0, 8);

  const renderCta = (label?: string, href?: string, secondary = false) => {
    if (!label) return null;
    const cls = secondary
      ? `inline-flex min-h-[42px] items-center gap-2 border px-5 text-xs font-semibold transition-colors ${
          isDarkSurface ? 'border-white/30 text-white hover:border-[#F9D978]' : 'border-[#0B132B]/25 text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:text-white'
        } ${radiusCls}`
      : `inline-flex min-h-[42px] items-center gap-2 bg-[#E8B73E] px-5 text-xs font-bold text-[#071426] hover:bg-[#F9D978] transition-colors ${radiusCls}`;
    if (href && !previewDevice) {
      return (
        <a href={href} className={cls}>
          <span>{label}</span>
          {!secondary && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        </a>
      );
    }
    return (
      <span className={cls}>
        <span>{label}</span>
        {!secondary && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      </span>
    );
  };

  // DIVIDER / SPACER
  if (section.type === 'divider_spacer') {
    const h = st.heightPx || 32;
    return (
      <div className={`${visClasses} ${marT} ${marB}`} style={{ ...inlineStyle, paddingTop: h / 2, paddingBottom: h / 2 }}>
        <div className={`mx-auto ${widthCls} ${padX}`}>
          <hr className="border-t border-[#0B132B]/15 dark:border-white/15" style={safeBorderColor ? { borderColor: safeBorderColor } : undefined} />
        </div>
      </div>
    );
  }

  // ANNOUNCEMENT BAR
  if (section.type === 'announcement_bar') {
    return (
      <div className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto flex flex-wrap items-center justify-center gap-3 ${widthCls} ${padX} py-3 text-center text-xs font-semibold`}>
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{section.title}</span>
          {section.subtitle && <span className="opacity-80 font-normal hidden sm:inline">— {section.subtitle}</span>}
          {section.ctaLabel && safeHref && (
            <a href={previewDevice ? undefined : safeHref} className="underline underline-offset-2 font-bold">
              {section.ctaLabel}
            </a>
          )}
        </div>
      </div>
    );
  }

  // HEADER / FOOTER BLOCK
  if (section.type === 'header' || section.type === 'footer') {
    return (
      <div className={`${visClasses} ${wrapperPreset} ${marT} ${marB} border-y border-[#E8B73E]/25`} style={inlineStyle}>
        <div className={`mx-auto flex flex-wrap items-center justify-between gap-4 ${widthCls} ${padX} ${padY}`}>
          <div>
            <p className="font-editorial text-xl font-extrabold">{section.title}</p>
            {section.subtitle && <p className="mt-1 text-xs opacity-80">{section.subtitle}</p>}
          </div>
          {renderCta(section.ctaLabel, safeHref)}
        </div>
      </div>
    );
  }

  // COUNTDOWN TIMER
  if (section.type === 'countdown_timer') {
    const targetMs = section.targetDate ? Date.parse(section.targetDate) : nowMs + 86400000 * 3;
    const diff = Math.max(0, Number.isFinite(targetMs) ? targetMs - nowMs : 0);
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} ${alignCls} space-y-5`}>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-[#E8B73E]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{section.badgeText || 'Limited Time'}</span>
          </div>
          <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
          {section.subtitle && <p className="mx-auto max-w-2xl text-sm opacity-85">{section.subtitle}</p>}
          <div className="flex flex-wrap justify-center gap-3">
            {[
              { label: 'Days', val: String(days).padStart(2, '0') },
              { label: 'Hours', val: String(hours).padStart(2, '0') },
              { label: 'Mins', val: String(mins).padStart(2, '0') },
              { label: 'Secs', val: String(secs).padStart(2, '0') },
            ].map((u) => (
              <div key={u.label} className={`min-w-[68px] border border-[#E8B73E]/40 bg-black/20 px-3 py-2.5 ${radiusCls}`}>
                <div className="font-editorial text-2xl font-bold tabular-nums">{u.val}</div>
                <div className="text-[10px] uppercase tracking-wider opacity-75">{u.label}</div>
              </div>
            ))}
          </div>
          {renderCta(section.ctaLabel, safeHref)}
        </div>
      </section>
    );
  }

  // VIDEO EMBED
  if (section.type === 'video_embed') {
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} ${alignCls} space-y-4`}>
          <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
          {section.subtitle && <p className="max-w-2xl text-sm opacity-80">{section.subtitle}</p>}
          {safeVideo ? (
            <div className={`aspect-video w-full overflow-hidden border border-[#0B132B]/15 bg-black ${radiusCls}`}>
              <iframe
                src={safeVideo}
                title={section.title}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
                sandbox="allow-scripts allow-same-origin allow-presentation"
              />
            </div>
          ) : (
            <div className={`flex aspect-video w-full items-center justify-center border border-dashed border-[#0B132B]/25 bg-[#0B132B]/5 text-xs text-[#64748B] ${radiusCls}`}>
              Paste a valid HTTPS YouTube or Vimeo link in the right panel to embed video securely.
            </div>
          )}
        </div>
      </section>
    );
  }

  // IMAGE SLIDER
  if (section.type === 'image_slider') {
    const slides = section.items && section.items.length > 0 ? section.items : [{ id: 's0', title: section.title, body: section.subtitle, meta: safeHref }];
    const active = slides[slideIdx % slides.length];
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY}`}>
          <div className={`relative overflow-hidden border border-[#E8B73E]/30 p-8 sm:p-12 ${radiusCls} bg-[#071426] text-white`}>
            {safeImg && (
              <img src={safeImg} alt={section.altText || active.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-25" />
            )}
            <div className="relative z-10 max-w-2xl space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F9D978]">
                Slide {(slideIdx % slides.length) + 1} of {slides.length}
              </p>
              <h2 className="font-editorial text-2xl font-bold sm:text-4xl">{active.title}</h2>
              <p className="text-sm text-[#E2E8F0]">{active.body}</p>
              {active.meta && isSafeHrefOrUrl(active.meta) && renderCta('View Details', active.meta)}
            </div>
            {slides.length > 1 && (
              <div className="relative z-10 mt-6 flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous slide"
                  onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
                  className="flex h-9 w-9 items-center justify-center border border-white/25 bg-black/30 hover:border-[#F9D978]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next slide"
                  onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
                  className="flex h-9 w-9 items-center justify-center border border-white/25 bg-black/30 hover:border-[#F9D978]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // IMAGE BLOCK
  if (section.type === 'image_block') {
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} ${alignCls} space-y-4`}>
          {section.title && <h2 className="font-editorial text-2xl font-bold">{section.title}</h2>}
          {safeImg ? (
            <img
              src={safeImg}
              alt={section.altText || section.title}
              loading="lazy"
              className={`w-full max-h-[480px] object-cover border border-[#0B132B]/10 ${radiusCls}`}
            />
          ) : (
            <div className={`flex h-52 w-full items-center justify-center border border-dashed border-[#0B132B]/25 bg-[#0B132B]/5 text-xs text-[#64748B] ${radiusCls}`}>
              Choose or upload an image from the Media Library
            </div>
          )}
          {section.subtitle && <p className="text-xs opacity-80">{section.subtitle}</p>}
        </div>
      </section>
    );
  }

  // PRODUCT GRID / FEATURED PRODUCTS
  if (section.type === 'product_grid' || section.type === 'featured_products') {
    const list = section.type === 'featured_products' ? featuredProducts : publishedProducts.slice(0, 6);
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} space-y-6`}>
          <div className={alignCls}>
            <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
            {section.subtitle && <p className="mt-1 text-sm opacity-80">{section.subtitle}</p>}
          </div>
          {previewDevice ? (
            <div className={`grid gap-4 ${gridColsClass(section.desktopCols)}`}>
              {list.slice(0, section.desktopCols).map((p) => (
                <div key={p.id} className={`border border-[#0B132B]/12 bg-white p-4 text-[#101828] ${radiusCls}`}>
                  <p className="text-xs font-semibold line-clamp-2">{p.title}</p>
                  <p className="mt-2 font-editorial text-sm font-bold text-[#8C6D14]">{formatINR(p.discountedPricePaise)}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className={`grid gap-4 sm:gap-6 ${gridColsClass(section.desktopCols)}`}>
              {list.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  // PRODUCT CATEGORIES
  if (section.type === 'product_categories') {
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} space-y-6`}>
          <div className={alignCls}>
            <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
            {section.subtitle && <p className="mt-1 text-sm opacity-80">{section.subtitle}</p>}
          </div>
          <div className={`grid gap-3 ${gridColsClass(section.desktopCols)}`}>
            {activeCategories.map((cat) => (
              <a
                key={cat.id}
                href={previewDevice ? undefined : `/category/${cat.slug}`}
                className={`border border-[#0B132B]/12 bg-white p-4 text-[#0B132B] transition-colors hover:border-[#D4AF37] dark:border-white/12 dark:bg-[#0E1833] dark:text-[#FAF9F6] ${radiusCls}`}
              >
                <p className="text-sm font-semibold">{cat.name}</p>
                <p className="mt-1 text-xs opacity-70 line-clamp-2">{cat.description}</p>
              </a>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // MOCK TEST CATEGORIES
  if (section.type === 'mock_test_categories') {
    const publishedTests = mockTests.filter((t) => t.published).slice(0, 4);
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} space-y-6`}>
          <div className={alignCls}>
            <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
            {section.subtitle && <p className="mt-1 text-sm opacity-80">{section.subtitle}</p>}
          </div>
          <div className={`grid gap-4 ${gridColsClass(section.desktopCols)}`}>
            {publishedTests.map((t) => (
              <a
                key={t.id}
                href={previewDevice ? undefined : `/mock-test/${t.slug}`}
                className={`border border-[#E8B73E]/30 bg-white/5 p-4 transition-colors hover:border-[#E8B73E] ${radiusCls}`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F9D978]">{t.examCategory}</p>
                <p className="mt-1 text-sm font-semibold">{t.title}</p>
                <p className="mt-2 text-xs opacity-75">{t.questions.length} MCQs · {t.durationMinutes} min</p>
              </a>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // STATISTICS
  if (section.type === 'statistics') {
    const stats = section.items || [];
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} space-y-6 ${alignCls}`}>
          <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
          <div className={`grid gap-4 ${gridColsClass(section.desktopCols)}`}>
            {stats.map((item) => (
              <div key={item.id} className={`border border-[#E8B73E]/30 bg-white/5 p-5 ${radiusCls}`}>
                <p className="font-editorial text-3xl font-extrabold text-[#F9D978]">{item.title}</p>
                <p className="mt-1 text-xs font-medium">{item.body}</p>
                {item.meta && <p className="mt-0.5 text-[11px] opacity-65">{item.meta}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // FAQ ACCORDION
  if (section.type === 'faq_accordion') {
    const items = section.items || [];
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto max-w-4xl ${padX} ${padY} space-y-5`}>
          <div className={alignCls}>
            <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
            {section.subtitle && <p className="mt-1 text-sm opacity-80">{section.subtitle}</p>}
          </div>
          <div className="divide-y divide-[#0B132B]/12 border border-[#0B132B]/12 dark:divide-white/12 dark:border-white/12">
            {items.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold"
                  >
                    <span>{item.title}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && <div className="px-5 pb-4 text-xs leading-relaxed opacity-85">{item.body}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  // TESTIMONIALS & EXAM LISTINGS
  if (section.type === 'testimonials' || section.type === 'exam_listings') {
    const items = section.items || [];
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} space-y-6`}>
          <div className={alignCls}>
            <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
            {section.subtitle && <p className="mt-1 text-sm opacity-80">{section.subtitle}</p>}
          </div>
          <div className={`grid gap-4 ${gridColsClass(section.desktopCols)}`}>
            {items.map((item) => (
              <div
                key={item.id}
                className={`border border-[#0B132B]/12 bg-white p-5 text-[#101828] dark:border-white/12 dark:bg-[#0E1833] dark:text-[#FAF9F6] ${radiusCls}`}
              >
                <p className="text-xs leading-relaxed opacity-85">
                  {section.type === 'testimonials' ? `"${item.body}"` : item.body}
                </p>
                <p className="mt-3 text-xs font-bold">{item.title}</p>
                {item.meta && <p className="text-[11px] text-[#8C6D14] dark:text-[#D4AF37]">{item.meta}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // NEWSLETTER
  if (section.type === 'newsletter') {
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto max-w-3xl ${padX} ${padY} text-center space-y-4`}>
          <h2 className="font-editorial text-2xl font-bold sm:text-3xl">{section.title}</h2>
          {section.subtitle && <p className="text-sm opacity-85">{section.subtitle}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.trim()) return;
              notify('Subscribed to NETDigital Study Dispatch.', 'success');
              setEmail('');
            }}
            className="mx-auto flex max-w-md flex-col gap-2 sm:flex-row"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className={`min-h-[42px] flex-1 border border-white/20 bg-white px-3 text-sm text-[#0B132B] ${radiusCls}`}
            />
            <button type="submit" className={`min-h-[42px] bg-[#E8B73E] px-5 text-xs font-bold text-[#071426] ${radiusCls}`}>
              {section.ctaLabel || 'Subscribe'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // CONTACT SECTION
  if (section.type === 'contact_section') {
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} grid gap-6 md:grid-cols-2 items-center`}>
          <div className="space-y-2">
            <h2 className="font-editorial text-2xl font-bold">{section.title}</h2>
            <p className="text-sm opacity-80">{section.subtitle}</p>
          </div>
          <div className="space-y-2.5 text-xs">
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-[#D4AF37]" /> {siteConfig.system.supportEmail}</p>
            {siteConfig.system.supportPhone && (
              <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-[#D4AF37]" /> {siteConfig.system.supportPhone}</p>
            )}
            <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#D4AF37]" /> {siteConfig.system.address}</p>
          </div>
        </div>
      </section>
    );
  }

  // SOCIAL LINKS / NAV MENU
  if (section.type === 'social_links' || section.type === 'nav_menu') {
    const links =
      section.type === 'social_links'
        ? [
            { label: 'Website', href: siteConfig.system.socialLinks.website },
            { label: 'Telegram', href: siteConfig.system.socialLinks.telegram },
            { label: 'YouTube', href: siteConfig.system.socialLinks.youtube },
            { label: 'Instagram', href: siteConfig.system.socialLinks.instagram },
          ].filter((l) => l.href && isSafeHrefOrUrl(l.href))
        : [
            { label: 'All Products', href: '/products' },
            { label: 'Study Bundles', href: '/bundles' },
            { label: 'Mock Tests', href: '/mock-tests' },
            { label: 'Free Resources', href: '/free-resources' },
          ];
    return (
      <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
        <div className={`mx-auto ${widthCls} ${padX} ${padY} ${alignCls} space-y-4`}>
          <h2 className="font-editorial text-xl font-bold">{section.title}</h2>
          <div className="flex flex-wrap justify-center gap-3">
            {links.map((l) => (
              <a
                key={l.label}
                href={previewDevice ? undefined : l.href}
                className={`border border-[#D4AF37]/40 px-4 py-2 text-xs font-semibold hover:bg-[#D4AF37]/10 ${radiusCls}`}
              >
                {l.label}
              </a>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // DEFAULT: hero, text_block, button, promo_banner, custom_callout
  return (
    <section className={`${visClasses} ${wrapperPreset} ${marT} ${marB}`} style={inlineStyle}>
      <div className={`mx-auto ${widthCls} ${padX} ${padY} ${alignCls} space-y-4`}>
        {section.badgeText && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">
            {section.badgeText}
          </p>
        )}
        <h2 className={`font-editorial text-2xl sm:text-3xl ${fontWeightCls === 'font-normal' ? 'font-bold' : fontWeightCls}`}>
          {section.title}
        </h2>
        {section.subtitle && (
          <p className={`max-w-3xl leading-relaxed opacity-85 ${st.textAlign === 'center' ? 'mx-auto' : ''} ${fontSizeCls}`}>
            {section.subtitle}
          </p>
        )}
        {safeImg && (
          <img src={safeImg} alt={section.altText || section.title} loading="lazy" className={`max-h-[420px] w-full object-cover ${radiusCls}`} />
        )}
        {(section.ctaLabel || section.secondaryCtaLabel) && (
          <div className={`flex flex-wrap gap-3 pt-1 ${st.textAlign === 'center' ? 'justify-center' : st.textAlign === 'right' ? 'justify-end' : 'justify-start'}`}>
            {renderCta(section.ctaLabel, safeHref)}
            {renderCta(section.secondaryCtaLabel, safeSecondaryHref, true)}
          </div>
        )}
      </div>
    </section>
  );
};
