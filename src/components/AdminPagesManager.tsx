import React, { useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FileText,
  Home,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  duplicateCmsPage,
  fetchCmsPages,
  saveCmsPage,
  setCmsPageAction,
} from '../lib/adminApi';
import {
  COMPONENT_CATALOG,
  createCmsBlock,
  sanitizeSlug,
  type CmsBlockSection,
  type CmsComponentType,
  type CmsPageRecord,
  type CmsPageStatus,
} from '../shared/cmsBuilder';

const STATUS_BADGE: Record<CmsPageStatus, string> = {
  published: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  verified: 'border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400',
  scheduled: 'border-purple-600/30 bg-purple-600/10 text-purple-700 dark:text-purple-400',
  draft: 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#8C6D14] dark:text-[#F9D978]',
  archived: 'border-slate-400/40 bg-slate-400/10 text-slate-600 dark:text-slate-300',
  trashed: 'border-rose-600/30 bg-rose-600/10 text-rose-700 dark:text-rose-400',
};

export const AdminPagesManager: React.FC = () => {
  const { firebaseUser, notify } = useStore();
  const [loading, setLoading] = useState(true);
  const [pages, setPages] = useState<CmsPageRecord[]>([]);
  const [filter, setFilter] = useState<'active' | 'trashed'>('active');
  const [editing, setEditing] = useState<Partial<CmsPageRecord> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newBlockType, setNewBlockType] = useState<CmsComponentType>('text_block');

  useEffect(() => {
    let active = true;
    fetchCmsPages(firebaseUser)
      .then((res) => {
        if (!active) return;
        if (res.ok) setPages(res.pages);
        else notify(res.error || 'Could not load CMS pages.', 'error');
      })
      .catch(() => notify('Unable to connect to Pages Manager.', 'error'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser, notify]);

  const startNew = () => {
    setIsNew(true);
    setEditing({
      title: '',
      slug: '',
      summary: '',
      status: 'draft',
      seoTitle: '',
      metaDescription: '',
      sections: [createCmsBlock('text_block')],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const res = await saveCmsPage(firebaseUser, editing, isNew).catch(() => ({ok:false,error:"Network error. Please retry.",pages:undefined}));
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save page.', 'error');
      return;
    }
    if (res.pages) setPages(res.pages);
    setEditing(null);
    notify(isNew ? 'Custom page created.' : 'Page updated.', 'success');
  };

  const handleAction = async (id: string, action: 'publish' | 'unpublish' | 'trash' | 'restore' | 'set-homepage') => {
    if (action === "trash" && !window.confirm("Move this page to trash? It will no longer be public.")) return;
    const res = await setCmsPageAction(firebaseUser, id, action).catch(() => ({ok:false,error:"Network error. Please retry.",pages:undefined}));
    if (!res.ok) {
      notify(res.error || 'Action failed.', 'error');
      return;
    }
    if (res.pages) setPages(res.pages);
    notify(`Page updated (${action}).`, 'success');
  };

  const handleDuplicate = async (id: string) => {
    const res = await duplicateCmsPage(firebaseUser, id).catch(() => ({ok:false,error:"Network error. Please retry.",pages:undefined}));
    if (!res.ok) {
      notify(res.error || 'Duplicate failed.', 'error');
      return;
    }
    if (res.pages) setPages(res.pages);
    notify('Page duplicated as draft.', 'success');
  };

  const visiblePages = pages.filter((p) =>
    filter === 'trashed' ? p.status === 'trashed' : p.status !== 'trashed'
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading Pages Manager...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <FileText className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h2 className="font-editorial text-lg font-semibold">Dynamic Pages Manager</h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Edit existing information and policy pages, create custom pages, and publish directly. Checkout, login, account and other system routes are protected.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <Plus className="h-4 w-4" />
          <span>Create Page</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-center gap-3"><Home className="h-5 w-5 text-[#D4AF37]" /><div><h3 className="font-semibold">Homepage</h3><p className="text-xs text-[#64748B]">/ · Customize layout, banners and sections</p></div></div>
        <a className="border border-[#D4AF37] px-4 py-2 text-xs font-semibold" href="/admin/website-builder">Customize Homepage</a>
      </div>
      {/* Filter */}
      <div className="flex gap-2">
        {(['active', 'trashed'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`min-h-[38px] border px-4 text-xs font-semibold capitalize ${
              filter === tab
                ? 'border-[#0B132B] bg-[#0B132B] text-white dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'border-[#0B132B]/15 bg-white dark:border-white/15 dark:bg-[#0E1833]'
            }`}
          >
            {tab} ({pages.filter((p) => (tab === 'trashed' ? p.status === 'trashed' : p.status !== 'trashed')).length})
          </button>
        ))}
      </div>

      {/* Inline Editor Form */}
      {editing && (
        <form onSubmit={handleSave} className="space-y-4 border border-[#D4AF37]/50 bg-white p-6 dark:bg-[#0E1833]">
          <div className="flex items-center justify-between border-b border-[#0B132B]/10 pb-3 dark:border-white/10">
            <h3 className="font-editorial text-lg font-semibold">
              {isNew ? 'New Custom Page' : `Edit Page: ${editing.title}`}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-[#64748B]">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">Page Title</label>
              <input
                type="text"
                required
                value={editing.title || ''}
                onChange={(e) => {
                  const title = e.target.value;
                  setEditing((prev) => ({
                    ...prev,
                    title,
                    slug: isNew ? sanitizeSlug(title) : prev?.slug,
                  }));
                }}
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">Custom URL Slug</label>
              <div className="flex items-center border border-[#0B132B]/20 bg-[#FAF9F6] dark:border-white/20 dark:bg-[#0B132B]">
                <span className="px-2.5 text-xs text-[#64748B]">/</span>
                <input
                  type="text"
                  required
                  value={editing.slug || ''}
                  readOnly={!isNew}
                  onChange={(e) => setEditing((p) => ({ ...p, slug: sanitizeSlug(e.target.value) }))}
                  placeholder="exam-calendar-2026"
                  className="min-h-[40px] flex-1 bg-transparent pr-3 text-sm focus:outline-none"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#64748B]">Summary / Lead</label>
              <input
                type="text"
                value={editing.summary || ''}
                onChange={(e) => setEditing((p) => ({ ...p, summary: e.target.value }))}
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">Status</label>
              <select
                value={editing.status || 'draft'}
                disabled={Boolean(editing.builtIn)}
                onChange={(e) => setEditing((p) => ({ ...p, status: e.target.value as CmsPageStatus }))}
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">SEO Title</label>
              <input
                type="text"
                value={editing.seoTitle || ''}
                onChange={(e) => setEditing((p) => ({ ...p, seoTitle: e.target.value }))}
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">Meta Description</label>
              <input
                type="text"
                value={editing.metaDescription || ''}
                onChange={(e) => setEditing((p) => ({ ...p, metaDescription: e.target.value }))}
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
          </div>

          {/* Page Content Sections */}
          <div className="border-t border-[#0B132B]/10 pt-4 space-y-3 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Page Sections ({(editing.sections || []).length})</span>
              <div className="flex items-center gap-2">
                <select
                  value={newBlockType}
                  onChange={(e) => setNewBlockType(e.target.value as CmsComponentType)}
                  className="min-h-[34px] border border-[#0B132B]/15 bg-[#FAF9F6] px-2 text-xs dark:border-white/15 dark:bg-[#0B132B]"
                >
                  {COMPONENT_CATALOG.map((c) => (
                    <option key={c.type} value={c.type}>{c.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setEditing((p) => ({
                      ...p,
                      sections: [...(p?.sections || []), createCmsBlock(newBlockType)],
                    }))
                  }
                  className="min-h-[34px] border border-[#D4AF37] px-3 text-xs font-semibold text-[#8C6D14] dark:text-[#D4AF37]"
                >
                  + Add Block
                </button>
              </div>
            </div>
            {(editing.sections || []).map((sec: CmsBlockSection, idx: number) => (
              <div key={sec.id} className="space-y-2 border border-[#0B132B]/10 bg-[#FAF9F6] p-3 text-xs dark:border-white/10 dark:bg-[#0B132B]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{sec.label} ({sec.type})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing((p) => ({
                        ...p,
                        sections: (p?.sections || []).filter((x) => x.id !== sec.id),
                      }))
                    }
                    className="text-rose-500"
                  >
                    Remove
                  </button>
                </div>
                <input
                  type="text"
                  value={sec.title}
                  onChange={(e) => {
                    const next = [...(editing.sections || [])];
                    next[idx] = { ...sec, title: e.target.value };
                    setEditing((p) => ({ ...p, sections: next }));
                  }}
                  placeholder="Section heading"
                  className="min-h-[34px] w-full border border-[#0B132B]/15 bg-white px-2.5 dark:border-white/15 dark:bg-[#0E1833]"
                />
                <textarea
                  rows={4}
                  maxLength={600}
                  value={sec.subtitle}
                  onChange={(e) => {
                    const next = [...(editing.sections || [])];
                    next[idx] = { ...sec, subtitle: e.target.value };
                    setEditing((p) => ({ ...p, sections: next }));
                  }}
                  placeholder="Section content / body copy"
                  className="w-full border border-[#0B132B]/15 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#0E1833]"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['ctaLabel','ctaHref','imageUrl','altText'] as const).map(field=>(
                    <input key={field} value={sec[field]||''} placeholder={{ctaLabel:'Button label',ctaHref:'Button URL',imageUrl:'Image URL',altText:'Image description'}[field]} onChange={e=>setEditing(p=>({...p,sections:(p?.sections||[]).map(x=>x.id===sec.id?{...x,[field]:e.target.value}:x)}))} className="min-h-[34px] border border-[#0B132B]/15 bg-white px-2.5 dark:border-white/15 dark:bg-[#0E1833]" />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="min-h-[40px] border px-4 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-5 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : editing.status==='published' ? 'Save & Publish' : 'Save Draft'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Pages Table */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[740px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
            <tr>
              <th className="px-4 py-3 font-medium">Page</th>
              <th className="px-4 py-3 font-medium">URL Slug</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Version</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {visiblePages.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-semibold">
                    <span>{p.title}</span>{p.builtIn && <span className="text-[10px] text-[#64748B]">(Existing page)</span>}
                    {p.isHomepage && (
                      <span className="inline-flex items-center gap-1 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] text-[#8C6D14] dark:text-[#F9D978]">
                        <Home className="h-2.5 w-2.5" /> Homepage
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#64748B]">{p.sections.length} section(s)</div>
                </td>
                <td className="px-4 py-3 font-mono text-[#64748B]">/{p.isHomepage ? '' : p.slug}</td>
                <td className="px-4 py-3">
                  <span className={`border px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_BADGE[p.status]}`}>
                    {p.status}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono">v{p.version}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    {p.status === 'trashed' ? (
                      <button type="button" onClick={() => handleAction(p.id, 'restore')} className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    ) : (
                      <>
                        {p.status === 'published' && !p.isHomepage && (
                          <a href={`/${p.slug}`} className="inline-flex items-center gap-1 text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                            <ExternalLink className="h-3 w-3" /> View
                          </a>
                        )}
                        <button type="button" onClick={() => { setIsNew(false); setEditing(p); window.scrollTo({top:0,behavior:"smooth"}); }} className="font-semibold hover:underline">
                          Edit
                        </button>
                        {!p.builtIn && <button type="button" onClick={() => handleAction(p.id, p.status === 'published' ? 'unpublish' : 'publish')} className="font-semibold text-emerald-600 hover:underline">
                          {p.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>}
                        <button type="button" title="Duplicate" onClick={() => handleDuplicate(p.id)} className="text-[#64748B] hover:text-[#D4AF37]">
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {!p.isHomepage && !p.builtIn && (
                          <button type="button" title="Move to trash" onClick={() => handleAction(p.id, 'trash')} className="text-rose-500">
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
