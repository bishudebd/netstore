import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import {
  bulkAdminProductAction,
  duplicateAdminProduct,
  fetchAdminCategories,
  fetchAdminProducts,
  fetchProductAnalytics,
  fetchProductVersions,
  performAdminProductAction,
  rollbackProductVersion,
  saveAdminProduct,
  uploadProductPdfWithProgress,
  importProductPdfFromLink,
} from '../lib/productApi';
import { requestAdminPdfPreviewUrl } from './AdminPdfSourcePanel';
import { hasPdfMagicBytes, hasZipMagicBytes, MAX_PDF_UPLOAD_BYTES } from '../shared/pdfSource';
import type {
  ExtendedCategoryRecord,
  ExtendedProductRecord,
  ProductAnalyticsSummary,
  ProductVersionRecord,
  SuspiciousActivityAlert,
} from '../shared/productCatalog';
import { AdminMediaLibrary } from './AdminMediaLibrary';

type EditorTab = 'general' | 'pricing' | 'files' | 'versions' | 'seo';

const STATUS_BADGES: Record<string, string> = {
  published: 'bg-emerald-600/10 text-emerald-700 border-emerald-600/25 dark:text-emerald-400',
  verified: 'bg-sky-600/10 text-sky-700 border-sky-600/25 dark:text-sky-400',
  pending_review: 'bg-[#D4AF37]/15 text-[#8C6D14] border-[#D4AF37]/40 dark:text-[#F9D978]',
  draft: 'bg-slate-500/10 text-slate-600 border-slate-400/30 dark:text-slate-300',
  correction_required: 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
  rejected: 'bg-rose-600/10 text-rose-700 border-rose-600/30 dark:text-rose-400',
  archived: 'bg-slate-500/15 text-slate-600 border-slate-400/30 dark:text-slate-400',
  unpublished: 'bg-slate-500/15 text-slate-600 border-slate-400/30 dark:text-slate-300',
};

function makeEmptyProduct(defaultCatId = 'cat-tripura-gk'): Partial<ExtendedProductRecord> {
  return {
    title: '',
    slug: '',
    categoryId: defaultCatId,
    shortDescription: '',
    fullDescription: '',
    regularPricePaise: 19900,
    discountedPricePaise: 9900,
    coverImage: '',
    galleryImages: [],
    examName: '',
    examYear: '2026',
    subject: '',
    language: 'English',
    author: 'NETDigital Editorial Desk',
    pages: 0,
    questionCount: undefined,
    fileFormat: 'PDF (A4 Print-Ready)',
    fileSize: 'Pending Upload',
    version: '1.0',
    downloadLimit: 5,
    accessDurationDays: 365,
    isFree: false,
    featured: false,
    bestseller: false,
    isBundle: false,
    visibility: 'public',
    tags: [],
    tableOfContents: [],
    samplePreviewNote: '',
    seoTitle: '',
    metaDescription: '',
    seoImage: '',
    verificationStatus: 'draft',
  };
}

