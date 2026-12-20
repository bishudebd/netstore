import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Heart,
  Search,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { discountPercent, formatINR } from '../data/catalog';
import { ProductCard } from '../components/ProductCard';
import { ProductCover } from '../components/ProductCover';
import { AppLink } from '../components/AppLink';
import { NotFoundPage } from './NotFoundPage';

export const AllProductsPage: React.FC<{
  categorySlug?: string;
  filter?: 'featured' | 'bestsellers' | 'bundles' | 'free' | 'latest';
}> = ({ categorySlug, filter }) => {
  const { products, categories, navigate } = useStore();
  const [sortBy, setSortBy] = useState<'default' | 'latest' | 'price_asc' | 'price_desc'>('default');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [maxPriceRupees, setMaxPriceRupees] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(12);

  const activeCategories = categories.filter((c) => c.status === 'active');
  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    products.filter((p) => p.status === 'published').forEach((p) => langs.add(p.language));
    return Array.from(langs).sort();
  }, [products]);
  const matchedCategory = categorySlug
    ? categories.find((c) => c.slug === categorySlug && c.status === 'active')
    : undefined;

  // Return genuine 404 view for nonexistent category URLs instead of redirecting to homepage
  if (categorySlug && !matchedCategory) {
    return <NotFoundPage path={`/category/${categorySlug}`} />;
  }

  const selectedCategory = categorySlug || 'all';

  const filtered = useMemo(() => {
    let list = products.filter((p) => p.status === 'published');
    if (filter === 'featured') list = list.filter((p) => p.featured);
    if (filter === 'bestsellers') list = list.filter((p) => p.bestseller);
    if (filter === 'bundles') list = list.filter((p) => p.isBundle);
    if (filter === 'free') list = list.filter((p) => p.isFree);

    if (selectedCategory !== 'all') {
      const cat = categories.find((c) => c.slug === selectedCategory);
      if (cat) list = list.filter((p) => p.categoryId === cat.id);
    }
    if (selectedLanguage !== 'all') {
      list = list.filter((p) => p.language === selectedLanguage);
    }
    if (maxPriceRupees !== 'all') {
      const maxPaise = Number(maxPriceRupees) * 100;
      list = list.filter((p) => (p.isFree ? 0 : p.discountedPricePaise) <= maxPaise);
    }

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => (a.isFree ? 0 : a.discountedPricePaise) - (b.isFree ? 0 : b.discountedPricePaise));
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => (b.isFree ? 0 : b.discountedPricePaise) - (a.isFree ? 0 : a.discountedPricePaise));
    } else if (sortBy === 'latest') {
      list = [...list].sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated));
    }
    return list;
  }, [products, categories, filter, selectedCategory, selectedLanguage, maxPriceRupees, sortBy]);

  const heading = matchedCategory
    ? matchedCategory.name
    : filter === 'bundles'
      ? 'Study Bundles & Value Packs'
      : filter === 'free'
        ? 'Free Resources & Samples'
        : filter === 'bestsellers'
          ? 'Popular Editions'
          : filter === 'featured'
            ? 'Featured Study Materials'
            : 'All Digital Editions';

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-5 border-b border-[#101828]/10 pb-6 lg:flex-row lg:items-end dark:border-white/10">
        <div>
          {matchedCategory && (
            <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-xs text-[#667085] dark:text-[#CBD5E1]">
              <AppLink to={{ page: 'home' }} className="hover:text-[#8A6208] dark:hover:text-[#F9D978]">Home</AppLink>
              <span>/</span>
              <AppLink to={{ page: 'categories' }} className="hover:text-[#8A6208] dark:hover:text-[#F9D978]">Categories</AppLink>
              <span>/</span>
              <span className="text-[#101828] dark:text-[#FFFFFF]">{matchedCategory.name}</span>
            </nav>
          )}
          <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#8A6208] dark:text-[#F9D978]">
            Catalogue · {filtered.length} {filtered.length === 1 ? 'edition' : 'editions'}
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl font-extrabold tracking-tight text-[#101828] sm:text-4xl dark:text-[#FFFFFF]">
            {heading}
          </h1>
          {matchedCategory && (
            <p className="mt-2 max-w-2xl text-sm text-[#667085] dark:text-[#CBD5E1]">
              {matchedCategory.description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCategory}
            onChange={(e) => {
              const nextSlug = e.target.value;
              if (nextSlug === 'all') navigate({ page: 'products' });
              else navigate({ page: 'products', categorySlug: nextSlug });
            }}
            aria-label="Filter by category"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2 text-xs sm:text-sm text-[#101828] focus:border-[#E8B73E] focus:outline-none dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">All Categories</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
          <select
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            aria-label="Filter by language"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2 text-xs sm:text-sm text-[#101828] focus:border-[#E8B73E] focus:outline-none dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">All Languages</option>
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang}>{lang}</option>
            ))}
          </select>
          <select
            value={maxPriceRupees}
            onChange={(e) => setMaxPriceRupees(e.target.value)}
            aria-label="Filter by max price"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2 text-xs sm:text-sm text-[#101828] focus:border-[#E8B73E] focus:outline-none dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">Any Price</option>
            <option value="0">Free Only</option>
            <option value="149">Under ₹149</option>
            <option value="299">Under ₹299</option>
            <option value="499">Under ₹499</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'default' | 'latest' | 'price_asc' | 'price_desc')}
            aria-label="Sort editions"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2 text-xs sm:text-sm text-[#101828] focus:border-[#E8B73E] focus:outline-none dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="default">Sort: Featured</option>
            <option value="latest">Sort: Latest Updated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-16 border border-[#0B132B]/10 bg-white p-12 text-center dark:border-white/10 dark:bg-[#0E1833]">
          <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            No editions match this filter
          </h2>
          <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8]">
            Clear your selected category filter to explore the complete sample catalogue.
          </p>
          <AppLink
            to={{ page: 'products' }}
            className="mt-6 inline-block bg-[#0B132B] px-6 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            View All Editions
          </AppLink>
        </div>
      ) : (
        <>
          <div className="mt-7 sm:mt-10 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-8">
            {filtered.slice(0, visibleCount).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          {filtered.length > visibleCount && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 12)}
                className="min-h-[44px] border border-[#0B132B]/25 px-7 py-2.5 text-sm font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:text-[#FAF9F6] cursor-pointer"
              >
                Load More ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const CategoriesPage: React.FC = () => {
  const { categories, products } = useStore();
  const active = categories.filter((c) => c.status === 'active').sort((a, b) => a.order - b.order);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#0B132B]/10 pb-6 dark:border-white/10">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Subject &amp; Exam Index
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl font-semibold tracking-tight text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Exam Categories
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
          Structured preparation tracks covering Tripura Government Exams, Northeast India recruitment boards, national competitive tests, and career templates.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {active.map((cat) => {
          const count = products.filter((p) => p.status === 'published' && p.categoryId === cat.id).length;
          return (
            <AppLink
              key={cat.id}
              to={{ page: 'products', categorySlug: cat.slug }}
              className="group flex flex-col justify-between border border-[#0B132B]/10 bg-white p-6 text-left transition-all hover:border-[#D4AF37] dark:border-white/10 dark:bg-[#0E1833] dark:hover:border-[#D4AF37]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-editorial text-xl font-semibold text-[#0B132B] transition-colors group-hover:text-[#8C6D14] dark:text-[#FAF9F6] dark:group-hover:text-[#D4AF37]">
                    {cat.name}
                  </h2>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#D4AF37] transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
                  {cat.description}
                </p>
              </div>
              <p className="mt-5 text-xs font-medium text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                {count} {count === 1 ? 'edition' : 'editions'} available
              </p>
            </AppLink>
          );
        })}
      </div>
    </div>
  );
};

export const SearchResultsPage: React.FC<{ initialQuery: string }> = ({ initialQuery }) => {
  const { products, categories } = useStore();
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [categoryId, setCategoryId] = useState('all');
  const [language, setLanguage] = useState('all');
  const [maxPrice, setMaxPrice] = useState('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc'>('relevance');

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 220);
    return () => window.clearTimeout(t);
  }, [query]);

  const activeCategories = categories.filter((c) => c.status === 'active');

  const matches = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    let list = products.filter((p) => p.status === 'published');
    if (q) {
      list = list.filter((p) => {
        const catName = categories.find((c) => c.id === p.categoryId)?.name || '';
        return (
          p.title.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
    }
    if (categoryId !== 'all') list = list.filter((p) => p.categoryId === categoryId);
    if (language !== 'all') list = list.filter((p) => p.language === language);
    if (maxPrice !== 'all') {
      const cap = Number(maxPrice) * 100;
      list = list.filter((p) => (p.isFree ? 0 : p.discountedPricePaise) <= cap);
    }
    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => (a.isFree ? 0 : a.discountedPricePaise) - (b.isFree ? 0 : b.discountedPricePaise));
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => (b.isFree ? 0 : b.discountedPricePaise) - (a.isFree ? 0 : a.discountedPricePaise));
    }
    return list;
  }, [products, categories, debouncedQuery, categoryId, language, maxPrice, sortBy]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#8A6208] dark:text-[#F9D978]">
        Catalogue Search
      </p>
      <h1 className="font-editorial mt-1.5 text-3xl font-extrabold tracking-tight text-[#101828] sm:text-4xl dark:text-[#FFFFFF]">
        Search Study Materials
      </h1>
      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-1 max-w-xl items-center gap-3 rounded-lg border border-[#101828]/18 bg-white px-4 py-3 focus-within:border-[#E8B73E] dark:border-white/20 dark:bg-[#102B50]">
          <Search className="h-4 w-4 text-[#8A6208] dark:text-[#F9D978]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Tripura GK, LDC, JRBT, Banking, or Resume..."
            className="w-full bg-transparent text-sm text-[#101828] placeholder:text-[#667085] focus:outline-none dark:text-[#FFFFFF]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            aria-label="Filter results by category"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2.5 text-xs sm:text-sm text-[#101828] dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">All Categories</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter results by language"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2.5 text-xs sm:text-sm text-[#101828] dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">All Languages</option>
            <option value="English">English</option>
            <option value="English / Bengali">English / Bengali</option>
          </select>
          <select
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            aria-label="Filter results by price"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2.5 text-xs sm:text-sm text-[#101828] dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="all">Any Price</option>
            <option value="0">Free</option>
            <option value="149">≤ ₹149</option>
            <option value="299">≤ ₹299</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'relevance' | 'price_asc' | 'price_desc')}
            aria-label="Sort search results"
            className="rounded-md border border-[#101828]/18 bg-white px-3 py-2.5 text-xs sm:text-sm text-[#101828] dark:border-white/20 dark:bg-[#102B50] dark:text-[#FFFFFF]"
          >
            <option value="relevance">Relevance</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>
      <p className="mt-4 text-sm text-[#667085] tabular-nums dark:text-[#CBD5E1]">
        Showing {matches.length} {matches.length === 1 ? 'result' : 'results'}
        {query.trim() ? ` for "${query.trim()}"` : ''}.
      </p>

      {matches.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[#101828]/10 bg-white p-12 text-center dark:border-white/10 dark:bg-[#102B50]/65">
          <p className="font-editorial text-xl font-bold text-[#101828] dark:text-[#FFFFFF]">
            No matching study materials found
          </p>
          <p className="mt-1.5 text-sm text-[#667085] dark:text-[#CBD5E1]">
            Try searching for Tripura, LDC, JRBT, Banking, or Resume.
          </p>
        </div>
      ) : (
        <div className="mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-7">
          {matches.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ProductDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { products, categories, wishlist, toggleWishlist, addToCart, buyNow, notify } = useStore();
  const [downloadingSample, setDownloadingSample] = useState(false);

  const product = products.find((p) => p.slug === slug && p.status === 'published');
  if (!product) {
    return <NotFoundPage path={`/product/${slug}`} />;
  }

  const categoryObj = categories.find((c) => c.id === product.categoryId);
  const categoryName = categoryObj?.name || 'Digital Edition';
  const saved = wishlist.includes(product.id);
  const pricePaise = product.isFree ? 0 : product.discountedPricePaise;
  const offPct = product.isFree ? 0 : discountPercent(product.regularPricePaise, product.discountedPricePaise);
  const related = products.filter((p) => p.status === 'published' && p.id !== product.id).slice(0, 3);

  const handleSampleDownload = async () => {
    setDownloadingSample(true);
    try {
      const res = await fetch('/api/downloads/request-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          orderId: 'SAMPLE-PREVIEW',
          buyerEmail: 'preview@netoday.in',
          ttlMinutes: 5,
        }),
      });
      const data = await res.json();
      if (res.ok && data.downloadUrl) {
        const a = document.createElement('a');
        a.href = data.downloadUrl;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        notify('Sample preview PDF download started.', 'success');
      } else {
        notify(data.error || 'Could not prepare sample PDF.', 'error');
      }
    } catch {
      notify('Network error preparing sample PDF.', 'error');
    } finally {
      setDownloadingSample(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 pb-24 sm:px-6 lg:px-8 lg:pb-12">
      <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
        <AppLink
          to={{ page: 'home' }}
          className="flex items-center gap-1 transition-colors hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Home</span>
        </AppLink>
        <span>/</span>
        {categoryObj ? (
          <AppLink
            to={{ page: 'products', categorySlug: categoryObj.slug }}
            className="transition-colors hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
          >
            {categoryObj.name}
          </AppLink>
        ) : (
          <AppLink to={{ page: 'products' }} className="transition-colors hover:text-[#0B132B] dark:hover:text-[#D4AF37]">
            Catalogue
          </AppLink>
        )}
        <span>/</span>
        <span className="truncate font-medium text-[#0B132B] dark:text-[#FAF9F6]">{product.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left: Sticky Cover Art */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <ProductCover
              product={product}
              priority
              sizes="(max-width: 1024px) 100vw, 440px"
            />
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="space-y-8 lg:col-span-7">
          <div>
            <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
              {categoryName} · {product.fileFormat} · Edition {product.version.replace('-demo', '')}
            </p>
            <h1 className="font-editorial mt-2 text-3xl font-semibold leading-tight tracking-tight text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
              {product.title}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
              {product.fullDescription}
            </p>
          </div>

          <div className="border border-[#0B132B]/12 bg-white p-6 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
            <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
              <span
                className={`font-editorial text-3xl font-semibold ${
                  product.isFree ? 'text-[#059669] dark:text-emerald-400' : 'text-[#0B132B] dark:text-[#FAF9F6]'
                }`}
              >
                {formatINR(pricePaise)}
              </span>
              {offPct > 0 && (
                <>
                  <span className="text-base text-[#64748B] line-through dark:text-slate-500">
                    {formatINR(product.regularPricePaise)}
                  </span>
                  <span className="text-sm font-semibold text-[#059669] dark:text-emerald-400">
                    Save {offPct}%
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Price in INR · Private signed PDF delivery ({product.downloadLimit} downloads, {product.accessDurationDays} days access)
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => buyNow(product.id)}
                className="btn-gold-gradient flex min-h-[46px] flex-1 min-w-[140px] items-center justify-center gap-2 rounded-md px-6 py-3 text-sm font-bold cursor-pointer"
              >
                <span>{product.isFree ? 'Get Free PDF' : 'Buy Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => addToCart(product.id)}
                className="flex min-h-[46px] flex-1 min-w-[140px] items-center justify-center gap-2 border border-[#0B132B] bg-transparent px-5 py-3 text-sm font-semibold text-[#0B132B] transition-colors hover:bg-[#0B132B]/5 dark:border-[#D4AF37] dark:text-[#D4AF37] dark:hover:bg-[#D4AF37]/10 cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{product.isFree ? 'Add to Bag' : 'Add to Cart'}</span>
              </button>
              <button
                type="button"
                onClick={handleSampleDownload}
                disabled={downloadingSample}
                className="flex min-h-[46px] items-center justify-center gap-2 border border-[#0B132B]/25 px-5 py-3 text-sm font-semibold text-[#0B132B] transition-colors hover:border-[#D4AF37] disabled:opacity-60 dark:border-white/25 dark:text-[#FAF9F6]"
              >
                <Download className="h-4 w-4" />
                <span>{downloadingSample ? 'Preparing...' : 'Sample PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label="Toggle wishlist"
                className={`flex h-[46px] w-[46px] items-center justify-center border transition-colors ${
                  saved
                    ? 'border-[#D4AF37] text-[#8C6D14] dark:text-[#D4AF37]'
                    : 'border-[#0B132B]/25 text-[#64748B] hover:border-[#D4AF37] dark:border-white/25 dark:text-[#94A3B8]'
                }`}
              >
                <Heart className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
              </button>
            </div>

            <div className="flex items-start gap-2.5 border-t border-[#0B132B]/8 pt-4 text-xs text-[#64748B] dark:border-white/10 dark:text-[#94A3B8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669] dark:text-emerald-400" />
              <span>{product.samplePreviewNote}</span>
            </div>
          </div>

          {/* Edition Specifications */}
          <div className="grid grid-cols-2 gap-6 border-y border-[#0B132B]/10 py-5 text-sm sm:grid-cols-4 dark:border-white/10">
            <div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Pages</p>
              <p className="mt-1 font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">{product.pages}</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">File Size</p>
              <p className="mt-1 font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">{product.fileSize}</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Language</p>
              <p className="mt-1 font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{product.language}</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Updated</p>
              <p className="mt-1 font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">{product.lastUpdated}</p>
            </div>
          </div>

          {/* Syllabus & Contents */}
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Syllabus &amp; Contents
            </h2>
            <ul className="mt-4 divide-y divide-[#0B132B]/10 border-y border-[#0B132B]/10 text-sm dark:divide-white/10 dark:border-white/10">
              {product.tableOfContents.map((chapter) => (
                <li key={chapter} className="py-3.5 text-[#0B132B]/85 dark:text-[#E6DFCE]">
                  {chapter}
                </li>
              ))}
            </ul>
          </div>

          {/* Sample Format Preview */}
          {product.sampleQuestions && product.sampleQuestions.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                Sample Format Preview
              </h2>
              {product.sampleQuestions.map((sq, idx) => (
                <div
                  key={sq.q}
                  className="border border-[#0B132B]/10 bg-white p-5 text-sm dark:border-white/10 dark:bg-[#0E1833]"
                >
                  <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Q{idx + 1}. {sq.q}
                  </p>
                  <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[#64748B] dark:text-[#B0BBD0]">
                    {sq.options.map((opt, oi) => (
                      <li key={opt}>({String.fromCharCode(65 + oi)}) {opt}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-medium text-[#059669] dark:text-emerald-400">
                    Answer: {String.fromCharCode(65 + sq.answerIndex)} — {sq.explanation}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Source: {sq.sourceNote}
                  </p>
                </div>
              ))}
            </div>
          )}
          {/* Product FAQ */}
          <div className="rounded-xl border border-[#101828]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#102B50]/65">
            <h2 className="font-editorial text-xl font-bold text-[#101828] dark:text-[#FFFFFF]">
              Delivery &amp; Edition FAQ
            </h2>
            <div className="divide-y divide-[#101828]/10 text-sm dark:divide-white/10">
              <div className="py-3 first:pt-0">
                <p className="font-semibold text-[#101828] dark:text-[#FFFFFF]">How do I download this PDF after purchase?</p>
                <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                  Once payment is verified, your file unlocks immediately in Dashboard → My Downloads with short-lived private signed URLs (valid for 5–10 minutes per request).
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-[#101828] dark:text-[#FFFFFF]">Is this verified sample or live content?</p>
                <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                  Demo preview listings are clearly marked with version tags ending in <code className="font-mono">-demo</code>. Paid editions undergo editorial verification before public sale.
                </p>
              </div>
              <div className="py-3 last:pb-0">
                <p className="font-semibold text-[#101828] dark:text-[#FFFFFF]">Can I get help if a link expires?</p>
                <p className="mt-1 text-xs leading-relaxed text-[#667085] dark:text-[#CBD5E1]">
                  Yes. You can generate a fresh signed link from your account up to {product.downloadLimit} downloads, or contact support via the <AppLink to={{ page: 'help' }} className="font-semibold text-[#8A6208] underline dark:text-[#F9D978]">Help Centre</AppLink>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Editions */}
      <section className="mt-20">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Continue Reading
        </p>
        <h2 className="font-editorial mt-1 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Related Editions
        </h2>
        <div className="mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-8">
          {related.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      {/* Mobile Sticky Purchase Bar: Buy Now + Add to Cart (above bottom nav) */}
      <div className="fixed inset-x-0 bottom-14 z-30 flex items-center justify-between gap-2.5 border-t border-[#0B132B]/12 bg-[#FAF9F6]/96 px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md md:hidden dark:border-white/10 dark:bg-[#0B132B]/96">
        <div className="min-w-0 tabular-nums pr-1">
          <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
            {product.title}
          </p>
          <p className={`text-sm font-bold ${product.isFree ? 'text-[#059669]' : 'text-[#0B132B] dark:text-[#FAF9F6]'}`}>
            {formatINR(pricePaise)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => addToCart(product.id)}
            className="min-h-[44px] border border-[#0B132B]/30 px-3 text-xs font-semibold text-[#0B132B] dark:border-[#D4AF37]/50 dark:text-[#D4AF37] whitespace-nowrap cursor-pointer"
          >
            Add to Cart
          </button>
          <button
            type="button"
            onClick={() => buyNow(product.id)}
            className="btn-gold-gradient min-h-[44px] rounded-md px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            {product.isFree ? 'Claim Free' : 'Buy Now'}
          </button>
        </div>
      </div>
    </div>
  );
};
