import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  FolderTree,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  fetchAdminCategories,
  performAdminCategoryAction,
  reorderAdminCategories,
  saveAdminCategory,
} from '../lib/productApi';
import type { ExtendedCategoryRecord } from '../shared/productCatalog';
import { AdminMediaLibrary } from './AdminMediaLibrary';

const EMPTY_FORM: Partial<ExtendedCategoryRecord> = {
  name: '',
  slug: '',
  description: '',
  parentId: '',
  iconName: 'BookOpen',
  coverImage: '',
  seoTitle: '',
  metaDescription: '',
  featured: false,
  status: 'active',
};

export const AdminCategoriesManager: React.FC = () => {
  const { firebaseUser, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [categories, setCategories] = useState<ExtendedCategoryRecord[]>([]);
  const [editing, setEditing] = useState<ExtendedCategoryRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Partial<ExtendedCategoryRecord>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchAdminCategories(firebaseUser);
      if (res.ok) setCategories(res.categories);
      else { setCategories([]); setLoadError(res.error || 'Unable to load categories. Check your assigned category permissions.'); }
    } catch { setCategories([]); setLoadError('Could not connect to the category API.'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (cat: ExtendedCategoryRecord) => {
    setEditing(cat);
    setForm({ ...cat, parentId: cat.parentId || '' });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await saveAdminCategory(firebaseUser, form, editing?.id);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save category.', 'error');
      return;
    }
    notify(editing ? 'Category updated.' : 'Category created.', 'success');
    setFormOpen(false);
    await load();
    void refreshSiteConfig();
  };

  const handleAction = async (
    cat: ExtendedCategoryRecord,
    action: 'delete' | 'restore' | 'toggle-visibility' | 'toggle-featured'
  ) => {
    const res = await performAdminCategoryAction(firebaseUser, cat.id, action);
    if (!res.ok) {
      notify(res.error || 'Action failed.', 'error');
      return;
    }
    notify(`Updated "${cat.name}".`, 'success');
    await load();
    void refreshSiteConfig();
  };

  const moveItem = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= visible.length) return;
    const next = [...visible];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    const reorderedIds = next.map((c) => c.id);
    setCategories((prev) => {
      const hidden = prev.filter((c) => Boolean(c.deletedAt));
      return [...next.map((c, i) => ({ ...c, order: i + 1 })), ...hidden];
    });
    const res = await reorderAdminCategories(firebaseUser, reorderedIds);
    if (res.ok) { notify('Category order saved.', 'success'); void refreshSiteConfig(); }
    else { notify('Could not save category order.', 'error'); await load(); }
  };

  const visible = categories.filter((c) => (showDeleted ? Boolean(c.deletedAt) : !c.deletedAt));
  const parentOptions = categories.filter((c) => !c.deletedAt && c.id !== editing?.id);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading Hierarchical Categories...</span>
      </div>
    );
  }

  if (loadError) return <div className="border border-rose-200 bg-white p-5 text-sm text-rose-700 dark:bg-[#0E1833] dark:text-rose-300">{loadError} <button type="button" className="ml-2 underline" onClick={() => void load()}>Retry</button></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-2.5">
          <FolderTree className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Product Category Manager
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Hierarchical categories & subcategories with SEO, featured flags, drag-and-drop ordering, and safe deletion protection.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="border border-[#0B132B]/20 px-3 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
          >
            {showDeleted ? 'View Active' : 'View Deleted'}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Category</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-3 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Parent</th>
              <th className="px-4 py-3 font-medium">Products</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                  No categories found in this view.
                </td>
              </tr>
            ) : (
              visible.map((cat, idx) => {
                const parent = categories.find((c) => c.id === cat.parentId);
                return (
                  <tr
                    key={cat.id}
                    draggable={!showDeleted}
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) void moveItem(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    className="hover:bg-[#FAF9F6] dark:hover:bg-[#162440]/40"
                  >
                    <td className="px-3 py-2.5 tabular-nums">
                      <div className="flex items-center gap-1">
                        <span className="w-5 text-[#64748B]">{idx + 1}</span>
                        {!showDeleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => moveItem(idx, idx - 1)}
                              disabled={idx === 0}
                              aria-label="Move up"
                              className="p-0.5 text-[#64748B] hover:text-[#0B132B] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveItem(idx, idx + 1)}
                              disabled={idx === visible.length - 1}
                              aria-label="Move down"
                              className="p-0.5 text-[#64748B] hover:text-[#0B132B] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {cat.coverImage ? (
                          <img src={cat.coverImage} alt="" className="h-8 w-8 rounded object-cover" />
                        ) : (
                          <span className="flex h-8 w-8 items-center justify-center rounded bg-[#0B132B]/8 text-[10px] font-bold text-[#0B132B] dark:bg-white/10 dark:text-[#D4AF37]">
                            {cat.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div>
                          <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                            {cat.parentId ? '↳ ' : ''}
                            {cat.name}
                          </p>
                          <p className="font-mono text-[10px] text-[#64748B]">/{cat.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">{parent?.name || '— Top Level'}</td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums">{cat.productCount ?? 0}</td>
                    <td className="px-4 py-2.5 capitalize">{cat.deletedAt ? 'deleted' : cat.status}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!showDeleted ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAction(cat, 'toggle-featured')}
                              title="Toggle Featured"
                              className={`p-1.5 hover:text-[#D4AF37] cursor-pointer ${cat.featured ? 'text-[#D4AF37]' : 'text-[#94A3B8]'}`}
                            >
                              <Star className="h-3.5 w-3.5" fill={cat.featured ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAction(cat, 'toggle-visibility')}
                              title="Toggle Visibility"
                              className="p-1.5 text-[#64748B] hover:text-[#0B132B] dark:hover:text-white cursor-pointer"
                            >
                              {cat.status === 'active' ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(cat)}
                              title="Edit"
                              className="p-1.5 text-[#64748B] hover:text-[#0B132B] dark:hover:text-white cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAction(cat, 'delete')}
                              title="Delete"
                              className="p-1.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAction(cat, 'restore')}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071426]/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg space-y-4 border border-[#D4AF37]/40 bg-white p-6 shadow-2xl dark:bg-[#0E1833]"
          >
            <div className="flex items-center justify-between border-b border-[#0B132B]/10 pb-3 dark:border-white/10">
              <h3 className="font-editorial text-lg font-bold">{editing ? 'Edit Category' : 'New Category'}</h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1 text-[#64748B] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Name *</label>
                <input
                  required
                  value={form.name || ''}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Slug</label>
                <input
                  value={form.slug || ''}
                  onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                  placeholder="auto-generated"
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs font-mono dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Parent Category</label>
                <select
                  value={form.parentId || ''}
                  onChange={(e) => setForm((p) => ({ ...p, parentId: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="">Top-Level Category</option>
                  {parentOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Icon Name</label>
                <input
                  value={form.iconName || ''}
                  onChange={(e) => setForm((p) => ({ ...p, iconName: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Cover Image URL</label>
                <div className="flex gap-1.5">
                  <input
                    value={form.coverImage || ''}
                    onChange={(e) => setForm((p) => ({ ...p, coverImage: e.target.value }))}
                    placeholder="https://... or /api/media/..."
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <button
                    type="button"
                    onClick={() => setMediaOpen(true)}
                    className="shrink-0 border border-[#0B132B]/20 px-2.5 py-2 hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Description</label>
                <textarea
                  rows={2}
                  value={form.description || ''}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">SEO Title</label>
                <input
                  value={form.seoTitle || ''}
                  onChange={(e) => setForm((p) => ({ ...p, seoTitle: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Meta Description</label>
                <input
                  value={form.metaDescription || ''}
                  onChange={(e) => setForm((p) => ({ ...p, metaDescription: e.target.value }))}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.featured)}
                onChange={(e) => setForm((p) => ({ ...p, featured: e.target.checked }))}
              />
              <span>Featured category on storefront</span>
            </label>
            <div className="flex justify-end gap-2 border-t border-[#0B132B]/10 pt-3 dark:border-white/10">
              <button type="button" onClick={() => setFormOpen(false)} className="border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold dark:border-white/20 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer">
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Category</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {mediaOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#071426]/75 p-4">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto border border-[#D4AF37]/40 bg-white p-5 dark:bg-[#0E1833]">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold">Select Category Cover</h4>
              <button type="button" onClick={() => setMediaOpen(false)} className="p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <AdminMediaLibrary
              onSelect={(item) => {
                setForm((p) => ({ ...p, coverImage: item.url }));
                setMediaOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
