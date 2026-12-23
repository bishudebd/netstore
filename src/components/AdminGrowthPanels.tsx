import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Mail,
  Play,
  Plus,
  RefreshCw,
  SearchCheck,
  Send,
  ShieldAlert,
  Trash2,
  RotateCcw,
  Workflow,
  Users,
} from 'lucide-react';
import {
  createBlogPost,
  createEmailCampaign,
  createPhase8Campaign,
  createReferralCode,
  createSeoRedirect,
  deleteBlogPost,
  deletePhase8Campaign,
  deleteSeoRedirect,
  dispatchEmailCampaign,
  fetchAbandonedCarts,
  fetchAdminBlog,
  fetchAffiliatesAdmin,
  fetchAutomationCentre,
  fetchEmailOverview,
  fetchGrowthAnalytics,
  fetchPhase8Campaigns,
  fetchReferralsAdmin,
  fetchSeoSettings,
  restoreBlogPost,
  runAbandonedCartReminders,
  runAutomationRule,
  runInternalSeoAudit,
  saveAbandonedCartConfig,
  saveReferralConfig,
  saveRobotsTxt,
  saveSeoEntity,
  saveTrackingConfig,
  submitBlogForReview,
  updateAffiliateStatus,
  updateAutomationRule,
  updateBlogPost,
  type EmailOverviewResponse,
  type GrowthAnalyticsResponse,
  type SeoSettingsResponse,
} from '../lib/growthApi';
import { evaluateSeoReadinessChecklist, type BlogCategoryRecord, type BlogPostRecord, type MarketingCampaignRecord, type SeoScope } from '../shared/growthSeo';
import { SocialShareBar } from './SocialShareBar';

const cardCls = 'border border-[#0B132B]/12 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]';
const inputCls = 'w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm text-[#0B132B] dark:border-white/20 dark:bg-[#0B132B] dark:text-white';
const btnGold = 'inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#0B132B] hover:bg-[#c6a02c] disabled:opacity-50';
const btnOutline = 'inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 disabled:opacity-50';

