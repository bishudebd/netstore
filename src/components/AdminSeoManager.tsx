import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe, Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';

interface RedirectList {
  products: Record<string, string>;
  categories: Record<string, string>;
  gone: string[];
}

export const AdminSeoManager: React.FC = () => {
  const { products, updateProductSeo, settings, notify } = useStore();
  const [selectedId, setSelectedId] = useState<string>(products[0]?.id || '');
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) || products[0],
    [products, selectedId]
  );

  const [focusKeyword, setFocusKeyword] = useState('tripura gk mcq pdf');
  const [seoTitle, setSeoTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [slug, setSlug] = useState('');
  const [robotsDirective, setRobotsDirective] = useState<'index, follow' | 'noindex, nofollow'>('index, follow');

  // 301 / 410 Redirect Manager state
  const [redirects, setRedirects] = useState<RedirectList>({ products: {}, categories: {}, gone: [] });
  const [redirectType, setRedirectType] = useState<'product' | 'category' | 'gone'>('product');
  const [oldSlug, setOldSlug] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [savingRedirect, setSavingRedirect] = useState(false);

  useEffect(() => {
    if (!selectedProduct) return;
    setSeoTitle(selectedProduct.seoTitle || `${selectedProduct.title} – NEToday Store`);
    setMetaDescription(selectedProduct.metaDescription || selectedProduct.shortDescription);
    setSlug(selectedProduct.slug);
    setFocusKeyword(selectedProduct.tags[0]?.toLowerCase() || '');
  }, [selectedProduct]);

  useEffect(() => {
    let active = true;
    fetch('/api/seo/redirects')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.ok) {
          setRedirects({
            products: data.products || {},
            categories: data.categories || {},
            gone: Array.isArray(data.gone) ? data.gone : [],
          });
        }
      })
      .catch(() => {
        // Ignore transient preview errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Transparent internal SEO readiness checklist (NOT a Google ranking score)
  const checks = useMemo(() => {
    const kw = focusKeyword.trim().toLowerCase();
    const titleLen = seoTitle.trim().length;
    const descLen = metaDescription.trim().length;
    return [
      {
        label: 'SEO title length (30–65 characters)',
        pass: titleLen >= 30 && titleLen <= 65,
        detail: `${titleLen} chars`,
      },
      {
        label: 'Meta description length (90–160 characters)',
        pass: descLen >= 90 && descLen <= 160,
        detail: `${descLen} chars`,
      },
      {
        label: 'Clean lowercase URL slug',
        pass: /^[a-z0-9-]+$/.test(slug) && slug.length >= 3,
        detail: `/product/${slug}`,
      },
      {
        label: 'Focus keyword appears in title',
        pass: Boolean(kw) && seoTitle.toLowerCase().includes(kw),
        detail: kw ? `"${kw}"` : 'Enter keyword',
      },
      {
        label: 'Focus keyword appears in meta description',
        pass: Boolean(kw) && metaDescription.toLowerCase().includes(kw),
        detail: kw ? `"${kw}"` : 'Enter keyword',
      },
    ];
  }, [focusKeyword, seoTitle, metaDescription, slug]);

  const passedCount = checks.filter((c) => c.pass).length;
  const canonicalPreview = `https://${settings.storeDomain || 'store.netoday.in'}/product/${slug || 'edition'}`;

  const handleSaveSeo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    updateProductSeo(selectedProduct.id, { seoTitle, metaDescription, slug });
  };

  const handleCreateRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOld = oldSlug.trim().toLowerCase().replace(/^\/+/, '');
    const cleanedNew = newSlug.trim().toLowerCase().replace(/^\/+/, '');
    if (!cleanedOld) return;
    if (redirectType !== 'gone' && !cleanedNew) return;

    setSavingRedirect(true);
    try {
      const payload =
        redirectType === 'gone'
          ? { type: 'gone', oldSlug: cleanedOld, status: 410 }
          : { type: redirectType, oldSlug: cleanedOld, newSlug: cleanedNew, status: 301 };
      const res = await fetch('/api/seo/redirects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'NETodayAdmin' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        notify(
          redirectType === 'gone'
            ? `Registered HTTP 410 Gone for /${cleanedOld}`
            : `Registered HTTP 301 redirect: ${data.redirect.from} → ${data.redirect.to}`,
          'success'
        );
        setOldSlug('');
        setNewSlug('');
        const listRes = await fetch('/api/seo/redirects');
        const listData = await listRes.json();
        if (listData?.ok) {
          setRedirects({
            products: listData.products || {},
            categories: listData.categories || {},
            gone: Array.isArray(listData.gone) ? listData.gone : [],
          });
        }
      } else {
        notify(data.error || 'Failed to register redirect.', 'error');
      }
    } catch {
      notify('Network error registering redirect.', 'error');
    } finally {
      setSavingRedirect(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header notice */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#101828]/10 bg-white p-5 dark:border-white/10 dark:bg-[#102B50]/65">
        <div>
          <h2 className="font-editorial text-xl font-extrabold text-[#101828] dark:text-[#FFFFFF]">
            SEO Manager &amp; Redirect Rules
          </h2>
          <p className="mt-1 text-xs text-[#667085] dark:text-[#CBD5E1]">
            Configure metadata, inspect Google search snippets, and manage live HTTP 301 / 410 rules. Preview domains emit <code className="font-mono">X-Robots-Tag: noindex, nofollow</code> automatically.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#101828]/20 px-3 py-2 text-xs font-semibold text-[#101828] hover:border-[#E8B73E] dark:border-white/20 dark:text-[#F9D978]"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Sitemap XML</span>
          </a>
          <a
            href="https://search.google.com/search-console"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#101828]/20 px-3 py-2 text-xs font-semibold text-[#101828] hover:border-[#E8B73E] dark:border-white/20 dark:text-[#FFFFFF]"
          >
            <span>Search Console</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://search.google.com/test/rich-results"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#101828]/20 px-3 py-2 text-xs font-semibold text-[#101828] hover:border-[#E8B73E] dark:border-white/20 dark:text-[#FFFFFF]"
          >
            <span>Rich Results Test</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Metadata Editor */}
        <form
          onSubmit={handleSaveSeo}
          className="space-y-4 rounded-xl border border-[#101828]/10 bg-white p-6 lg:col-span-7 dark:border-white/10 dark:bg-[#102B50]/65"
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold">Select Product Edition</label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2.5 text-sm dark:border-white/20 dark:bg-[#071426]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold">Focus Keyword</label>
              <input
                type="text"
                value={focusKeyword}
                onChange={(e) => setFocusKeyword(e.target.value)}
                placeholder="e.g. tripura gk mcq"
                className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#071426]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold">Robots Directive</label>
              <select
                value={robotsDirective}
                onChange={(e) => setRobotsDirective(e.target.value as 'index, follow' | 'noindex, nofollow')}
                className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#071426]"
              >
                <option value="index, follow">index, follow</option>
                <option value="noindex, nofollow">noindex, nofollow</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex justify-between text-xs font-semibold">
              <span>SEO Title</span>
              <span className="tabular-nums text-[#667085] dark:text-[#CBD5E1]">{seoTitle.length} / 65</span>
            </label>
            <input
              type="text"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#071426]"
            />
          </div>

          <div>
            <label className="mb-1.5 flex justify-between text-xs font-semibold">
              <span>Meta Description</span>
              <span className="tabular-nums text-[#667085] dark:text-[#CBD5E1]">{metaDescription.length} / 160</span>
            </label>
            <textarea
              rows={3}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#071426]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold">URL Slug</label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))}
              className="w-full rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 font-mono text-sm dark:border-white/20 dark:bg-[#071426]"
            />
            <p className="mt-1 text-[11px] text-[#667085] dark:text-[#CBD5E1]">
              Canonical: <span className="font-mono">{canonicalPreview}</span>
            </p>
          </div>

          <button type="submit" className="btn-gold-gradient rounded-md px-5 py-2.5 text-xs font-bold cursor-pointer">
            Save SEO Metadata (Session Preview)
          </button>
        </form>

        {/* Right: Live SERP Preview + Transparent Internal Checklist */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-[#101828]/10 bg-white p-6 space-y-3 dark:border-white/10 dark:bg-[#102B50]/65">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6208] dark:text-[#F9D978]">
              Search Snippet Preview
            </p>
            <div className="rounded-lg border border-[#101828]/10 bg-[#F7F8FC] p-4 dark:border-white/10 dark:bg-[#071426]">
              <p className="truncate text-xs text-[#667085] dark:text-[#CBD5E1]">{canonicalPreview}</p>
              <p className="mt-1 text-base font-semibold leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">
                {seoTitle || 'Untitled Edition – NEToday Store'}
              </p>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4d5156] dark:text-[#bdc1c6]">
                {metaDescription || 'Add a concise description summarizing syllabus coverage and instant PDF delivery.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#101828]/10 bg-white p-6 space-y-3 dark:border-white/10 dark:bg-[#102B50]/65">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#101828] dark:text-[#FFFFFF]">
                Internal Configuration Checklist
              </h3>
              <span className="text-xs font-bold tabular-nums text-[#8A6208] dark:text-[#F9D978]">
                {passedCount}/{checks.length} ready
              </span>
            </div>
            <p className="text-[11px] text-[#667085] dark:text-[#CBD5E1]">
              Editorial completeness helper only — not a Google ranking prediction or score.
            </p>
            <ul className="space-y-2.5 text-xs">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start justify-between gap-3">
                  <span className="flex items-start gap-2">
                    {c.pass ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                    )}
                    <span className="text-[#101828] dark:text-[#F7F8FC]">{c.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-[#667085] dark:text-[#CBD5E1]">{c.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Live 301 & 410 Redirect Manager */}
      <div className="rounded-xl border border-[#101828]/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#102B50]/65">
        <div>
          <h3 className="font-editorial text-lg font-extrabold text-[#101828] dark:text-[#FFFFFF]">
            HTTP 301 &amp; 410 Redirect Manager
          </h3>
          <p className="mt-1 text-xs text-[#667085] dark:text-[#CBD5E1]">
            Register permanent 301 redirects for renamed slugs or mark retired URLs as HTTP 410 Gone (live via <code className="font-mono">/api/seo/redirects</code>).
          </p>
        </div>

        <form onSubmit={handleCreateRedirect} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <select
            value={redirectType}
            onChange={(e) => setRedirectType(e.target.value as 'product' | 'category' | 'gone')}
            className="sm:col-span-3 rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#071426]"
          >
            <option value="product">301 Product Slug</option>
            <option value="category">301 Category Slug</option>
            <option value="gone">410 Gone Path</option>
          </select>
          <input
            type="text"
            required
            value={oldSlug}
            onChange={(e) => setOldSlug(e.target.value)}
            placeholder={redirectType === 'gone' ? 'old-removed-page' : 'old-slug'}
            className="sm:col-span-4 rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 font-mono text-sm dark:border-white/20 dark:bg-[#071426]"
          />
          {redirectType !== 'gone' && (
            <input
              type="text"
              required
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="new-target-slug"
              className="sm:col-span-3 rounded-md border border-[#101828]/20 bg-[#F7F8FC] px-3 py-2 font-mono text-sm dark:border-white/20 dark:bg-[#071426]"
            />
          )}
          <button
            type="submit"
            disabled={savingRedirect}
            className={`${redirectType === 'gone' ? 'sm:col-span-5' : 'sm:col-span-2'} inline-flex items-center justify-center gap-1.5 rounded-md bg-[#071426] px-4 py-2 text-xs font-bold text-[#F9D978] hover:bg-[#102B50] disabled:opacity-60 dark:bg-[#E8B73E] dark:text-[#071426] cursor-pointer`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{savingRedirect ? 'Saving...' : 'Add Rule'}</span>
          </button>
        </form>

        <div className="overflow-x-auto rounded-lg border border-[#101828]/10 dark:border-white/10">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="border-b border-[#101828]/10 bg-[#F7F8FC] text-[#667085] dark:border-white/10 dark:bg-[#071426] dark:text-[#CBD5E1]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Source Path</th>
                <th className="px-4 py-2.5 font-semibold">Destination</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#101828]/8 dark:divide-white/10 font-mono">
              {Object.entries(redirects.products).map(([from, to]) => (
                <tr key={`prod-${from}`}>
                  <td className="px-4 py-2 font-semibold text-[#16A34A]">301</td>
                  <td className="px-4 py-2">/product/{from}</td>
                  <td className="px-4 py-2">/product/{to}</td>
                </tr>
              ))}
              {Object.entries(redirects.categories).map(([from, to]) => (
                <tr key={`cat-${from}`}>
                  <td className="px-4 py-2 font-semibold text-[#16A34A]">301</td>
                  <td className="px-4 py-2">/category/{from}</td>
                  <td className="px-4 py-2">/category/{to}</td>
                </tr>
              ))}
              {redirects.gone.map((p) => (
                <tr key={`gone-${p}`}>
                  <td className="px-4 py-2 font-semibold text-[#DC2626]">410</td>
                  <td className="px-4 py-2">{p}</td>
                  <td className="px-4 py-2 text-[#667085]">Permanently Removed</td>
                </tr>
              ))}
              {Object.keys(redirects.products).length === 0 &&
                Object.keys(redirects.categories).length === 0 &&
                redirects.gone.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-4 font-sans text-[#667085] dark:text-[#CBD5E1]">
                      No dynamic runtime rules added yet. Built-in legacy 301 and 410 rules remain active in <code className="font-mono">src/shared/routes.ts</code>.
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