export const AdminProductsManager: React.FC = () => {
  const { firebaseUser, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ExtendedProductRecord[]>([]);
  const [categories, setCategories] = useState<ExtendedCategoryRecord[]>([]);
  const [analytics, setAnalytics] = useState<ProductAnalyticsSummary | null>(null);
  const [alerts, setAlerts] = useState<SuspiciousActivityAlert[]>([]);
  const [requireVerification, setRequireVerification] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'price' | 'sales'>('updated');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>('general');
  const [editing, setEditing] = useState<ExtendedProductRecord | null>(null);
  const [form, setForm] = useState<Partial<ExtendedProductRecord>>(makeEmptyProduct());
  const [tagsInput, setTagsInput] = useState('');
  const [tocInput, setTocInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExtendedProductRecord | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<'cover' | 'seo' | 'gallery' | null>(null);

  // Version & PDF upload state
  const [versions, setVersions] = useState<ProductVersionRecord[]>([]);
  const [uploadKind, setUploadKind] = useState<'main_pdf' | 'sample_pdf'>('main_pdf');
  const [uploadVersion, setUploadVersion] = useState('1.1');
  const [changeNotes, setChangeNotes] = useState('');
  const [updateEligible, setUpdateEligible] = useState(true);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pdfMode, setPdfMode] = useState<'file'|'link'>('file');
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfName, setPdfName] = useState('');

  const loadAll = async () => {
    setLoading(true);
    const [pRes, cRes, aRes] = await Promise.all([
      fetchAdminProducts(firebaseUser, statusFilter),
      fetchAdminCategories(firebaseUser),
      fetchProductAnalytics(firebaseUser),
    ]);
    if (pRes.ok) {
      setProducts(pRes.products);
      setRequireVerification(pRes.requireVerificationBeforePublish);
    } else {
      notify(pRes.error || "Could not load products.", "error");
    }
    if (cRes.ok) setCategories(cRes.categories);
    if (aRes.ok && aRes.analytics) {
      setAnalytics(aRes.analytics);
      setAlerts(aRes.alerts);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadAll();
  }, [firebaseUser, statusFilter]);

  const sortedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = products.filter((p) => {
      if (statusFilter === 'trash' ? !p.deletedAt : Boolean(p.deletedAt)) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.examName || '').toLowerCase().includes(q)
      );
    });
    if (sortBy === 'title') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'price') list = [...list].sort((a, b) => b.discountedPricePaise - a.discountedPricePaise);
    else if (sortBy === 'sales') list = [...list].sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
    else list = [...list].sort((a, b) => (b.updatedAt || b.lastUpdated).localeCompare(a.updatedAt || a.lastUpdated));
    return list;
  }, [products, search, sortBy, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    const defaultCat = categories.find((c) => !c.deletedAt && c.status === 'active')?.id;
    if (!defaultCat) { notify('Create an active category before adding products.', 'error'); return; }
    setStatusFilter('all');
    setSearch('');
    setSelectedIds([]);
    setForm(makeEmptyProduct(defaultCat));
    setTagsInput('');
    setTocInput('');
    setVersions([]);
    setEditorTab('general');
    setPdfMode('file');setPdfUrl('');setPdfName('');setUploadVersion('1.0');
    setEditorOpen(true);
  };

  const openEdit = async (prod: ExtendedProductRecord, initialTab: EditorTab = 'general') => {
    setEditing(prod);
    setForm({ ...prod });
    setTagsInput((prod.tags || []).join(', '));
    setTocInput((prod.tableOfContents || []).join('\n'));
    setUploadVersion(prod.hasPdfAttached ? '' : prod.version || '1.0');
    setPdfMode('file');setPdfUrl('');setPdfName('');
    setChangeNotes('');
    setVersions([]);
    setEditorTab(initialTab);
    setEditorOpen(true);
    const vRes = await fetchProductVersions(firebaseUser, prod.id);
    if (vRes.ok) setVersions(vRes.versions);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading || actionBusy) return;
    const publishNow = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish';
    setSaving(true);
    try {
      const payload: Partial<ExtendedProductRecord> = {
        ...form,
        tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
        tableOfContents: tocInput.split('\n').map((t) => t.trim()).filter(Boolean),
      };
      const res = await saveAdminProduct(firebaseUser, payload, editing?.id);
      if (!res.ok || !res.product) {
        notify(res.error || 'Could not save product.', 'error');
        return;
      }
      let savedProduct = res.product;
      if (publishNow) {
        const published = await performAdminProductAction(firebaseUser, savedProduct.id, 'publish');
        if (published.ok && published.product) {
          savedProduct = published.product;
          notify('Product saved and published.', 'success');
        } else {
          notify('Product saved as draft. ' + (published.error || 'Could not publish.'), 'error');
        }
      } else {
        notify(editing ? 'Product saved as draft. Choose Publish when ready.' : 'Product created as draft. Attach the main file, then publish.', 'success');
      }
      setEditing(savedProduct);
      setForm(savedProduct);
      setProducts((prev) => [savedProduct, ...prev.filter((p) => p.id !== savedProduct.id)]);
      await Promise.all([loadAll(), refreshSiteConfig()]);
    } catch {
      notify('Could not confirm the operation. Refresh Products to check the saved status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePdfAttachment = async (file?: File | null) => {
    if(uploading||saving||actionBusy)return;
    if(!editing){notify('Save the product first before attaching PDF files.','info');return;}
    const link=pdfMode==='link';
    if(link&&!pdfUrl.trim()){notify('Please paste a PDF link.','error');return;}
    if(!link&&!file)return;
    const version=uploadVersion.trim()||(uploadKind==='sample_pdf'||!editing.hasPdfAttached?editing.version||'1.0':'');
    if(!version){notify('Enter a new version number for the replacement main PDF.','error');return;}
    if(!link&&file){
      if(file.size===0||file.size>MAX_PDF_UPLOAD_BYTES){notify('File must be 25 MB or smaller.','error');return;}
      const zip=uploadKind==='main_pdf' && /\.zip$/i.test(file.name);
      const magic=new Uint8Array(await file.slice(0,8).arrayBuffer());
      if(zip?!hasZipMagicBytes(magic):!hasPdfMagicBytes(magic)){notify(zip?'Selected file is not a valid ZIP archive.':'Selected file is not a valid PDF document.','error');return;}
    }
    setUploading(true);
    setUploadPct(link?null:0);
    const opts={kind:uploadKind,version,changeNotes,updateEligible,onProgress:(pct:number)=>setUploadPct(pct)};
    try{
      const res=link?await importProductPdfFromLink(firebaseUser,editing.id,pdfUrl,pdfName,opts):
        await uploadProductPdfWithProgress(firebaseUser,editing.id,file!,opts);
      if(!res.ok||!res.product){notify(res.error||'PDF attachment failed.','error');return;}
      notify(`${link?'Imported':'Uploaded'} ${uploadKind==='sample_pdf'?'free sample':'main file v'+version} (${res.file?.sizeLabel||'PDF'}). Product saved as draft; publish when ready.`,'success');
      setEditing(res.product);
      setForm(res.product);
      setPdfUrl('');setPdfName('');
      if(uploadKind==='main_pdf')setUploadVersion('');
      const vRes=await fetchProductVersions(firebaseUser,editing.id);
      if(vRes.ok)setVersions(vRes.versions);
      await Promise.all([loadAll(),refreshSiteConfig()]);
    }catch{notify('Could not confirm the PDF attachment. Refresh Products to check its status.','error');}
    finally{setUploading(false);setUploadPct(null);}
  };

  const handleRollback = async (ver: ProductVersionRecord) => {
    if (!editing) return;
    const res = await rollbackProductVersion(firebaseUser, editing.id, ver.id);
    if (!res.ok || !res.product) {
      notify(res.error || 'Rollback failed.', 'error');
      return;
    }
    notify(`Rolled back active edition to v${ver.version}.`, 'success');
    setEditing(res.product);
    setForm(res.product);
    const vRes = await fetchProductVersions(firebaseUser, editing.id);
    if (vRes.ok) setVersions(vRes.versions);
    await Promise.all([loadAll(), refreshSiteConfig()]);
  };

  const handleAction = async (
    prod: ExtendedProductRecord,
    action: 'archive' | 'delete' | 'restore' | 'publish' | 'unpublish' | 'toggle-featured' | 'submit-review'
  ) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const res = await performAdminProductAction(firebaseUser, prod.id, action);
      if (!res.ok) {
        notify(res.error || 'Action failed.', 'error');
        return;
      }
      if (action === 'delete' || action === 'restore') {
        setProducts((prev) => prev.filter((p) => p.id !== prod.id));
        setSelectedIds((prev) => prev.filter((id) => id !== prod.id));
        if (editing?.id === prod.id) {
          setEditing(null);
          setEditorOpen(false);
        }
        setDeleteTarget(null);
      }
      notify(action === 'delete' ? 'Product moved to Trash. You can restore it later.' : action === 'restore' ? 'Product restored as draft.' : action === 'publish' ? 'Product published successfully.' : action === 'unpublish' ? 'Product unpublished.' : `Updated "${prod.title}".`, 'success');
      await Promise.all([loadAll(), refreshSiteConfig()]);
    } catch {
      notify('Could not complete the request. Please refresh and check the product status.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDuplicate = async (prod: ExtendedProductRecord) => {
    const res = await duplicateAdminProduct(firebaseUser, prod.id);
    if (!res.ok) {
      notify(res.error || 'Duplicate failed.', 'error');
      return;
    }
    notify(`Created draft copy of "${prod.title}".`, 'success');
    await Promise.all([loadAll(), refreshSiteConfig()]);
  };

  const handleBulk = async (action: 'publish' | 'unpublish' | 'archive' | 'delete' | 'restore' | 'feature') => {
    if (selectedIds.length === 0) return;
    const res = await bulkAdminProductAction(firebaseUser, selectedIds, action);
    if (!res.ok) {
      notify(res.error || 'Bulk operation failed.', 'error');
      return;
    }
    notify(`Bulk ${action} completed (${res.updatedCount} product(s)).`, 'success');
    setSelectedIds([]);
    await Promise.all([loadAll(), refreshSiteConfig()]);
  };

  const handlePreviewPdf = async (prodId: string) => {
    const res = await requestAdminPdfPreviewUrl(firebaseUser, prodId);
    if (!res.ok || !res.downloadUrl) {
      notify(res.error || 'Could not generate preview link.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = res.downloadUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-5">
      {/* Analytics KPI Strip */}
      {analytics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {[
            { label: 'Total Products', value: analytics.totalProducts },
            { label: 'Published', value: analytics.publishedProducts },
            { label: 'Pending Review', value: analytics.pendingVerification },
            { label: 'Product Views', value: analytics.totalViews },
            { label: 'Downloads', value: analytics.totalDownloads },
            { label: 'Alerts', value: analytics.suspiciousAlertsCount, warn: analytics.suspiciousAlertsCount > 0 },
          ].map((k) => (
            <div key={k.label} className="border border-[#0B132B]/10 bg-white p-3.5 dark:border-white/10 dark:bg-[#0E1833]">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">{k.label}</p>
              <p className={`font-editorial mt-1 text-2xl font-bold tabular-nums ${k.warn ? 'text-rose-600' : 'text-[#0B132B] dark:text-[#FAF9F6]'}`}>
                {k.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {alerts.length > 0 && (
        <div className="flex items-start gap-2.5 border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>{alerts.length} suspicious download burst(s)</strong> flagged in audit logs. Inspect Downloads &amp; Audit Logs to verify account activity.
          </p>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full flex-1 sm:min-w-[220px] sm:basis-auto">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, ID, slug, exam..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] py-2 pl-8 pr-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setSelectedIds([]); }}
            className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
          >
            <option value="all">All Active</option>
            <option value="published">Published</option>
            <option value="pending_review">Pending Review</option>
            <option value="verified">Verified</option>
            <option value="draft">Draft</option>
            <option value="correction_required">Correction Required</option>
            <option value="archived">Archived</option>
            <option value="trash">Trash</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
          >
            <option value="updated">Sort: Recently Updated</option>
            <option value="title">Sort: Title A–Z</option>
            <option value="price">Sort: Price High–Low</option>
            <option value="sales">Sort: Bestsellers</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Bulk Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2.5 text-xs">
          <span className="font-semibold">{selectedIds.length} selected:</span>
          {(['feature', 'unpublish', 'archive', 'delete', 'restore'] as const).map((act) => (
            <button
              key={act}
              type="button"
              onClick={() => handleBulk(act)}
              className="border border-[#0B132B]/20 bg-white px-2.5 py-1 font-medium capitalize hover:border-[#D4AF37] dark:bg-[#0E1833] cursor-pointer"
            >
              {act}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="ml-auto text-[#64748B] hover:underline cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Responsive product list: essential actions stay visible at every screen width. */}
      <div className="border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-xs text-[#64748B]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading products...</span>
          </div>
        ) : sortedProducts.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#64748B]">
            {statusFilter === 'trash' ? 'Trash is empty.' : 'No products match the current filter.'}
          </div>
        ) : (
          <>
            <label className="flex items-center gap-2 border-b border-[#0B132B]/10 px-4 py-3 text-xs font-medium text-[#64748B] dark:border-white/10">
              <input
                type="checkbox"
                checked={sortedProducts.every((p) => selectedIds.includes(p.id))}
                onChange={(e) => setSelectedIds(e.target.checked ? sortedProducts.map((p) => p.id) : [])}
              />
              Select all ({sortedProducts.length})
            </label>
            <div className="divide-y divide-[#0B132B]/10 dark:divide-white/10">
              {sortedProducts.map((p) => {
                const wf = p.verificationStatus || (p.status === 'published' ? 'published' : 'draft');
                const secondary = 'inline-flex min-h-9 items-center gap-1.5 rounded border border-[#0B132B]/10 px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:border-[#D4AF37] hover:text-[#0B132B] disabled:opacity-50 dark:border-white/15 dark:text-[#94A3B8] dark:hover:text-white cursor-pointer';
                return (
                  <article key={p.id} className="min-w-0 space-y-3 p-3 sm:p-4">
                    <div className="grid min-w-0 grid-cols-2 gap-3 text-xs lg:grid-cols-[minmax(0,1fr)_6.5rem_9rem_7rem] lg:items-center">
                      <div className="col-span-2 flex min-w-0 items-start gap-2.5 lg:col-span-1">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.title}`}
                          checked={selectedIds.includes(p.id)}
                          onChange={() => toggleSelect(p.id)}
                          className="mt-3 shrink-0"
                        />
                        {p.coverImage ? (
                          <img src={p.coverImage} alt="" className="h-14 w-11 shrink-0 rounded object-cover" />
                        ) : (
                          <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded bg-[#071426] text-[10px] font-bold text-[#F9D978]">PDF</div>
                        )}
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{p.title}</p>
                          <p className="break-all font-mono text-[10px] text-[#64748B]">{p.id} · /{p.slug}</p>
                        </div>
                      </div>
                      <div className="tabular-nums">
                        <p className="mb-1 text-[10px] font-medium text-[#64748B]">Price</p>
                        {p.isFree ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">FREE</span>
                        ) : (
                          <>
                            <span className="font-semibold">{formatINR(p.discountedPricePaise)}</span>
                            {p.discountedPricePaise < p.regularPricePaise && (
                              <span className="ml-1.5 text-[10px] text-[#64748B] line-through">{formatINR(p.regularPricePaise)}</span>
                            )}
                          </>
                        )}
                      </div>
                      <div>
                        <p className="mb-1 text-[10px] font-medium text-[#64748B]">Files / Version</p>
                        <p className="font-medium">v{p.version} · {p.fileSize}</p>
                        <p className="text-[10px] text-[#64748B]">{p.hasPdfAttached ? 'File attached' : 'No file'}{p.hasSampleAttached ? ' · Sample ✓' : ''}</p>
                      </div>
                      <div className="col-span-2 lg:col-span-1">
                        <p className="mb-1 text-[10px] font-medium text-[#64748B]">Status</p>
                        <span className={`inline-block break-words border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGES[wf] || STATUS_BADGES.draft}`}>
                          {p.deletedAt ? 'In Trash' : wf.replaceAll('_', ' ')}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {p.deletedAt ? (
                        <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'restore')}
                          className="inline-flex min-h-10 items-center gap-2 rounded border border-emerald-600/35 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-950 cursor-pointer">
                          <RotateCcw className="h-4 w-4" /> Restore
                        </button>
                      ) : (
                        <>
                          <button type="button" disabled={actionBusy} onClick={() => openEdit(p)}
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded bg-[#0B132B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B] sm:flex-none cursor-pointer">
                            <Edit3 className="h-4 w-4" /> Edit
                          </button>
                          <button type="button" disabled={actionBusy} onClick={() => setDeleteTarget(p)}
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded border border-rose-600/40 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950 cursor-pointer sm:flex-none">
                            <Trash2 className="h-4 w-4" /> Delete
                          </button>
                          <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                            <button type="button" disabled={actionBusy} onClick={() => openEdit(p, 'files')} className={secondary}>
                              <FileText className="h-3.5 w-3.5" /> Files &amp; Sample
                            </button>
                            <button type="button" disabled={actionBusy} onClick={() => handleDuplicate(p)} className={secondary}>
                              <Copy className="h-3.5 w-3.5" /> Duplicate
                            </button>
                            <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'toggle-featured')} className={secondary} aria-pressed={p.featured}>
                              <Star className={`h-3.5 w-3.5 ${p.featured ? 'text-[#D4AF37]' : ''}`} fill={p.featured ? 'currentColor' : 'none'} /> {p.featured ? 'Featured' : 'Feature'}
                            </button>
                            {requireVerification && wf === 'draft' && (
                              <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'submit-review')} className={secondary}>
                                <Send className="h-3.5 w-3.5" /> Submit for Review
                              </button>
                            )}
                            {wf !== 'published' && (!requireVerification || wf === 'verified') && (
                              <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'publish')} className={secondary}>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Publish
                              </button>
                            )}
                            {p.status === 'published' && (
                              <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'unpublish')} className={secondary}>
                                <Archive className="h-3.5 w-3.5" /> Unpublish
                              </button>
                            )}
                            {p.status === 'published' && (
                              <a href={`/product/${p.slug}`} target="_blank" rel="noopener noreferrer" className={secondary}>
                                <Eye className="h-3.5 w-3.5" /> View
                              </a>
                            )}
                            <button type="button" disabled={actionBusy} onClick={() => handleAction(p, 'archive')} className={secondary}>
                              <Archive className="h-3.5 w-3.5" /> Archive
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      <p className="text-[11px] text-[#64748B]">
        {requireVerification
          ? 'Products must be approved in the Verification Centre before publishing.'
          : 'Attach the main file and choose Publish to publish directly as Super Admin.'}
      </p>

      {/* Professional Tabbed Product Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071426]/75 p-3 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden border border-[#D4AF37]/40 bg-white shadow-2xl dark:bg-[#0E1833]">
            <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
              <div>
                <h3 className="font-editorial text-lg font-bold">
                  {editing ? `Edit: ${editing.title}` : 'New Digital Product'}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {editing ? `ID: ${editing.id} · v${editing.version}` : 'Save product details first to attach private PDFs and versions.'}
                </p>
              </div>
              <button type="button" disabled={uploading} onClick={() => setEditorOpen(false)} className="p-1.5 text-[#64748B] hover:text-[#0B132B] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto border-b border-[#0B132B]/10 bg-[#FAF9F6] px-4 py-2 dark:border-white/10 dark:bg-[#071426]/50">
              {([
                ['general', 'General & Exam'],
                ['pricing', 'Pricing & Access'],
                ['files', 'Files & Sample'],
                ['versions', `Versions (${versions.length})`],
                ['seo', 'SEO & Visibility'],
              ] as [EditorTab, string][]).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEditorTab(id)}
                  className={`whitespace-nowrap px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    editorTab === id
                      ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                      : 'text-[#64748B] hover:text-[#0B132B] dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {editorTab === 'general' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Product Title *</label>
                    <input
                      required
                      value={form.title || ''}
                      onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">URL Slug</label>
                    <input
                      value={form.slug || ''}
                      onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                      placeholder="auto-from-title"
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 font-mono dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Category</label>
                    <select
                      value={form.categoryId || ''}
                      onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    >
                      {categories.filter((c) => !c.deletedAt && c.status === 'active').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parentId ? '↳ ' : ''}{c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Examination Name</label>
                    <input
                      value={form.examName || ''}
                      onChange={(e) => setForm((p) => ({ ...p, examName: e.target.value }))}
                      placeholder="e.g. TPSC Combined / JRBT"
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block font-medium">Exam Year</label>
                      <input
                        value={form.examYear || ''}
                        onChange={(e) => setForm((p) => ({ ...p, examYear: e.target.value }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Language</label>
                      <input
                        value={form.language || ''}
                        onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Subject</label>
                    <input
                      value={form.subject || ''}
                      onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Author / Publisher</label>
                    <input
                      value={form.author || ''}
                      onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                    <div>
                      <label className="mb-1 block font-medium">Pages</label>
                      <input
                        type="number"
                        min={0}
                        value={form.pages ?? 0}
                        onChange={(e) => setForm((p) => ({ ...p, pages: Number(e.target.value) }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Questions</label>
                      <input
                        type="number"
                        min={0}
                        value={form.questionCount ?? ''}
                        onChange={(e) => setForm((p) => ({ ...p, questionCount: e.target.value ? Number(e.target.value) : undefined }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Format</label>
                      <input
                        value={form.fileFormat || ''}
                        onChange={(e) => setForm((p) => ({ ...p, fileFormat: e.target.value }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Cover Image URL</label>
                    <div className="flex gap-1.5">
                      <input
                        value={form.coverImage || ''}
                        onChange={(e) => setForm((p) => ({ ...p, coverImage: e.target.value }))}
                        placeholder="/api/media/... or https://..."
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('cover')}
                        className="shrink-0 border border-[#0B132B]/20 px-3 py-2 hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Short Description</label>
                    <textarea
                      rows={2}
                      value={form.shortDescription || ''}
                      onChange={(e) => setForm((p) => ({ ...p, shortDescription: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Full Description</label>
                    <textarea
                      rows={4}
                      value={form.fullDescription || ''}
                      onChange={(e) => setForm((p) => ({ ...p, fullDescription: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Tags (comma-separated)</label>
                    <input
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="Tripura GK, TPSC, 2026"
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-medium">Table of Contents (one chapter per line)</label>
                    <textarea
                      rows={3}
                      value={tocInput}
                      onChange={(e) => setTocInput(e.target.value)}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                </div>
              )}

              {editorTab === 'pricing' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 sm:col-span-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isFree)}
                      onChange={(e) => setForm((p) => ({ ...p, isFree: e.target.checked }))}
                    />
                    <span className="font-semibold">Free Resource (₹0 access)</span>
                  </label>
                  <div>
                    <label className="mb-1 block font-medium">Regular Price (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={Boolean(form.isFree)}
                      value={Math.round((form.regularPricePaise || 0) / 100)}
                      onChange={(e) => setForm((p) => ({ ...p, regularPricePaise: Math.max(0, Number(e.target.value)) * 100 }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Sale Price (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={Boolean(form.isFree)}
                      value={Math.round((form.discountedPricePaise || 0) / 100)}
                      onChange={(e) => setForm((p) => ({ ...p, discountedPricePaise: Math.max(0, Number(e.target.value)) * 100 }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Sale Start Date</label>
                    <input
                      type="datetime-local"
                      value={form.saleStartAt ? form.saleStartAt.slice(0, 16) : ''}
                      onChange={(e) => setForm((p) => ({ ...p, saleStartAt: e.target.value ? new Date(e.target.value).toISOString() : undefined }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Sale End Date</label>
                    <input
                      type="datetime-local"
                      value={form.saleEndAt ? form.saleEndAt.slice(0, 16) : ''}
                      onChange={(e) => setForm((p) => ({ ...p, saleEndAt: e.target.value ? new Date(e.target.value).toISOString() : undefined }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Download Limit per Order</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={form.downloadLimit ?? 5}
                      onChange={(e) => setForm((p) => ({ ...p, downloadLimit: Number(e.target.value) }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Access Validity (Days)</label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={form.accessDurationDays ?? 365}
                      onChange={(e) => setForm((p) => ({ ...p, accessDurationDays: Number(e.target.value) }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 sm:col-span-2 pt-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.featured)} onChange={(e) => setForm((p) => ({ ...p, featured: e.target.checked }))} />
                      <span>Featured</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.bestseller)} onChange={(e) => setForm((p) => ({ ...p, bestseller: e.target.checked }))} />
                      <span>Bestseller Badge</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.isBundle)} onChange={(e) => setForm((p) => ({ ...p, isBundle: e.target.checked }))} />
                      <span>Bundle Package</span>
                    </label>
                  </div>
                </div>
              )}

              {editorTab === 'files' && (
                <div className="space-y-4">
                  {!editing ? (
                    <div className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-4">
                      Save the product details first, then use Upload PDF / ZIP or Paste PDF Link. The live first-page sample is automatically derived from the main PDF.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="border border-[#0B132B]/10 p-3 dark:border-white/10">
                          <p className="font-semibold">Main Paid File (PDF / ZIP)</p>
                          <p className="mt-1 text-[#64748B]">
                            {editing.hasPdfAttached ? `${editing.pdfFileName || 'Attached'} · ${editing.fileSize}` : 'No file uploaded yet'}
                          </p>
                          <button
                            type="button"
                            onClick={() => handlePreviewPdf(editing.id)}
                            className="mt-2 inline-flex items-center gap-1 font-semibold text-[#8C6D14] hover:underline cursor-pointer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Open 5-min Admin Preview</span>
                          </button>
                        </div>
                        <div className="border border-[#0B132B]/10 p-3 dark:border-white/10">
                          <p className="font-semibold">Free Sample PDF · Page 1</p>
                          <p className="mt-1 text-[#64748B]">
                            {/\.zip$/i.test(editing.pdfFileName||'') ? 'PDF preview not available for ZIP archives.' : IS_PRODUCTION_STORE ? (editing.hasPdfAttached ? 'Automatically generated from the current original PDF (one page only)' : 'Upload the main PDF to enable a first-page preview') : (editing.hasSampleAttached ? `${editing.sampleFileName} · ${editing.sampleSizeLabel}` : 'Sample not yet attached')}
                          </p>
                          {!/\.zip$/i.test(editing.pdfFileName||'') && <a
                            href={`/api/products/${encodeURIComponent(editing.id)}/sample`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Open Public Sample</span>
                          </a>}
                        </div>
                      </div>

                      <div className="space-y-3 border border-dashed border-[#0B132B]/25 bg-[#FAF9F6] p-4 dark:border-white/20 dark:bg-[#0B132B]/40">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block font-medium">File Slot</label>
                            <select
                              value={uploadKind}
                              disabled={uploading}
                              onChange={(e) => setUploadKind(e.target.value as 'main_pdf' | 'sample_pdf')}
                              className="w-full border border-[#0B132B]/20 bg-white px-3 py-2 dark:border-white/20 dark:bg-[#0E1833]"
                            >
                              <option value="main_pdf">Main Private Paid File (PDF / ZIP)</option>
                              {!IS_PRODUCTION_STORE && <option value="sample_pdf">Public Free Sample PDF</option>}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-medium">Version Number</label>
                            <input
                              value={uploadVersion}
                              disabled={uploading}
                              onChange={(e) => setUploadVersion(e.target.value)}
                              placeholder={editing.hasPdfAttached?"Enter new version (e.g. 1.1)":"1.0"}
                              className="w-full border border-[#0B132B]/20 bg-white px-3 py-2 font-mono dark:border-white/20 dark:bg-[#0E1833]"
                            />
                          </div>
                        </div>
                        {uploadKind === 'main_pdf' && (
                          <>
                            <input
                              value={changeNotes}
                              onChange={(e) => setChangeNotes(e.target.value)}
                              placeholder="Change notes (e.g. Updated 2026 budget statistics & corrected Q14)"
                              className="w-full border border-[#0B132B]/20 bg-white px-3 py-2 dark:border-white/20 dark:bg-[#0E1833]"
                            />
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={updateEligible}
                                onChange={(e) => setUpdateEligible(e.target.checked)}
                              />
                              <span>Notify existing customers that an updated edition is available</span>
                            </label>
                          </>
                        )}
                        <div className="flex flex-wrap gap-2" role="group" aria-label="PDF source">
                          {([{id:'file',label:'Upload PDF / ZIP',icon:Upload},{id:'link',label:'Paste PDF Link',icon:Link2}] as const).map(mode=>(
                            <button key={mode.id} type="button" disabled={uploading} onClick={()=>setPdfMode(mode.id)}
                              aria-pressed={pdfMode===mode.id}
                              className={`inline-flex min-h-10 items-center gap-2 rounded border px-3 py-2 font-semibold disabled:opacity-50 ${pdfMode===mode.id?'border-[#D4AF37] bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]':'border-[#0B132B]/20 bg-white dark:border-white/20 dark:bg-[#0E1833]'}`}>
                              <mode.icon className="h-4 w-4" />{mode.label}
                            </button>
                          ))}
                        </div>
                        {pdfMode==='file'?(
                          <label className="inline-flex items-center gap-2 bg-[#0B132B] px-4 py-2 font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer">
                            <Upload className="h-3.5 w-3.5" />
                            <span>{uploading?`Uploading ${uploadPct??0}%...`:'Choose PDF or ZIP (max 25 MB)'}</span>
                            <input type="file" accept={uploadKind==='main_pdf'?'.pdf,.zip,application/pdf,application/zip,application/x-zip-compressed':'.pdf,application/pdf'} disabled={uploading} className="sr-only"
                              onChange={e=>{void handlePdfAttachment(e.target.files?.[0]||null);e.target.value='';}} />
                          </label>
                        ):(
                          <div className="space-y-3">
                            <div>
                              <label htmlFor="product-pdf-url" className="mb-1 block font-medium">PDF file link</label>
                              <input id="product-pdf-url" type="text" inputMode="url" autoComplete="off" value={pdfUrl} disabled={uploading}
                                onChange={e=>setPdfUrl(e.target.value)} placeholder="https://drive.google.com/file/d/…/view"
                                className="w-full min-w-0 border border-[#0B132B]/20 bg-white px-3 py-2 dark:border-white/20 dark:bg-[#0E1833]" />
                            </div>
                            <div>
                              <label htmlFor="product-pdf-name" className="mb-1 block font-medium">File name (optional)</label>
                              <input id="product-pdf-name" type="text" value={pdfName} disabled={uploading} onChange={e=>setPdfName(e.target.value)}
                                placeholder="study-guide.pdf" maxLength={120}
                                className="w-full border border-[#0B132B]/20 bg-white px-3 py-2 dark:border-white/20 dark:bg-[#0E1833]" />
                            </div>
                            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">Google Drive and Dropbox shared PDF links work when publicly downloadable. Other direct HTTPS links must permit browser downloads. Maximum 25 MB. The imported copy is stored privately; the source link is not shown to customers.</p>
                            <button type="button" disabled={uploading||!pdfUrl.trim()} onClick={()=>void handlePdfAttachment()}
                              className="inline-flex min-h-10 items-center gap-2 bg-[#0B132B] px-4 py-2 font-semibold text-white disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]">
                              {uploading?<Loader2 className="h-4 w-4 animate-spin"/>:<Link2 className="h-4 w-4"/>}
                              {uploading?'Importing PDF…':'Import & Attach PDF'}
                            </button>
                          </div>
                        )}
                        <p className="text-xs text-[#64748B]">Attaching a file saves this product as a draft. Select Publish when ready.</p>
                        {uploadPct !== null && (
                          <div className="h-2 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                            <div className="h-full bg-[#D4AF37] transition-all" style={{ width: `${uploadPct}%` }} />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {editorTab === 'versions' && (
                <div className="space-y-3">
                  {versions.length === 0 ? (
                    <p className="text-[#64748B]">No uploaded edition versions recorded yet.</p>
                  ) : (
                    versions.map((v) => (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 p-3 dark:border-white/10">
                        <div>
                          <p className="font-semibold">
                            <History className="mr-1 inline h-3.5 w-3.5 text-[#D4AF37]" />
                            v{v.version} — {v.fileName} ({v.sizeLabel})
                            {v.isCurrent && <span className="ml-2 text-emerald-700 dark:text-emerald-400">Active</span>}
                          </p>
                          <p className="text-[11px] text-[#64748B]">{v.changeNotes}</p>
                          <p className="font-mono text-[10px] text-[#94A3B8]">
                            {v.releaseDate.slice(0, 10)} · {v.uploadedBy}
                          </p>
                        </div>
                        {!v.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleRollback(v)}
                            className="border border-[#0B132B]/20 px-3 py-1.5 font-semibold hover:border-[#D4AF37] cursor-pointer"
                          >
                            Rollback to v{v.version}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {editorTab === 'seo' && (
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">SEO Title</label>
                    <input
                      value={form.seoTitle || ''}
                      onChange={(e) => setForm((p) => ({ ...p, seoTitle: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Meta Description</label>
                    <textarea
                      rows={3}
                      value={form.metaDescription || ''}
                      onChange={(e) => setForm((p) => ({ ...p, metaDescription: e.target.value }))}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Social Sharing Image (OG Image URL)</label>
                    <div className="flex gap-1.5">
                      <input
                        value={form.seoImage || ''}
                        onChange={(e) => setForm((p) => ({ ...p, seoImage: e.target.value }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('seo')}
                        className="shrink-0 border border-[#0B132B]/20 px-3 py-2 hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium">Visibility</label>
                      <select
                        value={form.visibility || 'public'}
                        onChange={(e) => setForm((p) => ({ ...p, visibility: e.target.value as 'public' | 'hidden' | 'unlisted' }))}
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      >
                        <option value="public">Public Storefront</option>
                        <option value="unlisted">Unlisted (Direct URL only)</option>
                        <option value="hidden">Hidden</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Scheduled Publish</label>
                      <input
                        type="datetime-local"
                        value={form.scheduledPublishAt ? new Date(Date.parse(form.scheduledPublishAt) - new Date(form.scheduledPublishAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            scheduledPublishAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                          }))
                        }
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 dark:border-white/20 dark:bg-[#0B132B]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
                {editing && (
                  <button
                    type="button"
                    disabled={saving || uploading || actionBusy}
                    onClick={() => setDeleteTarget(editing)}
                    className="mr-auto inline-flex items-center gap-1.5 rounded border border-rose-600/40 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" /> Delete Product
                  </button>
                )}
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setEditorOpen(false)}
                  className="border border-[#0B132B]/20 px-4 py-2 font-semibold dark:border-white/20 cursor-pointer"
                >
                  {editing ? 'Back to Products' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading || actionBusy}
                  className="inline-flex items-center gap-1.5 bg-[#0B132B] px-5 py-2 font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editing ? 'Save Changes' : 'Create Product'}</span>
                </button>
                {!requireVerification && editing?.hasPdfAttached && (
                  <button type="submit" value="publish" disabled={saving || uploading || actionBusy}
                    className="inline-flex items-center gap-1.5 rounded bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer">
                    <CheckCircle2 className="h-4 w-4" /> Save &amp; Publish
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#071426]/80 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-product-title" className="w-full max-w-md rounded-lg border border-rose-600/30 bg-white p-5 shadow-xl dark:bg-[#0E1833]">
            <h3 id="delete-product-title" className="flex items-center gap-2 text-base font-bold">
              <Trash2 className="h-5 w-5 text-rose-600" /> Delete product?
            </h3>
            <p className="mt-3 break-words text-sm font-semibold">{deleteTarget.title}</p>
            <p className="mt-2 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              This product will be moved to Trash and removed from the storefront. You can restore it as a draft from the Trash filter. Existing files and purchase records are retained.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus disabled={actionBusy} onClick={() => setDeleteTarget(null)}
                className="rounded border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/20 cursor-pointer">Cancel</button>
              <button type="button" disabled={actionBusy} onClick={() => handleAction(deleteTarget, 'delete')}
                className="inline-flex items-center gap-2 rounded bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer">
                {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

      {mediaTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#071426]/80 p-4">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto border border-[#D4AF37]/40 bg-white p-5 dark:bg-[#0E1833]">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold">Select Image from Media Library</h4>
              <button type="button" onClick={() => setMediaTarget(null)} className="p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <AdminMediaLibrary
              onSelect={(item) => {
                if (mediaTarget === 'cover') setForm((p) => ({ ...p, coverImage: item.url }));
                else if (mediaTarget === 'seo') setForm((p) => ({ ...p, seoImage: item.url }));
                setMediaTarget(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