function fmtINR(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const AdminSeoGrowthPanel: React.FC = () => {
  const [data, setData] = useState<SeoSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [robotsDraft, setRobotsDraft] = useState('');
  const [gscMeta, setGscMeta] = useState('');
  const [gscProp, setGscProp] = useState('https://shop.netoday.in/');
  const [ga4Id, setGa4Id] = useState('');
  const [gtmId, setGtmId] = useState('');

  const [entityScope, setEntityScope] = useState<SeoScope>('homepage');
  const [entityKey, setEntityKey] = useState('/');
  const [seoTitle, setSeoTitle] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [focusKw, setFocusKw] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('https://shop.netoday.in/');
  const [ogImageUrl, setOgImageUrl] = useState('');
  const [robotsIndex, setRobotsIndex] = useState(true);

  const [redFrom, setRedFrom] = useState('');
  const [redTo, setRedTo] = useState('');
  const [redCode, setRedCode] = useState<301 | 302 | 410>(301);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSeoSettings();
      setData(res);
      setRobotsDraft(res.trackingConfig.robotsTxtContent);
      setGscMeta(res.trackingConfig.gscVerificationMeta);
      setGscProp(res.trackingConfig.gscPropertyUrl);
      setGa4Id(res.trackingConfig.ga4MeasurementId);
      setGtmId(res.trackingConfig.gtmContainerId);
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to load SEO settings' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const checklist = evaluateSeoReadinessChecklist({
    title: seoTitle,
    description: metaDesc,
    focusKeyword: focusKw,
    canonicalUrl,
    ogImageUrl,
    isIndexable: robotsIndex,
  });

  if (loading && !data) {
    return <p className="text-sm text-[#64748B]">Loading SEO Growth Centre…</p>;
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className={`border px-4 py-2.5 text-xs font-medium ${msg.kind === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'}`}>
          {msg.text}
        </div>
      )}

      {/* Split XML Sitemaps & GSC / GA4 / GTM */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-lg font-semibold">Search Console, GA4 &amp; GTM</h3>
            <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300">GSC API: Not connected</span>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Configure verification meta tag and privacy-safe measurement IDs. No PII (email, phone, password) is sent to analytics.
          </p>
          <div className="space-y-2.5 text-xs">
            <label className="block space-y-1">
              <span className="font-medium">Google Site Verification Meta Content</span>
              <input value={gscMeta} onChange={(e) => setGscMeta(e.target.value)} className={inputCls} placeholder="e.g. abc123..." />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Search Console Property URL</span>
              <input value={gscProp} onChange={(e) => setGscProp(e.target.value)} className={inputCls} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">GA4 Measurement ID</span>
                <input value={ga4Id} onChange={(e) => setGa4Id(e.target.value)} className={inputCls} placeholder="G-XXXXXXXXXX" />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">GTM Container ID</span>
                <input value={gtmId} onChange={(e) => setGtmId(e.target.value)} className={inputCls} placeholder="GTM-XXXXXXX" />
              </label>
            </div>
          </div>
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              try {
                await saveTrackingConfig({ gscVerificationMeta: gscMeta, gscPropertyUrl: gscProp, ga4MeasurementId: ga4Id, gtmContainerId: gtmId });
                setMsg({ kind: 'ok', text: 'Search Console & tracking settings saved.' });
                await load();
              } catch (e) {
                setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed' });
              }
            }}
          >
            Save Tracking Settings
          </button>
        </div>

        <div className={`${cardCls} space-y-3`}>
          <h3 className="font-editorial text-lg font-semibold">Split XML Sitemaps</h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Automatically excludes unpublished, deleted, noindex, admin, checkout, and private PDF URLs.
          </p>
          <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
            {(data?.sitemaps || []).map((url) => (
              <li key={url} className="flex items-center justify-between py-2 font-mono">
                <span className="truncate">{url}</span>
                <a href={url} target="_blank" rel="noopener noreferrer" className="text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                  Open XML
                </a>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-[#64748B]">
            Submit <span className="font-mono">/sitemap.xml</span> in Google Search Console. Ordinary product pages are not eligible for Google&apos;s restricted Indexing API.
          </p>
        </div>
      </div>

      {/* Per-Entity SEO Editor + Honest Checklist */}
      <div className={`${cardCls} space-y-4`}>
        <h3 className="font-editorial text-lg font-semibold">Per-Entity SEO Metadata &amp; Readiness Checklist</h3>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Scope</span>
                <select value={entityScope} onChange={(e) => setEntityScope(e.target.value as SeoScope)} className={inputCls}>
                  <option value="homepage">Homepage</option>
                  <option value="product">Product</option>
                  <option value="category">Category</option>
                  <option value="exam">Exam</option>
                  <option value="mock_test">Mock Test</option>
                  <option value="landing_page">Landing Page</option>
                  <option value="blog_post">Blog Post</option>
                  <option value="free_resource">Free Resource</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Entity Key / Slug</span>
                <input value={entityKey} onChange={(e) => setEntityKey(e.target.value)} className={inputCls} placeholder="e.g. / or ssc-cgl-notes" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-medium">SEO Title ({seoTitle.length} chars)</span>
              <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} className={inputCls} />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Meta Description ({metaDesc.length} chars)</span>
              <textarea rows={2} value={metaDesc} onChange={(e) => setMetaDesc(e.target.value)} className={inputCls} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Focus Keyword</span>
                <input value={focusKw} onChange={(e) => setFocusKw(e.target.value)} className={inputCls} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Canonical URL (HTTPS)</span>
                <input value={canonicalUrl} onChange={(e) => setCanonicalUrl(e.target.value)} className={inputCls} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={robotsIndex} onChange={(e) => setRobotsIndex(e.target.checked)} />
                <span>Allow Search Indexing (index, follow)</span>
              </label>
              <button
                type="button"
                className={btnGold}
                onClick={async () => {
                  try {
                    await saveSeoEntity({
                      scope: entityScope,
                      entityKey,
                      seoTitle,
                      metaDescription: metaDesc,
                      focusKeywords: focusKw ? focusKw.split(',').map((s) => s.trim()).filter(Boolean) : [],
                      canonicalUrl,
                      ogImageUrl,
                      robotsIndex,
                      robotsFollow: true,
                    });
                    setMsg({ kind: 'ok', text: `Saved SEO override for ${entityScope}:${entityKey}.` });
                    await load();
                  } catch (e) {
                    setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to save SEO override' });
                  }
                }}
              >
                Save SEO Metadata
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 border border-[#0B132B]/10 bg-[#FAF9F6] p-4 space-y-2.5 dark:border-white/10 dark:bg-[#0B132B]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Internal Readiness Score</span>
              <span className="font-mono text-sm font-bold text-[#8C6D14] dark:text-[#D4AF37]">{checklist.score}%</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {checklist.checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  {c.passed ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />}
                  <div>
                    <p className="font-medium">{c.label}</p>
                    <p className="text-[11px] text-[#64748B]">{c.note}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="border-t border-[#0B132B]/10 pt-2 text-[11px] text-[#64748B] dark:border-white/10">
              {checklist.disclaimer}
            </p>
          </div>
        </div>
      </div>

      {/* Robots.txt & Redirect Manager */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className={`${cardCls} space-y-3`}>
          <h3 className="font-editorial text-lg font-semibold">Configurable Robots.txt</h3>
          <div className="flex items-start gap-2 border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>robots.txt only guides crawlers — it does NOT secure admin pages, APIs, or private PDFs. Guardrails block disallowing public storefront routes.</span>
          </div>
          <textarea rows={9} value={robotsDraft} onChange={(e) => setRobotsDraft(e.target.value)} className={`${inputCls} font-mono text-xs`} />
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              try {
                const res = await saveRobotsTxt(robotsDraft);
                setRobotsDraft(res.robotsTxtContent);
                setMsg({ kind: 'ok', text: 'robots.txt updated safely.' });
              } catch (e) {
                setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'robots.txt rejected by guardrail' });
              }
            }}
          >
            Save robots.txt
          </button>
        </div>

        <div className={`${cardCls} space-y-3`}>
          <h3 className="font-editorial text-lg font-semibold">Safe Redirect Manager (301 / 302 / 410)</h3>
          <p className="text-xs text-[#64748B]">External open redirects and redirect loops are automatically blocked.</p>
          <div className="grid grid-cols-12 gap-2 text-xs">
            <input value={redFrom} onChange={(e) => setRedFrom(e.target.value)} placeholder="/old-slug" className={`${inputCls} col-span-5`} />
            <input value={redTo} onChange={(e) => setRedTo(e.target.value)} placeholder="/new-slug" disabled={redCode === 410} className={`${inputCls} col-span-4`} />
            <select value={redCode} onChange={(e) => setRedCode(Number(e.target.value) as 301 | 302 | 410)} className={`${inputCls} col-span-3`}>
              <option value={301}>301</option>
              <option value={302}>302</option>
              <option value={410}>410</option>
            </select>
          </div>
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              try {
                await createSeoRedirect({ fromPath: redFrom, toPath: redCode === 410 ? null : redTo, statusCode: redCode });
                setRedFrom('');
                setRedTo('');
                setMsg({ kind: 'ok', text: 'Redirect rule saved.' });
                await load();
              } catch (e) {
                setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Redirect validation failed' });
              }
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add Redirect
          </button>
          <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
            {(data?.redirects || []).length === 0 && <li className="py-2 text-[#64748B]">No custom redirects configured.</li>}
            {(data?.redirects || []).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 font-mono">
                <span className="truncate">{r.statusCode}: {r.fromPath} → {r.toPath || '(Gone)'}</span>
                <button type="button" onClick={async () => { await deleteSeoRedirect(r.id); await load(); }} className="text-red-600 hover:underline">
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Technical SEO Audit Centre */}
      <div className={`${cardCls} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-lg font-semibold flex items-center gap-2">
              <SearchCheck className="h-5 w-5 text-[#D4AF37]" />
              Internal Technical SEO Audit Centre
            </h3>
            <p className="text-xs text-[#64748B]">
              Checks published products, mock tests, blog posts, redirects, and robots.txt. Does not simulate Google Search Console indexing data.
            </p>
          </div>
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              try {
                await runInternalSeoAudit();
                setMsg({ kind: 'ok', text: 'Internal technical SEO audit completed.' });
                await load();
              } catch (e) {
                setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Audit failed' });
              }
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Run Audit Now
          </button>
        </div>

        {data?.latestAudit ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="border border-[#0B132B]/10 p-3 dark:border-white/10"><p className="text-[#64748B]">URLs Checked</p><p className="text-lg font-bold font-mono">{data.latestAudit.totalUrlsChecked}</p></div>
              <div className="border border-red-500/30 p-3"><p className="text-red-600">Critical</p><p className="text-lg font-bold font-mono">{data.latestAudit.criticalCount}</p></div>
              <div className="border border-amber-500/30 p-3"><p className="text-amber-600">Warnings</p><p className="text-lg font-bold font-mono">{data.latestAudit.warningCount}</p></div>
              <div className="border border-emerald-500/30 p-3"><p className="text-emerald-600">Passed</p><p className="text-lg font-bold font-mono">{data.latestAudit.passedCount}</p></div>
            </div>
            <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10 max-h-64 overflow-y-auto">
              {data.latestAudit.issues.map((iss) => (
                <li key={iss.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 font-mono text-[10px] uppercase font-bold ${iss.severity === 'critical' ? 'bg-red-600 text-white' : iss.severity === 'warning' ? 'bg-amber-500 text-[#0B132B]' : 'bg-slate-200 text-slate-800'}`}>
                      {iss.severity}
                    </span>
                    <span className="font-mono text-[#64748B]">{iss.urlPath}</span>
                  </div>
                  <p className="font-medium">{iss.summary}</p>
                  <p className="text-[#64748B]">Fix: {iss.recommendation}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">No audit run yet. Click &quot;Run Audit Now&quot; to scan published URLs.</p>
        )}
      </div>
    </div>
  );
};

export const AdminBlogPanel: React.FC = () => {
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [categories, setCategories] = useState<BlogCategoryRecord[]>([]);
  const [title, setTitle] = useState('');
  const [categorySlug, setCategorySlug] = useState('preparation-guides');
  const [excerpt, setExcerpt] = useState('');
  const [body, setBody] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDesc, setSeoDesc] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchAdminBlog(true);
    setPosts(res.posts);
    setCategories(res.categories);
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      {msg && <div className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs">{msg}</div>}
      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#D4AF37]" />
          Create Educational Blog Post
        </h3>
        <p className="text-xs text-[#64748B]">New posts save as Draft and can be routed to the Phase 7 Verification Centre for human factual review before publishing.</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Article title" className={inputCls} />
          <select value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)} className={inputCls}>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <input value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="Short excerpt / summary" className={inputCls} />
        <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write factual study guide content (Markdown / plain text)" className={inputCls} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
          <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder="Optional SEO Title" className={inputCls} />
          <input value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} placeholder="Optional SEO Description" className={inputCls} />
        </div>
        <button
          type="button"
          className={btnGold}
          onClick={async () => {
            if (!title.trim()) return;
            await createBlogPost({ title, categorySlug, excerpt, bodyMarkdown: body, seoTitle, seoDescription: seoDesc });
            setTitle(''); setExcerpt(''); setBody(''); setSeoTitle(''); setSeoDesc('');
            setMsg('Draft blog post created.');
            await load();
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Save Draft
        </button>
      </div>

      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold">Articles ({posts.length})</h3>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {posts.length === 0 && <li className="py-3 text-[#64748B]">No blog articles created yet.</li>}
          {posts.map((p) => (
            <li key={p.id} className="py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{p.title} {p.deletedAt ? <span className="text-red-600">(Deleted)</span> : null}</p>
                  <p className="font-mono text-[11px] text-[#64748B]">/blog/{p.slug} · {p.categorySlug} · status: {p.status}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!p.deletedAt && p.status === 'draft' && (
                    <button type="button" className={btnOutline} onClick={async () => { await submitBlogForReview(p.id); setMsg('Submitted to Verification Centre.'); await load(); }}>
                      Submit Review
                    </button>
                  )}
                  {!p.deletedAt && p.status !== 'published' && (
                    <button type="button" className={btnOutline} onClick={async () => { await updateBlogPost(p.id, { status: 'published' }); setMsg('Published post.'); await load(); }}>
                      Publish
                    </button>
                  )}
                  {!p.deletedAt ? (
                    <button type="button" className={btnOutline} onClick={async () => { await deleteBlogPost(p.id); await load(); }}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  ) : (
                    <button type="button" className={btnOutline} onClick={async () => { await restoreBlogPost(p.id); await load(); }}>
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </button>
                  )}
                </div>
              </div>
              {!p.deletedAt && p.status === 'published' && (
                <SocialShareBar url={`https://shop.netoday.in/blog/${p.slug}`} caption={p.title} compact />
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export const AdminEmailAndCartPanel: React.FC = () => {
  const [overview, setOverview] = useState<EmailOverviewResponse | null>(null);
  const [carts, setCarts] = useState<Awaited<ReturnType<typeof fetchAbandonedCarts>> | null>(null);
  const [campTitle, setCampTitle] = useState('');
  const [campSubj, setCampSubj] = useState('');
  const [campBody, setCampBody] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ov, ct] = await Promise.all([fetchEmailOverview(), fetchAbandonedCarts()]);
    setOverview(ov);
    setCarts(ct);
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      {overview && !overview.provider.configured && (
        <div className="flex items-start gap-2 border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{overview.provider.statusMessage}</span>
        </div>
      )}
      {msg && <div className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs">{msg}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <div className={cardCls}><p className="text-[#64748B]">Active Subscribers</p><p className="text-xl font-bold font-mono">{overview?.stats.activeSubscribed ?? 0}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Unsubscribed</p><p className="text-xl font-bold font-mono">{overview?.stats.unsubscribed ?? 0}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Consent Events</p><p className="text-xl font-bold font-mono">{overview?.stats.consentEvents ?? 0}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Tracked Carts</p><p className="text-xl font-bold font-mono">{carts?.carts.length ?? 0}</p></div>
      </div>

      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><Mail className="h-5 w-5 text-[#D4AF37]" /> Create Email Campaign Draft</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
          <input value={campTitle} onChange={(e) => setCampTitle(e.target.value)} placeholder="Campaign name" className={inputCls} />
          <input value={campSubj} onChange={(e) => setCampSubj(e.target.value)} placeholder="Email subject" className={inputCls} />
        </div>
        <textarea rows={3} value={campBody} onChange={(e) => setCampBody(e.target.value)} placeholder="Plain text body with unsubscribe reminder" className={inputCls} />
        <button
          type="button"
          className={btnGold}
          onClick={async () => {
            if (!campTitle || !campSubj || !campBody) return;
            await createEmailCampaign({ title: campTitle, subject: campSubj, bodyText: campBody, audienceSegment: 'all_subscribed' });
            setCampTitle(''); setCampSubj(''); setCampBody('');
            setMsg('Email campaign draft saved.');
            await load();
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Save Draft
        </button>

        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {(overview?.campaigns || []).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold">{c.title}</p>
                <p className="font-mono text-[11px] text-[#64748B]">Status: {c.status} · Recipients: {c.recipientCount}</p>
              </div>
              <button
                type="button"
                className={btnOutline}
                onClick={async () => {
                  const res = await dispatchEmailCampaign(c.id);
                  setMsg(res.message || `Dispatch status: ${res.status}`);
                  await load();
                }}
              >
                <Send className="h-3.5 w-3.5" /> Send / Queue
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={`${cardCls} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-lg font-semibold">Consent-Aware Abandoned Cart Recovery (1h / 24h / 72h)</h3>
            <p className="text-xs text-[#64748B]">Automatically stops on purchase, expiry, unsubscribe, or missing consent.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={btnOutline}
              onClick={async () => {
                if (!carts) return;
                await saveAbandonedCartConfig({ isEnabled: !carts.config.isEnabled });
                await load();
              }}
            >
              {carts?.config.isEnabled ? 'Disable' : 'Enable'}
            </button>
            <button
              type="button"
              className={btnGold}
              onClick={async () => {
                const res = await runAbandonedCartReminders();
                setMsg(`Processed: ${res.processed}, Queued: ${res.queued}, Skipped: ${res.skipped}`);
                await load();
              }}
            >
              Run Reminder Check
            </button>
          </div>
        </div>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {(carts?.carts || []).length === 0 && <li className="py-2 text-[#64748B]">No abandoned carts tracked yet.</li>}
          {(carts?.carts || []).map((c) => (
            <li key={c.id} className="flex justify-between py-2 font-mono">
              <span>{c.emailMasked} · {fmtINR(c.totalPaise)}</span>
              <span>{c.status} · stage {c.reminderStage}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export const AdminReferralsAffiliatesPanel: React.FC = () => {
  const [refs, setRefs] = useState<Awaited<ReturnType<typeof fetchReferralsAdmin>> | null>(null);
  const [affs, setAffs] = useState<Awaited<ReturnType<typeof fetchAffiliatesAdmin>> | null>(null);
  const [camps, setCamps] = useState<MarketingCampaignRecord[]>([]);
  const [newCode, setNewCode] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [campTitle, setCampTitle] = useState('');
  const [campEnd, setCampEnd] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 16));
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [r, a, c] = await Promise.all([fetchReferralsAdmin(), fetchAffiliatesAdmin(), fetchPhase8Campaigns()]);
    setRefs(r); setAffs(a); setCamps(c.campaigns);
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      {msg && <div className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs">{msg}</div>}

      {/* Promotional Campaigns */}
      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold">Promotional Campaigns (Real Server Validity)</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <input value={campTitle} onChange={(e) => setCampTitle(e.target.value)} placeholder="Campaign title" className={inputCls} />
          <input type="datetime-local" value={campEnd} onChange={(e) => setCampEnd(e.target.value)} className={inputCls} />
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              if (!campTitle.trim()) return;
              await createPhase8Campaign({
                title: campTitle,
                campaignType: 'exam_season',
                description: 'Limited-period study pack offer.',
                bannerText: campTitle,
                ctaLabel: 'Browse Study Packs',
                ctaUrl: '/products',
                startsAt: new Date().toISOString(),
                endsAt: new Date(campEnd).toISOString(),
                isActive: true,
                showCountdown: true,
              });
              setCampTitle('');
              setMsg('Campaign created with verified server window.');
              await load();
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add Campaign
          </button>
        </div>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {camps.length === 0 && <li className="py-2 text-[#64748B]">No active promotional campaigns.</li>}
          {camps.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <span><strong>{c.title}</strong> · ends {new Date(c.endsAt).toLocaleString('en-IN')}</span>
              <button type="button" onClick={async () => { await deletePhase8Campaign(c.id); await load(); }} className="text-red-600 hover:underline">Delete</button>
            </li>
          ))}
        </ul>
      </div>

      {/* Referrals */}
      <div className={`${cardCls} space-y-3`}>
        <div className="flex items-center justify-between">
          <h3 className="font-editorial text-lg font-semibold flex items-center gap-2"><Users className="h-5 w-5 text-[#D4AF37]" /> Referral Programme</h3>
          <button
            type="button"
            className={btnOutline}
            onClick={async () => {
              if (!refs) return;
              await saveReferralConfig({ isEnabled: !refs.config.isEnabled });
              await load();
            }}
          >
            {refs?.config.isEnabled ? 'Disable' : 'Enable'}
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <input value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Code e.g. NETREF10" className={inputCls} />
          <input value={newOwner} onChange={(e) => setNewOwner(e.target.value)} placeholder="Owner email" className={inputCls} />
          <button
            type="button"
            className={btnGold}
            onClick={async () => {
              if (!newCode || !newOwner) return;
              await createReferralCode({
                code: newCode.toUpperCase(),
                ownerCustomerId: `cust-${Date.now()}`,
                ownerEmail: newOwner,
                rewardType: 'fixed_paise',
                rewardValue: 5000,
                minPurchasePaise: 19900,
                maxUses: 25,
              });
              setNewCode(''); setNewOwner('');
              setMsg('Referral code created.');
              await load();
            }}
          >
            Create Code
          </button>
        </div>
        <p className="text-[11px] text-[#64748B]">Self-referrals and duplicate order rewards are blocked server-side. Rewards issue only after verified payment.</p>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {(refs?.codes || []).map((rc) => (
            <li key={rc.id} className="flex justify-between py-2 font-mono">
              <span>{rc.code} ({rc.usedCount}/{rc.maxUses})</span>
              <span>min {fmtINR(rc.minPurchasePaise)}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Affiliates */}
      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold">Affiliate Management (Manual Payout Approval Only)</h3>
        <p className="text-xs text-[#64748B]">No automatic money transfers are performed. All payout requests remain pending manual approval.</p>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          {(affs?.affiliates || []).length === 0 && <li className="py-2 text-[#64748B]">No affiliate accounts yet.</li>}
          {(affs?.affiliates || []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><strong>{a.applicantName}</strong> ({a.trackingCode}) · {a.defaultCommissionPercent}% · {a.status}</span>
              <div className="flex gap-2">
                {a.status !== 'approved' && <button type="button" className={btnOutline} onClick={async () => { await updateAffiliateStatus(a.id, 'approved'); await load(); }}>Approve</button>}
                {a.status !== 'suspended' && <button type="button" className={btnOutline} onClick={async () => { await updateAffiliateStatus(a.id, 'suspended'); await load(); }}>Suspend</button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export const AdminGrowthAnalyticsPanel: React.FC = () => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<GrowthAnalyticsResponse | null>(null);

  useEffect(() => {
    void fetchGrowthAnalytics(days).then(setData);
  }, [days]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-editorial text-xl font-semibold flex items-center gap-2"><BarChart3 className="h-5 w-5 text-[#D4AF37]" /> Real Business &amp; Growth Analytics</h3>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="border border-[#0B132B]/20 bg-white px-3 py-1.5 text-xs dark:border-white/20 dark:bg-[#0E1833]">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 text-xs">
        <div className={cardCls}><p className="text-[#64748B]">Captured Revenue</p><p className="text-xl font-bold font-mono">{fmtINR(data?.realMetrics.revenuePaise ?? 0)}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Captured Orders</p><p className="text-xl font-bold font-mono">{data?.realMetrics.ordersCaptured ?? 0}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Active Subscribers</p><p className="text-xl font-bold font-mono">{data?.realMetrics.activeSubscribers ?? 0}</p></div>
        <div className={cardCls}><p className="text-[#64748B]">Published Blog Posts</p><p className="text-xl font-bold font-mono">{data?.realMetrics.publishedBlogPosts ?? 0}</p></div>
      </div>

      <div className={`${cardCls} space-y-2`}>
        <h4 className="text-sm font-semibold">External Search &amp; Visitor Metrics (Honest Status)</h4>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10">
          <li className="py-2 flex justify-between gap-3"><span>GSC Organic Clicks</span><span className="text-amber-700 dark:text-amber-300">Unavailable — {data?.externalMetrics.organicClicks.reason}</span></li>
          <li className="py-2 flex justify-between gap-3"><span>GSC Organic Impressions</span><span className="text-amber-700 dark:text-amber-300">Unavailable — {data?.externalMetrics.organicImpressions.reason}</span></li>
          <li className="py-2 flex justify-between gap-3"><span>External Visitor Traffic</span><span className="text-amber-700 dark:text-amber-300">Unavailable — {data?.externalMetrics.externalVisitorTraffic.reason}</span></li>
        </ul>
      </div>
    </div>
  );
};

export const AdminAutomationCentrePanel: React.FC = () => {
  const [rules, setRules] = useState<Awaited<ReturnType<typeof fetchAutomationCentre>>['rules']>([]);
  const [logs, setLogs] = useState<Awaited<ReturnType<typeof fetchAutomationCentre>>['logs']>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchAutomationCentre();
    setRules(res.rules);
    setLogs(res.logs);
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      {msg && <div className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs">{msg}</div>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {rules.map((r) => (
          <div key={r.id} className={`${cardCls} space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono text-[#8C6D14] dark:text-[#D4AF37] flex items-center gap-1"><Workflow className="h-3.5 w-3.5" /> {r.triggerEvent}</p>
                <h4 className="text-sm font-semibold">{r.name}</h4>
              </div>
              <button
                type="button"
                className={btnOutline}
                onClick={async () => {
                  await updateAutomationRule(r.id, { isEnabled: !r.isEnabled });
                  await load();
                }}
              >
                {r.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={r.testMode}
                  onChange={async (e) => {
                    await updateAutomationRule(r.id, { testMode: e.target.checked });
                    await load();
                  }}
                />
                <span>Test Mode (Safe dry run)</span>
              </label>
              <button
                type="button"
                className={btnGold}
                onClick={async () => {
                  const res = await runAutomationRule(r.id, r.testMode);
                  setMsg(res.deduplicated ? 'Skipped duplicate run within same minute.' : res.log.message);
                  await load();
                }}
              >
                <Play className="h-3.5 w-3.5" /> Run Now
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-editorial text-lg font-semibold">Execution History</h3>
        <ul className="divide-y divide-[#0B132B]/10 text-xs dark:divide-white/10 max-h-64 overflow-y-auto">
          {logs.length === 0 && <li className="py-2 text-[#64748B]">No automation runs recorded yet.</li>}
          {logs.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span><strong>{l.status}</strong> — {l.message}</span>
              <span className="font-mono text-[#64748B]">{new Date(l.createdAt).toLocaleString('en-IN')}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
